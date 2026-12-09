import crypto from 'node:crypto';
import { Router } from 'express';
import {
  getTableColumnNames,
  query,
  quoteIdentifier,
  runInTransaction,
  type SqlParam,
} from '../db/connection.ts';
import { ENTITY_CONFIGS } from '../../shared/entities.ts';
import { roundDecimal, safePercentage } from '../../shared/formatters.ts';
import {
  asyncHandler,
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
import {
  buildQualityLookupMap,
  listActiveQualities,
  resolveQualityRecord,
  searchQualities,
} from '../services/qualityMaster.ts';
import {
  createPackingMasterEntry,
  deletePackingMasterEntry,
  listActivePackingMaster,
  listPackingMaster,
  mapPackingMasterToPackagingTypes,
  updatePackingMasterEntry,
} from '../services/packingMaster.ts';

export const erpRouter = Router();
erpRouter.use(requireAuth);

function nextDocumentNumber(prefix: string): string {
  const randomSeq = String(crypto.randomInt(100000, 1000000));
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
erpRouter.get(
  '/lookups',
  asyncHandler(async (req: VeloraRequest, res) => {
    const cIds = req.user!.allowedCompanyIds;
    const mIds = req.user!.allowedMillIds;
    const emptyRows = { rows: [] as Array<Record<string, unknown>> };
    const safeErpLookup = async <T>(label: string, fn: () => Promise<T>, fallback: T): Promise<T> => {
      try {
        return await fn();
      } catch (err) {
        console.error(`[ERP /lookups] Failed loading "${label}":`, err instanceof Error ? err.message : err);
        return fallback;
      }
    };

    const [
      companiesRes,
      millsRes,
      financialYearsRes,
      territoriesRes,
      customersRes,
      brokersRes,
      productsRes,
      productGradesRes,
      productSpecsRes,
      unitMasterRes,
      uomsRes,
      paymentTermsRes,
      commercialTermsRes,
      contractsRes,
      ordersRes,
      batchesRes,
      transportersRes,
      dispatchesRes,
      invoicesRes,
      quotationsRes,
      enquiriesRes,
      plansRes,
      godownsRes,
      govtOrdersRes,
      deliveryOrdersRes,
      balesRes,
      currenciesRes,
      packingMasterRows,
    ] = await Promise.all([
      cIds.length
        ? safeErpLookup('companies', () => query(`SELECT id, code, name, state FROM companies WHERE id = ANY($1::text[]) ORDER BY name`, [cIds]), emptyRows)
        : Promise.resolve(emptyRows),
      mIds.length
        ? safeErpLookup('mills', () => query(`SELECT id, company_id, code, name FROM mills WHERE id = ANY($1::text[]) ORDER BY name`, [mIds]), emptyRows)
        : Promise.resolve(emptyRows),
      safeErpLookup('financial_years', () => query(`SELECT id, code, label, is_active FROM financial_years ORDER BY start_date DESC`), emptyRows),
      cIds.length
        ? safeErpLookup('territories', () => query(`SELECT id, code, name FROM territories WHERE company_id = ANY($1::text[]) ORDER BY name`, [cIds]), emptyRows)
        : Promise.resolve(emptyRows),
      cIds.length
        ? safeErpLookup(
            'customers',
            () =>
              query(
                `SELECT id, company_id, code, name, segment, state, credit_limit_inr, credit_exposure_inr FROM customers WHERE company_id = ANY($1::text[]) ORDER BY name`,
                [cIds]
              ),
            emptyRows
          )
        : Promise.resolve(emptyRows),
      cIds.length
        ? safeErpLookup(
            'brokers',
            () =>
              query(
                `SELECT id, company_id, code, name, commission_basis, commission_rate FROM brokers WHERE company_id = ANY($1::text[]) ORDER BY name`,
                [cIds]
              ),
            emptyRows
          )
        : Promise.resolve(emptyRows),
      cIds.length
        ? safeErpLookup('products', () => listActiveQualities(cIds[0]).then((rows) => ({ rows })), { rows: [] })
        : Promise.resolve({ rows: [] }),
      safeErpLookup('product_grades', () => query(`SELECT id, code, name, category FROM product_grades ORDER BY name`), emptyRows),
      safeErpLookup('product_specifications', () => query(`SELECT id, code, name, category FROM product_specifications ORDER BY name`), emptyRows),
      safeErpLookup(
        'unit_master',
        () => query(`SELECT id, code, name, unit_type, category, base_factor_kg, sort_order, status FROM unit_master ORDER BY sort_order ASC, name ASC`),
        emptyRows
      ),
      safeErpLookup(
        'units_of_measure',
        () => query(`SELECT id, code, name, unit_type, category, base_factor_kg, sort_order, status FROM units_of_measure ORDER BY sort_order ASC, name ASC`),
        emptyRows
      ),
      safeErpLookup('payment_terms', () => query(`SELECT id, code, name, credit_days FROM payment_terms ORDER BY name`), emptyRows),
      safeErpLookup('commercial_terms', () => query(`SELECT id, code, name, incoterm FROM commercial_terms ORDER BY name`), emptyRows),
      cIds.length
        ? safeErpLookup(
            'sales_contracts',
            () =>
              query(
                `SELECT id, company_id, mill_id, document_number, customer_id, product_id, pending_qty_mt, rate_per_mt, status FROM sales_contracts WHERE company_id = ANY($1::text[]) ORDER BY contract_date DESC`,
                [cIds]
              ),
            emptyRows
          )
        : Promise.resolve(emptyRows),
      cIds.length
        ? safeErpLookup(
            'sales_orders',
            () =>
              query(
                `SELECT id, company_id, mill_id, document_number, contract_id, customer_id, product_id, open_qty_mt, status FROM sales_orders WHERE company_id = ANY($1::text[]) ORDER BY order_date DESC`,
                [cIds]
              ),
            emptyRows
          )
        : Promise.resolve(emptyRows),
      cIds.length
        ? safeErpLookup(
            'inventory_batches',
            () =>
              query(
                `SELECT id, company_id, mill_id, batch_number AS name, product_id, available_qty_mt FROM inventory_batches WHERE company_id = ANY($1::text[]) ORDER BY batch_number DESC`,
                [cIds]
              ),
            emptyRows
          )
        : Promise.resolve(emptyRows),
      cIds.length
        ? safeErpLookup('transporters', () => query(`SELECT id, code, name FROM transporters WHERE company_id = ANY($1::text[]) ORDER BY name`, [cIds]), emptyRows)
        : Promise.resolve(emptyRows),
      cIds.length
        ? safeErpLookup(
            'dispatches',
            () =>
              query(
                `SELECT id, document_number AS name, customer_id, product_id, dispatched_qty_mt, invoiced FROM dispatches WHERE company_id = ANY($1::text[]) ORDER BY dispatch_date DESC`,
                [cIds]
              ),
            emptyRows
          )
        : Promise.resolve(emptyRows),
      cIds.length
        ? safeErpLookup(
            'sales_invoices',
            () =>
              query(
                `SELECT id, document_number AS name, customer_id, total_invoice_inr, outstanding_inr FROM sales_invoices WHERE company_id = ANY($1::text[]) AND COALESCE(is_deleted, 0) = 0 ORDER BY invoice_date DESC`,
                [cIds]
              ),
            emptyRows
          )
        : Promise.resolve(emptyRows),
      cIds.length
        ? safeErpLookup(
            'quotations',
            () =>
              query(
                `SELECT id, document_number AS name, customer_id, product_id, rate_per_mt FROM quotations WHERE company_id = ANY($1::text[]) ORDER BY quote_date DESC`,
                [cIds]
              ),
            emptyRows
          )
        : Promise.resolve(emptyRows),
      cIds.length
        ? safeErpLookup(
            'enquiries',
            () =>
              query(
                `SELECT id, document_number AS name, customer_id, product_id FROM enquiries WHERE company_id = ANY($1::text[]) ORDER BY enquiry_date DESC`,
                [cIds]
              ),
            emptyRows
          )
        : Promise.resolve(emptyRows),
      cIds.length
        ? safeErpLookup(
            'production_plans',
            () =>
              query(
                `SELECT id, document_number AS name, mill_id, product_id FROM production_plans WHERE company_id = ANY($1::text[]) ORDER BY start_date DESC`,
                [cIds]
              ),
            emptyRows
          )
        : Promise.resolve(emptyRows),
      cIds.length
        ? safeErpLookup('godowns', () => query(`SELECT id, code, name, godown_type FROM godowns WHERE company_id = ANY($1::text[]) ORDER BY code`, [cIds]), emptyRows)
        : Promise.resolve(emptyRows),
      cIds.length
        ? safeErpLookup(
            'government_orders',
            () =>
              query(
                `SELECT id, document_number AS name, jco_indent_number, agency_name, allocated_bales, loading_supervision_required, pdlsc_status FROM government_orders WHERE company_id = ANY($1::text[]) AND COALESCE(is_deleted, 0) = 0 ORDER BY order_date DESC`,
                [cIds]
              ),
            emptyRows
          )
        : Promise.resolve(emptyRows),
      cIds.length
        ? safeErpLookup(
            'delivery_orders',
            () =>
              query(
                `SELECT id, document_number AS name, customer_id, product_id, ordered_bales, status FROM delivery_orders WHERE company_id = ANY($1::text[]) ORDER BY do_date DESC`,
                [cIds]
              ),
            emptyRows
          )
        : Promise.resolve(emptyRows),
      cIds.length
        ? safeErpLookup(
            'bales',
            () =>
              query(
                `SELECT id, document_number AS name, barcode_qr, lot_number, stock_status FROM bales WHERE company_id = ANY($1::text[]) ORDER BY press_date DESC LIMIT 200`,
                [cIds]
              ),
            emptyRows
          )
        : Promise.resolve(emptyRows),
      safeErpLookup('currencies', () => query(`SELECT * FROM currencies ORDER BY code`), emptyRows),
      safeErpLookup('packing_master', () => listActivePackingMaster(true), []),
    ]);

    res.json({
      companies: companiesRes.rows,
      mills: millsRes.rows,
      financial_years: financialYearsRes.rows,
      territories: territoriesRes.rows,
      customers: customersRes.rows,
      brokers: brokersRes.rows,
      products: productsRes.rows,
      product_grades: productGradesRes.rows,
      product_specifications: productSpecsRes.rows,
      unit_master: unitMasterRes.rows,
      units_of_measure: uomsRes.rows,
      payment_terms: paymentTermsRes.rows,
      commercial_terms: commercialTermsRes.rows,
      packaging_types: mapPackingMasterToPackagingTypes(packingMasterRows),
      packing_master: packingMasterRows,
      sales_contracts: contractsRes.rows,
      sales_orders: ordersRes.rows,
      inventory_batches: batchesRes.rows,
      transporters: transportersRes.rows,
      dispatches: dispatchesRes.rows,
      sales_invoices: invoicesRes.rows,
      quotations: quotationsRes.rows,
      enquiries: enquiriesRes.rows,
      production_plans: plansRes.rows,
      godowns: godownsRes.rows,
      government_orders: govtOrdersRes.rows,
      delivery_orders: deliveryOrdersRes.rows,
      bales: balesRes.rows,
      currencies: currenciesRes.rows,
    });
  })
);

/** Government Sales & 2026 JUTE-SMART PDLSC Workbench Summary */
erpRouter.get(
  '/jute-smart/summary',
  requirePermission('GOV_JUTE_SMART', 'view'),
  asyncHandler(async (req: VeloraRequest, res) => {
    const scope = getScopeFromRequest(req);
    if (scope.forbidden) {
      res.status(403).json({ error: scope.forbidden });
      return;
    }
    if (!scope.companyIds.length) {
      res.json({
        kpis: {
          activePcsos: 0,
          totalAllocatedBales: 0,
          totalAllocatedBags: 0,
          totalOrderedMt: 0,
          totalDeliveredMt: 0,
          totalPendingMt: 0,
          pdlscApprovedBales: 0,
          dispatchBlockedPcsos: 0,
          juteSmartSyncStatus: 'Configuration Required (Office of Jute Commissioner API Not Connected)',
        },
        pcsos: [],
        pdlscList: [],
      });
      return;
    }

    const [pcsosRes, pdlscRes, qualityMap] = await Promise.all([
      query<Record<string, unknown>>(
        `SELECT g.*, p.name AS product_name, p.code AS product_code, c.document_number AS contract_no
         FROM government_orders g
         LEFT JOIN products p ON p.id = g.product_id
         LEFT JOIN sales_contracts c ON c.id = g.contract_id
         WHERE g.company_id = ANY($1::text[]) AND COALESCE(g.is_deleted, 0) = 0
         ORDER BY g.order_date DESC`,
        [scope.companyIds]
      ),
      query<Record<string, unknown>>(
        `SELECT pc.*, g.document_number AS pcso_no, g.jco_indent_number, g.agency_name, d.document_number AS dispatch_no
         FROM pdlsc_certificates pc
         JOIN government_orders g ON g.id = pc.government_order_id
         LEFT JOIN dispatches d ON d.id = pc.dispatch_id
         WHERE pc.company_id = ANY($1::text[])
         ORDER BY pc.loading_date DESC`,
        [scope.companyIds]
      ),
      buildQualityLookupMap(),
    ]);

    const pcsos: Array<Record<string, unknown>> = pcsosRes.rows.map((r) => {
      const q = qualityMap.get(String(r.product_id || ''));
      return {
        ...r,
        product_name: r.product_name || r.quality_name || q?.name || '',
        product_code: r.product_code || q?.code || String(r.product_id || ''),
      };
    });
    const pdlscList = pdlscRes.rows;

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
  })
);

/** Section 01: Executive Dashboard */
erpRouter.get(
  '/dashboard/executive',
  requirePermission('EXEC_DASHBOARD', 'view'),
  asyncHandler(async (req: VeloraRequest, res) => {
    const scope = getScopeFromRequest(req);
    if (scope.forbidden) {
      res.status(403).json({ error: scope.forbidden });
      return;
    }
    res.json(await computeExecutiveDashboard(scope));
  })
);

/** Section 01: Sales Command Centre */
erpRouter.get(
  '/dashboard/command-centre',
  requirePermission('EXEC_COMMAND', 'view'),
  asyncHandler(async (req: VeloraRequest, res) => {
    const scope = getScopeFromRequest(req);
    if (scope.forbidden) {
      res.status(403).json({ error: scope.forbidden });
      return;
    }

    const [exec, pipelineRes, overdueContractsRes, pendingApprovalsRes, recentDispatchesRes, qualityMap] = await Promise.all([
      computeExecutiveDashboard(scope),
      scope.companyIds.length
        ? query(
            `SELECT stage, COUNT(*)::int AS count,
                    ROUND(COALESCE(SUM(expected_qty_mt), 0)::numeric, 2)::double precision AS qty_mt,
                    ROUND(COALESCE(SUM(expected_value_inr), 0)::numeric, 2)::double precision AS value_inr
             FROM opportunities WHERE company_id = ANY($1::text[]) GROUP BY stage`,
            [scope.companyIds]
          )
        : Promise.resolve({ rows: [] }),
      scope.companyIds.length
        ? query<Record<string, unknown>>(
            `SELECT c.id, c.document_number, cu.name AS customer_name, c.product_id, c.buyer_quality, p.name AS product_name,
                    c.pending_qty_mt, c.valid_to, c.status
             FROM sales_contracts c
             JOIN customers cu ON cu.id = c.customer_id
             LEFT JOIN products p ON p.id = c.product_id
             WHERE c.pending_qty_mt > 0 AND c.valid_to < TO_CHAR(CURRENT_DATE, 'YYYY-MM-DD') AND c.company_id = ANY($1::text[])`,
            [scope.companyIds]
          )
        : Promise.resolve({ rows: [] }),
      scope.companyIds.length
        ? query(
            `SELECT * FROM approval_requests WHERE status = 'Pending Approval' AND company_id = ANY($1::text[]) ORDER BY created_at DESC LIMIT 10`,
            [scope.companyIds]
          )
        : Promise.resolve({ rows: [] }),
      scope.companyIds.length
        ? query(
            `SELECT d.id, d.document_number, d.dispatch_date, cu.name AS customer_name, d.vehicle_number,
                    d.dispatched_qty_mt, d.pod_status, m.name AS mill_name
             FROM dispatches d JOIN customers cu ON cu.id = d.customer_id JOIN mills m ON m.id = d.mill_id
             WHERE d.company_id = ANY($1::text[]) ORDER BY d.dispatch_date DESC LIMIT 8`,
            [scope.companyIds]
          )
        : Promise.resolve({ rows: [] }),
      buildQualityLookupMap(),
    ]);

    res.json({
      refreshedAt: exec.refreshedAt,
      kpis: exec.kpis,
      pipeline: pipelineRes.rows,
      overdueContracts: overdueContractsRes.rows.map((r) => ({
        ...r,
        product_name: r.product_name || r.buyer_quality || qualityMap.get(String(r.product_id || ''))?.name || '',
      })),
      pendingApprovals: pendingApprovalsRes.rows,
      recentDispatches: recentDispatchesRes.rows,
    });
  })
);

/** Section 16: All 50 Percentage Analysis Formulas */
erpRouter.get(
  '/analytics/percentages',
  requirePermission('BI_PERCENTAGES', 'view'),
  asyncHandler(async (req: VeloraRequest, res) => {
    const scope = getScopeFromRequest(req);
    if (scope.forbidden) {
      res.status(403).json({ error: scope.forbidden });
      return;
    }
    res.json(await compute50PercentageAnalytics(scope));
  })
);

/** Section 01 & 15: Statistical Forecasting & Risk Analytics */
erpRouter.get(
  '/analytics/forecasts',
  requirePermission('EXEC_FORECAST', 'view'),
  asyncHandler(async (req: VeloraRequest, res) => {
    const scope = getScopeFromRequest(req);
    if (scope.forbidden) {
      res.status(403).json({ error: scope.forbidden });
      return;
    }
    res.json(await computeStatisticalForecasts(scope));
  })
);

/** Section 17 & 18: 50 MIS Reports Catalog & Generator */
erpRouter.get(
  '/reports/catalog',
  requirePermission('BI_MIS_REPORTS', 'view'),
  asyncHandler(async (req: VeloraRequest, res) => {
    const savedRes = await query(`SELECT * FROM saved_reports WHERE user_id = $1 ORDER BY created_at DESC`, [req.user!.id]);
    res.json({ reports: ALL_50_MIS_REPORTS, saved: savedRes.rows });
  })
);

erpRouter.get(
  '/reports/run/:code',
  requirePermission('BI_MIS_REPORTS', 'view'),
  asyncHandler(async (req: VeloraRequest, res) => {
    const scope = getScopeFromRequest(req);
    if (scope.forbidden) {
      res.status(403).json({ error: scope.forbidden });
      return;
    }
    const result = await generateMisReport(req.params.code, scope);
    await writeAuditLog({
      userId: req.user!.id,
      username: req.user!.username,
      action: 'RUN_MIS_REPORT',
      moduleCode: 'BI_MIS_REPORTS',
      documentNumber: req.params.code,
      ipAddress: req.ip,
      requestId: req.requestId,
    });
    res.json(result);
  })
);

erpRouter.post(
  '/reports/saved',
  requirePermission('BI_MIS_REPORTS', 'view'),
  asyncHandler(async (req: VeloraRequest, res) => {
    const id = crypto.randomUUID();
    const reportCode = String(req.body?.report_code || 'R171');
    const name = String(req.body?.name || '').trim();
    if (!name) {
      res.status(400).json({ error: 'Configuration name is required.' });
      return;
    }
    await query(
      `INSERT INTO saved_reports (id, user_id, report_code, name, filters_json, columns_json, schedule_cron, recipients, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, CURRENT_TIMESTAMP)`,
      [
        id,
        req.user!.id,
        reportCode,
        name,
        JSON.stringify(req.body?.filters || {}),
        req.body?.columns ? JSON.stringify(req.body.columns) : null,
        req.body?.schedule_cron || null,
        req.body?.recipients || null,
      ]
    );
    res.status(201).json({ id, ok: true });
  })
);

/** Section 04: Dynamic Pricing Engine (#32) */
erpRouter.post(
  '/pricing/calculate',
  requirePermission('PRICING_ENGINE', 'view'),
  asyncHandler(async (req: VeloraRequest, res) => {
    const productId = String(req.body?.product_id || '');
    const qtyMt = Math.max(0.1, Number(req.body?.quantity_mt) || 100);
    const freightPerMt = Math.max(0, Number(req.body?.freight_per_mt) || 0);
    const exportPremium = Math.max(0, Number(req.body?.quality_premium_inr) || 0);
    const channel = String(req.body?.channel || 'Domestic');

    const product = await resolveQualityRecord(productId);
    if (!product) {
      res.status(404).json({ error: 'Select a valid jute quality / product.' });
      return;
    }

    const [latestMarketRes, discRuleRes] = await Promise.all([
      query<{ rate_per_mt_inr: number; rate_date: string; market_name: string }>(
        `SELECT rate_per_mt_inr, rate_date, market_name FROM market_rates WHERE product_id = $1 ORDER BY rate_date DESC LIMIT 1`,
        [productId]
      ),
      query<{ name: string; discount_pct: number }>(
        `SELECT name, discount_pct FROM discount_rules WHERE status = 'Active' AND min_qty_mt <= $1 ORDER BY discount_pct DESC LIMIT 1`,
        [qtyMt]
      ),
    ]);

    const latestMarket = latestMarketRes.rows[0];
    const discRule = discRuleRes.rows[0];

    const baseRate = Number(latestMarket?.rate_per_mt_inr ?? product.standard_rate_inr);
    const discountPct = Number(discRule?.discount_pct ?? 0);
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
  })
);

/** Section 08: Dedicated Jute Product Category Workbench (#59–#63) */
erpRouter.get(
  '/jute/workbench',
  requirePermission('JUTE_PRODUCTS', 'view'),
  asyncHandler(async (req: VeloraRequest, res) => {
    const scope = getScopeFromRequest(req);
    if (scope.forbidden) {
      res.status(403).json({ error: scope.forbidden });
      return;
    }

    const categories = ['Jute Yarn', 'Hessian', 'Sacking', 'Raw Jute', 'Jute Waste & By-Product', 'Diversified Jute'];
    if (!scope.companyIds.length) {
      res.json({
        categories: categories.map((cat) => ({
          category: cat,
          skuCount: 0,
          billedQtyMt: 0,
          billedValueInr: 0,
          availableStockMt: 0,
          reservedStockMt: 0,
          balesInStock: 0,
          pendingContractMt: 0,
          products: [],
        })),
      });
      return;
    }

    const [allQualities, prodRowsRes, invRowsRes, stockRowsRes, conRowsRes] = await Promise.all([
      listActiveQualities(scope.companyIds[0]),
      query<Record<string, unknown>>(
        `SELECT p.*, g.name AS grade_name, s.gsm, s.yarn_count, s.ply, s.width_inch, s.length_inch, s.standard_weight_g
         FROM products p
         LEFT JOIN product_grades g ON g.id = p.grade_id
         LEFT JOIN product_specifications s ON s.id = p.spec_id
         WHERE p.status = 'Active' AND p.company_id = ANY($1::text[])`,
        [scope.companyIds]
      ),
      query<{ product_id: string | null; qty_mt: number; value_inr: number }>(
        `SELECT i.product_id,
                COALESCE(SUM(i.billed_qty_mt), 0)::double precision AS qty_mt,
                COALESCE(SUM(i.total_invoice_inr), 0)::double precision AS value_inr
         FROM sales_invoices i
         WHERE i.status != 'Cancelled' AND COALESCE(i.is_deleted, 0) = 0 AND i.company_id = ANY($1::text[])
         GROUP BY i.product_id`,
        [scope.companyIds]
      ),
      query<{ product_id: string | null; avail_mt: number; res_mt: number; bales: number }>(
        `SELECT ib.product_id,
                COALESCE(SUM(ib.available_qty_mt), 0)::double precision AS avail_mt,
                COALESCE(SUM(ib.reserved_qty_mt), 0)::double precision AS res_mt,
                COALESCE(SUM(ib.bales_count), 0)::int AS bales
         FROM inventory_batches ib
         WHERE ib.company_id = ANY($1::text[])
         GROUP BY ib.product_id`,
        [scope.companyIds]
      ),
      query<{ product_id: string | null; pending_mt: number }>(
        `SELECT c.product_id,
                COALESCE(SUM(c.pending_qty_mt), 0)::double precision AS pending_mt
         FROM sales_contracts c
         WHERE c.status NOT IN ('Cancelled','Closed','Completed') AND c.company_id = ANY($1::text[])
         GROUP BY c.product_id`,
        [scope.companyIds]
      ),
    ]);

    const prodDetailById = new Map<string, Record<string, unknown>>();
    for (const pr of prodRowsRes.rows) {
      prodDetailById.set(String(pr.id || ''), pr);
    }

    const catByProductKey = new Map<string, string>();
    for (const q of allQualities) {
      catByProductKey.set(q.id, q.category);
      catByProductKey.set(q.code, q.category);
      catByProductKey.set(`bq-${q.code}`, q.category);
    }

    const summary = categories.map((cat) => {
      const catProducts = allQualities
        .filter((q) => q.category === cat)
        .map((q) => {
          const extra = prodDetailById.get(q.id);
          return extra ? { ...q, ...extra } : q;
        });

      let billedQtyMt = 0;
      let billedValueInr = 0;
      for (const r of invRowsRes.rows) {
        if (catByProductKey.get(String(r.product_id || '')) === cat) {
          billedQtyMt += Number(r.qty_mt || 0);
          billedValueInr += Number(r.value_inr || 0);
        }
      }

      let availableStockMt = 0;
      let reservedStockMt = 0;
      let balesInStock = 0;
      for (const r of stockRowsRes.rows) {
        if (catByProductKey.get(String(r.product_id || '')) === cat) {
          availableStockMt += Number(r.avail_mt || 0);
          reservedStockMt += Number(r.res_mt || 0);
          balesInStock += Number(r.bales || 0);
        }
      }

      let pendingContractMt = 0;
      for (const r of conRowsRes.rows) {
        if (catByProductKey.get(String(r.product_id || '')) === cat) {
          pendingContractMt += Number(r.pending_mt || 0);
        }
      }

      return {
        category: cat,
        skuCount: catProducts.length,
        billedQtyMt: roundDecimal(billedQtyMt),
        billedValueInr: roundDecimal(billedValueInr),
        availableStockMt: roundDecimal(availableStockMt),
        reservedStockMt: roundDecimal(reservedStockMt),
        balesInStock,
        pendingContractMt: roundDecimal(pendingContractMt),
        products: catProducts,
      };
    });

    res.json({ categories: summary });
  })
);

/** Section 10: Weighbridge Desk (#80, #58, #85) */
erpRouter.get(
  '/weighbridge',
  requirePermission('LOG_WEIGHBRIDGE', 'view'),
  asyncHandler(async (req: VeloraRequest, res) => {
    const scope = getScopeFromRequest(req);
    if (scope.forbidden) {
      res.status(403).json({ error: scope.forbidden });
      return;
    }
    const recordsRes = scope.companyIds.length
      ? await query(
          `SELECT w.*, m.name AS mill_name, d.document_number AS dispatch_no, cu.name AS customer_name
           FROM weighbridge_records w
           JOIN mills m ON m.id = w.mill_id
           LEFT JOIN dispatches d ON d.id = w.dispatch_id
           LEFT JOIN customers cu ON cu.id = d.customer_id
           WHERE w.company_id = ANY($1::text[])
           ORDER BY w.weighment_time DESC`,
          [scope.companyIds]
        )
      : { rows: [] };
    res.json({
      hardwareStatus: 'Manual Entry Mode — Hardware Serial/TCP Weighbridge Adapter Not Configured',
      records: recordsRes.rows,
    });
  })
);

erpRouter.post(
  '/weighbridge',
  requirePermission('LOG_WEIGHBRIDGE', 'add'),
  asyncHandler(async (req: VeloraRequest, res) => {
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

    const id = crypto.randomUUID();
    const docNo = nextDocumentNumber('WB');

    await query(
      `INSERT INTO weighbridge_records (
        id, company_id, mill_id, document_number, dispatch_id, vehicle_number, weighbridge_ref,
        capture_mode, gross_weight_kg, tare_weight_kg, net_weight_kg, standard_weight_kg,
        variance_kg, variance_pct, tolerance_pct, within_tolerance, operator_name, weighment_time, status, created_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, 'Manual Entry (Hardware Adapter Not Configured)', $8, $9, $10, $11, $12, $13, $14, $15, $16, CURRENT_TIMESTAMP, $17, CURRENT_TIMESTAMP)`,
      [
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
        withinTol ? 'Verified' : 'Tolerance Alert',
      ]
    );

    await writeAuditLog({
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

    res.status(201).json({
      id,
      document_number: docNo,
      net_weight_kg: net,
      variance_kg: varianceKg,
      variance_pct: variancePct,
      within_tolerance: withinTol,
    });
  })
);

/** End-to-End SAP-style Document Flow Tracer (Section 9) */
erpRouter.get(
  '/document-flow/:entityType/:id',
  asyncHandler(async (req: VeloraRequest, res) => {
    const { entityType, id } = req.params;

    let contractId: string | null = null;
    if (entityType === 'sales_contracts') contractId = id;
    else if (entityType === 'sales_orders') {
      const r = await query<{ contract_id: string | null }>(`SELECT contract_id FROM sales_orders WHERE id = $1`, [id]);
      contractId = r.rows[0]?.contract_id ?? null;
    } else if (entityType === 'dispatches') {
      const r = await query<{ contract_id: string | null }>(`SELECT contract_id FROM dispatches WHERE id = $1`, [id]);
      contractId = r.rows[0]?.contract_id ?? null;
    } else if (entityType === 'sales_invoices') {
      const r = await query<{ contract_id: string | null }>(`SELECT contract_id FROM sales_invoices WHERE id = $1`, [id]);
      contractId = r.rows[0]?.contract_id ?? null;
    }

    if (!contractId) {
      res.json({ nodes: [] });
      return;
    }

    const contractRes = await query<Record<string, unknown>>(
      `SELECT c.*, cu.name AS customer_name, p.name AS product_name
       FROM sales_contracts c JOIN customers cu ON cu.id = c.customer_id LEFT JOIN products p ON p.id = c.product_id
       WHERE c.id = $1`,
      [contractId]
    );
    const contract = contractRes.rows[0];

    if (!contract || !req.user!.allowedCompanyIds.includes(String(contract.company_id))) {
      res.status(403).json({ error: 'Unauthorised document flow access.' });
      return;
    }

    const nodes: Array<{ stage: string; docNo: string; date: string; status: string; detail: string; route: string }> = [];

    if (contract.quotation_id) {
      const qtRes = await query<Record<string, unknown>>(`SELECT * FROM quotations WHERE id = $1`, [String(contract.quotation_id)]);
      const qt = qtRes.rows[0];
      if (qt?.enquiry_id) {
        const enqRes = await query<Record<string, unknown>>(`SELECT * FROM enquiries WHERE id = $1`, [String(qt.enquiry_id)]);
        const enq = enqRes.rows[0];
        if (enq) {
          nodes.push({
            stage: '1. Enquiry',
            docNo: String(enq.document_number),
            date: String(enq.enquiry_date),
            status: String(enq.status),
            detail: `${enq.quantity_mt} MT requested`,
            route: '/crm/enquiries',
          });
        }
      }
      if (qt?.rfq_id) {
        const rfqRes = await query<Record<string, unknown>>(`SELECT * FROM rfqs WHERE id = $1`, [String(qt.rfq_id)]);
        const rfq = rfqRes.rows[0];
        if (rfq) {
          nodes.push({
            stage: '2. RFQ',
            docNo: String(rfq.document_number),
            date: String(rfq.rfq_date),
            status: String(rfq.status),
            detail: String(rfq.specification_notes || 'Spec verified'),
            route: '/crm/rfqs',
          });
        }
      }
      if (qt) {
        nodes.push({
          stage: '3. Quotation',
          docNo: String(qt.document_number),
          date: String(qt.quote_date),
          status: String(qt.status),
          detail: `Rev ${qt.revision_no} · ₹${Number(qt.rate_per_mt).toLocaleString('en-IN')}/MT`,
          route: '/crm/quotations',
        });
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

    const [ordersRes, plansRes, inspectionsRes, dispatchesRes, invoicesRes, receiptsRes, brokeragesRes] = await Promise.all([
      query<Record<string, unknown>>(`SELECT * FROM sales_orders WHERE contract_id = $1 ORDER BY order_date`, [contractId]),
      query<Record<string, unknown>>(`SELECT * FROM production_plans WHERE contract_id = $1`, [contractId]),
      query<Record<string, unknown>>(`SELECT * FROM quality_inspections WHERE contract_id = $1`, [contractId]),
      query<Record<string, unknown>>(`SELECT * FROM dispatches WHERE contract_id = $1 ORDER BY dispatch_date`, [contractId]),
      query<Record<string, unknown>>(`SELECT * FROM sales_invoices WHERE contract_id = $1 AND COALESCE(is_deleted, 0) = 0 ORDER BY invoice_date`, [contractId]),
      query<Record<string, unknown>>(`SELECT * FROM customer_receipts WHERE contract_id = $1 ORDER BY receipt_date`, [contractId]),
      query<Record<string, unknown>>(`SELECT * FROM broker_commission_accruals WHERE contract_id = $1`, [contractId]),
    ]);

    for (const o of ordersRes.rows) {
      nodes.push({
        stage: '5. Sales Order',
        docNo: String(o.document_number),
        date: String(o.order_date),
        status: String(o.status),
        detail: `${o.ordered_qty_mt} MT · Credit: ${o.credit_check_status}`,
        route: '/contracts/sales-orders',
      });
    }
    for (const pl of plansRes.rows) {
      nodes.push({
        stage: '6. Production Plan',
        docNo: String(pl.document_number),
        date: String(pl.start_date),
        status: String(pl.status),
        detail: `${pl.plan_type} · ${pl.actual_qty_mt}/${pl.target_qty_mt} MT`,
        route: '/production/plans',
      });
    }
    for (const qi of inspectionsRes.rows) {
      nodes.push({
        stage: '7. Quality Inspection',
        docNo: String(qi.document_number),
        date: String(qi.inspection_date),
        status: String(qi.result),
        detail: `Accepted ${qi.accepted_qty_mt}/${qi.inspected_qty_mt} MT`,
        route: '/quality/inspections',
      });
    }
    for (const d of dispatchesRes.rows) {
      nodes.push({
        stage: '8. Dispatch & LR',
        docNo: String(d.document_number),
        date: String(d.dispatch_date),
        status: String(d.pod_status),
        detail: `${d.dispatched_qty_mt} MT · ${d.vehicle_number} · LR ${d.lr_number}`,
        route: '/logistics/dispatches',
      });
      const wbRes = await query<Record<string, unknown>>(`SELECT * FROM weighbridge_records WHERE dispatch_id = $1`, [String(d.id)]);
      const wb = wbRes.rows[0];
      if (wb) {
        nodes.push({
          stage: '9. Weighbridge',
          docNo: String(wb.document_number),
          date: String(wb.weighment_time).slice(0, 10),
          status: String(wb.status),
          detail: `Net ${Number(wb.net_weight_kg).toLocaleString('en-IN')} KG (Var ${wb.variance_pct}%)`,
          route: '/logistics/weighbridge',
        });
      }
    }
    for (const inv of invoicesRes.rows) {
      nodes.push({
        stage: '10. Sales Invoice',
        docNo: String(inv.document_number),
        date: String(inv.invoice_date),
        status: String(inv.status),
        detail: `₹${Number(inv.total_invoice_inr).toLocaleString('en-IN')} · OS ₹${Number(inv.outstanding_inr).toLocaleString('en-IN')}`,
        route: '/finance/invoices',
      });
    }
    for (const rcp of receiptsRes.rows) {
      nodes.push({
        stage: '11. Payment Receipt',
        docNo: String(rcp.document_number),
        date: String(rcp.receipt_date),
        status: String(rcp.status),
        detail: `${rcp.payment_mode} · ₹${Number(rcp.amount_inr).toLocaleString('en-IN')}`,
        route: '/finance/receipts',
      });
    }
    for (const br of brokeragesRes.rows) {
      nodes.push({
        stage: '12. Brokerage Settlement',
        docNo: String(br.document_number),
        date: String(br.accrual_date),
        status: String(br.status),
        detail: `Commission ₹${Number(br.commission_amount_inr).toLocaleString('en-IN')}`,
        route: '/brokerage/settlements',
      });
    }

    const resolvedQual = !contract.product_name
      ? await resolveQualityRecord(
          contract.product_id ? String(contract.product_id) : null,
          contract.buyer_quality ? String(contract.buyer_quality) : null
        )
      : null;
    const productName = contract.product_name || contract.buyer_quality || resolvedQual?.name || '';

    res.json({ contractNumber: contract.document_number, customerName: contract.customer_name, productName, nodes });
  })
);

/** Global Search (#221) respecting permissions & company scope */
erpRouter.get(
  '/search',
  asyncHandler(async (req: VeloraRequest, res) => {
    const q = String(req.query.q || '').trim().toLowerCase();
    if (q.length < 2 || !req.user!.allowedCompanyIds.length) {
      res.json({ results: [] });
      return;
    }
    const cIds = req.user!.allowedCompanyIds;
    const like = `%${q}%`;
    const results: Array<{ type: string; id: string; title: string; subtitle: string; route: string }> = [];

    if (hasPermission(req.user, 'MASTER_CUSTOMERS', 'view')) {
      const r = await query<Record<string, string>>(
        `SELECT id, code, name, segment, city FROM customers WHERE company_id = ANY($1::text[]) AND (lower(name) LIKE $2 OR lower(code) LIKE $2 OR lower(COALESCE(gstin,'')) LIKE $2) LIMIT 5`,
        [cIds, like]
      );
      for (const row of r.rows) results.push({ type: 'Customer', id: row.id, title: `${row.code} · ${row.name}`, subtitle: `${row.segment} · ${row.city || ''}`, route: '/master/customers' });
    }
    if (hasPermission(req.user, 'CONTRACTS_SALES', 'view')) {
      const r = await query<Record<string, unknown>>(
        `SELECT id, document_number, external_ref, status, total_value_inr FROM sales_contracts WHERE company_id = ANY($1::text[]) AND (lower(document_number) LIKE $2 OR lower(COALESCE(external_ref,'')) LIKE $2) LIMIT 5`,
        [cIds, like]
      );
      for (const row of r.rows) results.push({ type: 'Sales Contract', id: String(row.id), title: String(row.document_number), subtitle: `${row.status} · ₹${Number(row.total_value_inr).toLocaleString('en-IN')}`, route: '/contracts/sales-contracts' });
    }
    if (hasPermission(req.user, 'FIN_INVOICES', 'view')) {
      const r = await query<Record<string, unknown>>(
        `SELECT id, document_number, status, total_invoice_inr FROM sales_invoices WHERE company_id = ANY($1::text[]) AND COALESCE(is_deleted, 0) = 0 AND lower(document_number) LIKE $2 LIMIT 5`,
        [cIds, like]
      );
      for (const row of r.rows) results.push({ type: 'Sales Invoice', id: String(row.id), title: String(row.document_number), subtitle: `${row.status} · ₹${Number(row.total_invoice_inr).toLocaleString('en-IN')}`, route: '/finance/invoices' });
    }
    if (hasPermission(req.user, 'MASTER_PRODUCTS', 'view')) {
      const matchedQualities = await searchQualities(q, 5);
      for (const row of matchedQualities) {
        results.push({ type: 'Quality', id: row.id, title: `${row.code} · ${row.name}`, subtitle: row.category, route: '/master/products' });
      }
    }
    if (hasPermission(req.user, 'BALE_REGISTER', 'view')) {
      const r = await query<Record<string, string>>(
        `SELECT id, document_number, lot_number, stock_status FROM bales WHERE company_id = ANY($1::text[]) AND (lower(document_number) LIKE $2 OR lower(lot_number) LIKE $2 OR lower(barcode_qr) LIKE $2) LIMIT 5`,
        [cIds, like]
      );
      for (const row of r.rows) results.push({ type: 'Bale', id: row.id, title: row.document_number, subtitle: `${row.lot_number} · ${row.stock_status}`, route: '/inventory/bales' });
    }
    if (hasPermission(req.user, 'TRADE_GOVT', 'view')) {
      const r = await query<Record<string, string>>(
        `SELECT id, document_number, jco_indent_number, agency_name FROM government_orders WHERE company_id = ANY($1::text[]) AND COALESCE(is_deleted, 0) = 0 AND (lower(document_number) LIKE $2 OR lower(jco_indent_number) LIKE $2 OR lower(agency_name) LIKE $2) LIMIT 5`,
        [cIds, like]
      );
      for (const row of r.rows) results.push({ type: 'PCSO Order', id: row.id, title: `${row.document_number} (${row.jco_indent_number})`, subtitle: row.agency_name, route: '/trade/jute-smart' });
    }

    res.json({ results });
  })
);

/** Workflow & Approval Engine (#38, #117) with Maker-Checker enforcement */
erpRouter.get(
  '/approvals',
  requirePermission('BI_WORKFLOWS', 'view'),
  asyncHandler(async (req: VeloraRequest, res) => {
    const cIds = req.user!.allowedCompanyIds;
    const requestsRes = cIds.length
      ? await query(
          `SELECT * FROM approval_requests WHERE company_id = ANY($1::text[]) ORDER BY CASE WHEN status = 'Pending Approval' THEN 0 ELSE 1 END, created_at DESC`,
          [cIds]
        )
      : { rows: [] };
    res.json({ requests: requestsRes.rows });
  })
);

erpRouter.post(
  '/approvals/:id/decide',
  requirePermission('BI_WORKFLOWS', 'approve'),
  asyncHandler(async (req: VeloraRequest, res) => {
    const decision = req.body?.decision === 'Approved' ? 'Approved' : 'Rejected';
    const remarks = String(req.body?.remarks || '').trim();

    const apprRes = await query<Record<string, unknown>>(`SELECT * FROM approval_requests WHERE id = $1`, [req.params.id]);
    const appr = apprRes.rows[0];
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
    if (appr.requested_by_id && appr.requested_by_id === req.user!.id && req.user!.role_code !== 'SUPER_ADMIN') {
      res.status(403).json({ error: 'Maker-checker control: You cannot approve a transaction you submitted.' });
      return;
    }

    await runInTransaction(async (tx) => {
      await tx.query(
        `UPDATE approval_requests SET status = $1, decision_by = $2, decision_at = CURRENT_TIMESTAMP, decision_remarks = $3 WHERE id = $4`,
        [decision, req.user!.full_name, remarks || `${decision} by ${req.user!.full_name}`, req.params.id]
      );

      const entityType = String(appr.entity_type);
      const entityId = String(appr.entity_id);
      if (entityType === 'sales_contracts') {
        await tx.query(
          `UPDATE sales_contracts SET status = $1, approved_by = $2, updated_at = CURRENT_TIMESTAMP WHERE id = $3`,
          [decision === 'Approved' ? 'Approved' : 'Rejected', req.user!.full_name, entityId]
        );
      } else if (entityType === 'contract_amendments') {
        await tx.query(`UPDATE contract_amendments SET status = $1, approved_by = $2 WHERE id = $3`, [
          decision,
          req.user!.full_name,
          entityId,
        ]);
        if (decision === 'Approved') {
          const amdRes = await tx.query<Record<string, unknown>>(`SELECT * FROM contract_amendments WHERE id = $1`, [entityId]);
          const amd = amdRes.rows[0];
          if (amd) {
            await tx.query(
              `UPDATE sales_contracts
               SET net_contract_qty_mt = $1,
                   pending_qty_mt = GREATEST(0, $2 - delivered_qty_mt),
                   rate_per_mt = $3,
                   valid_to = COALESCE($4, valid_to),
                   version = COALESCE(version, 1) + 1,
                   updated_at = CURRENT_TIMESTAMP
               WHERE id = $5`,
              [
                Number(amd.new_qty_mt),
                Number(amd.new_qty_mt),
                Number(amd.new_rate),
                amd.new_valid_to ? String(amd.new_valid_to) : null,
                String(amd.contract_id),
              ]
            );
          }
        }
      } else if (entityType === 'broker_commission_accruals') {
        await tx.query(`UPDATE broker_commission_accruals SET status = $1 WHERE id = $2`, [
          decision === 'Approved' ? 'Approved' : 'Cancelled',
          entityId,
        ]);
      } else if (entityType === 'credit_debit_notes') {
        await tx.query(`UPDATE credit_debit_notes SET status = $1 WHERE id = $2`, [
          decision === 'Approved' ? 'Approved' : 'Rejected',
          entityId,
        ]);
      }
    });

    await writeAuditLog({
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
  })
);

/** Notifications Centre (#246, #247) */
erpRouter.get(
  '/notifications',
  asyncHandler(async (req: VeloraRequest, res) => {
    const cIds = req.user!.allowedCompanyIds;
    const itemsRes = await query(
      `SELECT * FROM notifications
       WHERE (company_id IS NULL OR company_id = ANY($1::text[]))
         AND (user_id IS NULL OR user_id = $2)
       ORDER BY is_read ASC, created_at DESC LIMIT 30`,
      [cIds, req.user!.id]
    );
    res.json({ notifications: itemsRes.rows });
  })
);

erpRouter.post(
  '/notifications/:id/read',
  asyncHandler(async (req: VeloraRequest, res) => {
    const cIds = req.user!.allowedCompanyIds;
    if (req.params.id === 'all') {
      await query(
        `UPDATE notifications
         SET is_read = 1
         WHERE (user_id = $1 OR (user_id IS NULL AND (company_id IS NULL OR company_id = ANY($2::text[]))))
           AND COALESCE(is_read, 0) = 0`,
        [req.user!.id, cIds]
      );
    } else {
      const upd = await query(
        `UPDATE notifications
         SET is_read = 1
         WHERE id = $1
           AND (user_id = $2 OR (user_id IS NULL AND (company_id IS NULL OR company_id = ANY($3::text[]))))`,
        [req.params.id, req.user!.id, cIds]
      );
      if (!upd.rowCount) {
        res.status(404).json({ error: 'Notification not found in your authorised scope.' });
        return;
      }
    }
    res.json({ ok: true });
  })
);

/** Convert Quotation directly into a Sales Contract (#25 -> #36 O2C flow) */
erpRouter.post(
  '/quotations/:id/convert',
  requirePermission('CONTRACTS_SALES', 'add'),
  asyncHandler(async (req: VeloraRequest, res) => {
    const qtRes = await query<Record<string, unknown>>(`SELECT * FROM quotations WHERE id = $1`, [req.params.id]);
    const qt = qtRes.rows[0];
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
    const custRes = await query<{ segment: string }>(`SELECT segment FROM customers WHERE id = $1`, [String(qt.customer_id)]);
    const cust = custRes.rows[0];

    await runInTransaction(async (tx) => {
      await tx.query(
        `INSERT INTO sales_contracts (
          id, company_id, mill_id, financial_year_id, document_number, quotation_id,
          contract_date, valid_from, valid_to, customer_id, broker_id, sales_executive,
          contract_type, product_id, original_qty_mt, net_contract_qty_mt, delivered_qty_mt,
          pending_qty_mt, rate_per_mt, benchmark_rate_inr, currency, exchange_rate,
          discount_pct, freight_per_mt, tax_pct, total_value_inr, status, created_by, created_at, updated_at
        ) VALUES ($1, $2, $3, 'fy-2627', $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, 0, $16, $17, $18, $19, $20, $21, $22, 5.0, $23, 'Pending Approval', $24, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
        [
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
          req.user!.username,
        ]
      );

      await tx.query(`UPDATE quotations SET status = 'Converted' WHERE id = $1`, [String(qt.id)]);
      await tx.query(
        `INSERT INTO approval_requests (id, company_id, mill_id, document_number, entity_type, entity_id, module_code, title, requested_by, requested_by_id, amount_inr, quantity_mt, status, created_at)
         VALUES ($1, $2, $3, $4, 'sales_contracts', $5, 'CONTRACTS_SALES', $6, $7, $8, $9, $10, 'Pending Approval', CURRENT_TIMESTAMP)`,
        [
          crypto.randomUUID(),
          String(qt.company_id),
          String(qt.mill_id || 'mill-bally'),
          docNo,
          contractId,
          `Converted Sauda ${docNo} from ${String(qt.document_number)}`,
          req.user!.full_name,
          req.user!.id,
          Number(qt.net_value_inr),
          Number(qt.quantity_mt),
        ]
      );
    });

    await writeAuditLog({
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
  })
);

// =============================================================================
// GENERIC PERMISSION-ENFORCED, COMPANY/MILL-SCOPED CRUD + BUSINESS RULES
// =============================================================================
erpRouter.get(
  '/entities/:entityKey',
  asyncHandler(async (req: VeloraRequest, res) => {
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

    const where: string[] = ['1 = 1'];
    const params: SqlParam[] = [];
    let idx = 1;

    if (cfg.hasCompany) {
      if (!scope.companyIds.length) {
        res.json({ rows: [], total: 0 });
        return;
      }
      where.push(`company_id = ANY($${idx++}::text[])`);
      params.push(scope.companyIds);
    }
    if (cfg.hasMill && req.query.millId && req.query.millId !== 'ALL') {
      where.push(`(mill_id IS NULL OR mill_id = $${idx++})`);
      params.push(String(req.query.millId));
    }
    if (req.query.status && req.query.status !== 'ALL') {
      where.push(`status = $${idx++}`);
      params.push(String(req.query.status));
    }
    const cols = await getTableColumnNames(cfg.table);
    const colSet = new Set(cols);
    if (colSet.has('is_deleted')) {
      where.push(`COALESCE(is_deleted, 0) = 0`);
    }
    const orderBy =
      cfg.key === 'unit_master' || cfg.key === 'units_of_measure'
        ? 'sort_order ASC, name ASC'
        : cfg.key === 'products'
        ? `CASE WHEN status = 'Active' THEN 0 ELSE 1 END ASC, CASE WHEN code ~ '^[0-9]+$' THEN CAST(code AS INTEGER) ELSE 999999 END ASC, name ASC`
        : colSet.has('created_at')
        ? 'created_at DESC NULLS LAST, ctid DESC'
        : 'ctid DESC';

    if (cfg.key === 'packaging_types') {
      const requestedStatus = req.query.status ? String(req.query.status) : 'ALL';
      const pmRes = await listPackingMaster({
        includeInactive: requestedStatus !== 'Active',
        includePackagingTypesFallback: true,
        status: requestedStatus,
      });
      const mapped = mapPackingMasterToPackagingTypes(pmRes.rows);
      res.json({ rows: mapped, total: mapped.length, sourceTable: pmRes.sourceTable });
      return;
    }

    const quotedTable = quoteIdentifier(cfg.table);
    const rowsRes = await query<Record<string, unknown>>(`SELECT * FROM ${quotedTable} WHERE ${where.join(' AND ')} ORDER BY ${orderBy} LIMIT 500`, params);
    if (cfg.key === 'products' && (!req.query.status || req.query.status === 'ALL' || req.query.status === 'Active')) {
      const existingIds = new Set(rowsRes.rows.map((r) => String(r.id || '')));
      const existingCodes = new Set(rowsRes.rows.map((r) => String(r.code || '').toLowerCase()));
      const qualityRows = await listActiveQualities(scope.companyIds[0]);
      const merged = [
        ...qualityRows
          .filter((q) => !existingIds.has(q.id) && !existingCodes.has(q.code.toLowerCase()))
          .map((q) => ({
            ...q,
            company_id: scope.companyIds[0] || 'comp-bjcl',
            status: 'Active',
          })),
        ...rowsRes.rows,
      ];
      res.json({ rows: merged, total: merged.length });
      return;
    }
    res.json({ rows: rowsRes.rows, total: rowsRes.rows.length });
  })
);

erpRouter.post(
  '/entities/:entityKey',
  asyncHandler(async (req: VeloraRequest, res) => {
    const cfg = ENTITY_CONFIGS[req.params.entityKey];
    if (!cfg) {
      res.status(404).json({ error: 'Unknown module entity.' });
      return;
    }
    if (!hasPermission(req.user, cfg.moduleCode, 'add')) {
      res.status(403).json({ error: `Missing add permission for ${cfg.moduleCode}.` });
      return;
    }

    if (cfg.key === 'packaging_types') {
      const b = (req.body || {}) as Record<string, unknown>;
      const packing = String(b.packing || b.name || '').trim();
      const uom = String(b.uom || 'Mtr').trim() || 'Mtr';
      const qty = Number(b.qty ?? b.pieces_per_bale ?? 0);
      if (!packing) {
        res.status(400).json({ error: 'Packing name is required.' });
        return;
      }
      const saved = await createPackingMasterEntry({
        code: b.code ? String(b.code) : undefined,
        uom,
        packing,
        qty: Number.isFinite(qty) && qty >= 0 ? qty : 0,
        standard_bale_weight_kg: b.standard_bale_weight_kg !== undefined ? Number(b.standard_bale_weight_kg) : undefined,
        strapping_spec: b.strapping_spec !== undefined ? String(b.strapping_spec) : undefined,
        moisture_allowance_pct: b.moisture_allowance_pct !== undefined ? Number(b.moisture_allowance_pct) : undefined,
        status: b.status ? String(b.status) : 'Active',
      });
      await writeAuditLog({
        userId: req.user!.id,
        username: req.user!.username,
        action: 'CREATE',
        moduleCode: cfg.moduleCode,
        recordId: saved.id,
        documentNumber: saved.code,
        newValue: saved,
        ipAddress: req.ip,
        requestId: req.requestId,
      });
      res.status(201).json(mapPackingMasterToPackagingTypes([saved])[0]);
      return;
    }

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

    const quotedTable = quoteIdentifier(cfg.table);

    try {
      const created = await runInTransaction(async (tx) => {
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

          const dupCode = await tx.query<{ id: string }>(
            `SELECT id FROM ${quotedTable} WHERE LOWER(TRIM(code)) = LOWER($1) LIMIT 1`,
            [code]
          );
          if (dupCode.rows[0]) {
            throw new Error(`UNIQUE_UNIT: Unit code "${code}" already exists.`);
          }
          const dupName = await tx.query<{ id: string }>(
            `SELECT id FROM ${quotedTable} WHERE LOWER(TRIM(name)) = LOWER($1) LIMIT 1`,
            [name]
          );
          if (dupName.rows[0]) {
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

          if (payload.contract_id) {
            const conRes = await tx.query<{ pending_qty_mt: number; qty_tolerance_pct: number; status: string }>(
              `SELECT pending_qty_mt, qty_tolerance_pct, status FROM sales_contracts WHERE id = $1 FOR UPDATE`,
              [String(payload.contract_id)]
            );
            const con = conRes.rows[0];
            if (!con) throw new Error('Referenced sales contract not found.');
            const maxAllowed = Number(con.pending_qty_mt) * (1 + Number(con.qty_tolerance_pct || 5) / 100);
            if (qty > maxAllowed) {
              throw new Error(`Order quantity (${qty} MT) exceeds contract remaining balance + tolerance (${roundDecimal(maxAllowed)} MT).`);
            }
          }

          const custRes = await tx.query<{ credit_limit_inr: number; credit_exposure_inr: number }>(
            `SELECT credit_limit_inr, credit_exposure_inr FROM customers WHERE id = $1`,
            [String(payload.customer_id)]
          );
          const cust = custRes.rows[0];
          if (cust && Number(cust.credit_limit_inr) > 0 && Number(cust.credit_exposure_inr) + val > Number(cust.credit_limit_inr)) {
            payload.credit_check_status = 'Blocked';
            payload.status = 'On Hold';
          } else {
            payload.credit_check_status = 'Passed';
          }
        }

        if (cfg.key === 'stock_reservations') {
          const qty = Number(payload.reserved_qty_mt) || 0;
          const batchRes = await tx.query<{ available_qty_mt: number; reserved_qty_mt: number }>(
            `SELECT available_qty_mt, reserved_qty_mt FROM inventory_batches WHERE id = $1 FOR UPDATE`,
            [String(payload.batch_id)]
          );
          const batch = batchRes.rows[0];
          if (!batch) throw new Error('Inventory batch not found.');
          if (qty <= 0 || qty > Number(batch.available_qty_mt)) {
            throw new Error(`Insufficient unreserved stock in batch. Available: ${batch.available_qty_mt} MT.`);
          }
          await tx.query(
            `UPDATE inventory_batches
             SET available_qty_mt = ROUND((available_qty_mt - $1)::numeric, 3)::double precision,
                 reserved_qty_mt = ROUND((reserved_qty_mt + $2)::numeric, 3)::double precision
             WHERE id = $3`,
            [qty, qty, String(payload.batch_id)]
          );
        }

        if (cfg.key === 'sales_invoices') {
          if (payload.dispatch_id) {
            const existingInv = await tx.query(
              `SELECT id FROM sales_invoices WHERE dispatch_id = $1 AND COALESCE(is_deleted, 0) = 0`,
              [String(payload.dispatch_id)]
            );
            if (existingInv.rows[0]) throw new Error('An invoice has already been generated for this dispatch.');
          }
          const qty = Number(payload.billed_qty_mt) || 0;
          const rate = Number(payload.rate_per_mt) || 0;
          const disc = Number(payload.discount_value_inr) || 0;
          const frt = Number(payload.freight_charged_inr) || 0;
          const gross = roundDecimal(qty * rate, 2);
          const taxable = roundDecimal(Math.max(0, gross - disc), 2);
          const custRes = await tx.query<{ state: string; segment: string }>(
            `SELECT state, segment FROM customers WHERE id = $1`,
            [String(payload.customer_id)]
          );
          const prod = await resolveQualityRecord(
            payload.product_id ? String(payload.product_id) : null,
            payload.quality_name ? String(payload.quality_name) : null
          );
          const cust = custRes.rows[0];

          const gstPct = payload.sale_channel === 'Export' || cust?.segment === 'Export' ? 0 : Number(prod?.gst_rate_pct ?? 5);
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
            await tx.query(`UPDATE dispatches SET invoiced = 1 WHERE id = $1`, [String(payload.dispatch_id)]);
          }
          await tx.query(
            `UPDATE customers SET credit_exposure_inr = ROUND((COALESCE(credit_exposure_inr, 0) + $1)::numeric, 2)::double precision WHERE id = $2`,
            [Number(payload.total_invoice_inr), String(payload.customer_id)]
          );
        }

        if (cfg.key === 'customer_receipts') {
          const amt = Number(payload.amount_inr) || 0;
          if (amt <= 0) throw new Error('Receipt amount must be positive.');
          payload.created_by = req.user!.username;
          if (payload.invoice_id) {
            const invRes = await tx.query<{ total_invoice_inr: number; paid_amount_inr: number; outstanding_inr: number }>(
              `SELECT total_invoice_inr, paid_amount_inr, outstanding_inr FROM sales_invoices WHERE id = $1 FOR UPDATE`,
              [String(payload.invoice_id)]
            );
            const inv = invRes.rows[0];
            if (!inv) throw new Error('Referenced invoice not found.');
            if (amt > Number(inv.outstanding_inr) + 0.01) {
              throw new Error(`Over-allocation prevented: Receipt ₹${amt} exceeds invoice outstanding ₹${inv.outstanding_inr}.`);
            }
            const newPaid = roundDecimal(Number(inv.paid_amount_inr) + amt, 2);
            const newOs = roundDecimal(Math.max(0, Number(inv.total_invoice_inr) - newPaid), 2);
            const newStatus = newOs <= 0.01 ? 'Paid' : 'Partially Paid';
            await tx.query(
              `UPDATE sales_invoices SET paid_amount_inr = $1, outstanding_inr = $2, status = $3 WHERE id = $4`,
              [newPaid, newOs, newStatus, String(payload.invoice_id)]
            );
            payload.allocated_amount_inr = amt;
            payload.unallocated_amount_inr = 0;
            payload.status = 'Allocated';
          } else {
            payload.allocated_amount_inr = 0;
            payload.unallocated_amount_inr = amt;
          }
          await tx.query(
            `UPDATE customers SET credit_exposure_inr = GREATEST(0, ROUND((COALESCE(credit_exposure_inr, 0) - $1)::numeric, 2))::double precision WHERE id = $2`,
            [amt, String(payload.customer_id)]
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
          const comm =
            basis === 'Percentage'
              ? roundDecimal((sales * rate) / 100, 2)
              : basis === 'Per MT'
              ? roundDecimal(qty * rate, 2)
              : roundDecimal(rate, 2);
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
          const prod = await resolveQualityRecord(String(payload.product_id || ''));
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
          if (payload.government_order_id) {
            const pcsoRes = await tx.query<{
              document_number: string;
              jco_indent_number: string;
              loading_supervision_required: number;
              inote_status: string;
            }>(
              `SELECT document_number, jco_indent_number, loading_supervision_required, inote_status FROM government_orders WHERE id = $1`,
              [String(payload.government_order_id)]
            );
            const pcso = pcsoRes.rows[0];
            if (pcso && Number(pcso.loading_supervision_required) === 1) {
              const pdlscRes = await tx.query<{ id: string; document_number: string }>(
                `SELECT id, document_number FROM pdlsc_certificates WHERE government_order_id = $1 AND status = 'Approved' LIMIT 1`,
                [String(payload.government_order_id)]
              );
              if (!pdlscRes.rows[0]) {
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
            await tx.query(`UPDATE government_orders SET pdlsc_status = $1 WHERE id = $2`, [
              String(payload.status),
              String(payload.government_order_id),
            ]);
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

        const tableCols = await getTableColumnNames(cfg.table, tx);
        const colSet = new Set(tableCols);
        if (colSet.has('created_at') && !payload.created_at) {
          payload.created_at = new Date().toISOString();
        }
        const keys = Object.keys(payload).filter((k) => colSet.has(k) && payload[k] !== undefined && payload[k] !== '');

        const placeholders = keys.map((_, i) => `$${i + 1}`).join(', ');
        const colNames = keys.map((k) => quoteIdentifier(k)).join(', ');
        const vals: SqlParam[] = keys.map((k) => {
          const v = payload[k];
          if (typeof v === 'boolean') return v ? 1 : 0;
          if (v === null || v === undefined) return null;
          if (typeof v === 'number' || typeof v === 'string') return v;
          return String(v);
        });

        const insRes = await tx.query(`INSERT INTO ${quotedTable} (${colNames}) VALUES (${placeholders}) RETURNING *`, vals);

        if (
          ['Pending Approval', 'Submitted'].includes(String(payload.status)) &&
          ['sales_contracts', 'contract_amendments', 'credit_debit_notes'].includes(cfg.key)
        ) {
          await tx.query(
            `INSERT INTO approval_requests (id, company_id, mill_id, document_number, entity_type, entity_id, module_code, title, requested_by, requested_by_id, amount_inr, quantity_mt, status, created_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 'Pending Approval', CURRENT_TIMESTAMP)`,
            [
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
              Number(payload.original_qty_mt || payload.new_qty_mt || 0),
            ]
          );
        }

        return insRes.rows[0];
      });

      await writeAuditLog({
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

      res.status(201).json(created);
    } catch (err: unknown) {
      const pgErr = err as { code?: string; message?: string };
      const msg = pgErr?.message || 'Unable to save record.';
      if (msg.startsWith('UNIQUE_UNIT:')) {
        res.status(409).json({ error: msg.replace('UNIQUE_UNIT:', '').trim() });
        return;
      }
      if (pgErr?.code === '23505' || msg.toLowerCase().includes('unique')) {
        res.status(409).json({ error: `Duplicate record prevented: unique code or document number already exists.` });
        return;
      }
      res.status(400).json({ error: msg });
    }
  })
);

erpRouter.put(
  '/entities/:entityKey/:id',
  asyncHandler(async (req: VeloraRequest, res) => {
    const cfg = ENTITY_CONFIGS[req.params.entityKey];
    if (!cfg) {
      res.status(404).json({ error: 'Unknown module entity.' });
      return;
    }
    if (!hasPermission(req.user, cfg.moduleCode, 'edit') && !hasPermission(req.user, cfg.moduleCode, 'update')) {
      res.status(403).json({ error: `Missing edit permission for ${cfg.moduleCode}.` });
      return;
    }

    if (cfg.key === 'packaging_types') {
      const b = (req.body || {}) as Record<string, unknown>;
      const result = await updatePackingMasterEntry(req.params.id, {
        code: b.code !== undefined ? String(b.code) : undefined,
        uom: b.uom !== undefined ? String(b.uom) : undefined,
        packing: b.packing !== undefined ? String(b.packing) : b.name !== undefined ? String(b.name) : undefined,
        qty: b.qty !== undefined ? Number(b.qty) : b.pieces_per_bale !== undefined ? Number(b.pieces_per_bale) : undefined,
        standard_bale_weight_kg: b.standard_bale_weight_kg !== undefined ? Number(b.standard_bale_weight_kg) : undefined,
        strapping_spec: b.strapping_spec !== undefined ? String(b.strapping_spec) : undefined,
        moisture_allowance_pct: b.moisture_allowance_pct !== undefined ? Number(b.moisture_allowance_pct) : undefined,
        status: b.status !== undefined ? String(b.status) : undefined,
      });
      if (!result) {
        res.status(404).json({ error: 'Record not found.' });
        return;
      }
      await writeAuditLog({
        userId: req.user!.id,
        username: req.user!.username,
        action: 'UPDATE',
        moduleCode: cfg.moduleCode,
        recordId: result.updated.id,
        documentNumber: result.updated.code,
        previousValue: result.previous,
        newValue: result.updated,
        ipAddress: req.ip,
        requestId: req.requestId,
      });
      res.json(mapPackingMasterToPackagingTypes([result.updated])[0]);
      return;
    }

    const quotedTable = quoteIdentifier(cfg.table);
    const existingRes = await query<Record<string, unknown>>(`SELECT * FROM ${quotedTable} WHERE id = $1`, [req.params.id]);
    const existing = existingRes.rows[0];
    if (!existing) {
      res.status(404).json({ error: 'Record not found.' });
      return;
    }
    if (cfg.hasCompany && !req.user!.allowedCompanyIds.includes(String(existing.company_id))) {
      res.status(403).json({ error: 'Record belongs to an unauthorised company.' });
      return;
    }

    if (cfg.key === 'sales_invoices' && Number(existing.is_posted) === 1) {
      res.status(400).json({ error: 'Posted sales invoices are immutable. Issue a Credit Note or Debit Note for adjustments.' });
      return;
    }

    const body = { ...(req.body || {}) } as Record<string, unknown>;
    delete body.id;
    delete body.created_at;

    const tableCols = await getTableColumnNames(cfg.table);
    const colSet = new Set(tableCols);
    const keys = Object.keys(body).filter((k) => colSet.has(k) && body[k] !== undefined);
    if (!keys.length) {
      res.status(400).json({ error: 'No valid fields provided for update.' });
      return;
    }

    try {
      const updated = await runInTransaction(async (tx) => {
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

          const dupCode = await tx.query<{ id: string }>(
            `SELECT id FROM ${quotedTable} WHERE LOWER(TRIM(code)) = LOWER($1) AND id != $2 LIMIT 1`,
            [nextCode, req.params.id]
          );
          if (dupCode.rows[0]) {
            throw new Error(`UNIQUE_UNIT: Unit code "${nextCode}" already exists.`);
          }
          const dupName = await tx.query<{ id: string }>(
            `SELECT id FROM ${quotedTable} WHERE LOWER(TRIM(name)) = LOWER($1) AND id != $2 LIMIT 1`,
            [nextName, req.params.id]
          );
          if (dupName.rows[0]) {
            throw new Error(`UNIQUE_UNIT: Unit name "${nextName}" already exists.`);
          }
        }

        if (cfg.key === 'stock_reservations' && existing.status === 'Active' && (body.status === 'Released' || body.status === 'Cancelled')) {
          await tx.query(
            `UPDATE inventory_batches
             SET available_qty_mt = ROUND((available_qty_mt + $1)::numeric, 3)::double precision,
                 reserved_qty_mt = GREATEST(0, ROUND((reserved_qty_mt - $2)::numeric, 3))::double precision
             WHERE id = $3`,
            [Number(existing.reserved_qty_mt), Number(existing.reserved_qty_mt), String(existing.batch_id)]
          );
        }

        const setClause = keys.map((k, i) => `${quoteIdentifier(k)} = $${i + 1}`).join(', ');
        const vals: SqlParam[] = keys.map((k) => {
          const v = body[k];
          if (typeof v === 'boolean') return v ? 1 : 0;
          if (v === '' || v === null || v === undefined) return null;
          if (typeof v === 'number' || typeof v === 'string') return v;
          return String(v);
        });
        vals.push(req.params.id);

        const updRes = await tx.query(`UPDATE ${quotedTable} SET ${setClause} WHERE id = $${vals.length} RETURNING *`, vals);
        return updRes.rows[0];
      });

      await writeAuditLog({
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

      res.json(updated);
    } catch (err: unknown) {
      const pgErr = err as { code?: string; message?: string };
      const msg = pgErr?.message || 'Update failed.';
      if (msg.startsWith('UNIQUE_UNIT:') || pgErr?.code === '23505' || msg.toLowerCase().includes('unique')) {
        res.status(409).json({ error: msg.replace('UNIQUE_UNIT:', '').trim() });
        return;
      }
      res.status(400).json({ error: msg });
    }
  })
);

erpRouter.delete(
  '/entities/:entityKey/:id',
  asyncHandler(async (req: VeloraRequest, res) => {
    const cfg = ENTITY_CONFIGS[req.params.entityKey];
    if (!cfg) {
      res.status(404).json({ error: 'Unknown module entity.' });
      return;
    }
    if (!hasPermission(req.user, cfg.moduleCode, 'delete')) {
      res.status(403).json({ error: `Missing delete permission for ${cfg.moduleCode}.` });
      return;
    }

    if (cfg.key === 'packaging_types') {
      const deleted = await deletePackingMasterEntry(req.params.id);
      if (!deleted) {
        res.status(404).json({ error: 'Record not found.' });
        return;
      }
      await writeAuditLog({
        userId: req.user!.id,
        username: req.user!.username,
        action: 'DELETE',
        moduleCode: cfg.moduleCode,
        recordId: deleted.id,
        documentNumber: deleted.code,
        previousValue: deleted,
        ipAddress: req.ip,
        requestId: req.requestId,
      });
      res.json({ deleted: true, id: deleted.id });
      return;
    }

    const quotedTable = quoteIdentifier(cfg.table);
    const existingRes = await query<Record<string, unknown>>(`SELECT * FROM ${quotedTable} WHERE id = $1`, [req.params.id]);
    const existing = existingRes.rows[0];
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
      const checks: Array<{ sql: string; params: SqlParam[] }> = [
        {
          sql: `SELECT COUNT(*)::int AS cnt FROM sales_invoices WHERE LOWER(COALESCE(packing_unit,'')) IN ($1, $2) OR LOWER(COALESCE(unit_name,'')) IN ($1, $2) OR LOWER(COALESCE(quantity_unit,'')) IN ($1, $2)`,
          params: [code, name],
        },
        {
          sql: `SELECT COUNT(*)::int AS cnt FROM proforma_invoices WHERE LOWER(COALESCE(qty_uom,'')) IN ($1, $2) OR LOWER(COALESCE(rate_per_uom,'')) IN ($1, $2)`,
          params: [code, name],
        },
        {
          sql: `SELECT COUNT(*)::int AS cnt FROM sales_allocations WHERE LOWER(COALESCE(quantity_uom,'')) IN ($1, $2) OR LOWER(COALESCE(converted_uom,'')) IN ($1, $2)`,
          params: [code, name],
        },
        {
          sql: `SELECT COUNT(*)::int AS cnt FROM sales_contracts WHERE LOWER(COALESCE(uom,'')) IN ($1, $2) OR LOWER(COALESCE(allocation_uom,'')) IN ($1, $2)`,
          params: [code, name],
        },
        {
          sql: `SELECT COUNT(*)::int AS cnt FROM products WHERE LOWER(COALESCE(primary_uom,'')) IN ($1, $2) OR LOWER(COALESCE(secondary_uom,'')) IN ($1, $2)`,
          params: [code, name],
        },
        {
          sql: `SELECT COUNT(*)::int AS cnt FROM pack_stock_entries WHERE LOWER(COALESCE(unit_uom,'')) IN ($1, $2) OR LOWER(COALESCE(qty_myp_uom,'')) IN ($1, $2)`,
          params: [code, name],
        },
      ];
      for (const c of checks) {
        const rowRes = await query<{ cnt: number }>(c.sql, c.params);
        if (Number(rowRes.rows[0]?.cnt ?? 0) > 0) {
          res.status(409).json({
            error: `Unit "${String(existing.name || existing.code)}" is referenced by existing records and cannot be deleted. Deactivate it instead.`,
          });
          return;
        }
      }
    }

    try {
      const delRes = await query(`DELETE FROM ${quotedTable} WHERE id = $1`, [req.params.id]);
      if (!delRes.rowCount) {
        res.status(404).json({ error: 'Record not found.' });
        return;
      }
      await writeAuditLog({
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
  })
);
