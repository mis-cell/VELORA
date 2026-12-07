/**
 * Velora Automated Verification Suite — Bally Jute Company Limited (Single-Mill ERP)
 * Covers: Formatters, zero-denominator N/A math, CSV formula neutralization,
 * isolated single-mill DB schema & seed (Bally Jute Company Limited),
 * Default Admin / Admin@1234 login, Godowns, Bale Management Register,
 * Delivery Orders, Gate Passes, 2026 JUTE-SMART & PDLSC conditional dispatch blocking,
 * 50 Percentage Analytics (zero profit margins), 50 MIS Reports,
 * RBAC deny-by-default & overrides, and redacted DB inspection.
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';

// Use isolated temporary SQLite DB before importing DB modules
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'velora-test-'));
process.env.VELORA_SQLITE_PATH = path.join(tmpDir, 'velora_test.db');
process.env.UPLOAD_DIRECTORY = path.join(tmpDir, 'uploads');
process.env.NODE_ENV = 'test';
delete process.env.GEMINI_API_KEY;
delete process.env.GOOGLE_API_KEY;
process.env.VELORA_SEED_DEMO_DATA = 'true';

import { formatINR, formatPercentage, roundDecimal, safePercentage, sanitizeCsvCell } from '../src/shared/formatters.ts';
import { closeDb, getAllSchemaTables, getDb, redactRow } from '../src/server/db/connection.ts';
import { initializeSchema } from '../src/server/db/schema.ts';
import { purgeDummyData, seedEnterpriseDatabase } from '../src/server/db/seed.ts';
import { compute50PercentageAnalytics, computeExecutiveDashboard, computeStatisticalForecasts } from '../src/server/services/analytics.ts';
import { ALL_50_MIS_REPORTS, generateMisReport } from '../src/server/services/reports.ts';
import { hashPassword, hashToken, resolveUserPermissions, validatePasswordStrength, verifyPassword } from '../src/server/security/auth.ts';
import { REQUIREMENTS_250 } from '../src/shared/traceability.ts';
import { authRouter } from '../src/server/routes/auth.ts';
import { erpRouter } from '../src/server/routes/erp.ts';
import { veloraRouter } from '../src/server/routes/velora.ts';
import { adminRouter } from '../src/server/routes/admin.ts';
import { copilotRouter } from '../src/server/routes/copilot.ts';

let passed = 0;
async function test(name: string, fn: () => void | Promise<void>) {
  await fn();
  passed++;
  console.log(`  [PASS] ${name}`);
}

async function run() {
  console.log('Running Velora Enterprise Verification Suite (Bally Jute Company Limited)...\n');

  // 1. Unit Formatting & Math
  await test('Decimal rounding avoids IEEE-754 drift', () => {
    assert.equal(roundDecimal(1.005, 2), 1.01);
    assert.equal(roundDecimal(12345.678, 2), 12345.68);
  });

  await test('Zero denominator returns null and formats as N/A', () => {
    assert.equal(safePercentage(100, 0), null);
    assert.equal(safePercentage(0, 0), null);
    assert.equal(formatPercentage(null), 'N/A');
    assert.equal(formatPercentage(safePercentage(45, 90)), '50.00%');
  });

  await test('Indian currency formatting supports standard and Lakh/Crore notation', () => {
    assert.equal(formatINR(1234567.89, 'standard'), '₹12,34,567.89');
    assert.equal(formatINR(15000000, 'indian_compact'), '₹1.50 Cr');
    assert.equal(formatINR(450000, 'indian_compact'), '₹4.50 L');
  });

  await test('CSV export neutralizes spreadsheet formula injection prefixes', () => {
    assert.equal(sanitizeCsvCell('=SUM(A1:A10)'), "'=SUM(A1:A10)");
    assert.equal(sanitizeCsvCell('+cmd|calc'), "'+cmd|calc");
    assert.equal(sanitizeCsvCell('@HYPERLINK'), "'@HYPERLINK");
    assert.equal(sanitizeCsvCell('Normal Value'), 'Normal Value');
  });

  // 2. Password Policy & Scrypt Crypto
  await test('Password strength rejects weak passwords and scrypt verifies securely', () => {
    assert.ok(validatePasswordStrength('weak') !== null);
    assert.equal(validatePasswordStrength('Admin@1234'), null);
    const { hash, salt } = hashPassword('Admin@1234');
    assert.equal(verifyPassword('Admin@1234', hash, salt), true);
    assert.equal(verifyPassword('WrongPass@1', hash, salt), false);
  });

  // 3. Schema & Single-Mill Bally Jute Seed + Default Admin User
  await test('Single-mill Bally Jute Company Limited schema & seed initialize with default Admin account', () => {
    initializeSchema();
    seedEnterpriseDatabase();
    const db = getDb();
    const tables = getAllSchemaTables();
    assert.ok(tables.length >= 50, `Expected >=50 tables including bales/godowns/pdlsc, got ${tables.length}`);

    const superAdmins = (db.prepare(`SELECT COUNT(*) AS cnt FROM users WHERE role_id = 'role-super-admin'`).get() as { cnt: number }).cnt;
    assert.equal(superAdmins, 1, 'Default Admin account should be provisioned on init');

    const companyCount = (db.prepare(`SELECT COUNT(*) AS cnt FROM companies`).get() as { cnt: number }).cnt;
    const millCount = (db.prepare(`SELECT COUNT(*) AS cnt FROM mills`).get() as { cnt: number }).cnt;
    const godownCount = (db.prepare(`SELECT COUNT(*) AS cnt FROM godowns`).get() as { cnt: number }).cnt;
    const baleCount = (db.prepare(`SELECT COUNT(*) AS cnt FROM bales`).get() as { cnt: number }).cnt;
    const doCount = (db.prepare(`SELECT COUNT(*) AS cnt FROM delivery_orders`).get() as { cnt: number }).cnt;
    const gpCount = (db.prepare(`SELECT COUNT(*) AS cnt FROM gate_passes`).get() as { cnt: number }).cnt;
    const pdlscCount = (db.prepare(`SELECT COUNT(*) AS cnt FROM pdlsc_certificates`).get() as { cnt: number }).cnt;

    assert.equal(companyCount, 1);
    assert.equal(millCount, 1);
    assert.ok(godownCount >= 5);
    assert.ok(baleCount >= 8);
    assert.ok(doCount >= 3);
    assert.ok(gpCount >= 3);
    assert.ok(pdlscCount >= 3);

    const brand = (db.prepare(`SELECT value FROM application_settings WHERE key = 'company_brand_name'`).get() as { value: string }).value;
    const companyName = (db.prepare(`SELECT value FROM application_settings WHERE key = 'company_legal_name'`).get() as { value: string }).value;
    assert.equal(brand, 'Velora');
    assert.equal(companyName, 'Bally Jute Company Limited');
  });

  // 4. Executive Dashboard & Strict Zero Profit Margin Exclusion
  await test('Executive Dashboard computes live SQL KPIs for Bally Jute with zero profit margin fields', () => {
    const scope = { companyIds: ['comp-bjcl'], millIds: ['mill-bally'] };
    const dash = computeExecutiveDashboard(scope);
    assert.ok(dash.kpis.salesValueInr > 0);
    assert.ok(dash.kpis.contractQtyMt > 0);
    const serialized = JSON.stringify(dash).toLowerCase();
    assert.equal(serialized.includes('gross_profit'), false);
    assert.equal(serialized.includes('net_profit'), false);
    assert.equal(serialized.includes('profitmargin'), false);
  });

  // 5. All 50 Percentage Analytics (#121–#170)
  await test('All 50 Percentage Analytics compute cleanly with zero profit margin formulas', () => {
    const scope = { companyIds: ['comp-bjcl'], millIds: ['mill-bally'] };
    const res = compute50PercentageAnalytics(scope);
    assert.equal(res.metrics.length, 50);
    for (const m of res.metrics) {
      assert.equal(m.name.toLowerCase().includes('profit margin'), false, `Unexpected profit margin metric: ${m.name}`);
    }
  });

  // 6. All 50 MIS Reports (#171–#220)
  await test('All 50 MIS Reports execute without SQL errors', () => {
    assert.equal(ALL_50_MIS_REPORTS.length, 50);
    const scope = { companyIds: ['comp-bjcl'], millIds: ['mill-bally'] };
    for (const meta of ALL_50_MIS_REPORTS) {
      const out = generateMisReport(meta.code, scope);
      assert.equal(out.meta.code, meta.code);
      assert.ok(Array.isArray(out.columns) && out.columns.length > 0, `Report ${meta.code} missing columns`);
      assert.ok(Array.isArray(out.rows), `Report ${meta.code} missing rows array`);
    }
  });

  // 7. Statistical Forecasting
  await test('Statistical OLS Forecasting produces transparent projections and risk scores', () => {
    const scope = { companyIds: ['comp-bjcl'], millIds: ['mill-bally'] };
    const fc = computeStatisticalForecasts(scope);
    assert.ok(fc.method.includes('Ordinary Least Squares'));
    assert.ok(fc.contractRisks.length > 0);
    assert.ok(fc.paymentRisks.length > 0);
  });

  // 8. Live Express API End-to-End: Default Admin Login, Cookie Refresh Persistence, App Config, Bale Auto-Calc, & 2026 PDLSC Dispatch Gate
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json());
  app.use('/api/v1/auth', authRouter);
  app.use('/api/v1/admin', adminRouter);
  app.use('/api/v1/velora', veloraRouter);
  app.use('/api/v1/copilot', copilotRouter);
  app.use('/api/v1', erpRouter);

  const server = app.listen(0);
  const port = (server.address() as { port: number }).port;
  const baseUrl = `http://127.0.0.1:${port}/api/v1`;

  try {
    let token = '';

    await test('Normal Login succeeds with default credentials Admin / Admin@1234', async () => {
      const loginRes = await fetch(`${baseUrl}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identifier: 'Admin',
          password: 'Admin@1234',
          rememberMe: true,
        }),
      });
      assert.equal(loginRes.status, 200);
      const setCookieHeader = loginRes.headers.get('set-cookie') || '';
      assert.ok(setCookieHeader.includes('velora_session='), 'Login should set velora_session cookie');
      assert.ok(setCookieHeader.includes('Max-Age=900'), 'Session cookie should have 15-minute (900s) Max-Age');
      assert.ok(setCookieHeader.includes('HttpOnly'), 'Session cookie must be HttpOnly');
      const body = (await loginRes.json()) as { token: string; user: { role_code: string } };
      assert.ok(body.token);
      assert.equal(body.user.role_code, 'SUPER_ADMIN');
      token = body.token;
    });

    await test('Plain HTTP LAN session cookie persists across 10 consecutive refreshes, enforces 15m passive vs keepalive boundaries, and survives 400/403/404 errors', async () => {
      const httpLoginRes = await fetch(`${baseUrl}/auth/login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Forwarded-Host': '192.168.1.6:3011',
          Origin: 'http://192.168.1.6:3011',
          Referer: 'http://192.168.1.6:3011/',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({ identifier: 'Admin', password: 'Admin@1234', rememberMe: true }),
      });
      assert.equal(httpLoginRes.status, 200);
      const httpCookieHeader = httpLoginRes.headers.get('set-cookie') || '';
      assert.ok(httpCookieHeader.includes('velora_session='), 'HTTP LAN login sets session cookie');
      assert.ok(httpCookieHeader.includes('HttpOnly'), 'HTTP LAN cookie must be HttpOnly');
      assert.ok(httpCookieHeader.includes('SameSite=Lax'), 'HTTP LAN cookie must use SameSite=Lax');
      assert.equal(httpCookieHeader.includes('Secure'), false, 'Plain HTTP LAN cookie must NOT set Secure');
      const httpCookie = httpCookieHeader.split(';')[0];

      // 10 consecutive browser refreshes (/auth/me?passive=1) using Cookie only
      let baselineExpiresAt = '';
      for (let i = 0; i < 10; i++) {
        const refreshRes = await fetch(`${baseUrl}/auth/me?passive=1`, {
          headers: { Cookie: httpCookie, 'X-Forwarded-Host': '192.168.1.6:3011', 'X-Velora-Passive': '1' },
        });
        assert.equal(refreshRes.status, 200, `Refresh #${i + 1} must remain authenticated`);
        const body = (await refreshRes.json()) as {
          expiresAt: string;
          expiresAtMs: number;
          inactivityTimeoutSeconds: number;
          user: { username: string };
        };
        assert.equal(body.user.username, 'admin');
        assert.equal(body.inactivityTimeoutSeconds, 900);
        if (i === 0) baselineExpiresAt = body.expiresAt;
        assert.equal(body.expiresAt, baselineExpiresAt, 'Passive refresh check must NOT silently extend idle clock');
      }

      // Non-401 errors (400 / 403 / 404) must NOT invalidate session
      const badReq = await fetch(`${baseUrl}/velora/tax-invoices`, {
        method: 'POST',
        headers: {
          Cookie: httpCookie,
          'X-Forwarded-Host': '192.168.1.6:3011',
          Origin: 'http://192.168.1.6:3011',
          'X-Requested-With': 'XMLHttpRequest',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          document_number: 'TAX-400-CHECK',
          customer_id: 'cust-fci',
          product_id: 'prod-bt580',
          packing_qty: -10,
        }),
      });
      assert.equal(badReq.status, 400);

      const badCsrf = await fetch(`${baseUrl}/auth/logout`, {
        method: 'POST',
        headers: { Cookie: httpCookie, 'X-Forwarded-Host': '192.168.1.6:3011' },
      });
      assert.equal(badCsrf.status, 403);

      const stillValid = await fetch(`${baseUrl}/auth/me?passive=1`, {
        headers: { Cookie: httpCookie, 'X-Forwarded-Host': '192.168.1.6:3011' },
      });
      assert.equal(stillValid.status, 200, 'Session must remain active after 400/403 errors');

      // Simulate 14 minutes of inactivity (60s left before 15m expiry) -> still valid & Continue Session extends it
      const db = getDb();
      const rawHttpToken = decodeURIComponent(httpCookie.split('=')[1]);
      const latestSession = db
        .prepare(`SELECT id FROM user_sessions WHERE token_hash = ?`)
        .get(hashToken(rawHttpToken)) as { id: string };
      const fourteenMinElapsedExp = new Date(Date.now() + 60 * 1000).toISOString();
      db.prepare(`UPDATE user_sessions SET expires_at = ? WHERE id = ?`).run(fourteenMinElapsedExp, latestSession.id);

      const at14mRes = await fetch(`${baseUrl}/auth/me?passive=1`, {
        headers: { Cookie: httpCookie, 'X-Forwarded-Host': '192.168.1.6:3011' },
      });
      assert.equal(at14mRes.status, 200, 'Session must remain logged in at 14 minutes');
      const at14mBody = (await at14mRes.json()) as { expiresAtMs: number; serverTimeMs: number };
      assert.ok(at14mBody.expiresAtMs - at14mBody.serverTimeMs <= 62_000, 'Remaining TTL reflects ~60s before warning');

      const keepaliveRes = await fetch(`${baseUrl}/auth/keepalive`, {
        method: 'POST',
        headers: {
          Cookie: httpCookie,
          'X-Forwarded-Host': '192.168.1.6:3011',
          Origin: 'http://192.168.1.6:3011',
          'X-Requested-With': 'XMLHttpRequest',
        },
      });
      assert.equal(keepaliveRes.status, 200);
      const keepaliveBody = (await keepaliveRes.json()) as { ok: boolean; expiresAtMs: number; serverTimeMs: number };
      assert.equal(keepaliveBody.ok, true);
      assert.ok(keepaliveBody.expiresAtMs - keepaliveBody.serverTimeMs > 890_000, 'Keepalive extends full 15m TTL');
      assert.ok((keepaliveRes.headers.get('set-cookie') || '').includes('Max-Age=900'));

      // Simulate 15+ minutes of inactivity -> passive /auth/me AND /auth/keepalive both reject with 401 (cannot bypass via refresh)
      const expiredIso = new Date(Date.now() - 1000).toISOString();
      db.prepare(`UPDATE user_sessions SET expires_at = ? WHERE id = ?`).run(expiredIso, latestSession.id);

      const after15mRefresh = await fetch(`${baseUrl}/auth/me?passive=1`, {
        headers: { Cookie: httpCookie, 'X-Forwarded-Host': '192.168.1.6:3011' },
      });
      assert.equal(after15mRefresh.status, 401);
      const after15mJson = (await after15mRefresh.json()) as { code: string };
      assert.equal(after15mJson.code, 'SESSION_EXPIRED');
      assert.ok((after15mRefresh.headers.get('set-cookie') || '').includes('Max-Age=0'));

      const after15mKeepalive = await fetch(`${baseUrl}/auth/keepalive`, {
        method: 'POST',
        headers: {
          Cookie: httpCookie,
          'X-Forwarded-Host': '192.168.1.6:3011',
          Origin: 'http://192.168.1.6:3011',
          'X-Requested-With': 'XMLHttpRequest',
        },
      });
      assert.equal(after15mKeepalive.status, 401, 'Expired session cannot be extended after 15m timeout');
    });

    await test('Session cookie persists across refresh (/auth/me), enforces CSRF, and revokes on logout', async () => {
      const httpsLoginRes = await fetch(`${baseUrl}/auth/login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Forwarded-Proto': 'https',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({ identifier: 'Admin', password: 'Admin@1234', rememberMe: false }),
      });
      assert.equal(httpsLoginRes.status, 200);
      const httpsCookieHeader = httpsLoginRes.headers.get('set-cookie') || '';
      assert.ok(httpsCookieHeader.includes('Secure'), 'HTTPS cookie must include Secure');
      assert.ok(httpsCookieHeader.includes('SameSite=None'), 'HTTPS iframe cookie must include SameSite=None');
      assert.ok(httpsCookieHeader.includes('Partitioned'), 'HTTPS iframe cookie must include Partitioned');
      const cookiePair = httpsCookieHeader.split(';')[0];

      // Simulate browser refresh: call /auth/me with cookie only (no Authorization header)
      const meRes = await fetch(`${baseUrl}/auth/me`, {
        headers: { Cookie: cookiePair, 'X-Forwarded-Proto': 'https' },
      });
      assert.equal(meRes.status, 200);
      const meBody = (await meRes.json()) as { user: { username: string } };
      assert.equal(meBody.user.username, 'admin');
      assert.ok((meRes.headers.get('set-cookie') || '').includes('Max-Age=900'), 'Sliding refresh resets 900s cookie TTL');

      // CSRF protection: cookie-authenticated mutating request without X-Requested-With or Origin fails
      const noCsrfLogout = await fetch(`${baseUrl}/auth/logout`, {
        method: 'POST',
        headers: { Cookie: cookiePair },
      });
      assert.equal(noCsrfLogout.status, 403);

      // Cross-origin mutating request fails
      const crossOriginLogout = await fetch(`${baseUrl}/auth/logout`, {
        method: 'POST',
        headers: {
          Cookie: cookiePair,
          Origin: 'https://evil.example.com',
          'X-Requested-With': 'XMLHttpRequest',
        },
      });
      assert.equal(crossOriginLogout.status, 403);

      // Valid logout clears cookie and revokes session
      const validLogout = await fetch(`${baseUrl}/auth/logout`, {
        method: 'POST',
        headers: {
          Cookie: cookiePair,
          'X-Requested-With': 'XMLHttpRequest',
          'X-Forwarded-Proto': 'https',
        },
      });
      assert.equal(validLogout.status, 200);
      assert.ok((validLogout.headers.get('set-cookie') || '').includes('Max-Age=0'));

      const afterLogoutMe = await fetch(`${baseUrl}/auth/me`, {
        headers: { Cookie: cookiePair },
      });
      assert.equal(afterLogoutMe.status, 401);
    });

    const veloraRequest = (route: string, method = 'GET', payload?: unknown) =>
      fetch(`${baseUrl}/velora${route}`, {
        method,
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: payload ? JSON.stringify(payload) : undefined,
      });

    await test('F11 Jute Quality / Product Master returns the exact 19 Buyer Quality Master items and excludes legacy SKUs', async () => {
      const res = await veloraRequest('/lookups');
      assert.equal(res.status, 200);
      const data = (await res.json()) as { products: Array<{ id: string; code: string; name: string }> };
      assert.equal(data.products.length, 19);
      assert.equal(data.products[0].code, '123');
      assert.equal(data.products[0].name, "TYPE 'A' B-TWILL JUTE BAGS 94 CMS X 57CMS - 580GMS/BAG");
      assert.equal(data.products[2].code, '152');
      assert.equal(data.products[2].name, '8 lbs.  X  1 Ply');
      assert.equal(data.products[18].code, '1714');
      assert.equal(data.products[18].name, '216 CMS - 59  X  55 - 732.23');
      assert.equal(data.products.some((p) => p.code.startsWith('BJL-')), false);
    });

    await test('Proforma goods and transport fields round-trip across create and update', async () => {
      const details = { hsn_code: '63051040', transport_mode: 'Rail', shipping_state_code: '09', handling_amount: '7660.80' };
      const payload = { party_name: 'Test buyer', gst_percent: 0, details };
      const create = await veloraRequest('/proformas', 'POST', payload);
      assert.equal(create.status, 201);
      const record = await create.json() as { id: string; details: string; gst_percent: number };
      assert.deepEqual(JSON.parse(record.details), details);
      assert.equal(record.gst_percent, 0);

      const update = await veloraRequest(`/proformas/${record.id}`, 'PUT', {
        ...payload, details: { ...details, transport_mode: 'Container' },
      });
      assert.equal(update.status, 200);
      const list = await (await veloraRequest('/proformas')).json() as { rows: typeof record[] };
      assert.equal(JSON.parse(list.rows.find(({ id }) => id === record.id)!.details).transport_mode, 'Container');
    });

    await test('Tax Invoice dispatch fields and remarks persist and can be cleared', async () => {
      const payload = {
        document_number: 'TAX-DISPATCH-TEST',
        customer_id: 'cust-fci',
        product_id: 'prod-bt580',
        dispatch_details: { vehicle_no: 'WB11C3120', transport_mode: 'Rail', shipping_state_code: '09', distance_km: '666' },
        remarks: 'Load at the north gate.',
      };
      const create = await veloraRequest('/tax-invoices', 'POST', payload);
      assert.equal(create.status, 201, await create.clone().text());
      const saved = await create.json() as { id: string; vehicle_no: string; shipping_state_code: string; remarks: string };
      assert.equal(saved.vehicle_no, 'WB11C3120');
      assert.equal(saved.shipping_state_code, '09');
      assert.equal(saved.remarks, payload.remarks);

      const { dispatch_details: _dispatch, remarks: _remarks, ...legacy } = payload;
      const untouched = await veloraRequest(`/tax-invoices/${saved.id}`, 'PUT', legacy);
      assert.equal(untouched.status, 200, await untouched.clone().text());
      assert.equal((await untouched.json() as typeof saved).remarks, payload.remarks);

      const update = await veloraRequest(`/tax-invoices/${saved.id}`, 'PUT', { ...payload, dispatch_details: {}, remarks: '' });
      assert.equal(update.status, 200, await update.clone().text());
      const list = await (await veloraRequest('/tax-invoices')).json() as { rows: typeof saved[] };
      const updated = list.rows.find(({ id }) => id === saved.id)!;
      assert.equal(updated.vehicle_no, null);
      assert.equal(updated.remarks, '');
    });

    await test('Tax Invoice enhancements enforce sync, units, gross weight, Gov branding, handling, state codes, colour code, allocation, and print', async () => {
      const custBefore = getDb().prepare('SELECT name, address FROM customers WHERE id = ?').get('cust-fci') as {
        name: string;
        address: string | null;
      };

      const badUnit = await veloraRequest('/tax-invoices', 'POST', {
        document_number: 'TAX-BAD-UNIT',
        customer_id: 'cust-fci',
        product_id: 'prod-bt580',
        packing_qty: -5,
        packing_unit: 'Liters',
      });
      assert.equal(badUnit.status, 400);

      const mismatchUnit = await veloraRequest('/tax-invoices', 'POST', {
        document_number: 'TAX-MISMATCH-UNIT',
        customer_id: 'cust-fci',
        product_id: 'prod-bt580',
        packing_qty: 100,
        packing_unit: 'Kg',
        quantity_unit: 'Meter',
      });
      assert.equal(mismatchUnit.status, 400);

      const badColour = await veloraRequest('/tax-invoices', 'POST', {
        document_number: 'TAX-BAD-COLOUR',
        customer_id: 'cust-fci',
        product_id: 'prod-bt580',
        dispatch_details: { colour_code: 'Green' },
      });
      assert.equal(badColour.status, 400);

      const govPayload = {
        document_number: 'GH/26-27/9901',
        sale_channel: 'Government',
        customer_id: 'cust-fci',
        product_id: 'prod-bt580',
        party_name: 'FCI Regional Custom Name',
        shipping_party_name: 'Should Be Overridden To Match Party Name',
        party_address: 'Temporary Invoice Delivery Depot, Kolkata',
        party_state_code: '19',
        packing_qty: 120,
        packing_unit: 'Kg',
        no_of_unit: 40,
        unit_name: 'Truss',
        quantity_unit: 'Kg',
        net_weight_mt: 10.0,
        p_sht_mt: 0.25,
        gross_weight_mt: 999,
        handling_charge_type: 'By Rail',
        handling_charge_val: 999,
        branding_charge_ps: 12,
        material_value: 100000,
        taxable_value_inr: 100020.16,
        cgst_inr: 2500.5,
        sgst_inr: 2500.5,
        igst_inr: 0,
        total_invoice_inr: 105021.16,
        allocation_no: '0042/HO-BJL/26',
        dispatch_details: {
          consignment_no: 'CN-7788',
          consignment_date: '2026-12-01',
          ar_no: 'AR3-990',
          ar_date: '2026-12-02',
          shipping_state_code: '09',
          colour_code: 'Blue Red',
        },
      };

      const createRes = await veloraRequest('/tax-invoices', 'POST', govPayload);
      assert.equal(createRes.status, 201, await createRes.clone().text());
      const created = (await createRes.json()) as Record<string, unknown>;

      assert.equal(created.party_name, 'FCI Regional Custom Name');
      assert.equal(created.shipping_party_name, 'FCI Regional Custom Name');
      assert.equal(created.party_address, 'Temporary Invoice Delivery Depot, Kolkata');
      assert.equal(created.packing_qty, 120);
      assert.equal(created.packing_unit, 'Kg');
      assert.equal(created.no_of_unit, 40);
      assert.equal(created.unit_name, 'Truss');
      assert.equal(created.quantity_myp, 4800);
      assert.equal(created.quantity_unit, 'Kg');
      assert.equal(created.gross_weight_mt, 10.25);
      assert.equal(created.branding_charge_ps, 50);
      assert.equal(created.taxable_value_inr, 100020.16);
      assert.equal(created.total_invoice_inr, 105021.16);
      assert.equal(created.handling_charge_type, 'By Rail');
      assert.equal(created.handling_charge_val, 20.16);
      assert.equal(created.party_state_code, '19');
      assert.equal(created.shipping_state_code, '09');
      assert.equal(created.colour_code, 'Blue Red');
      assert.equal(created.allocation_no, '0042/HO-BJL/26');
      assert.equal(created.consignment_no, 'CN-7788');
      assert.equal(created.ar_no, 'AR3-990');

      const custAfter = getDb().prepare('SELECT name, address FROM customers WHERE id = ?').get('cust-fci') as {
        name: string;
        address: string | null;
      };
      assert.deepEqual(custAfter, custBefore);

      const updateRes = await veloraRequest(`/tax-invoices/${String(created.id)}`, 'PUT', {
        ...govPayload,
        handling_charge_type: 'By Container',
        packing_unit: 'Meter',
        quantity_unit: 'Meter',
        unit_name: 'Rolls',
        p_sht_mt: 0.375,
        dispatch_details: {
          ...govPayload.dispatch_details,
          shipping_state_code: '27',
          colour_code: 'Black Red',
        },
      });
      assert.equal(updateRes.status, 200, await updateRes.clone().text());
      const updated = (await updateRes.json()) as Record<string, unknown>;
      assert.equal(updated.handling_charge_val, 21.54);
      assert.equal(updated.gross_weight_mt, 10.375);
      assert.equal(updated.packing_unit, 'Meter');
      assert.equal(updated.quantity_unit, 'Meter');
      assert.equal(updated.unit_name, 'Rolls');
      assert.equal(updated.shipping_state_code, '27');
      assert.equal(updated.party_state_code, '19');
      assert.equal(updated.colour_code, 'Black Red');
      assert.equal(updated.allocation_no, '0042/HO-BJL/26');

      const printRes = await veloraRequest('/print/tax-invoices?saleType=Government&range=GH%2F26-27%2F9901');
      assert.equal(printRes.status, 200);
      const printBody = (await printRes.json()) as { count: number; txtContent: string; invoices: Array<Record<string, unknown>> };
      assert.equal(printBody.count, 1);
      assert.match(printBody.txtContent, /0042\/HO-BJL\/26/);
      assert.match(printBody.txtContent, /Black Red/);
      assert.match(printBody.txtContent, /120 Meter/);
      assert.match(printBody.txtContent, /40 Rolls/);
      assert.match(printBody.txtContent, /4800 Meter/);
      assert.match(printBody.txtContent, /10\.375/);
      assert.match(printBody.txtContent, /By Container/);
      assert.match(printBody.txtContent, /INR 21\.54/);
      assert.match(printBody.txtContent, /INR 50\.00/);
    });

    await test('Tax Invoice & PCSO DELETE endpoints soft-delete records cleanly and saved Transporter auto-populates', async () => {
      const trnInvRes = await veloraRequest('/tax-invoices', 'POST', {
        document_number: 'GH/26-27/9950',
        sale_channel: 'Local',
        customer_id: 'cust-fci',
        product_id: 'prod-bt580',
        net_weight_mt: 5,
        dispatch_details: {
          transporter_name: 'Eastern Jute Carriers Pvt Ltd',
          transporter_address: '14 Strand Road, Kolkata - 700001',
          transporter_gstin: '19AABCE1234K1Z8',
          transport_mode: 'Road',
          vehicle_no: 'WB-11-Z-9900',
          destination: 'Patna Depot',
        },
      });
      assert.equal(trnInvRes.status, 201, await trnInvRes.clone().text());
      const trnInv = (await trnInvRes.json()) as { id: string };

      const lookupsRes = await veloraRequest('/lookups');
      assert.equal(lookupsRes.status, 200);
      const lookupsBody = (await lookupsRes.json()) as {
        transporters: Array<{ name: string; address: string; gstin: string }>;
      };
      const savedTrn = lookupsBody.transporters.find((t) => t.name === 'Eastern Jute Carriers Pvt Ltd');
      assert.ok(savedTrn, 'Saved transporter should appear in /velora/lookups');
      assert.equal(savedTrn.address, '14 Strand Road, Kolkata - 700001');
      assert.equal(savedTrn.gstin, '19AABCE1234K1Z8');

      const invListRes = await veloraRequest('/tax-invoices');
      assert.equal(invListRes.status, 200);
      const invListBody = (await invListRes.json()) as {
        rows: Array<{ id: string }>;
        lastDispatch: { transporter_name: string; transporter_address: string; vehicle_no: string } | null;
      };
      assert.ok(invListBody.lastDispatch);
      assert.equal(invListBody.lastDispatch.transporter_name, 'Eastern Jute Carriers Pvt Ltd');
      assert.equal(invListBody.lastDispatch.transporter_address, '14 Strand Road, Kolkata - 700001');

      const delInvRes = await veloraRequest(`/tax-invoices/${trnInv.id}`, 'DELETE');
      assert.equal(delInvRes.status, 200, await delInvRes.clone().text());
      const delInvAgainRes = await veloraRequest(`/tax-invoices/${trnInv.id}`, 'DELETE');
      assert.equal(delInvAgainRes.status, 404);

      const invAfterDel = (await (await veloraRequest('/tax-invoices')).json()) as { rows: Array<{ id: string }> };
      assert.equal(invAfterDel.rows.some((r) => r.id === trnInv.id), false);

      const pcsoCreateRes = await veloraRequest('/pcso-orders', 'POST', {
        jco_indent_number: 'PCSO-DEL-TEST-01',
        order_date: '2026-12-01',
        allocated_bales: 25,
        product_id: 'prod-bt580',
        agency_name: 'FCI Test Depot',
      });
      assert.equal(pcsoCreateRes.status, 201, await pcsoCreateRes.clone().text());
      const pcsoCreated = (await pcsoCreateRes.json()) as { id: string };

      const delPcsoRes = await veloraRequest(`/pcso-orders/${pcsoCreated.id}`, 'DELETE');
      assert.equal(delPcsoRes.status, 200, await delPcsoRes.clone().text());
      const delPcsoAgainRes = await veloraRequest(`/pcso-orders/${pcsoCreated.id}`, 'DELETE');
      assert.equal(delPcsoAgainRes.status, 404);

      const pcsoAfterDel = (await (await veloraRequest('/pcso-orders')).json()) as { rows: Array<{ id: string }> };
      assert.equal(pcsoAfterDel.rows.some((r) => r.id === pcsoCreated.id), false);

      // Channel-based Tax Invoice prefixes & Actual (Packing=0) vs Piece (Packing>0) + P/Sht auto calculation
      const seqRes = await veloraRequest('/tax-invoices');
      const seqBody = (await seqRes.json()) as {
        nextLocalNo: string;
        nextGovernmentNo: string;
        nextExportNo: string;
      };
      assert.ok(seqBody.nextLocalNo.startsWith('GH/26-27/'));
      assert.ok(seqBody.nextGovernmentNo.startsWith('JC/26-27/'));
      assert.ok(seqBody.nextExportNo.startsWith('EXP/26-27/'));

      const actualInvRes = await veloraRequest('/tax-invoices', 'POST', {
        sale_channel: 'Government',
        customer_id: 'cust-fci',
        product_id: 'prod-bt580',
        packing_qty: 0,
        no_of_unit: 15,
        quantity_myp: 12,
        net_weight_mt: 12,
        p_sht_mt: 0.25,
        rate_value: 100000,
      });
      assert.equal(actualInvRes.status, 201, await actualInvRes.clone().text());
      const actualInv = (await actualInvRes.json()) as {
        document_number: string;
        material_value: number;
        p_sht_value: number;
      };
      assert.ok(actualInv.document_number.startsWith('JC/26-27/'));
      assert.equal(actualInv.material_value, 1200000);
      assert.equal(actualInv.p_sht_value, 25000);

      const pieceInvRes = await veloraRequest('/tax-invoices', 'POST', {
        sale_channel: 'Export',
        customer_id: 'cust-fci',
        product_id: 'prod-bt580',
        packing_qty: 500,
        no_of_unit: 10,
        net_weight_mt: 2.9,
        p_sht_mt: 0.2,
        rate_value: 45,
      });
      assert.equal(pieceInvRes.status, 201, await pieceInvRes.clone().text());
      const pieceInv = (await pieceInvRes.json()) as {
        document_number: string;
        material_value: number;
        p_sht_value: number;
      };
      assert.ok(pieceInv.document_number.startsWith('EXP/26-27/'));
      assert.equal(pieceInv.material_value, 225000);
      assert.equal(pieceInv.p_sht_value, 9);

      // Bale-wise Rate: Material Value = Number of Units × Rate
      const baleRateInvRes = await veloraRequest('/tax-invoices', 'POST', {
        sale_channel: 'Local',
        customer_id: 'cust-fci',
        product_id: 'prod-bt580',
        rate_basis: 'Bale',
        packing_qty: 500,
        packing_unit: 'Pieces',
        no_of_unit: 20,
        unit_name: 'Bales',
        quantity_unit: 'Pieces',
        net_weight_mt: 5.8,
        rate_value: 34365,
      });
      assert.equal(baleRateInvRes.status, 201, await baleRateInvRes.clone().text());
      const baleRateInv = (await baleRateInvRes.json()) as {
        rate_basis: string;
        material_value: number;
        p_sht_value: number;
      };
      assert.equal(baleRateInv.rate_basis, 'Bale');
      assert.equal(baleRateInv.material_value, 687300);
      assert.equal(baleRateInv.p_sht_value, 0);

      // Weight-wise Rate: Material Value = Net Weight × Rate (with Dynamic UOM conversion for Kg / Quintal / Metric Ton)
      const weightMtInvRes = await veloraRequest('/tax-invoices', 'POST', {
        sale_channel: 'Local',
        customer_id: 'cust-fci',
        product_id: 'prod-bt580',
        rate_basis: 'Weight',
        rate_uom: 'Metric Ton',
        packing_qty: 500,
        packing_unit: 'Pieces',
        no_of_unit: 20,
        unit_name: 'Bales',
        quantity_unit: 'Pieces',
        net_weight_mt: 5.8,
        p_sht_mt: 0.1,
        rate_value: 118500,
      });
      assert.equal(weightMtInvRes.status, 201, await weightMtInvRes.clone().text());
      const weightMtInv = (await weightMtInvRes.json()) as {
        rate_basis: string;
        rate_uom: string;
        material_value: number;
        p_sht_value: number;
      };
      assert.equal(weightMtInv.rate_basis, 'Weight');
      assert.equal(weightMtInv.rate_uom, 'Metric Ton');
      assert.equal(weightMtInv.material_value, 687300);
      assert.equal(weightMtInv.p_sht_value, 11850);

      // Weight-wise Rate when UOM changes to Kg -> converts Net Weight from MT to Kg
      const weightKgInvRes = await veloraRequest('/tax-invoices', 'POST', {
        sale_channel: 'Local',
        customer_id: 'cust-fci',
        product_id: 'prod-bt580',
        rate_basis: 'Weight',
        rate_uom: 'Kg',
        packing_qty: 500,
        packing_unit: 'Pieces',
        no_of_unit: 20,
        unit_name: 'Bales',
        quantity_unit: 'Pieces',
        net_weight_mt: 5.8,
        p_sht_mt: 0.1,
        rate_value: 118.5,
      });
      assert.equal(weightKgInvRes.status, 201, await weightKgInvRes.clone().text());
      const weightKgInv = (await weightKgInvRes.json()) as {
        rate_basis: string;
        rate_uom: string;
        material_value: number;
        p_sht_value: number;
      };
      assert.equal(weightKgInv.rate_basis, 'Weight');
      assert.equal(weightKgInv.rate_uom, 'Kg');
      assert.equal(weightKgInv.material_value, 687300);
      assert.equal(weightKgInv.p_sht_value, 11850);

      // Proforma Bale-wise & Weight-wise UOM calculation
      const baleProfRes = await veloraRequest('/proformas', 'POST', {
        party_name: 'Bale Rate Buyer',
        rate_basis: 'Bale',
        quantity: 25,
        qty_uom: 'Bales',
        net_weight_mt: 7.25,
        rate: 34000,
        rate_per_uom: 'Bales',
      });
      assert.equal(baleProfRes.status, 201, await baleProfRes.clone().text());
      const baleProf = (await baleProfRes.json()) as { rate_basis: string; total_material_value: number };
      assert.equal(baleProf.rate_basis, 'Bale');
      assert.equal(baleProf.total_material_value, 850000);
    });

    await test('Unit Master & UOM Master seed core units, prevent duplicates/referenced deletes, and preserve historical inactive units', async () => {
      const unitListRes = await fetch(`${baseUrl}/entities/unit_master`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(unitListRes.status, 200);
      const unitList = (await unitListRes.json()) as { rows: Array<{ id: string; code: string; name: string; unit_type: string; status: string }> };
      for (const reqUnit of ['Pieces', 'Yards', 'Kg', 'Meter', 'Piece', 'Bales', 'Truss', 'Rolls']) {
        assert.ok(unitList.rows.some((u) => u.name === reqUnit && u.status === 'Active'), `Missing seeded active unit ${reqUnit}`);
      }

      // Case-insensitive duplicate check returns 409
      const dupRes = await fetch(`${baseUrl}/entities/unit_master`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: 'pcs',
          name: 'Custom Duplicate',
          unit_type: 'Measurement',
          category: 'Count',
          sort_order: 20,
          status: 'Active',
        }),
      });
      assert.equal(dupRes.status, 409);

      // Create new Measurement unit, use it in Tax Invoice, then deactivate it
      const newUnitRes = await fetch(`${baseUrl}/entities/unit_master`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: 'LMTR',
          name: 'Linear Meter',
          unit_type: 'Measurement',
          category: 'Length',
          sort_order: 15,
          status: 'Active',
        }),
      });
      assert.equal(newUnitRes.status, 201);
      const newUnit = (await newUnitRes.json()) as { id: string; name: string };

      const invUsingNewUnitRes = await veloraRequest('/tax-invoices', 'POST', {
        document_number: 'GH/26-27/9902',
        customer_id: 'cust-fci',
        product_id: 'prod-bt580',
        packing_qty: 200,
        packing_unit: 'Linear Meter',
        no_of_unit: 10,
        unit_name: 'Bales',
        quantity_unit: 'Linear Meter',
      });
      assert.equal(invUsingNewUnitRes.status, 201, await invUsingNewUnitRes.clone().text());
      const invUsingNewUnit = (await invUsingNewUnitRes.json()) as { id: string };

      // Deactivate Linear Meter
      const deactivateRes = await fetch(`${baseUrl}/entities/unit_master/${newUnit.id}`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: 'LMTR',
          name: 'Linear Meter',
          unit_type: 'Measurement',
          category: 'Length',
          sort_order: 15,
          status: 'Inactive',
        }),
      });
      assert.equal(deactivateRes.status, 200);

      // New transactions cannot select inactive unit
      const blockedNewInv = await veloraRequest('/tax-invoices', 'POST', {
        document_number: 'GH/26-27/9903',
        customer_id: 'cust-fci',
        product_id: 'prod-bt580',
        packing_qty: 200,
        packing_unit: 'Linear Meter',
        no_of_unit: 10,
        unit_name: 'Bales',
        quantity_unit: 'Linear Meter',
      });
      assert.equal(blockedNewInv.status, 400);

      // Historical invoice keeps displaying and can still be saved with its unchanged historical unit
      const histEditRes = await veloraRequest(`/tax-invoices/${invUsingNewUnit.id}`, 'PUT', {
        customer_id: 'cust-fci',
        product_id: 'prod-bt580',
        packing_qty: 200,
        packing_unit: 'Linear Meter',
        no_of_unit: 12,
        unit_name: 'Bales',
        quantity_unit: 'Linear Meter',
      });
      assert.equal(histEditRes.status, 200, await histEditRes.clone().text());

      // Referenced unit cannot be hard-deleted (returns 409)
      const delRefRes = await fetch(`${baseUrl}/entities/unit_master/${newUnit.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(delRefRes.status, 409);
    });

    await test('GST registers require portal-issued reference formats and store them on tax invoices', async () => {
      const list = await (await veloraRequest('/irn')).json() as { rows: Array<{ id: string; invoice_no: string }> };
      const invoice = list.rows[0];
      assert.ok(invoice);
      const invalidIrn = await veloraRequest('/irn/process', 'POST', { mode: 'invoice', ids: [invoice.id] });
      assert.equal(invalidIrn.status, 400);
      const irn = 'a'.repeat(64);
      const validIrn = await veloraRequest('/irn/process', 'POST', { mode: 'invoice', id: invoice.id, irn_no: irn });
      assert.equal(validIrn.status, 200);
      const invalidBill = await veloraRequest('/waybills', 'POST', { taxinvoice_no: invoice.invoice_no, waybill_no: '123' });
      assert.equal(invalidBill.status, 400);
      const validBill = await veloraRequest('/waybills', 'POST', { taxinvoice_no: invoice.invoice_no, waybill_no: '123456789012' });
      assert.equal(validBill.status, 200);
      const stored = getDb().prepare('SELECT irn_no, irn_status, waybill_no, eway_bill_status FROM sales_invoices WHERE id = ?').get(invoice.id);
      assert.deepEqual({ ...stored }, { irn_no: irn, irn_status: 'Recorded', waybill_no: '123456789012', eway_bill_status: 'Recorded' });
    });

    await test('Protected Application Configuration GET/PUT updates Bally Jute profile cleanly', async () => {
      const getRes = await fetch(`${baseUrl}/admin/app-config`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(getRes.status, 200);
      const cfg = (await getRes.json()) as Record<string, string | number>;
      assert.equal(cfg.company_name, 'Bally Jute Company Limited');

      const putRes = await fetch(`${baseUrl}/admin/app-config`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...cfg, phone: '+91-33-2654-1299' }),
      });
      assert.equal(putRes.status, 200);
    });

    await test('Bale creation auto-computes net_weight_kg, avg_bag_weight_g, and barcode/QR payload', async () => {
      const createRes = await fetch(`${baseUrl}/entities/bales`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          product_id: 'prod-bt580',
          godown_id: 'gdn-fg01',
          lot_number: 'LOT-TEST-99',
          press_date: '2026-04-15',
          bags_per_bale: 500,
          gross_weight_kg: 294.5,
          tare_weight_kg: 4.5,
          stock_status: 'Available Stock',
        }),
      });
      assert.equal(createRes.status, 201);
      const created = (await createRes.json()) as { id: string; document_number: string };
      assert.ok(created.document_number.startsWith('BL/26-27/'));

      const db = getDb();
      const row = db.prepare(`SELECT net_weight_kg, avg_bag_weight_g, barcode_qr FROM bales WHERE id = ?`).get(created.id) as {
        net_weight_kg: number;
        avg_bag_weight_g: number;
        barcode_qr: string;
      };
      assert.equal(row.net_weight_kg, 290);
      assert.equal(row.avg_bag_weight_g, 580);
      assert.ok(row.barcode_qr.includes('BJL|'));
    });

    await test('2026 JUTE-SMART PDLSC blocks dispatch until PDLSC is Approved, then permits dispatch', async () => {
      const blockedRes = await fetch(`${baseUrl}/entities/dispatches`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          dispatch_date: '2026-04-18',
          government_order_id: 'gov-3',
          customer_id: 'cust-fci',
          product_id: 'prod-bt580',
          vehicle_number: 'WB-11-G-4411',
          lr_number: 'LR-TEST-991',
          bales_loaded: 50,
          planned_qty_mt: 14.5,
          dispatched_qty_mt: 14.5,
        }),
      });
      assert.equal(blockedRes.status, 400);
      const blockedJson = (await blockedRes.json()) as { error: string };
      assert.ok(blockedJson.error.toLowerCase().includes('pdlsc'));

      const approveRes = await fetch(`${baseUrl}/entities/pdlsc_certificates`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          government_order_id: 'gov-3',
          inspection_agency: 'SGS India / DQA Empanelled',
          supervisor_name: 'A. K. Sen (DQA)',
          icall_number: 'ICALL/26-27/0471',
          inote_number: 'INOTE/26-27/0471',
          accepted_lot_ref: 'LOT-BJL-11G',
          supervised_bales: 50,
          bags_per_bale: 500,
          vehicle_number: 'WB-11-G-4411',
          seal_numbers: 'SEAL-DQA-99101',
          loading_date: '2026-04-18',
          status: 'Approved',
        }),
      });
      assert.equal(approveRes.status, 201);

      const okRes = await fetch(`${baseUrl}/entities/dispatches`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          dispatch_date: '2026-04-18',
          government_order_id: 'gov-3',
          customer_id: 'cust-fci',
          product_id: 'prod-bt580',
          vehicle_number: 'WB-11-G-4411',
          lr_number: 'LR-TEST-991',
          bales_loaded: 50,
          planned_qty_mt: 14.5,
          dispatched_qty_mt: 14.5,
        }),
      });
      assert.equal(okRes.status, 201);
    });

    await test('Safe DB Table Viewer inserts and deletes rows via allowlisted tables and parameterized SQL', async () => {
      // Unknown table must be rejected
      const badTable = await fetch(`${baseUrl}/admin/database/tables/nonexistent_table;DROP/rows`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ values: { key: 'x' } }),
      });
      assert.equal(badTable.status, 404);

      // Unknown column must be rejected
      const badCol = await fetch(`${baseUrl}/admin/database/tables/application_settings/rows`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ values: { key: 'test_k', evil_col: 'x' } }),
      });
      assert.equal(badCol.status, 400);

      // Direct write to sensitive column must be rejected
      const badSensitive = await fetch(`${baseUrl}/admin/database/tables/users/rows`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ values: { password_hash: 'plaintext' } }),
      });
      assert.equal(badSensitive.status, 400);

      // Valid insert on unit_master (auto-generates UUID id when blank)
      const insertRes = await fetch(`${baseUrl}/admin/database/tables/unit_master/rows`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          values: {
            code: 'TEST-UNIT-99',
            name: 'Test Bale Pack',
            unit_type: 'Physical Packing',
            category: 'Packaging',
            sort_order: 99,
            status: 'Active',
          },
        }),
      });
      assert.equal(insertRes.status, 201, await insertRes.clone().text());
      const inserted = (await insertRes.json()) as {
        ok: boolean;
        row: Record<string, unknown>;
        rowKey: Record<string, unknown>;
      };
      assert.equal(inserted.ok, true);
      assert.ok(typeof inserted.rowKey.id === 'string' && inserted.rowKey.id.length > 0);

      // Preview returns primaryKeys and rowKeys
      const previewRes = await fetch(`${baseUrl}/admin/database/tables/unit_master/preview?page=1&limit=50`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(previewRes.status, 200);
      const preview = (await previewRes.json()) as {
        primaryKeys: string[];
        rows: Array<Record<string, unknown>>;
        rowKeys: Array<Record<string, unknown>>;
      };
      assert.deepEqual(preview.primaryKeys, ['id']);
      assert.ok(preview.rowKeys.some((k) => k.id === inserted.rowKey.id));

      // Self-account delete guard on users table
      const meRes = await fetch(`${baseUrl}/auth/me`, { headers: { Authorization: `Bearer ${token}` } });
      const meJson = (await meRes.json()) as { user: { id: string } };
      const selfDelRes = await fetch(
        `${baseUrl}/admin/database/tables/users/rows?key=${encodeURIComponent(JSON.stringify({ id: meJson.user.id }))}`,
        { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } }
      );
      assert.equal(selfDelRes.status, 400);

      // Valid delete of inserted row
      const delRes = await fetch(
        `${baseUrl}/admin/database/tables/unit_master/rows?key=${encodeURIComponent(JSON.stringify(inserted.rowKey))}`,
        { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } }
      );
      assert.equal(delRes.status, 200);

      // Deleting again returns 404
      const delAgainRes = await fetch(
        `${baseUrl}/admin/database/tables/unit_master/rows?key=${encodeURIComponent(JSON.stringify(inserted.rowKey))}`,
        { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } }
      );
      assert.equal(delAgainRes.status, 404);
    });

    await test('Velora Copilot enforces auth, missing GEMINI_API_KEY notice, RBAC restrictions, ambiguity, private PDFs, and idempotent 2-phase invoice creation', async () => {
      const parseSse = async (resp: Response) => {
        const raw = await resp.text();
        const events: Array<{ event: string; data: Record<string, unknown> }> = [];
        for (const frame of raw.split('\n\n')) {
          if (!frame.trim()) continue;
          let event = 'message';
          let dataLine = '';
          for (const line of frame.split('\n')) {
            if (line.startsWith('event:')) event = line.slice(6).trim();
            else if (line.startsWith('data:')) dataLine += line.slice(5).trim();
          }
          if (dataLine) events.push({ event, data: JSON.parse(dataLine) as Record<string, unknown> });
        }
        const done = events.find((e) => e.event === 'done')?.data;
        return { events, done };
      };

      // 1. Unauthenticated access must fail
      const unauthStatus = await fetch(`${baseUrl}/copilot/status`);
      assert.equal(unauthStatus.status, 401);

      // 2. Missing GEMINI_API_KEY still returns structured status notice cleanly
      const statusRes = await fetch(`${baseUrl}/copilot/status`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(statusRes.status, 200);
      const statusJson = (await statusRes.json()) as { configured: boolean; notice: string | null };
      assert.equal(statusJson.configured, false);
      assert.ok(statusJson.notice && statusJson.notice.includes('GEMINI_API_KEY'));

      // 3. Authorized lookups: approvals, bale lot trace, weighbridge today, sales comparison, MIS report PDF
      const apprStream = await fetch(`${baseUrl}/copilot/chat/stream`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: 'What approvals are waiting for me?', activeRoute: '/workflow/approvals' }),
      });
      assert.equal(apprStream.status, 200);
      const apprParsed = await parseSse(apprStream);
      assert.ok(apprParsed.done, 'SSE stream must finish with done event');

      const baleRow = getDb().prepare(`SELECT document_number FROM bales LIMIT 1`).get() as { document_number: string };
      const baleStream = await fetch(`${baseUrl}/copilot/chat/stream`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: `Find bale lot ${baleRow.document_number} and show its movement history.` }),
      });
      const baleParsed = await parseSse(baleStream);
      assert.ok(String(baleParsed.done?.text || '').includes(baleRow.document_number));

      const cmpStream = await fetch(`${baseUrl}/copilot/chat/stream`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: "Why did this month's sales drop compared with last month?" }),
      });
      const cmpParsed = await parseSse(cmpStream);
      assert.ok(String(cmpParsed.done?.text || '').includes('Sales for'));

      // 4. Customer ambiguity & Flow A existing invoice PDF download
      const db = getDb();
      db.prepare(
        `INSERT INTO customers (id, company_id, code, name, segment, state, gst_state_code, gstin, credit_limit_inr, status)
         VALUES ('cust-abc-1', 'comp-bjcl', 'C-ABC1', 'ABC Jute Mills Ltd', 'Domestic Trader', 'West Bengal', '19', '19AAAAA1111A1Z5', 1000000, 'Active'),
                ('cust-abc-2', 'comp-bjcl', 'C-ABC2', 'ABC Jute Export Co', 'Export Institutional', 'Maharashtra', '27', '27BBBBB2222B1Z2', 1000000, 'Active')`
      ).run();

      const ambigStream = await fetch(`${baseUrl}/copilot/chat/stream`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: 'Find the latest invoice for ABC Jute and download it as a PDF.' }),
      });
      const ambigParsed = await parseSse(ambigStream);
      const ambigCards = (ambigParsed.done?.cards || []) as Array<{ type: string; choices?: Array<{ id: string }> }>;
      assert.ok(ambigCards.some((c) => c.type === 'choices' && (c.choices?.length || 0) >= 2), 'Ambiguous customer must return choices card');

      const anyInv = db.prepare(`SELECT id, document_number FROM sales_invoices WHERE COALESCE(is_deleted,0)=0 LIMIT 1`).get() as {
        id: string;
        document_number: string;
      };
      const pdfReq = await fetch(`${baseUrl}/copilot/chat/stream`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: `Download PDF for invoice ${anyInv.document_number}` }),
      });
      const pdfParsed = await parseSse(pdfReq);
      const genFiles = (pdfParsed.done?.files || []) as Array<{ fileId: string; downloadUrl: string; filename: string }>;
      assert.equal(genFiles.length, 1, 'Exact invoice lookup must produce 1 private PDF file');
      const dlRes = await fetch(`http://127.0.0.1:${port}${genFiles[0].downloadUrl}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(dlRes.status, 200);
      assert.equal(dlRes.headers.get('content-type'), 'application/pdf');
      assert.ok(String(dlRes.headers.get('cache-control') || '').includes('private'));
      const pdfBuf = Buffer.from(await dlRes.arrayBuffer());
      assert.equal(pdfBuf.subarray(0, 5).toString('utf8'), '%PDF-', 'Downloaded file must be a real PDF');

      // 5. Restricted user RBAC check + private file download denial + conversation isolation
      const { hash: rHash, salt: rSalt } = hashPassword('Restrict@1234');
      db.prepare(
        `INSERT INTO users (id, employee_code, full_name, username, email, default_company_id, default_mill_id, role_id, password_hash, password_salt, status)
         VALUES ('usr-cop-rest', 'EMP-CR1', 'Restricted User', 'coprest', 'coprest@ballyjute.co.in', 'comp-bjcl', 'mill-bally', 'role-sales-exec', ?, ?, 'Active')`
      ).run(rHash, rSalt);
      db.prepare(
        `INSERT INTO user_permissions (id, user_id, module_code, action, effect, updated_by)
         VALUES ('up-cr-1', 'usr-cop-rest', 'VELORA_TAX_INVOICE', 'view', 'deny', 'test'),
                ('up-cr-2', 'usr-cop-rest', 'FIN_INVOICES', 'view', 'deny', 'test'),
                ('up-cr-3', 'usr-cop-rest', 'VELORA_TAX_INVOICE', 'add', 'deny', 'test'),
                ('up-cr-4', 'usr-cop-rest', 'FIN_INVOICES', 'add', 'deny', 'test'),
                ('up-cr-5', 'usr-cop-rest', 'VELORA_TAX_INVOICE', 'export_pdf', 'deny', 'test'),
                ('up-cr-6', 'usr-cop-rest', 'FIN_INVOICES', 'export_pdf', 'deny', 'test')`
      ).run();
      const restLogin = await fetch(`${baseUrl}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: 'coprest', password: 'Restrict@1234' }),
      });
      const restToken = ((await restLogin.json()) as { token: string }).token;

      const deniedPdfDl = await fetch(`http://127.0.0.1:${port}${genFiles[0].downloadUrl}`, {
        headers: { Authorization: `Bearer ${restToken}` },
      });
      assert.equal(deniedPdfDl.status, 403, 'Unauthorized user must receive 403 on private PDF download');

      const deniedSearch = await fetch(`${baseUrl}/copilot/chat/stream`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${restToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: `Download PDF for invoice ${anyInv.document_number}` }),
      });
      const deniedParsed = await parseSse(deniedSearch);
      assert.equal(((deniedParsed.done?.files || []) as unknown[]).length, 0, 'Restricted user must not receive invoice PDFs');

      const adminConvId = String(pdfParsed.done?.conversationId || '');
      const stealConv = await fetch(`${baseUrl}/copilot/conversations/${adminConvId}`, {
        headers: { Authorization: `Bearer ${restToken}` },
      });
      assert.equal(stealConv.status, 404, 'Another user must not read private conversation history');

      // 6. Flow B: Invoice Creation from Sales Order (Preview -> Cancel vs Confirm + Post-Save PDF Retry + Idempotency + Stale 409)
      db.prepare(
        `INSERT INTO sales_orders (
          id, company_id, mill_id, financial_year_id, document_number, order_type,
          order_date, requested_delivery_date, customer_id, product_id, ordered_qty_mt, delivered_qty_mt,
          open_qty_mt, rate_per_mt, currency, exchange_rate, order_value_inr, credit_check_status, status
        ) VALUES (
          'so-cop-1', 'comp-bjcl', 'mill-bally', 'fy-2627', 'SO/COP/901', 'Direct Order',
          '2026-04-10', '2026-04-20', 'cust-abc-1', 'prod-bt580', 10, 0, 10, 58000, 'INR', 1, 580000, 'Passed', 'Confirmed'
        ),
        (
          'so-cop-2', 'comp-bjcl', 'mill-bally', 'fy-2627', 'SO/COP/902', 'Direct Order',
          '2026-04-11', '2026-04-21', 'cust-abc-1', 'prod-bt580', 5, 0, 5, 58000, 'INR', 1, 290000, 'Passed', 'Confirmed'
        )`
      ).run();

      // Preview 1 -> Cancel -> DB must remain 0 invoices for so-cop-1
      const cancelPreviewStream = await fetch(`${baseUrl}/copilot/chat/stream`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: 'Create an invoice from sales order SO/COP/901 and show me the preview' }),
      });
      const cancelPreviewDone = (await parseSse(cancelPreviewStream)).done as { proposals?: Array<{ proposalId: string }> };
      const cancelPropId = cancelPreviewDone.proposals?.[0]?.proposalId;
      assert.ok(cancelPropId, 'Should create pending proposal');
      assert.equal(
        (db.prepare(`SELECT COUNT(*) AS cnt FROM sales_invoices WHERE sales_order_id = 'so-cop-1'`).get() as { cnt: number }).cnt,
        0,
        'Preview alone must NOT write an invoice'
      );

      const cancelRes = await fetch(`${baseUrl}/copilot/actions/${cancelPropId}/cancel`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'X-Requested-With': 'XMLHttpRequest' },
      });
      assert.equal(cancelRes.status, 200);
      assert.equal(
        (db.prepare(`SELECT COUNT(*) AS cnt FROM sales_invoices WHERE sales_order_id = 'so-cop-1'`).get() as { cnt: number }).cnt,
        0
      );
      const confirmCancelled = await fetch(`${baseUrl}/copilot/actions/${cancelPropId}/confirm`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'X-Requested-With': 'XMLHttpRequest' },
      });
      assert.equal(confirmCancelled.status, 409, 'Cancelled proposal must not confirm');

      // Preview 2 -> Confirm with simulated PDF failure -> 1 invoice saved, then PDF Retry without duplicate, then Idempotent Confirm
      const previewStream2 = await fetch(`${baseUrl}/copilot/chat/stream`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: 'Create an invoice from sales order SO/COP/901' }),
      });
      const propId2 = ((await parseSse(previewStream2)).done as { proposals?: Array<{ proposalId: string }> }).proposals?.[0]?.proposalId;
      assert.ok(propId2);

      const failPdfConfirm = await fetch(`${baseUrl}/copilot/actions/${propId2}/confirm`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'X-Requested-With': 'XMLHttpRequest',
          'x-velora-test-fail-pdf': '1',
        },
      });
      assert.equal(failPdfConfirm.status, 200);
      const failPdfBody = (await failPdfConfirm.json()) as {
        ok: boolean;
        pdfError?: string;
        proposal: { result?: { recordId?: string; retryPdfInvoiceId?: string } };
      };
      assert.ok(failPdfBody.pdfError, 'Should report PDF failure while preserving saved invoice');
      const savedInvoiceId = failPdfBody.proposal.result?.retryPdfInvoiceId;
      assert.ok(savedInvoiceId);
      assert.equal(
        (db.prepare(`SELECT COUNT(*) AS cnt FROM sales_invoices WHERE sales_order_id = 'so-cop-1'`).get() as { cnt: number }).cnt,
        1
      );

      // Retry PDF endpoint -> succeeds without creating a second invoice
      const retryPdfRes = await fetch(`${baseUrl}/copilot/invoices/${savedInvoiceId}/pdf`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
        body: JSON.stringify({ proposalId: propId2 }),
      });
      assert.equal(retryPdfRes.status, 200);
      const retryPdfBody = (await retryPdfRes.json()) as { ok: boolean; file: { downloadUrl: string } };
      assert.ok(retryPdfBody.file.downloadUrl);
      assert.equal(
        (db.prepare(`SELECT COUNT(*) AS cnt FROM sales_invoices WHERE sales_order_id = 'so-cop-1'`).get() as { cnt: number }).cnt,
        1
      );

      // Repeat Confirm -> Idempotent replay (still 1 invoice)
      const replayConfirm = await fetch(`${baseUrl}/copilot/actions/${propId2}/confirm`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'X-Requested-With': 'XMLHttpRequest' },
      });
      assert.equal(replayConfirm.status, 200);
      const replayJson = (await replayConfirm.json()) as { idempotentReplay?: boolean };
      assert.equal(replayJson.idempotentReplay, true);
      assert.equal(
        (db.prepare(`SELECT COUNT(*) AS cnt FROM sales_invoices WHERE sales_order_id = 'so-cop-1'`).get() as { cnt: number }).cnt,
        1
      );

      // Stale proposal check: preview SO/COP/902, mutate SO status in DB, confirm must return 409
      const previewStream3 = await fetch(`${baseUrl}/copilot/chat/stream`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: 'Create an invoice from sales order SO/COP/902' }),
      });
      const propId3 = ((await parseSse(previewStream3)).done as { proposals?: Array<{ proposalId: string }> }).proposals?.[0]?.proposalId;
      assert.ok(propId3);
      db.prepare(`UPDATE sales_orders SET status = 'On Hold' WHERE id = 'so-cop-2'`).run();
      const staleConfirm = await fetch(`${baseUrl}/copilot/actions/${propId3}/confirm`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'X-Requested-With': 'XMLHttpRequest' },
      });
      assert.equal(staleConfirm.status, 409, 'Stale proposal after SO change must reject with 409');
    });
  } finally {
    server.close();
  }

  // 9. Deny-by-Default RBAC + User Explicit Override
  await test('RBAC enforces deny-by-default and honors explicit user allow/deny overrides', () => {
    const db = getDb();
    const { hash, salt } = hashPassword('TestUser@2026!');
    db.prepare(
      `INSERT INTO users (id, employee_code, full_name, username, email, default_company_id, role_id, password_hash, password_salt, status)
       VALUES ('usr-test-1', 'EMP-T01', 'Test Executive', 'testexec', 'testexec@ballyjute.co.in', 'comp-bjcl', 'role-sales-exec', ?, ?, 'Active')`
    ).run(hash, salt);

    const basePerms = resolveUserPermissions('usr-test-1', 'role-sales-exec', 'SALES_EXECUTIVE');
    assert.equal(basePerms.ADMIN_USERS?.view ?? false, false, 'Sales Exec must NOT access Admin Users');
    assert.equal(basePerms.CONTRACTS_SALES?.view ?? false, true, 'Sales Exec should view Sales Contracts');

    db.prepare(
      `INSERT INTO user_permissions (id, user_id, module_code, action, effect, updated_by)
       VALUES ('up-1', 'usr-test-1', 'CONTRACTS_SALES', 'view', 'deny', 'test')`
    ).run();
    const overridden = resolveUserPermissions('usr-test-1', 'role-sales-exec', 'SALES_EXECUTIVE');
    assert.equal(overridden.CONTRACTS_SALES?.view ?? false, false, 'Explicit user deny must override role allow');
  });

  // 10. Redacted Database Preview Protection
  await test('Database row redaction masks password hashes, salts, tokens and MFA secrets', () => {
    const redacted = redactRow({
      username: 'admin',
      password_hash: 'secret_hash',
      password_salt: 'secret_salt',
      token_hash: 'secret_token',
      mfa_secret: 'totp_secret',
    });
    assert.equal(redacted.username, 'admin');
    assert.equal(redacted.password_hash, '[REDACTED]');
    assert.equal(redacted.password_salt, '[REDACTED]');
    assert.equal(redacted.token_hash, '[REDACTED]');
    assert.equal(redacted.mfa_secret, '[REDACTED]');
  });

  // 11. 250-Requirement Traceability Matrix Completeness
  await test('250-Requirement Traceability Matrix maps all 250 requirements sequentially', () => {
    assert.equal(REQUIREMENTS_250.length, 250);
    assert.equal(REQUIREMENTS_250[0].id, 1);
    assert.equal(REQUIREMENTS_250[249].id, 250);
  });

  // 12. Clean-Slate Dummy Data Purge & No Re-Seed When Demo Flag Unset
  await test('purgeDummyData clears all dummy records while keeping Admin, Company, Units, and active Buyer Qualities', () => {
    delete process.env.VELORA_SEED_DEMO_DATA;
    const deleted = purgeDummyData();
    assert.ok(Object.keys(deleted).length > 0);
    seedEnterpriseDatabase();

    const db = getDb();
    assert.equal((db.prepare(`SELECT COUNT(*) AS cnt FROM sales_invoices`).get() as { cnt: number }).cnt, 0);
    assert.equal((db.prepare(`SELECT COUNT(*) AS cnt FROM sales_allocations`).get() as { cnt: number }).cnt, 0);
    assert.equal((db.prepare(`SELECT COUNT(*) AS cnt FROM customers`).get() as { cnt: number }).cnt, 0);
    assert.equal((db.prepare(`SELECT COUNT(*) AS cnt FROM brokers`).get() as { cnt: number }).cnt, 0);
    assert.equal((db.prepare(`SELECT COUNT(*) AS cnt FROM transporters`).get() as { cnt: number }).cnt, 0);
    assert.equal((db.prepare(`SELECT COUNT(*) AS cnt FROM companies`).get() as { cnt: number }).cnt, 1);
    assert.ok((db.prepare(`SELECT COUNT(*) AS cnt FROM users WHERE role_id = 'role-super-admin'`).get() as { cnt: number }).cnt >= 1);
    assert.ok((db.prepare(`SELECT COUNT(*) AS cnt FROM products WHERE status = 'Active'`).get() as { cnt: number }).cnt >= 19);
    assert.ok((db.prepare(`SELECT COUNT(*) AS cnt FROM unit_master`).get() as { cnt: number }).cnt >= 10);
  });

  closeDb();
  fs.rmSync(tmpDir, { recursive: true, force: true });
  console.log(`\nALL ${passed} VELORA VERIFICATION TESTS PASSED.`);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
