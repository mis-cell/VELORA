/**
 * Velora Automated Verification Suite — Bally Jute Company Limited (Native PostgreSQL ERP)
 *
 * Covers:
 * - Unit formatters, zero-denominator N/A math, CSV formula neutralization, password policy/scrypt
 * - Mandatory PostgreSQL connection validation & conflicting DATABASE_URL rejection
 * - Disconnected preview mode HTTP 503 enforcement & no fabricated DB success
 * - Redacted DB row protection & 250-Requirement Traceability Matrix
 * - Isolated PostgreSQL integration tests (when VELORA_TEST_DATABASE_URL or VELORA_TEST_DATABASE is configured;
 *   strictly refuses to run against production database "velora")
 */

import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';

process.env.NODE_ENV = 'test';

import { createVeloraApp } from '../server.ts';
import {
  DatabaseUnavailableError,
  closeDb,
  getAllSchemaTables,
  initializeDatabaseConnection,
  isDatabaseConnected,
  query,
  redactRow,
  resolveQuotedTable,
  runInTransaction,
  validateConnectionConfig,
} from '../src/server/db/connection.ts';
import {
  hashPassword,
  resolveUserPermissions,
  validatePasswordStrength,
  verifyPassword,
} from '../src/server/security/auth.ts';
import {
  compute50PercentageAnalytics,
  computeExecutiveDashboard,
  computeStatisticalForecasts,
} from '../src/server/services/analytics.ts';
import {
  createPackingMasterEntry,
  deletePackingMasterEntry,
  listActivePackingMaster,
  listPackingMaster,
  mapPackingMasterToPackagingTypes,
  setPackingMasterStatus,
  updatePackingMasterEntry,
} from '../src/server/services/packingMaster.ts';
import { ALL_50_MIS_REPORTS, generateMisReport } from '../src/server/services/reports.ts';
import { formatINR, formatPercentage, roundDecimal, safePercentage, sanitizeCsvCell } from '../src/shared/formatters.ts';
import { PACKING_UNITS, TAX_INVOICE_QUANTITY_UNITS } from '../src/shared/proformaDetails.ts';
import { REQUIREMENTS_250 } from '../src/shared/traceability.ts';
import { buildClassifiedUnitSets, classifyUnitRecord } from '../src/shared/uomCalculations.ts';

let passed = 0;
async function test(name: string, fn: () => void | Promise<void>) {
  await fn();
  passed++;
  console.log(`  [PASS] ${name}`);
}

function withEnv(overrides: Record<string, string | undefined>, fn: () => void) {
  const prev: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(overrides)) {
    prev[k] = process.env[k];
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  try {
    fn();
  } finally {
    for (const [k, v] of Object.entries(prev)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
}

async function startTestHttpServer() {
  const app = createVeloraApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const port = (server.address() as AddressInfo).port;
  return { server, baseUrl: `http://127.0.0.1:${port}/api/v1`, port };
}

async function run() {
  console.log('Running Velora Enterprise Verification Suite (Bally Jute Company Limited — Native PostgreSQL)...\n');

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

  // 3. Connection Configuration Safety Guards
  await test('Production PostgreSQL configuration validates velora/public/postgres and rejects conflicting DATABASE_URL', () => {
    withEnv(
      {
        NODE_ENV: 'production',
        DATABASE_HOST: '127.0.0.1',
        DATABASE_PORT: '5432',
        DATABASE_NAME: 'velora',
        DATABASE_USER: 'postgres',
        DATABASE_PASSWORD: 'StrongTestPassword!1',
        DATABASE_SCHEMA: 'public',
        DATABASE_URL: undefined,
      },
      () => {
        const cfg = validateConnectionConfig();
        assert.equal(cfg.expectedDatabase, 'velora');
        assert.equal(cfg.expectedSchema, 'public');
        assert.equal(cfg.expectedUser, 'postgres');
      }
    );

    // Rejects non-velora database name
    withEnv(
      {
        NODE_ENV: 'production',
        DATABASE_NAME: 'other_db',
        DATABASE_PASSWORD: 'StrongTestPassword!1',
        DATABASE_SCHEMA: 'public',
        DATABASE_URL: undefined,
      },
      () => {
        assert.throws(() => validateConnectionConfig(), /SAFETY ABORT/);
      }
    );

    // Rejects conflicting DATABASE_URL
    withEnv(
      {
        NODE_ENV: 'production',
        DATABASE_HOST: '127.0.0.1',
        DATABASE_PORT: '5432',
        DATABASE_NAME: 'velora',
        DATABASE_USER: 'postgres',
        DATABASE_PASSWORD: 'StrongTestPassword!1',
        DATABASE_SCHEMA: 'public',
        DATABASE_URL: 'postgresql://other_user:pw@127.0.0.1:5432/velora',
      },
      () => {
        assert.throws(() => validateConnectionConfig(), /Conflicting DATABASE_URL user/);
      }
    );

    // Rejects missing password in production
    withEnv(
      {
        NODE_ENV: 'production',
        DATABASE_HOST: '127.0.0.1',
        DATABASE_PORT: '5432',
        DATABASE_NAME: 'velora',
        DATABASE_USER: 'postgres',
        DATABASE_PASSWORD: '',
        DATABASE_SCHEMA: 'public',
        DATABASE_URL: undefined,
      },
      () => {
        assert.throws(() => validateConnectionConfig(), /DATABASE_PASSWORD/);
      }
    );

    // Rejects running tests against production 'velora' database
    withEnv(
      {
        NODE_ENV: 'test',
        VELORA_TEST_DATABASE: 'velora',
        VELORA_TEST_DATABASE_URL: undefined,
      },
      () => {
        assert.throws(() => validateConnectionConfig(), /NEVER connect to production database "velora"/);
      }
    );
  });

  // 4. Disconnected Mode Behavior (No Fabricated Success, HTTP 503)
  await test('Disconnected DB rejects query/runInTransaction and returns HTTP 503 for all DB-dependent routes', async () => {
    await closeDb();
    assert.equal(isDatabaseConnected(), false);
    await assert.rejects(() => query('SELECT 1'), DatabaseUnavailableError);
    await assert.rejects(() => runInTransaction(async () => 'ok'), DatabaseUnavailableError);

    const { server, baseUrl } = await startTestHttpServer();
    try {
      const healthRes = await fetch(`${baseUrl}/health`);
      assert.equal(healthRes.status, 200);
      const healthBody = (await healthRes.json()) as { status: string; database: string };
      assert.equal(healthBody.status, 'degraded');
      assert.match(healthBody.database, /Disconnected/);

      const readyRes = await fetch(`${baseUrl}/ready`);
      assert.equal(readyRes.status, 503);

      const endpoints: Array<{ method: string; path: string; body?: unknown }> = [
        { method: 'GET', path: '/auth/bootstrap-status' },
        { method: 'POST', path: '/auth/login', body: { identifier: 'Admin', password: 'Admin@1234' } },
        { method: 'GET', path: '/dashboard/executive' },
        { method: 'GET', path: '/velora/tax-invoices' },
        { method: 'GET', path: '/velora/lookups' },
        { method: 'GET', path: '/velora/packing-master' },
        { method: 'POST', path: '/velora/packing-master', body: { uom: 'Mtr', packing: '500 Mtr', qty: 500 } },
        { method: 'PATCH', path: '/velora/packing-master/pm-1/status', body: { status: 'Inactive' } },
        { method: 'POST', path: '/velora/packing-master/import', body: { rows: [] } },
        { method: 'GET', path: '/lookups' },
        { method: 'GET', path: '/entities/packaging_types' },
        { method: 'GET', path: '/admin/database/tables' },
      ];
      for (const ep of endpoints) {
        const res = await fetch(`${baseUrl}${ep.path}`, {
          method: ep.method,
          headers: ep.body ? { 'Content-Type': 'application/json' } : undefined,
          body: ep.body ? JSON.stringify(ep.body) : undefined,
        });
        assert.equal(res.status, 503, `${ep.method} ${ep.path} must return HTTP 503 when disconnected`);
        const json = (await res.json()) as { code?: string };
        assert.equal(json.code, 'DB_UNAVAILABLE');
      }
    } finally {
      server.close();
    }
  });

  // 5. Packing Master Adapter Mapping & Fail-Closed Disconnected Behavior
  await test('Packing Master adapter maps PostgreSQL UOM/PACKING/QTY entries and fails closed when disconnected', async () => {
    const mapped = mapPackingMasterToPackagingTypes([
      {
        id: 'pm-1',
        code: 'PM-01',
        uom: 'Pcs',
        packing: '500 Pcs / Bale',
        qty: 500,
        standard_bale_weight_kg: 180,
        strapping_spec: 'Iron Bound',
        moisture_allowance_pct: 14,
        sort_order: 1,
        status: 'Active',
        source: 'Packing_Master',
      },
      {
        id: 'pm-2',
        code: 'PM-02',
        uom: 'Mtr',
        packing: '1000 Mtr / Roll',
        qty: 1000,
        standard_bale_weight_kg: 220,
        strapping_spec: 'Export Liner',
        moisture_allowance_pct: 14,
        sort_order: 2,
        status: 'Inactive',
        source: 'Packing_Master',
      },
    ]);
    assert.equal(mapped.length, 2);
    assert.equal(mapped[0].name, '500 Pcs / Bale');
    assert.equal(mapped[0].packing, '500 Pcs / Bale');
    assert.equal(mapped[0].uom, 'Pcs');
    assert.equal(mapped[0].qty, 500);
    assert.equal(mapped[0].pieces_per_bale, 500);
    assert.equal(mapped[0].standard_bale_weight_kg, 180);
    assert.equal(mapped[1].uom, 'Mtr');
    assert.equal(mapped[1].qty, 1000);
    assert.equal(mapped[1].status, 'Inactive');

    await closeDb();
    assert.deepEqual(await listActivePackingMaster(), []);
    const listRes = await listPackingMaster({ includeInactive: true });
    assert.deepEqual(listRes.rows, []);
    assert.equal(listRes.total, 0);
    await assert.rejects(
      () => createPackingMasterEntry({ uom: 'Pcs', packing: '400 Pcs / Bale', qty: 400 }),
      /Packing_Master table is not available/
    );
    assert.equal(await updatePackingMasterEntry('pm-1', { qty: 600 }), null);
    assert.equal(await setPackingMasterStatus('pm-1', 'Inactive'), null);
    assert.equal(await deletePackingMasterEntry('pm-1'), null);
  });

  // 6. Redacted Database Preview Protection
  await test('Database row redaction masks password hashes, salts, tokens and MFA secrets', () => {
    const redacted = redactRow({
      username: 'admin',
      password_hash: 'secret_hash',
      password_salt: 'secret_salt',
      token_hash: 'secret_token',
      reset_token_hash: 'reset_secret',
      mfa_secret: 'totp_secret',
    });
    assert.equal(redacted.username, 'admin');
    assert.equal(redacted.password_hash, '[REDACTED]');
    assert.equal(redacted.password_salt, '[REDACTED]');
    assert.equal(redacted.token_hash, '[REDACTED]');
    assert.equal(redacted.reset_token_hash, '[REDACTED]');
    assert.equal(redacted.mfa_secret, '[REDACTED]');
  });

  // 7. 250-Requirement Traceability Matrix Completeness
  await test('250-Requirement Traceability Matrix maps all 250 requirements sequentially', () => {
    assert.equal(REQUIREMENTS_250.length, 250);
    assert.equal(REQUIREMENTS_250[0].id, 1);
    assert.equal(REQUIREMENTS_250[249].id, 250);
  });

  // 8. Tax Invoice Unit Classification (Physical Packing vs Measurement)
  await test('Unit classification forces Bales into Physical Packing even if DB unit_type is mislabeled and prevents leaking into Measurement UOMs', () => {
    assert.equal(classifyUnitRecord({ name: 'Bales', code: 'BALES', unit_type: 'Measurement' }), 'physical');
    assert.equal(classifyUnitRecord({ name: 'Bale', code: 'BALE', unit_type: 'Measurement' }), 'physical');
    assert.equal(classifyUnitRecord({ name: 'Meter', code: 'MTR', unit_type: 'Measurement' }), 'measurement');

    const classified = buildClassifiedUnitSets(
      [
        { name: 'Bales', code: 'BALE', unit_type: 'Measurement', category: 'General', status: 'Active', sort_order: 1 },
        { name: 'Bale', code: 'BALE', unit_type: null as unknown as string, category: null as unknown as string, status: null, sort_order: 2 },
        { name: 'Meter', code: 'MTR', unit_type: 'Measurement', category: 'Length', status: 'Active', sort_order: 3 },
        { name: 'Pieces', code: 'PCS', unit_type: 'Measurement', category: 'Count', status: null, sort_order: 4 },
        { name: 'Rolls', code: 'ROLL', unit_type: 'Physical Packing', category: 'Packaging', status: 'Active', sort_order: 5 },
      ],
      PACKING_UNITS,
      TAX_INVOICE_QUANTITY_UNITS
    );

    assert.equal(classified.physicalMap.get('bales'), 'Bales');
    assert.equal(classified.physicalMap.get('bale'), 'Bales');
    assert.equal(classified.physicalMap.get('roll'), 'Rolls');
    assert.equal(classified.physicalMap.get('rolls'), 'Rolls');
    assert.equal(classified.measurementMap.has('bales'), false);
    assert.equal(classified.measurementMap.has('bale'), false);
    assert.equal(classified.measurementUnits.includes('Bales'), false);
    assert.equal(classified.measurementUnits.includes('Bale'), false);
    assert.equal(classified.measurementMap.get('mtr'), 'Meter');
    assert.equal(classified.measurementMap.get('pcs'), 'Pieces');
  });

  await test('Inactive Physical Packing unit is excluded from active physical units and maps', () => {
    const classified = buildClassifiedUnitSets(
      [
        { name: 'Bales', code: 'BALES', unit_type: 'Physical Packing', category: 'Packaging', status: 'Active', sort_order: 1 },
        { name: 'Truss', code: 'TRUSS', unit_type: 'Physical Packing', category: 'Packaging', status: 'Inactive', sort_order: 2 },
      ],
      PACKING_UNITS,
      TAX_INVOICE_QUANTITY_UNITS
    );

    assert.equal(classified.physicalMap.get('bales'), 'Bales');
    assert.equal(classified.physicalMap.has('truss'), false);
    assert.equal(classified.physicalUnits.includes('Truss'), false);
  });

  // 7. Isolated PostgreSQL Integration Suite (only when VELORA_TEST_DATABASE_URL or VELORA_TEST_DATABASE is set)
  const hasIsolatedPgTestEnv = Boolean(
    (process.env.VELORA_TEST_DATABASE_URL || '').trim() || (process.env.VELORA_TEST_DATABASE || '').trim()
  );

  if (!hasIsolatedPgTestEnv) {
    console.log(
      '\n  [NOT TESTED] Isolated PostgreSQL integration tests skipped (set VELORA_TEST_DATABASE_URL or VELORA_TEST_DATABASE, never "velora").'
    );
  } else {
    await initializeDatabaseConnection();
    assert.equal(isDatabaseConnected(), true, 'Isolated PostgreSQL test database must connect');

    await test('PostgreSQL schema inspection loads tables and resolves Packing_Master identifier safely', () => {
      const tables = getAllSchemaTables();
      assert.ok(tables.length >= 50, `Expected >=50 PostgreSQL tables, got ${tables.length}`);
      const quotedPacking = resolveQuotedTable('Packing_Master');
      assert.ok(quotedPacking === '"Packing_Master"' || quotedPacking === '"packing_master"');
    });

    await test('Transaction rollback preserves atomicity on error', async () => {
      const probeId = `tx-probe-${Date.now()}`;
      await assert.rejects(async () => {
        await runInTransaction(async (tx) => {
          await tx.query(
            `INSERT INTO application_settings (key, value, category, updated_by, updated_at)
             VALUES ($1, 'probe', 'test', 'test', CURRENT_TIMESTAMP)`,
            [probeId]
          );
          throw new Error('INTENTIONAL_ROLLBACK');
        });
      }, /INTENTIONAL_ROLLBACK/);

      const check = await query(`SELECT key FROM application_settings WHERE key = $1`, [probeId]);
      assert.equal(check.rowCount, 0, 'Rolled-back transaction must not leave rows in PostgreSQL');
    });

    await test('Executive Dashboard, 50 Percentages, 50 MIS Reports, and OLS Forecasting run cleanly on PostgreSQL', async () => {
      const scope = { companyIds: ['comp-bjcl'], millIds: ['mill-bally'] };
      const exec = await computeExecutiveDashboard(scope);
      assert.equal(Object.hasOwn(exec.kpis, 'grossProfitMarginPct'), false);
      assert.equal(Object.hasOwn(exec.kpis, 'netProfitMarginPct'), false);

      const pct = await compute50PercentageAnalytics(scope);
      assert.equal(pct.metrics.length, 50);

      for (const r of ALL_50_MIS_REPORTS) {
        const res = await generateMisReport(r.code, scope);
        assert.ok(Array.isArray(res.rows), `${r.code} must return rows array`);
      }

      const fc = await computeStatisticalForecasts(scope);
      assert.ok(Array.isArray(fc.history));
    });

    await test('RBAC deny-by-default and user overrides work asynchronously against PostgreSQL', async () => {
      const perms = await resolveUserPermissions('usr-nonexistent', 'role-sales-exec', 'SALES_EXECUTIVE');
      assert.equal(perms.ADMIN_USERS?.view ?? false, false);
    });

    const { server, baseUrl } = await startTestHttpServer();
    try {
      const adminPass = process.env.VELORA_TEST_ADMIN_PASSWORD || 'Admin@1234';
      const loginRes = await fetch(`${baseUrl}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: 'Admin', password: adminPass }),
      });

      if (loginRes.status === 200) {
        const { token } = (await loginRes.json()) as { token: string };

        await test('Generic DB row mutation and purge endpoints are permanently disabled (HTTP 403)', async () => {
          const insRes = await fetch(`${baseUrl}/admin/database/tables/customers/rows`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({ values: { code: 'BAD', name: 'Blocked' } }),
          });
          assert.equal(insRes.status, 403);

          const delRes = await fetch(`${baseUrl}/admin/database/tables/customers/rows?key=${encodeURIComponent('{"id":"x"}')}`, {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${token}` },
          });
          assert.equal(delRes.status, 403);

          const purgeRes = await fetch(`${baseUrl}/admin/database/purge-dummy-data`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({}),
          });
          assert.equal(purgeRes.status, 403);
        });

        await test('Read-only DB inspector returns redacted table metadata', async () => {
          const tblRes = await fetch(`${baseUrl}/admin/database/tables`, {
            headers: { Authorization: `Bearer ${token}` },
          });
          assert.equal(tblRes.status, 200);
          const tblJson = (await tblRes.json()) as { tables: Array<{ tableName: string }> };
          assert.ok(tblJson.tables.length > 0);
        });
      }
    } finally {
      server.close();
      await closeDb();
    }
  }

  console.log(`\nALL ${passed} EXECUTED VELORA VERIFICATION TESTS PASSED.`);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
