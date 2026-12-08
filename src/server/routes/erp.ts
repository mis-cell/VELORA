import crypto from 'node:crypto';
import type { SQLInputValue } from 'node:sqlite';
import { Router } from 'express';
import { getDb, runInTransaction } from '../db/connection.ts';
import { ENTITY_CONFIGS } from '../../shared/entities.ts';
import { roundDecimal, safePercentage } from '../../shared/formatters.ts';
import {
  hasPermission,
  requireAuth,
  requirePermission,
  resolveAuthorizedScope,
  writeAuditLog,
  type VeloraRequest,
} from '../security/auth.ts';
import {
  compute50PercentageAnalytics,
  computeExecutiveDashboard,
  computeStatisticalForecasts,
} from '../services/analytics.ts';
import { ALL_50_MIS_REPORTS, generateMisReport } from '../services/reports.ts';

export const erpRouter = Router();
erpRouter.use(requireAuth);

function nextDocumentNumber(prefix: string): string {
  const randomSeq = String(Math.floor(100000 + Math.random() * 899999));
  return `${prefix}/26-27/${randomSeq}`;
}

function getScopeFromRequest(req: VeloraRequest) {
  const reqCompany = req.query.companyId ? String(req.query.companyId) : undefined;
  const reqMill = req.query.millId ? String(req.query.millId) : undefined;
  const scope = resolveAuthorizedScope(req.user!, reqCompany, reqMill);
  return {
    ...scope,
    startDate: req.query.startDate ? String(req.query.startDate) : undefined,
    endDate: req.query.endDate ? String(req.query.endDate) : undefined,
  };
}

/** Lookups dictionary scoped to user's authorised companies & mills */
erpRouter.get('/lookups', (req: VeloraRequest, res) => {
  const db = getDb();
  const cIds = req.user!.allowedCompanyIds;
  const mIds = req.user!.allowedMillIds;
  const cIn = cIds.map(() => '?').join(',') || "''";
  const mIn = mIds.map(() => '?').join(',') || "''";

  res.json({
    companies: db.prepare(`SELECT id, code, name, state FROM companies WHERE id IN (${cIn}) ORDER BY name`).all(...cIds),
    mills: db.prepare(`SELECT id, company_id, code, name FROM mills WHERE id IN (${mIn}) ORDER BY name`).all(...mIds),
    financial_years: db.prepare(`SELECT id, code, label, is_active FROM financial_years ORDER BY start_date DESC`).all(),
    territories: db.prepare(`SELECT id, code, name FROM territories WHERE company_id IN (${cIn}) ORDER BY name`).all(...cIds),
    customers: db.prepare(`SELECT id, company_id, code, name, segment, state, credit_limit_inr, credit_exposure_inr FROM customers WHERE company_id IN (${cIn}) ORDER BY name`).all(...cIds),
    brokers: db.prepare(`SELECT id, company_id, code, name, commission_basis, commission_rate FROM brokers WHERE company_id IN (${cIn}) ORDER BY name`).all(...cIds),
    products: db.prepare(`SELECT id, company_id, code, name, category, hsn_code, gst_rate_pct, standard_rate_inr, secondary_uom, kg_per_secondary_unit FROM products WHERE company_id IN (${cIn}) AND status = 'Active' ORDER BY CASE WHEN code GLOB '[0-9]*' THEN CAST(code AS INTEGER) ELSE 999999 END ASC, name ASC`).all(...cIds),
    product_grades: db.prepare(`SELECT id, code, name, category FROM product_grades ORDER BY name`).all(),
    product_specifications: db.prepare(`SELECT id, code, name, category FROM product_specifications ORDER BY name`).all(),
    unit_master: db.prepare(`SELECT id, code, name, unit_type, category, base_factor_kg, sort_order, status FROM unit_master ORDER BY sort_order ASC, name ASC`).all(),
    units_of_measure: db.prepare(`SELECT id, code, name, unit_type, category, base_factor_kg, sort_order, status FROM units_of_measure ORDER BY sort_order ASC, name ASC`).all(),
    payment_terms: db.prepare(`SELECT id, code, name, credit_days FROM payment_terms ORDER BY name`).all(),
    commercial_terms: db.prepare(`SELECT id, code, name, incoterm FROM commercial_terms ORDER BY name`).all(),
    sales_contracts: db.prepare(`SELECT id, company_id, mill_id, document_number, customer_id, product_id, pending_qty_mt, rate_per_mt, status FROM sales_contracts WHERE company_id IN (${cIn}) ORDER BY contract_date DESC`).all(...cIds),
    sales_orders: db.prepare(`SELECT id, company_id, mill_id, document_number, contract_id, customer_id, product_id, open_qty_mt, status FROM sales_orders WHERE company_id IN (${cIn}) ORDER BY order_date DESC`).all(...cIds),
    inventory_batches: db.prepare(`SELECT id, company_id, mill_id, batch_number AS name, product_id, available_qty_mt FROM inventory_batches WHERE company_id IN (${cIn}) ORDER BY batch_number DESC`).all(...cIds),
    transporters: db.prepare(`SELECT id, code, name FROM transporters WHERE company_id IN (${cIn}) ORDER BY name`).all(...cIds),
    dispatches: db.prepare(`SELECT id, document_number AS name, customer_id, product_id, dispatched_qty_mt, invoiced FROM dispatches WHERE company_id IN (${cIn}) ORDER BY dispatch_date DESC`).all(...cIds),
    sales_invoices: db.prepare(`SELECT id, document_number AS name, customer_id, total_invoice_inr, outstanding_inr FROM sales_invoices WHERE company_id IN (${cIn}) ORDER BY invoice_date DESC`).all(...cIds),
    quotations: db.prepare(`SELECT id, document_number AS name, customer_id, product_id, rate_per_mt FROM quotations WHERE company_id IN (${cIn}) ORDER BY quote_date DESC`).all(...cIds),
    enquiries: db.prepare(`SELECT id, document_number AS name, customer_id, product_id FROM enquiries WHERE company_id IN (${cIn}) ORDER BY enquiry_date DESC`).all(...cIds),
    production_plans: db.prepare(`SELECT id, document_number AS name, mill_id, product_id FROM production_plans WHERE company_id IN (${cIn}) ORDER BY start_date DESC`).all(...cIds),
    godowns: db.prepare(`SELECT id, code, name, godown_type FROM godowns WHERE company_id IN (${cIn}) ORDER BY code`).all(...cIds),
    government_orders: db.prepare(`SELECT id, document_number AS name, jco_indent_number, agency_name, allocated_bales, loading_supervision_required, pdlsc_status FROM government_orders WHERE company_id IN (${cIn}) ORDER BY order_date DESC`).all(...cIds),
    delivery_orders: db.prepare(`SELECT id, document_number AS name, customer_id, product_id, ordered_bales, status FROM delivery_orders WHERE company_id IN (${cIn}) ORDER BY do_date DESC`).all(...cIds),
    bales: db.prepare(`SELECT id, document_number AS name, barcode_qr, lot_number, stock_status FROM bales WHERE company_id IN (${cIn}) ORDER BY press_date DESC LIMIT 200`).all(...cIds),
    currencies: db.prepare(`SELECT * FROM currencies ORDER BY code`).all(),
  });
});

/** Government Sales & 2026 JUTE-SMART PDLSC Workbench Summary */
erpRouter.get('/jute-smart/summary', requirePermission('GOV_JUTE_SMART', 'view'), (req: VeloraRequest, res) => {
  const scope = getScopeFromRequest(req);
  if (scope.forbidden) {
    res.status(403).json({ error: scope.forbidden });
    return;
  }
  const db = getDb();
  const cIn = scope.companyIds.map(() => '?').join(',') || "''";

  const pcsos = db
    .prepare(
      `SELECT g.*, p.name AS product_name, p.code AS product_code, c.document_number AS contract_no
       FROM government_orders g
       JOIN products p ON p.id = g.product_id
       LEFT JOIN sales_contracts c ON c.id = g.contract_id
       WHERE g.company_id IN (${cIn})
       ORDER BY g.order_date DESC`
    )
    .all(...scope.companyIds) as Array<Record<string, unknown>>;

  const pdlscList = db
    .prepare(
      `SELECT pc.*, g.document_number AS pcso_no, g.jco_indent_number, g.agency_name, d.document_number AS dispatch_no
       FROM pdlsc_certificates pc
       JOIN government_orders g ON g.id = pc.government_order_id
       LEFT JOIN dispatches d ON d.id = pc.dispatch_id
       WHERE pc.company_id IN (${cIn})
       ORDER BY pc.loading_date DESC`
    )
    .all(...scope.companyIds) as Array<Record<string, unknown>>;

  const totalAllocatedBales = pcsos.reduce((s, r) => s + Number(r.allocated_bales || 0), 0);
  const totalAllocatedBags = pcsos.reduce((s, r) => s + Number(r.allocated_bags || 0), 0);
  const totalOrderedMt = roundDecimal(pcsos.reduce((s, r) => s + Number(r.ordered_qty_mt || 0), 0), 2);
  const totalDeliveredMt = roundDecimal(pcsos.reduce((s, r) => s + Number(r.delivered_qty_mt || 0), 0), 2);
  const totalPendingMt = roundDecimal(pcsos.reduce((s, r) => s + Number(r.pending_qty_mt || 0), 0), 2);
  const pdlscApprovedBales = pdlscList
    .filter((p) => p.status === 'Approved')
    .reduce((s, r) => s + Number(r.supervised_bales || 0), 0);
  const blockedCount = pcsos.filter(
    (g) => Number(g.loading_supervision_required) === 1 && g.pdlsc_status !== 'Approved' && Number(g.pending_qty_mt) > 0
  ).length;

  res.json({
    kpis: {
      activePcsos: pcsos.length,
      totalAllocatedBales,
      totalAllocatedBags,
      totalOrderedMt,
      totalDeliveredMt,
      totalPendingMt,
      pdlscApprovedBales,
      dispatchBlockedPcsos: blockedCount,
      juteSmartSyncStatus: 'Configuration Required (Office of Jute Commissioner API Not Connected)',
    },
    pcsos,
    pdlscList,
  });
});

/** Section 01: Executive Dashboard */
erpRouter.get('/dashboard/executive', requirePermission('EXEC_DASHBOARD', 'view'), (req: VeloraRequest, res) => {
  const scope = getScopeFromRequest(req);
  if (scope.forbidden) {
    res.status(403).json({ error: scope.forbidden });
    return;
  }
  res.json(computeExecutiveDashboard(scope));
});

/** Section 01: Sales Command Centre */
erpRouter.get('/dashboard/command-centre', requirePermission('EXEC_COMMAND', 'view'), async (req: VeloraRequest, res) => {
  const scope = getScopeFromRequest(req);
  if (scope.forbidden) {
    res.status(403).json({ error: scope.forbidden });
    return;
  }
  const db = getDb();
  const cIn = scope.companyIds.map(() => '?').join(',') || "''";

  const exec = await computeExecutiveDashboard(scope);
  const pipeline = db
    .prepare(
      `SELECT stage, COUNT(*) AS count, ROUND(SUM(expected_qty_mt), 2) AS qty_mt, ROUND(SUM(expected_value_inr), 2) AS value_inr
       FROM opportunities WHERE company_id IN (${cIn}) GROUP BY stage`
    )
    .all(...scope.companyIds);

  const overdueContracts = db
    .prepare(
      `SELECT c.id, c.document_number, cu.name AS customer_name, p.name AS product_name,
              c.pending_qty_mt, c.valid_to, c.status
       FROM sales_contracts c
       JOIN customers cu ON cu.id = c.customer_id
       JOIN products p ON p.id = c.product_id
       WHERE c.pending_qty_mt > 0 AND c.valid_to < date('now') AND c.company_id IN (${cIn})`
    )
    .all(...scope.companyIds);

  const pendingApprovals = db
    .prepare(
      `SELECT * FROM approval_requests WHERE status = 'Pending Approval' AND company_id IN (${cIn}) ORDER BY created_at DESC LIMIT 10`
    )
    .all(...scope.companyIds);

  const recentDispatches = db
    .prepare(
      `SELECT d.id, d.document_number, d.dispatch_date, cu.name AS customer_name, d.vehicle_number,
              d.dispatched_qty_mt, d.pod_status, m.name AS mill_name
       FROM dispatches d JOIN customers cu ON cu.id = d.customer_id JOIN mills m ON m.id = d.mill_id
       WHERE d.company_id IN (${cIn}) ORDER BY d.dispatch_date DESC LIMIT 8`
    )
    .all(...scope.companyIds);

  res.json({
    refreshedAt: exec.refreshedAt,
    kpis: exec.kpis,
    pipeline,
    overdueContracts,
    pendingApprovals,
    recentDispatches,
  });
});

/** Section 16: All 50 Percentage Analysis Formulas */
erpRouter.get('/analytics/percentages', requirePermission('BI_PERCENTAGES', 'view'), (req: VeloraRequest, res) => {
  const scope = getScopeFromRequest(req);
  if (scope.forbidden) {
    res.status(403).json({ error: scope.forbidden });
    return;
  }
  res.json(compute50PercentageAnalytics(scope));
});

/** Section 01 & 15: Statistical Forecasting & Risk Analytics */
erpRouter.get('/analytics/forecasts', requirePermission('EXEC_FORECAST', 'view'), (req: VeloraRequest, res) => {
  const scope = getScopeFromRequest(req);
  if (scope.forbidden) {
    res.status(403).json({ error: scope.forbidden });
    return;
  }
  res.json(computeStatisticalForecasts(scope));
});

/** Section 17 & 18: 50 MIS Reports Catalog & Generator */
erpRouter.get('/reports/catalog', requirePermission('BI_MIS_REPORTS', 'view'), (req: VeloraRequest, res) => {
  const db = getDb();
  const saved = db
    .prepare(`SELECT * FROM saved_reports WHERE user_id = ? ORDER BY created_at DESC`)
    .all(req.user!.id);
  res.json({ reports: ALL_50_MIS_REPORTS, saved });
});

erpRouter.get('/reports/run/:code', requirePermission('BI_MIS_REPORTS', 'view'), (req: VeloraRequest, res) => {
  const scope = getScopeFromRequest(req);
  if (scope.forbidden) {
    res.status(403).json({ error: scope.forbidden });
    return;
  }
  const result = generateMisReport(req.params.code, scope);
  writeAuditLog({
    userId: req.user!.id,
    username: req.user!.username,
    action: 'RUN_MIS_REPORT',
    moduleCode: 'BI_MIS_REPORTS',
    documentNumber: req.params.code,
    ipAddress: req.ip,
    requestId: req.requestId,
  });
  res.json(result);
});

erpRouter.post('/reports/saved', requirePermission('BI_MIS_REPORTS', 'view'), (req: VeloraRequest, res) => {
  const db = getDb();
  const id = crypto.randomUUID();
  const reportCode = String(req.body?.report_code || 'R171');
  const name = String(req.body?.name || '').trim();
  if (!name) {
    res.status(400).json({ error: 'Configuration name is required.' });
    return;
  }
  db.prepare(
    `INSERT INTO saved_reports (id, user_id, report_code, name, filters_json, columns_json, schedule_cron, recipients)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    req.user!.id,
    reportCode,
    name,
    JSON.stringify(req.body?.filters || {}),
    req.body?.columns ? JSON.stringify(req.body.columns) : null,
    req.body?.schedule_cron || null,
    req.body?.recipients || null
  );
  res.status(201).json({ id, ok: true });
});

/** Section 04: Dynamic Pricing Engine (#32) */
erpRouter.post('/pricing/calculate', requirePermission('PRICING_ENGINE', 'view'), (req: VeloraRequest, res) => {
  const db = getDb();
  const productId = String(req.body?.product_id || '');
  const qtyMt = Math.max(0.1, Number(req.body?.quantity_mt) || 100);
  const freightPerMt = Math.max(0, Number(req.body?.freight_per_mt) || 0);
  const exportPremium = Math.max(0, Number(req.body?.quality_premium_inr) || 0);
  const channel = String(req.body?.channel || 'Domestic');

  const product = db.prepare(`SELECT * FROM products WHERE id = ?`).get(productId) as Record<string, unknown> | undefined;
  if (!product) {
    res.status(404).json({ error: 'Select a valid jute product.' });
    return;
  }

  const latestMarket = db
    .prepare(`SELECT rate_per_mt_inr, rate_date, market_name FROM market_rates WHERE product_id = ? ORDER BY rate_date DESC LIMIT 1`)
    .get(productId) as { rate_per_mt_inr: number; rate_date: string; market_name: string } | undefined;

  const baseRate = latestMarket?.rate_per_mt_inr ?? Number(product.standard_rate_inr);
  const discRule = db
    .prepare(`SELECT name, discount_pct FROM discount_rules WHERE status = 'Active' AND min_qty_mt <= ? ORDER BY discount_pct DESC LIMIT 1`)
    .get(qtyMt) as { name: string; discount_pct: number } | undefined;

  const discountPct = discRule?.discount_pct ?? 0;
  const preDiscountRate = baseRate + exportPremium;
  const discountPerMt = roundDecimal((preDiscountRate * discountPct) / 100, 2);
  const netRateExMill = roundDecimal(preDiscountRate - discountPerMt, 2);
  const landedRatePerMt = roundDecimal(netRateExMill + freightPerMt, 2);
  const gstPct = channel === 'Export' ? 0 : Number(product.gst_rate_pct || 5);
  const taxableTotal = roundDecimal(netRateExMill * qtyMt, 2);
  const freightTotal = roundDecimal(freightPerMt * qtyMt, 2);
  const gstAmount = roundDecimal(((taxableTotal + freightTotal) * gstPct) / 100, 2);
  const grandTotalInr = roundDecimal(taxableTotal + freightTotal + gstAmount, 2);

  res.json({
    product: { id: product.id, code: product.code, name: product.name, category: product.category },
    marketReference: latestMarket || null,
    appliedDiscountRule: discRule || null,
    breakdown: {
      baseRatePerMt: baseRate,
      qualityPremiumPerMt: exportPremium,
      discountPct,
      discountPerMt,
      netRateExMillPerMt: netRateExMill,
      freightPerMt,
      landedRatePerMt,
      gstPct,
      taxableTotalInr: taxableTotal,
      freightTotalInr: freightTotal,
      gstAmountInr: gstAmount,
      grandTotalInr,
      estimatedBales: Math.ceil((qtyMt * 1000) / Math.max(1, Number(product.kg_per_secondary_unit || 500))),
      secondaryUom: product.secondary_uom || 'BALE',
    },
  });
});

/** Section 08: Dedicated Jute Product Category Workbench (#59–#63) */
erpRouter.get('/jute/workbench', requirePermission('JUTE_PRODUCTS', 'view'), (req: VeloraRequest, res) => {
  const scope = getScopeFromRequest(req);
  if (scope.forbidden) {
    res.status(403).json({ error: scope.forbidden });
    return;
  }
  const db = getDb();
  const cIn = scope.companyIds.map(() => '?').join(',') || "''";

  const categories = ['Jute Yarn', 'Hessian', 'Sacking', 'Raw Jute', 'Jute Waste & By-Product'];
  const summary = categories.map((cat) => {
    const products = db
      .prepare(
        `SELECT p.*, g.name AS grade_name, s.gsm, s.yarn_count, s.ply, s.width_inch, s.length_inch, s.standard_weight_g
         FROM products p
         LEFT JOIN product_grades g ON g.id = p.grade_id
         LEFT JOIN product_specifications s ON s.id = p.spec_id
         WHERE p.category = ? AND p.status = 'Active' AND p.company_id IN (${cIn})`
      )
      .all(cat, ...scope.companyIds);

    const sales = db
      .prepare(
        `SELECT COALESCE(SUM(i.billed_qty_mt), 0) AS qty_mt, COALESCE(SUM(i.total_invoice_inr), 0) AS value_inr
         FROM sales_invoices i JOIN products p ON p.id = i.product_id
         WHERE p.category = ? AND i.status != 'Cancelled' AND i.company_id IN (${cIn})`
      )
      .get(cat, ...scope.companyIds) as { qty_mt: number; value_inr: number };

    const stock = db
      .prepare(
        `SELECT COALESCE(SUM(ib.available_qty_mt), 0) AS avail_mt, COALESCE(SUM(ib.reserved_qty_mt), 0) AS res_mt, COALESCE(SUM(ib.bales_count), 0) AS bales
         FROM inventory_batches ib JOIN products p ON p.id = ib.product_id
         WHERE p.category = ? AND ib.company_id IN (${cIn})`
      )
      .get(cat, ...scope.companyIds) as { avail_mt: number; res_mt: number; bales: number };

    const openContracts = db
      .prepare(
        `SELECT COALESCE(SUM(c.pending_qty_mt), 0) AS pending_mt
         FROM sales_contracts c JOIN products p ON p.id = c.product_id
         WHERE p.category = ? AND c.status NOT IN ('Cancelled','Closed','Completed') AND c.company_id IN (${cIn})`
      )
      .get(cat, ...scope.companyIds) as { pending_mt: number };

    return {
      category: cat,
      skuCount: products.length,
      billedQtyMt: roundDecimal(sales.qty_mt),
      billedValueInr: roundDecimal(sales.value_inr),
      availableStockMt: roundDecimal(stock.avail_mt),
      reservedStockMt: roundDecimal(stock.res_mt),
      balesInStock: stock.bales,
      pendingContractMt: roundDecimal(openContracts.pending_mt),
      products,
    };
  });

  res.json({ categories: summary });
});

/** Section 10: Weighbridge Desk (#80, #58, #85) */
erpRouter.get('/weighbridge', requirePermission('LOG_WEIGHBRIDGE', 'view'), (req: VeloraRequest, res) => {
  const scope = getScopeFromRequest(req);
  if (scope.forbidden) {
    res.status(403).json({ error: scope.forbidden });
    return;
  }
  const db = getDb();
  const cIn = scope.companyIds.map(() => '?').join(',') || "''";
  const records = db
    .prepare(
      `SELECT w.*, m.name AS mill_name, d.document_number AS dispatch_no, cu.name AS customer_name
       FROM weighbridge_records w
       JOIN mills m ON m.id = w.mill_id
       LEFT JOIN dispatches d ON d.id = w.dispatch_id
       LEFT JOIN customers cu ON cu.id = d.customer_id
       WHERE w.company_id IN (${cIn})
       ORDER BY w.weighment_time DESC`
    )
    .all(...scope.companyIds);
  res.json({
    hardwareStatus: 'Manual Entry Mode — Hardware Serial/TCP Weighbridge Adapter Not Configured',
    records,
  });
});

erpRouter.post('/weighbridge', requirePermission('LOG_WEIGHBRIDGE', 'add'), (req: VeloraRequest, res) => {
  const b = req.body || {};
  const gross = Number(b.gross_weight_kg);
  const tare = Number(b.tare_weight_kg);
  const std = Number(b.standard_weight_kg);
  const tol = Number(b.tolerance_pct) || 1.5;

  if (!Number.isFinite(gross) || !Number.isFinite(tare) || gross <= 0 || tare < 0) {
    res.status(400).json({ error: 'Valid non-negative Gross and Tare weights are required.' });
    return;
  }
  const net = roundDecimal(gross - tare, 2);
  if (net <= 0) {
    res.status(400).json({ error: 'Invalid weighment: Net Weight (Gross − Tare) must be positive.' });
    return;
  }
  const varianceKg = roundDecimal(net - std, 2);
  const variancePct = safePercentage(varianceKg, std, 3) ?? 0;
  const withinTol = Math.abs(variancePct) <= tol ? 1 : 0;

  const companyId = String(b.company_id || req.user!.default_company_id || req.user!.allowedCompanyIds[0]);
  const millId = String(b.mill_id || req.user!.default_mill_id || req.user!.allowedMillIds[0]);
  if (!req.user!.allowedCompanyIds.includes(companyId)) {
    res.status(403).json({ error: 'Unauthorised company scope.' });
    return;
  }

  const db = getDb();
  const id = crypto.randomUUID();
  const docNo = nextDocumentNumber('WB');

  db.prepare(
    `INSERT INTO weighbridge_records (
      id, company_id, mill_id, document_number, dispatch_id, vehicle_number, weighbridge_ref,
      capture_mode, gross_weight_kg, tare_weight_kg, net_weight_kg, standard_weight_kg,
      variance_kg, variance_pct, tolerance_pct, within_tolerance, operator_name, status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 'Manual Entry (Hardware Adapter Not Configured)', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    companyId,
    millId,
    docNo,
    b.dispatch_id || null,
    String(b.vehicle_number || '').trim().toUpperCase(),
    String(b.weighbridge_ref || 'WB-MANUAL-01'),
    gross,
    tare,
    net,
    std,
    varianceKg,
    variancePct,
    tol,
    withinTol,
    String(b.operator_name || req.user!.full_name),
    withinTol ? 'Verified' : 'Tolerance Alert'
  );

  writeAuditLog({
    userId: req.user!.id,
    username: req.user!.username,
    action: 'RECORD_WEIGHMENT',
    moduleCode: 'LOG_WEIGHBRIDGE',
    recordId: id,
    documentNumber: docNo,
    companyId,
    millId,
    newValue: { gross, tare, net, variancePct, withinTol },
    ipAddress: req.ip,
    requestId: req.requestId,
  });

  res.status(201).json({ id, document_number: docNo, net_weight_kg: net, variance_kg: varianceKg, variance_pct: variancePct, within_tolerance: withinTol });
});

/** End-to-End SAP-style Document Flow Tracer (Section 9) */
erpRouter.get('/document-flow/:entityType/:id', (req: VeloraRequest, res) => {
  const { entityType, id } = req.params;
  const db = getDb();

  let contractId: string | null = null;
  if (entityType === 'sales_contracts') contractId = id;
  else if (entityType === 'sales_orders') {
    const r = db.prepare(`SELECT contract_id FROM sales_orders WHERE id = ?`).get(id) as { contract_id: string | null } | undefined;
    contractId = r?.contract_id ?? null;
  } else if (entityType === 'dispatches') {
    const r = db.prepare(`SELECT contract_id FROM dispatches WHERE id = ?`).get(id) as { contract_id: string | null } | undefined;
    contractId = r?.contract_id ?? null;
  } else if (entityType === 'sales_invoices') {
    const r = db.prepare(`SELECT contract_id FROM sales_invoices WHERE id = ?`).get(id) as { contract_id: string | null } | undefined;
    contractId = r?.contract_id ?? null;
  }

  if (!contractId) {
    res.json({ nodes: [] });
    return;
  }

  const contract = db
    .prepare(
      `SELECT c.*, cu.name AS customer_name, p.name AS product_name
       FROM sales_contracts c JOIN customers cu ON cu.id = c.customer_id JOIN products p ON p.id = c.product_id
       WHERE c.id = ?`
    )
    .get(contractId) as Record<string, unknown> | undefined;

  if (!contract || !req.user!.allowedCompanyIds.includes(String(contract.company_id))) {
    res.status(403).json({ error: 'Unauthorised document flow access.' });
    return;
  }

  const nodes: Array<{ stage: string; docNo: string; date: string; status: string; detail: string; route: string }> = [];

  if (contract.quotation_id) {
    const qt = db.prepare(`SELECT * FROM quotations WHERE id = ?`).get(String(contract.quotation_id)) as Record<string, unknown> | undefined;
    if (qt?.enquiry_id) {
      const enq = db.prepare(`SELECT * FROM enquiries WHERE id = ?`).get(String(qt.enquiry_id)) as Record<string, unknown> | undefined;
      if (enq) {
        nodes.push({ stage: '1. Enquiry', docNo: String(enq.document_number), date: String(enq.enquiry_date), status: String(enq.status), detail: `${enq.quantity_mt} MT requested`, route: '/crm/enquiries' });
      }
    }
    if (qt?.rfq_id) {
      const rfq = db.prepare(`SELECT * FROM rfqs WHERE id = ?`).get(String(qt.rfq_id)) as Record<string, unknown> | undefined;
      if (rfq) {
        nodes.push({ stage: '2. RFQ', docNo: String(rfq.document_number), date: String(rfq.rfq_date), status: String(rfq.status), detail: String(rfq.specification_notes || 'Spec verified'), route: '/crm/rfqs' });
      }
    }
    if (qt) {
      nodes.push({ stage: '3. Quotation', docNo: String(qt.document_number), date: String(qt.quote_date), status: String(qt.status), detail: `Rev ${qt.revision_no} · ₹${Number(qt.rate_per_mt).toLocaleString('en-IN')}/MT`, route: '/crm/quotations' });
    }
  }

  nodes.push({
    stage: '4. Sales Contract',
    docNo: String(contract.document_number),
    date: String(contract.contract_date),
    status: String(contract.status),
    detail: `${contract.net_contract_qty_mt} MT net · ${contract.delivered_qty_mt} MT delivered · ${contract.pending_qty_mt} MT open`,
    route: '/contracts/sales-contracts',
  });

  const orders = db.prepare(`SELECT * FROM sales_orders WHERE contract_id = ? ORDER BY order_date`).all(contractId) as Array<Record<string, unknown>>;
  for (const o of orders) {
    nodes.push({ stage: '5. Sales Order', docNo: String(o.document_number), date: String(o.order_date), status: String(o.status), detail: `${o.ordered_qty_mt} MT · Credit: ${o.credit_check_status}`, route: '/contracts/sales-orders' });
  }

  const plans = db.prepare(`SELECT * FROM production_plans WHERE contract_id = ?`).all(contractId) as Array<Record<string, unknown>>;
  for (const pl of plans) {
    nodes.push({ stage: '6. Production Plan', docNo: String(pl.document_number), date: String(pl.start_date), status: String(pl.status), detail: `${pl.plan_type} · ${pl.actual_qty_mt}/${pl.target_qty_mt} MT`, route: '/production/plans' });
  }

  const inspections = db.prepare(`SELECT * FROM quality_inspections WHERE contract_id = ?`).all(contractId) as Array<Record<string, unknown>>;
  for (const qi of inspections) {
    nodes.push({ stage: '7. Quality Inspection', docNo: String(qi.document_number), date: String(qi.inspection_date), status: String(qi.result), detail: `Accepted ${qi.accepted_qty_mt}/${qi.inspected_qty_mt} MT`, route: '/quality/inspections' });
  }

  const dispatches = db.prepare(`SELECT * FROM dispatches WHERE contract_id = ? ORDER BY dispatch_date`).all(contractId) as Array<Record<string, unknown>>;
  for (const d of dispatches) {
    nodes.push({ stage: '8. Dispatch & LR', docNo: String(d.document_number), date: String(d.dispatch_date), status: String(d.pod_status), detail: `${d.dispatched_qty_mt} MT · ${d.vehicle_number} · LR ${d.lr_number}`, route: '/logistics/dispatches' });
    const wb = db.prepare(`SELECT * FROM weighbridge_records WHERE dispatch_id = ?`).get(String(d.id)) as Record<string, unknown> | undefined;
    if (wb) {
      nodes.push({ stage: '9. Weighbridge', docNo: String(wb.document_number), date: String(wb.weighment_time).slice(0, 10), status: String(wb.status), detail: `Net ${Number(wb.net_weight_kg).toLocaleString('en-IN')} KG (Var ${wb.variance_pct}%)`, route: '/logistics/weighbridge' });
    }
  }

  const invoices = db.prepare(`SELECT * FROM sales_invoices WHERE contract_id = ? ORDER BY invoice_date`).all(contractId) as Array<Record<string, unknown>>;
  for (const inv of invoices) {
    nodes.push({ stage: '10. Sales Invoice', docNo: String(inv.document_number), date: String(inv.invoice_date), status: String(inv.status), detail: `₹${Number(inv.total_invoice_inr).toLocaleString('en-IN')} · OS ₹${Number(inv.outstanding_inr).toLocaleString('en-IN')}`, route: '/finance/invoices' });
  }

  const receipts = db.prepare(`SELECT * FROM customer_receipts WHERE contract_id = ? ORDER BY receipt_date`).all(contractId) as Array<Record<string, unknown>>;
  for (const rcp of receipts) {
    nodes.push({ stage: '11. Payment Receipt', docNo: String(rcp.document_number), date: String(rcp.receipt_date), status: String(rcp.status), detail: `${rcp.payment_mode} · ₹${Number(rcp.amount_inr).toLocaleString('en-IN')}`, route: '/finance/receipts' });
  }

  const brokerages = db.prepare(`SELECT * FROM broker_commission_accruals WHERE contract_id = ?`).all(contractId) as Array<Record<string, unknown>>;
  for (const br of brokerages) {
    nodes.push({ stage: '12. Brokerage Settlement', docNo: String(br.document_number), date: String(br.accrual_date), status: String(br.status), detail: `Commission ₹${Number(br.commission_amount_inr).toLocaleString('en-IN')}`, route: '/brokerage/settlements' });
  }

  res.json({ contractNumber: contract.document_number, customerName: contract.customer_name, productName: contract.product_name, nodes });
});

/** Global Search (#221) respecting permissions & company scope */
erpRouter.get('/search', (req: VeloraRequest, res) => {
  const q = String(req.query.q || '').trim().toLowerCase();
  if (q.length < 2) {
    res.json({ results: [] });
    return;
  }
  const db = getDb();
  const cIn = req.user!.allowedCompanyIds.map(() => '?').join(',') || "''";
  const like = `%${q}%`;
  const results: Array<{ type: string; id: string; title: string; subtitle: string; route: string }> = [];

  if (hasPermission(req.user, 'MASTER_CUSTOMERS', 'view')) {
    const rows = db
      .prepare(`SELECT id, code, name, segment, city FROM customers WHERE company_id IN (${cIn}) AND (lower(name) LIKE ? OR lower(code) LIKE ? OR lower(COALESCE(gstin,'')) LIKE ?) LIMIT 5`)
      .all(...req.user!.allowedCompanyIds, like, like, like) as Array<Record<string, string>>;
    for (const r of rows) results.push({ type: 'Customer', id: r.id, title: `${r.code} · ${r.name}`, subtitle: `${r.segment} · ${r.city || ''}`, route: '/master/customers' });
  }
  if (hasPermission(req.user, 'CONTRACTS_SALES', 'view')) {
    const rows = db
      .prepare(`SELECT id, document_number, external_ref, status, total_value_inr FROM sales_contracts WHERE company_id IN (${cIn}) AND (lower(document_number) LIKE ? OR lower(COALESCE(external_ref,'')) LIKE ?) LIMIT 5`)
      .all(...req.user!.allowedCompanyIds, like, like) as Array<Record<string, unknown>>;
    for (const r of rows) results.push({ type: 'Sales Contract', id: String(r.id), title: String(r.document_number), subtitle: `${r.status} · ₹${Number(r.total_value_inr).toLocaleString('en-IN')}`, route: '/contracts/sales-contracts' });
  }
  if (hasPermission(req.user, 'FIN_INVOICES', 'view')) {
    const rows = db
      .prepare(`SELECT id, document_number, status, total_invoice_inr FROM sales_invoices WHERE company_id IN (${cIn}) AND lower(document_number) LIKE ? LIMIT 5`)
      .all(...req.user!.allowedCompanyIds, like) as Array<Record<string, unknown>>;
    for (const r of rows) results.push({ type: 'Sales Invoice', id: String(r.id), title: String(r.document_number), subtitle: `${r.status} · ₹${Number(r.total_invoice_inr).toLocaleString('en-IN')}`, route: '/finance/invoices' });
  }
  if (hasPermission(req.user, 'MASTER_PRODUCTS', 'view')) {
    const rows = db
      .prepare(`SELECT id, code, name, category FROM products WHERE company_id IN (${cIn}) AND status = 'Active' AND (lower(name) LIKE ? OR lower(code) LIKE ?) LIMIT 5`)
      .all(...req.user!.allowedCompanyIds, like, like) as Array<Record<string, string>>;
    for (const r of rows) results.push({ type: 'Product', id: r.id, title: `${r.code} · ${r.name}`, subtitle: r.category, route: '/master/products' });
  }
  if (hasPermission(req.user, 'BALE_REGISTER', 'view')) {
    const rows = db
      .prepare(`SELECT id, document_number, lot_number, stock_status FROM bales WHERE company_id IN (${cIn}) AND (lower(document_number) LIKE ? OR lower(lot_number) LIKE ? OR lower(barcode_qr) LIKE ?) LIMIT 5`)
      .all(...req.user!.allowedCompanyIds, like, like, like) as Array<Record<string, string>>;
    for (const r of rows) results.push({ type: 'Bale', id: r.id, title: r.document_number, subtitle: `${r.lot_number} · ${r.stock_status}`, route: '/inventory/bales' });
  }
  if (hasPermission(req.user, 'TRADE_GOVT', 'view')) {
    const rows = db
      .prepare(`SELECT id, document_number, jco_indent_number, agency_name FROM government_orders WHERE company_id IN (${cIn}) AND (lower(document_number) LIKE ? OR lower(jco_indent_number) LIKE ? OR lower(agency_name) LIKE ?) LIMIT 5`)
      .all(...req.user!.allowedCompanyIds, like, like, like) as Array<Record<string, string>>;
    for (const r of rows) results.push({ type: 'PCSO Order', id: r.id, title: `${r.document_number} (${r.jco_indent_number})`, subtitle: r.agency_name, route: '/trade/jute-smart' });
  }

  res.json({ results });
});

/** Workflow & Approval Engine (#38, #117) with Maker-Checker enforcement */
erpRouter.get('/approvals', requirePermission('BI_WORKFLOWS', 'view'), (req: VeloraRequest, res) => {
  const db = getDb();
  const cIn = req.user!.allowedCompanyIds.map(() => '?').join(',') || "''";
  const requests = db
    .prepare(`SELECT * FROM approval_requests WHERE company_id IN (${cIn}) ORDER BY CASE WHEN status = 'Pending Approval' THEN 0 ELSE 1 END, created_at DESC`)
    .all(...req.user!.allowedCompanyIds);
  res.json({ requests });
});

erpRouter.post('/approvals/:id/decide', requirePermission('BI_WORKFLOWS', 'approve'), (req: VeloraRequest, res) => {
  const decision = req.body?.decision === 'Approved' ? 'Approved' : 'Rejected';
  const remarks = String(req.body?.remarks || '').trim();
  const db = getDb();

  const appr = db.prepare(`SELECT * FROM approval_requests WHERE id = ?`).get(req.params.id) as Record<string, unknown> | undefined;
  if (!appr) {
    res.status(404).json({ error: 'Approval request not found.' });
    return;
  }
  if (!req.user!.allowedCompanyIds.includes(String(appr.company_id))) {
    res.status(403).json({ error: 'Unauthorised company scope.' });
    return;
  }
  if (appr.status !== 'Pending Approval') {
    res.status(400).json({ error: `Request is already ${appr.status}.` });
    return;
  }
  if (decision === 'Rejected' && !remarks) {
    res.status(400).json({ error: 'A rejection reason is mandatory.' });
    return;
  }
  // Maker-checker check (Super Admin may override for single-admin operations, otherwise maker cannot approve own request)
  if (appr.requested_by_id && appr.requested_by_id === req.user!.id && req.user!.role_code !== 'SUPER_ADMIN') {
    res.status(403).json({ error: 'Maker-checker control: You cannot approve a transaction you submitted.' });
    return;
  }

  runInTransaction((tx) => {
    tx.prepare(
      `UPDATE approval_requests SET status = ?, decision_by = ?, decision_at = datetime('now'), decision_remarks = ? WHERE id = ?`
    ).run(decision, req.user!.full_name, remarks || `${decision} by ${req.user!.full_name}`, req.params.id);

    const entityType = String(appr.entity_type);
    const entityId = String(appr.entity_id);
    if (entityType === 'sales_contracts') {
      tx.prepare(`UPDATE sales_contracts SET status = ?, approved_by = ?, updated_at = datetime('now') WHERE id = ?`).run(
        decision === 'Approved' ? 'Approved' : 'Rejected',
        req.user!.full_name,
        entityId
      );
    } else if (entityType === 'contract_amendments') {
      tx.prepare(`UPDATE contract_amendments SET status = ?, approved_by = ? WHERE id = ?`).run(decision, req.user!.full_name, entityId);
      if (decision === 'Approved') {
        const amd = tx.prepare(`SELECT * FROM contract_amendments WHERE id = ?`).get(entityId) as Record<string, unknown> | undefined;
        if (amd) {
          tx.prepare(
            `UPDATE sales_contracts
             SET net_contract_qty_mt = ?, pending_qty_mt = MAX(0, ? - delivered_qty_mt), rate_per_mt = ?,
                 valid_to = COALESCE(?, valid_to), version = version + 1, updated_at = datetime('now')
             WHERE id = ?`
          ).run(
            Number(amd.new_qty_mt),
            Number(amd.new_qty_mt),
            Number(amd.new_rate),
            amd.new_valid_to ? String(amd.new_valid_to) : null,
            String(amd.contract_id)
          );
        }
      }
    } else if (entityType === 'broker_commission_accruals') {
      tx.prepare(`UPDATE broker_commission_accruals SET status = ? WHERE id = ?`).run(decision === 'Approved' ? 'Approved' : 'Cancelled', entityId);
    } else if (entityType === 'credit_debit_notes') {
      tx.prepare(`UPDATE credit_debit_notes SET status = ? WHERE id = ?`).run(decision === 'Approved' ? 'Approved' : 'Rejected', entityId);
    }
  });

  writeAuditLog({
    userId: req.user!.id,
    username: req.user!.username,
    action: `APPROVAL_${decision.toUpperCase()}`,
    moduleCode: String(appr.module_code),
    recordId: String(appr.entity_id),
    documentNumber: String(appr.document_number),
    companyId: String(appr.company_id),
    newValue: { decision, remarks },
    ipAddress: req.ip,
    requestId: req.requestId,
  });

  res.json({ ok: true, status: decision });
});

/** Notifications Centre (#246, #247) */
erpRouter.get('/notifications', (req: VeloraRequest, res) => {
  const db = getDb();
  const cIn = req.user!.allowedCompanyIds.map(() => '?').join(',') || "''";
  const items = db
    .prepare(
      `SELECT * FROM notifications
       WHERE (company_id IS NULL OR company_id IN (${cIn}))
         AND (user_id IS NULL OR user_id = ?)
       ORDER BY is_read ASC, created_at DESC LIMIT 30`
    )
    .all(...req.user!.allowedCompanyIds, req.user!.id);
  res.json({ notifications: items });
});

erpRouter.post('/notifications/:id/read', (req: VeloraRequest, res) => {
  const db = getDb();
  if (req.params.id === 'all') {
    db.prepare(`UPDATE notifications SET is_read = 1`).run();
  } else {
    db.prepare(`UPDATE notifications SET is_read = 1 WHERE id = ?`).run(req.params.id);
  }
  res.json({ ok: true });
});

/** Convert Quotation directly into a Sales Contract (#25 -> #36 O2C flow) */
erpRouter.post('/quotations/:id/convert', requirePermission('CONTRACTS_SALES', 'add'), (req: VeloraRequest, res) => {
  const db = getDb();
  const qt = db.prepare(`SELECT * FROM quotations WHERE id = ?`).get(req.params.id) as Record<string, unknown> | undefined;
  if (!qt) {
    res.status(404).json({ error: 'Quotation not found.' });
    return;
  }
  if (!req.user!.allowedCompanyIds.includes(String(qt.company_id))) {
    res.status(403).json({ error: 'Unauthorised company scope.' });
    return;
  }
  if (qt.status === 'Converted') {
    res.status(400).json({ error: 'Quotation has already been converted to a contract.' });
    return;
  }

  const contractId = crypto.randomUUID();
  const docNo = nextDocumentNumber('SD');
  const today = new Date().toISOString().slice(0, 10);
  const validTo = new Date(Date.now() + 90 * 86400 * 1000).toISOString().slice(0, 10);
  const cust = db.prepare(`SELECT segment FROM customers WHERE id = ?`).get(String(qt.customer_id)) as { segment: string } | undefined;

  runInTransaction((tx) => {
    tx.prepare(
      `INSERT INTO sales_contracts (
        id, company_id, mill_id, financial_year_id, document_number, quotation_id,
        contract_date, valid_from, valid_to, customer_id, broker_id, sales_executive,
        contract_type, product_id, original_qty_mt, net_contract_qty_mt, delivered_qty_mt,
        pending_qty_mt, rate_per_mt, benchmark_rate_inr, currency, exchange_rate,
        discount_pct, freight_per_mt, tax_pct, total_value_inr, status, created_by
      ) VALUES (?, ?, ?, 'fy-2627', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, 5.0, ?, 'Pending Approval', ?)`
    ).run(
      contractId,
      String(qt.company_id),
      String(qt.mill_id || req.user!.default_mill_id || 'mill-bally'),
      docNo,
      String(qt.id),
      today,
      today,
      validTo,
      String(qt.customer_id),
      qt.broker_id ? String(qt.broker_id) : null,
      req.user!.full_name,
      cust?.segment || 'Domestic',
      String(qt.product_id),
      Number(qt.quantity_mt),
      Number(qt.quantity_mt),
      Number(qt.quantity_mt),
      Number(qt.rate_per_mt),
      Number(qt.rate_per_mt),
      String(qt.currency || 'INR'),
      Number(qt.exchange_rate || 1.0),
      Number(qt.discount_pct || 0),
      Number(qt.freight_per_mt || 0),
      Number(qt.net_value_inr),
      req.user!.username
    );

    tx.prepare(`UPDATE quotations SET status = 'Converted' WHERE id = ?`).run(String(qt.id));
    tx.prepare(
      `INSERT INTO approval_requests (id, company_id, mill_id, document_number, entity_type, entity_id, module_code, title, requested_by, requested_by_id, amount_inr, quantity_mt, status)
       VALUES (?, ?, ?, ?, 'sales_contracts', ?, 'CONTRACTS_SALES', ?, ?, ?, ?, ?, 'Pending Approval')`
    ).run(
      crypto.randomUUID(),
      String(qt.company_id),
      String(qt.mill_id || 'mill-bally'),
      docNo,
      contractId,
      `Converted Sauda ${docNo} from ${String(qt.document_number)}`,
      req.user!.full_name,
      req.user!.id,
      Number(qt.net_value_inr),
      Number(qt.quantity_mt)
    );
  });

  writeAuditLog({
    userId: req.user!.id,
    username: req.user!.username,
    action: 'CONVERT_QUOTATION_TO_CONTRACT',
    moduleCode: 'CONTRACTS_SALES',
    recordId: contractId,
    documentNumber: docNo,
    companyId: String(qt.company_id),
    ipAddress: req.ip,
    requestId: req.requestId,
  });

  res.status(201).json({ contractId, document_number: docNo });
});

// =============================================================================
// GENERIC PERMISSION-ENFORCED, COMPANY/MILL-SCOPED CRUD + BUSINESS RULES
// =============================================================================
erpRouter.get('/entities/:entityKey', (req: VeloraRequest, res) => {
  const cfg = ENTITY_CONFIGS[req.params.entityKey];
  if (!cfg) {
    res.status(404).json({ error: 'Unknown module entity.' });
    return;
  }
  if (!hasPermission(req.user, cfg.moduleCode, 'view')) {
    res.status(403).json({ error: `Missing view permission for ${cfg.moduleCode}.` });
    return;
  }

  const scope = getScopeFromRequest(req);
  if (scope.forbidden) {
    res.status(403).json({ error: scope.forbidden });
    return;
  }

  const db = getDb();
  const where: string[] = ['1 = 1'];
  const params: SQLInputValue[] = [];

  if (cfg.hasCompany) {
    if (!scope.companyIds.length) {
      res.json({ rows: [], total: 0 });
      return;
    }
    where.push(`company_id IN (${scope.companyIds.map(() => '?').join(',')})`);
    params.push(...scope.companyIds);
  }
  if (cfg.hasMill && req.query.millId && req.query.millId !== 'ALL') {
    where.push(`(mill_id IS NULL OR mill_id = ?)`);
    params.push(String(req.query.millId));
  }
  if (req.query.status && req.query.status !== 'ALL') {
    where.push(`status = ?`);
    params.push(String(req.query.status));
  }
  if (cfg.table === 'government_orders') {
    where.push(`COALESCE(is_deleted, 0) = 0`);
  }

  const orderBy = cfg.key === 'unit_master' || cfg.key === 'units_of_measure'
    ? 'sort_order ASC, name ASC'
    : cfg.key === 'products'
    ? `CASE WHEN status = 'Active' THEN 0 ELSE 1 END ASC, CASE WHEN code GLOB '[0-9]*' THEN CAST(code AS INTEGER) ELSE 999999 END ASC, name ASC`
    : 'rowid DESC';
  const rows = db.prepare(`SELECT * FROM "${cfg.table}" WHERE ${where.join(' AND ')} ORDER BY ${orderBy} LIMIT 500`).all(...params);
  res.json({ rows, total: rows.length });
});

erpRouter.post('/entities/:entityKey', (req: VeloraRequest, res) => {
  const cfg = ENTITY_CONFIGS[req.params.entityKey];
  if (!cfg) {
    res.status(404).json({ error: 'Unknown module entity.' });
    return;
  }
  if (!hasPermission(req.user, cfg.moduleCode, 'add')) {
    res.status(403).json({ error: `Missing add permission for ${cfg.moduleCode}.` });
    return;
  }

  const db = getDb();
  const payload = { ...(req.body || {}) } as Record<string, unknown>;
  const id = crypto.randomUUID();
  payload.id = id;

  if (cfg.hasCompany) {
    const cid = String(payload.company_id || req.user!.default_company_id || req.user!.allowedCompanyIds[0] || 'comp-bjcl');
    if (!req.user!.allowedCompanyIds.includes(cid)) {
      res.status(403).json({ error: 'You are not authorised to create records for this organisation.' });
      return;
    }
    payload.company_id = cid;
  }

  if (cfg.hasMill) {
    const mid = String(payload.mill_id || req.user!.default_mill_id || req.user!.allowedMillIds[0] || 'mill-bally');
    if (!req.user!.allowedMillIds.includes(mid)) {
      res.status(403).json({ error: 'You are not authorised to create records for this mill.' });
      return;
    }
    payload.mill_id = mid;
  }

  if (cfg.docPrefix && !payload.document_number) {
    payload.document_number = nextDocumentNumber(cfg.docPrefix);
  }

  // Domain-specific business logic rules before insert
  try {
    runInTransaction((tx) => {
      if (cfg.key === 'unit_master' || cfg.key === 'units_of_measure') {
        const code = String(payload.code || '').trim();
        const name = String(payload.name || '').trim();
        if (!code || !name) {
          throw new Error('Unit Code and Unit Name are required.');
        }
        payload.code = code;
        payload.name = name;
        payload.unit_type = String(payload.unit_type || 'Measurement');
        payload.status = String(payload.status || 'Active');
        payload.sort_order = Number.isFinite(Number(payload.sort_order)) ? Number(payload.sort_order) : 100;
        payload.created_at = new Date().toISOString();
        payload.updated_at = payload.created_at;

        const dupCode = tx
          .prepare(`SELECT id FROM "${cfg.table}" WHERE LOWER(TRIM(code)) = LOWER(?) LIMIT 1`)
          .get(code) as { id: string } | undefined;
        if (dupCode) {
          throw new Error(`UNIQUE_UNIT: Unit code "${code}" already exists.`);
        }
        const dupName = tx
          .prepare(`SELECT id FROM "${cfg.table}" WHERE LOWER(TRIM(name)) = LOWER(?) LIMIT 1`)
          .get(name) as { id: string } | undefined;
        if (dupName) {
          throw new Error(`UNIQUE_UNIT: Unit name "${name}" already exists.`);
        }
      }

      if (cfg.key === 'sales_contracts') {
        const qty = Number(payload.original_qty_mt) || 0;
        const rate = Number(payload.rate_per_mt) || 0;
        const disc = Number(payload.discount_pct) || 0;
        const frt = Number(payload.freight_per_mt) || 0;
        if (qty <= 0 || rate <= 0) throw new Error('Contract quantity and rate must be greater than zero.');
        payload.net_contract_qty_mt = qty;
        payload.delivered_qty_mt = 0;
        payload.pending_qty_mt = qty;
        payload.benchmark_rate_inr = Number(payload.benchmark_rate_inr) || rate;
        payload.total_value_inr = roundDecimal(qty * (rate * (1 - disc / 100) + frt), 2);
        payload.created_by = req.user!.username;
      }

      if (cfg.key === 'quotations') {
        const qty = Number(payload.quantity_mt) || 0;
        const rate = Number(payload.rate_per_mt) || 0;
        const disc = Number(payload.discount_pct) || 0;
        const frt = Number(payload.freight_per_mt) || 0;
        payload.net_value_inr = roundDecimal(qty * (rate * (1 - disc / 100) + frt), 2);
      }

      if (cfg.key === 'market_rates') {
        const prev = Number(payload.previous_rate_inr) || 0;
        const curr = Number(payload.rate_per_mt_inr) || 0;
        payload.change_pct = safePercentage(curr - prev, prev) ?? 0;
      }

      if (cfg.key === 'contract_rate_adjustments') {
        const orig = Number(payload.original_rate_inr) || 0;
        const rev = Number(payload.revised_rate_inr) || 0;
        const qty = Number(payload.applicable_qty_mt) || 0;
        payload.difference_value_inr = roundDecimal((rev - orig) * qty, 2);
      }

      if (cfg.key === 'sales_orders') {
        const qty = Number(payload.ordered_qty_mt) || 0;
        const rate = Number(payload.rate_per_mt) || 0;
        if (qty <= 0) throw new Error('Order quantity must be positive.');
        const val = roundDecimal(qty * rate, 2);
        payload.delivered_qty_mt = 0;
        payload.open_qty_mt = qty;
        payload.order_value_inr = val;
        payload.created_by = req.user!.username;

        // Validate contract balance if Contract Release
        if (payload.contract_id) {
          const con = tx.prepare(`SELECT pending_qty_mt, qty_tolerance_pct, status FROM sales_contracts WHERE id = ?`).get(String(payload.contract_id)) as
            | { pending_qty_mt: number; qty_tolerance_pct: number; status: string }
            | undefined;
          if (!con) throw new Error('Referenced sales contract not found.');
          const maxAllowed = con.pending_qty_mt * (1 + (con.qty_tolerance_pct || 5) / 100);
          if (qty > maxAllowed) {
            throw new Error(`Order quantity (${qty} MT) exceeds contract remaining balance + tolerance (${roundDecimal(maxAllowed)} MT).`);
          }
        }

        // Automated Customer Credit Limit Check (#90)
        const cust = tx.prepare(`SELECT credit_limit_inr, credit_exposure_inr FROM customers WHERE id = ?`).get(String(payload.customer_id)) as
          | { credit_limit_inr: number; credit_exposure_inr: number }
          | undefined;
        if (cust && cust.credit_limit_inr > 0 && cust.credit_exposure_inr + val > cust.credit_limit_inr) {
          payload.credit_check_status = 'Blocked';
          payload.status = 'On Hold';
        } else {
          payload.credit_check_status = 'Passed';
        }
      }

      if (cfg.key === 'stock_reservations') {
        const qty = Number(payload.reserved_qty_mt) || 0;
        const batch = tx.prepare(`SELECT available_qty_mt, reserved_qty_mt FROM inventory_batches WHERE id = ?`).get(String(payload.batch_id)) as
          | { available_qty_mt: number; reserved_qty_mt: number }
          | undefined;
        if (!batch) throw new Error('Inventory batch not found.');
        if (qty <= 0 || qty > batch.available_qty_mt) {
          throw new Error(`Insufficient unreserved stock in batch. Available: ${batch.available_qty_mt} MT.`);
        }
        tx.prepare(`UPDATE inventory_batches SET available_qty_mt = ROUND(available_qty_mt - ?, 3), reserved_qty_mt = ROUND(reserved_qty_mt + ?, 3) WHERE id = ?`).run(
          qty,
          qty,
          String(payload.batch_id)
        );
      }

      if (cfg.key === 'sales_invoices') {
        // Prevent duplicate invoicing against same dispatch (#87)
        if (payload.dispatch_id) {
          const existing = tx.prepare(`SELECT id FROM sales_invoices WHERE dispatch_id = ?`).get(String(payload.dispatch_id));
          if (existing) throw new Error('An invoice has already been generated for this dispatch.');
        }
        const qty = Number(payload.billed_qty_mt) || 0;
        const rate = Number(payload.rate_per_mt) || 0;
        const disc = Number(payload.discount_value_inr) || 0;
        const frt = Number(payload.freight_charged_inr) || 0;
        const gross = roundDecimal(qty * rate, 2);
        const taxable = roundDecimal(Math.max(0, gross - disc), 2);
        const cust = tx.prepare(`SELECT state, segment FROM customers WHERE id = ?`).get(String(payload.customer_id)) as
          | { state: string; segment: string }
          | undefined;
        const prod = tx.prepare(`SELECT gst_rate_pct, hsn_code FROM products WHERE id = ?`).get(String(payload.product_id)) as
          | { gst_rate_pct: number; hsn_code: string }
          | undefined;

        const gstPct = payload.sale_channel === 'Export' || cust?.segment === 'Export' ? 0 : prod?.gst_rate_pct ?? 5;
        const totalTax = roundDecimal((taxable * gstPct) / 100, 2);
        const isIntraState = (cust?.state || '').toLowerCase() === 'west bengal';
        payload.hsn_code = prod?.hsn_code || '53101013';
        payload.gross_value_inr = gross;
        payload.taxable_value_inr = taxable;
        payload.cgst_inr = isIntraState ? roundDecimal(totalTax / 2, 2) : 0;
        payload.sgst_inr = isIntraState ? roundDecimal(totalTax / 2, 2) : 0;
        payload.igst_inr = isIntraState ? 0 : totalTax;
        payload.total_invoice_inr = roundDecimal(taxable + totalTax + frt, 2);
        payload.paid_amount_inr = 0;
        payload.outstanding_inr = payload.total_invoice_inr;
        payload.cogs_inr = roundDecimal(taxable * 0.81, 2);
        payload.is_posted = payload.status === 'Posted' ? 1 : 0;
        const hasGsp = Boolean(process.env.GST_PROVIDER_URL && process.env.GST_PROVIDER_API_KEY);
        payload.einvoice_status = hasGsp ? 'Ready for GSP Submission' : 'Configuration Required (GSP Not Connected)';
        payload.eway_bill_status = hasGsp ? 'Ready for NIC E-Way' : 'Configuration Required (NIC Portal Not Connected)';
        payload.created_by = req.user!.username;

        if (payload.dispatch_id) {
          tx.prepare(`UPDATE dispatches SET invoiced = 1 WHERE id = ?`).run(String(payload.dispatch_id));
        }
        tx.prepare(`UPDATE customers SET credit_exposure_inr = ROUND(credit_exposure_inr + ?, 2) WHERE id = ?`).run(
          Number(payload.total_invoice_inr),
          String(payload.customer_id)
        );
      }

      if (cfg.key === 'customer_receipts') {
        const amt = Number(payload.amount_inr) || 0;
        if (amt <= 0) throw new Error('Receipt amount must be positive.');
        payload.created_by = req.user!.username;
        if (payload.invoice_id) {
          const inv = tx.prepare(`SELECT total_invoice_inr, paid_amount_inr, outstanding_inr FROM sales_invoices WHERE id = ?`).get(String(payload.invoice_id)) as
            | { total_invoice_inr: number; paid_amount_inr: number; outstanding_inr: number }
            | undefined;
          if (!inv) throw new Error('Referenced invoice not found.');
          if (amt > inv.outstanding_inr + 0.01) {
            throw new Error(`Over-allocation prevented: Receipt ₹${amt} exceeds invoice outstanding ₹${inv.outstanding_inr}.`);
          }
          const newPaid = roundDecimal(inv.paid_amount_inr + amt, 2);
          const newOs = roundDecimal(Math.max(0, inv.total_invoice_inr - newPaid), 2);
          const newStatus = newOs <= 0.01 ? 'Paid' : 'Partially Paid';
          tx.prepare(`UPDATE sales_invoices SET paid_amount_inr = ?, outstanding_inr = ?, status = ? WHERE id = ?`).run(
            newPaid,
            newOs,
            newStatus,
            String(payload.invoice_id)
          );
          payload.allocated_amount_inr = amt;
          payload.unallocated_amount_inr = 0;
          payload.status = 'Allocated';
        } else {
          payload.allocated_amount_inr = 0;
          payload.unallocated_amount_inr = amt;
        }
        tx.prepare(`UPDATE customers SET credit_exposure_inr = MAX(0, ROUND(credit_exposure_inr - ?, 2)) WHERE id = ?`).run(
          amt,
          String(payload.customer_id)
        );
      }

      if (cfg.key === 'credit_debit_notes') {
        const tax = Number(payload.taxable_amount_inr) || 0;
        const gst = Number(payload.gst_amount_inr) || roundDecimal(tax * 0.05, 2);
        payload.gst_amount_inr = gst;
        payload.total_amount_inr = roundDecimal(tax + gst, 2);
        payload.created_by = req.user!.username;
      }

      if (cfg.key === 'contract_cost_sheets') {
        const total =
          (Number(payload.raw_jute_cost_inr) || 0) +
          (Number(payload.batching_oil_stores_inr) || 0) +
          (Number(payload.labour_conversion_inr) || 0) +
          (Number(payload.power_overhead_inr) || 0) +
          (Number(payload.packing_baling_inr) || 0) +
          (Number(payload.freight_logistics_inr) || 0) +
          (Number(payload.brokerage_expense_inr) || 0);
        const qty = Math.max(0.01, Number(payload.quantity_mt) || 1);
        payload.total_expenditure_inr = roundDecimal(total, 2);
        payload.cost_per_mt_inr = roundDecimal(total / qty, 2);
      }

      if (cfg.key === 'broker_commission_accruals') {
        const sales = Number(payload.eligible_sales_inr) || 0;
        const qty = Number(payload.eligible_qty_mt) || 0;
        const rate = Number(payload.commission_rate) || 0;
        const basis = String(payload.commission_basis || 'Percentage');
        const comm = basis === 'Percentage' ? roundDecimal((sales * rate) / 100, 2) : basis === 'Per MT' ? roundDecimal(qty * rate, 2) : roundDecimal(rate, 2);
        const tds = roundDecimal(comm * 0.05, 2);
        payload.commission_amount_inr = comm;
        payload.tds_inr = tds;
        payload.net_payable_inr = roundDecimal(comm - tds, 2);
      }

      if (cfg.key === 'export_orders') {
        payload.inr_value = roundDecimal((Number(payload.foreign_value) || 0) * (Number(payload.exchange_rate) || 84.35), 2);
      }

      if (cfg.key === 'bales') {
        const gross = Number(payload.gross_weight_kg) || 0;
        const tare = Number(payload.tare_weight_kg) || 6.5;
        const bags = Math.max(1, Number(payload.bags_per_bale) || 500);
        if (gross <= tare) throw new Error('Gross weight must exceed tare weight.');
        const net = roundDecimal(gross - tare, 2);
        const avgG = roundDecimal((net * 1000) / bags, 2);
        const prod = tx.prepare(`SELECT code FROM products WHERE id = ?`).get(String(payload.product_id || '')) as { code: string } | undefined;
        payload.net_weight_kg = net;
        payload.avg_bag_weight_g = avgG;
        payload.barcode_qr = payload.barcode_qr || `BJL|${String(payload.document_number)}|${prod?.code || 'JUTE'}|${bags}`;
        payload.status = String(payload.stock_status || 'Available Stock');
      }

      if (cfg.key === 'delivery_orders') {
        const qty = Number(payload.quantity_mt) || 0;
        if (qty <= 0) throw new Error('Delivery Order quantity (MT) must be positive.');
        payload.created_by = req.user!.username;
      }

      if (cfg.key === 'dispatches') {
        // 2026 JUTE-SMART Conditional PDLSC Dispatch Blocking Rule
        if (payload.government_order_id) {
          const pcso = tx
            .prepare(`SELECT document_number, jco_indent_number, loading_supervision_required, inote_status FROM government_orders WHERE id = ?`)
            .get(String(payload.government_order_id)) as
            | { document_number: string; jco_indent_number: string; loading_supervision_required: number; inote_status: string }
            | undefined;
          if (pcso && Number(pcso.loading_supervision_required) === 1) {
            const approvedPdlsc = tx
              .prepare(`SELECT id, document_number FROM pdlsc_certificates WHERE government_order_id = ? AND status = 'Approved' LIMIT 1`)
              .get(String(payload.government_order_id)) as { id: string; document_number: string } | undefined;
            if (!approvedPdlsc) {
              throw new Error(
                `2026 JUTE-SMART Compliance Block: Dispatch blocked for ${pcso.document_number} (${pcso.jco_indent_number}). Loading Supervision is mandatory — record an Approved PDLSC Certificate before dispatching.`
              );
            }
          }
        }
        payload.created_by = req.user!.username;
      }

      if (cfg.key === 'pdlsc_certificates') {
        payload.created_by = req.user!.username;
        if (payload.government_order_id && payload.status) {
          tx.prepare(`UPDATE government_orders SET pdlsc_status = ? WHERE id = ?`).run(
            String(payload.status),
            String(payload.government_order_id)
          );
        }
      }

      if (cfg.key === 'government_orders') {
        const ordQty = Number(payload.ordered_qty_mt) || 0;
        const delQty = Number(payload.delivered_qty_mt) || 0;
        const bales = Number(payload.allocated_bales) || 0;
        const bpb = Math.max(1, Number(payload.bags_per_bale) || 500);
        payload.bags_per_bale = bpb;
        payload.allocated_bags = bales * bpb;
        payload.pending_qty_mt = roundDecimal(Math.max(0, ordQty - delQty), 2);
        payload.total_value_inr = roundDecimal(ordQty * (Number(payload.rate_per_mt_inr) || 0), 2);
        if (Number(payload.loading_supervision_required) === 0) {
          payload.pdlsc_status = 'Not Required';
        }
      }

      if (cfg.key === 'intercompany_transactions') {
        payload.total_value_inr = roundDecimal((Number(payload.quantity_mt) || 0) * (Number(payload.transfer_rate_inr) || 0), 2);
      }

      if (cfg.key === 'documents') {
        payload.uploaded_by = req.user!.full_name;
      }

      // Filter keys against actual table columns to prevent SQL injection or unknown columns
      const tableCols = (tx.prepare(`PRAGMA table_info("${cfg.table}")`).all() as Array<{ name: string }>).map((c) => c.name);
      const colSet = new Set(tableCols);
      const keys = Object.keys(payload).filter((k) => colSet.has(k) && payload[k] !== undefined && payload[k] !== '');

      const placeholders = keys.map(() => '?').join(', ');
      const colNames = keys.map((k) => `"${k}"`).join(', ');
      const vals: SQLInputValue[] = keys.map((k) => {
        const v = payload[k];
        if (typeof v === 'boolean') return v ? 1 : 0;
        if (v === null || v === undefined) return null;
        if (typeof v === 'number' || typeof v === 'string') return v;
        return String(v);
      });

      tx.prepare(`INSERT INTO "${cfg.table}" (${colNames}) VALUES (${placeholders})`).run(...vals);

      // Automatically enqueue approval request if status is Pending Approval or Submitted
      if (['Pending Approval', 'Submitted'].includes(String(payload.status)) && ['sales_contracts', 'contract_amendments', 'credit_debit_notes'].includes(cfg.key)) {
        tx.prepare(
          `INSERT INTO approval_requests (id, company_id, mill_id, document_number, entity_type, entity_id, module_code, title, requested_by, requested_by_id, amount_inr, quantity_mt, status)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending Approval')`
        ).run(
          crypto.randomUUID(),
          String(payload.company_id),
          payload.mill_id ? String(payload.mill_id) : null,
          String(payload.document_number || id),
          cfg.key,
          id,
          cfg.moduleCode,
          `${cfg.singular} ${payload.document_number || ''} submitted for commercial approval`,
          req.user!.full_name,
          req.user!.id,
          Number(payload.total_value_inr || payload.total_amount_inr || 0),
          Number(payload.original_qty_mt || payload.new_qty_mt || 0)
        );
      }
    });

    writeAuditLog({
      userId: req.user!.id,
      username: req.user!.username,
      action: 'CREATE',
      moduleCode: cfg.moduleCode,
      recordId: id,
      documentNumber: payload.document_number ? String(payload.document_number) : undefined,
      companyId: payload.company_id ? String(payload.company_id) : undefined,
      millId: payload.mill_id ? String(payload.mill_id) : undefined,
      newValue: payload,
      ipAddress: req.ip,
      requestId: req.requestId,
    });

    const created = db.prepare(`SELECT * FROM "${cfg.table}" WHERE id = ?`).get(id);
    res.status(201).json(created);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Unable to save record.';
    if (msg.startsWith('UNIQUE_UNIT:')) {
      res.status(409).json({ error: msg.replace('UNIQUE_UNIT:', '').trim() });
      return;
    }
    if (msg.includes('UNIQUE')) {
      res.status(409).json({ error: `Duplicate record prevented: unique code or document number already exists.` });
      return;
    }
    res.status(400).json({ error: msg });
  }
});

erpRouter.put('/entities/:entityKey/:id', (req: VeloraRequest, res) => {
  const cfg = ENTITY_CONFIGS[req.params.entityKey];
  if (!cfg) {
    res.status(404).json({ error: 'Unknown module entity.' });
    return;
  }
  if (!hasPermission(req.user, cfg.moduleCode, 'edit') && !hasPermission(req.user, cfg.moduleCode, 'update')) {
    res.status(403).json({ error: `Missing edit permission for ${cfg.moduleCode}.` });
    return;
  }

  const db = getDb();
  const existing = db.prepare(`SELECT * FROM "${cfg.table}" WHERE id = ?`).get(req.params.id) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Record not found.' });
    return;
  }
  if (cfg.hasCompany && !req.user!.allowedCompanyIds.includes(String(existing.company_id))) {
    res.status(403).json({ error: 'Record belongs to an unauthorised company.' });
    return;
  }

  // Immutable Posted Financial Document protection (Section 8.13 & 9.5)
  if (cfg.key === 'sales_invoices' && Number(existing.is_posted) === 1) {
    res.status(400).json({ error: 'Posted sales invoices are immutable. Issue a Credit Note or Debit Note for adjustments.' });
    return;
  }

  const body = { ...(req.body || {}) } as Record<string, unknown>;
  delete body.id;
  delete body.created_at;

  const tableCols = (db.prepare(`PRAGMA table_info("${cfg.table}")`).all() as Array<{ name: string }>).map((c) => c.name);
  const colSet = new Set(tableCols);
  const keys = Object.keys(body).filter((k) => colSet.has(k) && body[k] !== undefined);
  if (!keys.length) {
    res.status(400).json({ error: 'No valid fields provided for update.' });
    return;
  }

  try {
    runInTransaction((tx) => {
      if (cfg.key === 'unit_master' || cfg.key === 'units_of_measure') {
        const nextCode = String(body.code ?? existing.code ?? '').trim();
        const nextName = String(body.name ?? existing.name ?? '').trim();
        if (!nextCode || !nextName) {
          throw new Error('Unit Code and Unit Name are required.');
        }
        if (body.code !== undefined) body.code = nextCode;
        if (body.name !== undefined) body.name = nextName;
        body.updated_at = new Date().toISOString();
        if (!keys.includes('updated_at') && colSet.has('updated_at')) keys.push('updated_at');

        const dupCode = tx
          .prepare(`SELECT id FROM "${cfg.table}" WHERE LOWER(TRIM(code)) = LOWER(?) AND id != ? LIMIT 1`)
          .get(nextCode, req.params.id) as { id: string } | undefined;
        if (dupCode) {
          throw new Error(`UNIQUE_UNIT: Unit code "${nextCode}" already exists.`);
        }
        const dupName = tx
          .prepare(`SELECT id FROM "${cfg.table}" WHERE LOWER(TRIM(name)) = LOWER(?) AND id != ? LIMIT 1`)
          .get(nextName, req.params.id) as { id: string } | undefined;
        if (dupName) {
          throw new Error(`UNIQUE_UNIT: Unit name "${nextName}" already exists.`);
        }
      }

      // If cancelling a stock reservation, release locked batch stock back to available
      if (cfg.key === 'stock_reservations' && existing.status === 'Active' && (body.status === 'Released' || body.status === 'Cancelled')) {
        tx.prepare(
          `UPDATE inventory_batches SET available_qty_mt = ROUND(available_qty_mt + ?, 3), reserved_qty_mt = MAX(0, ROUND(reserved_qty_mt - ?, 3)) WHERE id = ?`
        ).run(Number(existing.reserved_qty_mt), Number(existing.reserved_qty_mt), String(existing.batch_id));
      }

      const setClause = keys.map((k) => `"${k}" = ?`).join(', ');
      const vals: SQLInputValue[] = keys.map((k) => {
        const v = body[k];
        if (typeof v === 'boolean') return v ? 1 : 0;
        if (v === '' || v === null || v === undefined) return null;
        if (typeof v === 'number' || typeof v === 'string') return v;
        return String(v);
      });
      tx.prepare(`UPDATE "${cfg.table}" SET ${setClause} WHERE id = ?`).run(...vals, req.params.id);
    });

    writeAuditLog({
      userId: req.user!.id,
      username: req.user!.username,
      action: 'UPDATE',
      moduleCode: cfg.moduleCode,
      recordId: req.params.id,
      documentNumber: existing.document_number ? String(existing.document_number) : undefined,
      companyId: existing.company_id ? String(existing.company_id) : undefined,
      previousValue: existing,
      newValue: body,
      ipAddress: req.ip,
      requestId: req.requestId,
    });

    const updated = db.prepare(`SELECT * FROM "${cfg.table}" WHERE id = ?`).get(req.params.id);
    res.json(updated);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Update failed.';
    if (msg.startsWith('UNIQUE_UNIT:') || msg.includes('UNIQUE')) {
      res.status(409).json({ error: msg.replace('UNIQUE_UNIT:', '').trim() });
      return;
    }
    res.status(400).json({ error: msg });
  }
});

erpRouter.delete('/entities/:entityKey/:id', (req: VeloraRequest, res) => {
  const cfg = ENTITY_CONFIGS[req.params.entityKey];
  if (!cfg) {
    res.status(404).json({ error: 'Unknown module entity.' });
    return;
  }
  if (!hasPermission(req.user, cfg.moduleCode, 'delete')) {
    res.status(403).json({ error: `Missing delete permission for ${cfg.moduleCode}.` });
    return;
  }

  const db = getDb();
  const existing = db.prepare(`SELECT * FROM "${cfg.table}" WHERE id = ?`).get(req.params.id) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Record not found.' });
    return;
  }
  if (cfg.hasCompany && !req.user!.allowedCompanyIds.includes(String(existing.company_id))) {
    res.status(403).json({ error: 'Record belongs to an unauthorised company.' });
    return;
  }
  if (cfg.key === 'sales_invoices' && Number(existing.is_posted) === 1) {
    res.status(400).json({ error: 'Posted financial invoices cannot be deleted. Use Credit Note or Cancellation workflow.' });
    return;
  }

  if (cfg.key === 'unit_master' || cfg.key === 'units_of_measure') {
    const code = String(existing.code || '').trim().toLowerCase();
    const name = String(existing.name || '').trim().toLowerCase();
    const checks: Array<{ sql: string; params: SQLInputValue[] }> = [
      {
        sql: `SELECT COUNT(*) AS cnt FROM sales_invoices WHERE LOWER(COALESCE(packing_unit,'')) IN (?, ?) OR LOWER(COALESCE(unit_name,'')) IN (?, ?) OR LOWER(COALESCE(quantity_unit,'')) IN (?, ?)`,
        params: [code, name, code, name, code, name],
      },
      {
        sql: `SELECT COUNT(*) AS cnt FROM proforma_invoices WHERE LOWER(COALESCE(qty_uom,'')) IN (?, ?) OR LOWER(COALESCE(rate_per_uom,'')) IN (?, ?)`,
        params: [code, name, code, name],
      },
      {
        sql: `SELECT COUNT(*) AS cnt FROM sales_allocations WHERE LOWER(COALESCE(quantity_uom,'')) IN (?, ?) OR LOWER(COALESCE(converted_uom,'')) IN (?, ?)`,
        params: [code, name, code, name],
      },
      {
        sql: `SELECT COUNT(*) AS cnt FROM sales_contracts WHERE LOWER(COALESCE(uom,'')) IN (?, ?) OR LOWER(COALESCE(allocation_uom,'')) IN (?, ?)`,
        params: [code, name, code, name],
      },
      {
        sql: `SELECT COUNT(*) AS cnt FROM products WHERE LOWER(COALESCE(primary_uom,'')) IN (?, ?) OR LOWER(COALESCE(secondary_uom,'')) IN (?, ?)`,
        params: [code, name, code, name],
      },
      {
        sql: `SELECT COUNT(*) AS cnt FROM pack_stock_entries WHERE LOWER(COALESCE(unit_uom,'')) IN (?, ?) OR LOWER(COALESCE(qty_myp_uom,'')) IN (?, ?)`,
        params: [code, name, code, name],
      },
    ];
    for (const c of checks) {
      const row = db.prepare(c.sql).get(...c.params) as { cnt: number };
      if (row && row.cnt > 0) {
        res.status(409).json({
          error: `Unit "${String(existing.name || existing.code)}" is referenced by existing records and cannot be deleted. Deactivate it instead.`,
        });
        return;
      }
    }
  }

  try {
    db.prepare(`DELETE FROM "${cfg.table}" WHERE id = ?`).run(req.params.id);
    writeAuditLog({
      userId: req.user!.id,
      username: req.user!.username,
      action: 'DELETE',
      moduleCode: cfg.moduleCode,
      recordId: req.params.id,
      documentNumber: existing.document_number ? String(existing.document_number) : undefined,
      companyId: existing.company_id ? String(existing.company_id) : undefined,
      previousValue: existing,
      ipAddress: req.ip,
      requestId: req.requestId,
    });
    res.json({ ok: true });
  } catch {
    res.status(409).json({ error: 'Record is referenced by downstream transactions and cannot be deleted. Cancel or deactivate it instead.' });
  }
});
