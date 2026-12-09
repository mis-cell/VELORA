import { query, type SqlParam } from '../db/connection.ts';
import { roundDecimal, safePercentage } from '../../shared/formatters.ts';
import { buildQualityLookupMap } from './qualityMaster.ts';

export interface ScopeFilter {
  companyIds: string[];
  millIds: string[];
  startDate?: string;
  endDate?: string;
  customerId?: string;
  brokerId?: string;
  productId?: string;
}

export interface PercentageMetricItem {
  id: number;
  category: 'Sales & Contract' | 'Customer & Broker' | 'Financial & Commercial' | 'Corporate & Jute Industry';
  name: string;
  formula: string;
  numeratorLabel: string;
  numeratorValue: number;
  denominatorLabel: string;
  denominatorValue: number;
  unit: string;
  valuePct: number | null;
  dataSource: string;
  eligiblePopulation: string;
}

function buildAnyClause(values: string[], column: string, startIdx: number): { clause: string; params: SqlParam[]; nextIdx: number } {
  if (!values.length) {
    return { clause: '1 = 0', params: [], nextIdx: startIdx };
  }
  return { clause: `${column} = ANY($${startIdx}::text[])`, params: [values], nextIdx: startIdx + 1 };
}

function applyScope(
  filter: ScopeFilter,
  companyCol: string,
  millCol?: string,
  dateCol?: string,
  startIdx = 1
): { whereSql: string; params: SqlParam[]; nextIdx: number } {
  const parts: string[] = [];
  const params: SqlParam[] = [];
  let idx = startIdx;

  const comp = buildAnyClause(filter.companyIds, companyCol, idx);
  parts.push(comp.clause);
  params.push(...comp.params);
  idx = comp.nextIdx;

  if (millCol && filter.millIds.length > 0) {
    const mill = buildAnyClause(filter.millIds, millCol, idx);
    parts.push(`(${millCol} IS NULL OR ${mill.clause})`);
    params.push(...mill.params);
    idx = mill.nextIdx;
  }

  if (dateCol && filter.startDate) {
    parts.push(`${dateCol} >= $${idx++}`);
    params.push(filter.startDate);
  }
  if (dateCol && filter.endDate) {
    parts.push(`${dateCol} <= $${idx++}`);
    params.push(filter.endDate);
  }

  return { whereSql: parts.join(' AND '), params, nextIdx: idx };
}

/**
 * Computes Executive Dashboard KPIs & Charts directly from PostgreSQL database transactions.
 * STRICT EXCLUSION: Contains ZERO Gross Profit Margin or Net Profit Margin calculations.
 */
export async function computeExecutiveDashboard(filter: ScopeFilter) {
  const invScope = applyScope(filter, 'i.company_id', 'i.mill_id', 'i.invoice_date');
  const conScope = applyScope(filter, 'c.company_id', 'c.mill_id', 'c.contract_date');
  const rcpScope = applyScope(filter, 'r.company_id', 'r.mill_id', 'r.receipt_date');
  const tgtScope = applyScope(filter, 't.company_id', 't.mill_id');

  const millInvScope = applyScope(filter, 'i.company_id', 'i.mill_id', 'i.invoice_date', 1);
  const millCompScope = buildAnyClause(filter.companyIds, 'm.company_id', millInvScope.nextIdx);
  const pendingCompScope = buildAnyClause(filter.companyIds, 'company_id', 1);

  const [
    invAggRes,
    conAggRes,
    rcpAggRes,
    tgtAggRes,
    monthlyTrendsRes,
    millPerformanceRes,
    customerPerformanceRes,
    brokerPerformanceRes,
    productPerformanceRes,
    pendingApprovalsRes,
    qualityMap,
  ] = await Promise.all([
    query<Record<string, number>>(
      `SELECT
        COALESCE(SUM(i.billed_qty_mt), 0)::double precision AS sales_qty_mt,
        COALESCE(SUM(i.total_invoice_inr), 0)::double precision AS sales_value_inr,
        COALESCE(SUM(i.taxable_value_inr), 0)::double precision AS net_sales_inr,
        COALESCE(SUM(i.outstanding_inr), 0)::double precision AS outstanding_inr,
        COALESCE(SUM(CASE WHEN i.status = 'Overdue' OR (i.outstanding_inr > 0 AND i.due_date < TO_CHAR(CURRENT_DATE, 'YYYY-MM-DD')) THEN i.outstanding_inr ELSE 0 END), 0)::double precision AS overdue_receivable_inr,
        COALESCE(SUM(CASE WHEN i.sale_channel = 'Domestic' THEN i.total_invoice_inr ELSE 0 END), 0)::double precision AS domestic_sales_inr,
        COALESCE(SUM(CASE WHEN i.sale_channel = 'Export' THEN i.total_invoice_inr ELSE 0 END), 0)::double precision AS export_sales_inr,
        COALESCE(SUM(CASE WHEN i.sale_channel = 'Government' THEN i.total_invoice_inr ELSE 0 END), 0)::double precision AS govt_sales_inr,
        COUNT(*)::int AS invoice_count
       FROM sales_invoices i
       WHERE i.status != 'Cancelled' AND COALESCE(i.is_deleted, 0) = 0 AND ${invScope.whereSql}`,
      invScope.params
    ),
    query<Record<string, number>>(
      `SELECT
        COALESCE(SUM(c.net_contract_qty_mt), 0)::double precision AS contract_qty_mt,
        COALESCE(SUM(c.delivered_qty_mt), 0)::double precision AS delivered_qty_mt,
        COALESCE(SUM(c.pending_qty_mt), 0)::double precision AS pending_qty_mt,
        COALESCE(SUM(CASE WHEN c.pending_qty_mt > 0 AND c.valid_to < TO_CHAR(CURRENT_DATE, 'YYYY-MM-DD') AND c.status NOT IN ('Cancelled', 'Closed', 'Completed') THEN c.pending_qty_mt ELSE 0 END), 0)::double precision AS overdue_qty_mt,
        COALESCE(SUM(c.total_value_inr), 0)::double precision AS contract_value_inr,
        COUNT(*)::int AS contract_count
       FROM sales_contracts c
       WHERE c.status NOT IN ('Cancelled', 'Rejected') AND ${conScope.whereSql}`,
      conScope.params
    ),
    query<{ collected_inr: number }>(
      `SELECT COALESCE(SUM(r.amount_inr), 0)::double precision AS collected_inr
       FROM customer_receipts r
       WHERE r.status != 'Reversed' AND ${rcpScope.whereSql}`,
      rcpScope.params
    ),
    query<{ target_value_inr: number; target_qty_mt: number }>(
      `SELECT COALESCE(SUM(t.target_value_inr), 0)::double precision AS target_value_inr,
              COALESCE(SUM(t.target_qty_mt), 0)::double precision AS target_qty_mt
       FROM sales_targets t
       WHERE t.target_dimension = 'Mill' AND ${tgtScope.whereSql}`,
      tgtScope.params
    ),
    query(
      `SELECT
        substr(i.invoice_date, 1, 7) AS month,
        ROUND(COALESCE(SUM(i.billed_qty_mt), 0)::numeric, 2)::double precision AS qty_mt,
        ROUND(COALESCE(SUM(i.total_invoice_inr), 0)::numeric, 2)::double precision AS sales_inr,
        ROUND(COALESCE(SUM(CASE WHEN i.sale_channel = 'Domestic' THEN i.total_invoice_inr ELSE 0 END), 0)::numeric, 2)::double precision AS domestic_inr,
        ROUND(COALESCE(SUM(CASE WHEN i.sale_channel = 'Export' THEN i.total_invoice_inr ELSE 0 END), 0)::numeric, 2)::double precision AS export_inr,
        ROUND(COALESCE(SUM(CASE WHEN i.sale_channel = 'Government' THEN i.total_invoice_inr ELSE 0 END), 0)::numeric, 2)::double precision AS govt_inr
       FROM sales_invoices i
       WHERE i.status != 'Cancelled' AND COALESCE(i.is_deleted, 0) = 0 AND ${invScope.whereSql}
       GROUP BY substr(i.invoice_date, 1, 7)
       ORDER BY month ASC`,
      invScope.params
    ),
    query(
      `SELECT
        m.id, m.code, m.name,
        ROUND(COALESCE(SUM(i.billed_qty_mt), 0)::numeric, 2)::double precision AS qty_mt,
        ROUND(COALESCE(SUM(i.total_invoice_inr), 0)::numeric, 2)::double precision AS sales_inr,
        ROUND(COALESCE(SUM(i.outstanding_inr), 0)::numeric, 2)::double precision AS outstanding_inr
       FROM mills m
       LEFT JOIN sales_invoices i ON i.mill_id = m.id AND i.status != 'Cancelled' AND COALESCE(i.is_deleted, 0) = 0 AND ${millInvScope.whereSql}
       WHERE ${millCompScope.clause}
       GROUP BY m.id, m.code, m.name
       ORDER BY sales_inr DESC`,
      [...millInvScope.params, ...millCompScope.params]
    ),
    query(
      `SELECT
        cu.id, cu.code, cu.name, cu.segment,
        ROUND(COALESCE(SUM(i.billed_qty_mt), 0)::numeric, 2)::double precision AS qty_mt,
        ROUND(COALESCE(SUM(i.total_invoice_inr), 0)::numeric, 2)::double precision AS sales_inr,
        ROUND(COALESCE(SUM(i.outstanding_inr), 0)::numeric, 2)::double precision AS outstanding_inr,
        cu.credit_limit_inr
       FROM customers cu
       JOIN sales_invoices i ON i.customer_id = cu.id AND i.status != 'Cancelled' AND COALESCE(i.is_deleted, 0) = 0 AND ${invScope.whereSql}
       GROUP BY cu.id, cu.code, cu.name, cu.segment, cu.credit_limit_inr
       ORDER BY sales_inr DESC
       LIMIT 8`,
      invScope.params
    ),
    query(
      `SELECT
        b.id, b.code, b.name,
        ROUND(COALESCE(SUM(c.net_contract_qty_mt), 0)::numeric, 2)::double precision AS contracted_qty_mt,
        ROUND(COALESCE(SUM(c.delivered_qty_mt), 0)::numeric, 2)::double precision AS delivered_qty_mt,
        ROUND(COALESCE(SUM(c.total_value_inr), 0)::numeric, 2)::double precision AS contract_value_inr
       FROM brokers b
       LEFT JOIN sales_contracts c ON c.broker_id = b.id AND c.status NOT IN ('Cancelled', 'Rejected') AND ${conScope.whereSql}
       GROUP BY b.id, b.code, b.name
       ORDER BY contract_value_inr DESC`,
      conScope.params
    ),
    query<Record<string, unknown>>(
      `SELECT
        COALESCE(NULLIF(i.product_id, ''), p.id, 'UNKNOWN') AS id,
        COALESCE(p.code, NULLIF(i.product_id, ''), 'NA') AS code,
        MAX(COALESCE(NULLIF(i.quality_name, ''), p.name, '')) AS name,
        COALESCE(p.category, 'Jute') AS category,
        ROUND(COALESCE(SUM(i.billed_qty_mt), 0)::numeric, 2)::double precision AS qty_mt,
        ROUND(COALESCE(SUM(i.total_invoice_inr), 0)::numeric, 2)::double precision AS sales_inr
       FROM sales_invoices i
       LEFT JOIN products p ON p.id = i.product_id
       WHERE i.status != 'Cancelled' AND COALESCE(i.is_deleted, 0) = 0 AND ${invScope.whereSql}
       GROUP BY COALESCE(NULLIF(i.product_id, ''), p.id, 'UNKNOWN'), COALESCE(p.code, NULLIF(i.product_id, ''), 'NA'), COALESCE(p.category, 'Jute')
       ORDER BY sales_inr DESC`,
      invScope.params
    ),
    query<{ cnt: number }>(
      `SELECT COUNT(*)::int AS cnt FROM approval_requests
       WHERE status = 'Pending Approval' AND ${pendingCompScope.clause}`,
      pendingCompScope.params
    ),
    buildQualityLookupMap(),
  ]);

  const invAgg = invAggRes.rows[0] || {};
  const conAgg = conAggRes.rows[0] || {};
  const rcpAgg = rcpAggRes.rows[0] || { collected_inr: 0 };
  const tgtAgg = tgtAggRes.rows[0] || { target_value_inr: 0, target_qty_mt: 0 };
  const pendingApprovals = pendingApprovalsRes.rows[0] || { cnt: 0 };

  const fulfilmentPct = safePercentage(Number(conAgg.delivered_qty_mt || 0), Number(conAgg.contract_qty_mt || 0));
  const targetAchievementPct = safePercentage(Number(invAgg.sales_value_inr || 0), Number(tgtAgg.target_value_inr || 0));
  const collectionPct = safePercentage(Number(rcpAgg.collected_inr || 0), Number(invAgg.sales_value_inr || 0));

  return {
    refreshedAt: new Date().toISOString(),
    kpis: {
      salesQtyMt: roundDecimal(invAgg.sales_qty_mt, 2),
      salesValueInr: roundDecimal(invAgg.sales_value_inr, 2),
      contractQtyMt: roundDecimal(conAgg.contract_qty_mt, 2),
      deliveredQtyMt: roundDecimal(conAgg.delivered_qty_mt, 2),
      pendingQtyMt: roundDecimal(conAgg.pending_qty_mt, 2),
      overdueQtyMt: roundDecimal(conAgg.overdue_qty_mt, 2),
      outstandingInr: roundDecimal(invAgg.outstanding_inr, 2),
      overdueReceivableInr: roundDecimal(invAgg.overdue_receivable_inr, 2),
      paymentCollectionInr: roundDecimal(rcpAgg.collected_inr, 2),
      targetValueInr: roundDecimal(tgtAgg.target_value_inr, 2),
      targetAchievementPct,
      contractFulfilmentPct: fulfilmentPct,
      collectionPct,
      domesticSalesInr: roundDecimal(invAgg.domestic_sales_inr, 2),
      exportSalesInr: roundDecimal(invAgg.export_sales_inr, 2),
      govtSalesInr: roundDecimal(invAgg.govt_sales_inr, 2),
      pendingApprovalsCount: Number(pendingApprovals.cnt || 0),
      activeContractCount: Number(conAgg.contract_count || 0),
      invoiceCount: Number(invAgg.invoice_count || 0),
    },
    channelMix: [
      { channel: 'Domestic', valueInr: roundDecimal(invAgg.domestic_sales_inr, 2), sharePct: safePercentage(Number(invAgg.domestic_sales_inr || 0), Number(invAgg.sales_value_inr || 0)) },
      { channel: 'Export', valueInr: roundDecimal(invAgg.export_sales_inr, 2), sharePct: safePercentage(Number(invAgg.export_sales_inr || 0), Number(invAgg.sales_value_inr || 0)) },
      { channel: 'Government', valueInr: roundDecimal(invAgg.govt_sales_inr, 2), sharePct: safePercentage(Number(invAgg.govt_sales_inr || 0), Number(invAgg.sales_value_inr || 0)) },
    ],
    monthlyTrends: monthlyTrendsRes.rows,
    millPerformance: millPerformanceRes.rows,
    customerPerformance: customerPerformanceRes.rows,
    brokerPerformance: brokerPerformanceRes.rows,
    productPerformance: productPerformanceRes.rows.map((r) => {
      const q = qualityMap.get(String(r.id || '')) || qualityMap.get(String(r.code || ''));
      return {
        ...r,
        code: q?.code || r.code,
        name: r.name || q?.name || String(r.id || 'Jute Quality'),
        category: q?.category || r.category || 'Jute',
      };
    }),
  };
}

/**
 * Computes ALL 50 Advanced Percentage Analysis KPIs (#121–#170) strictly from PostgreSQL transactions.
 * - Zero denominator returns null (displayed as N/A)
 * - Totals computed from underlying sums, never averaging percentages
 * - ZERO Gross Profit Margin % or Net Profit Margin %
 */
export async function compute50PercentageAnalytics(filter: ScopeFilter): Promise<{
  refreshedAt: string;
  reportingDate: string;
  metrics: PercentageMetricItem[];
}> {
  const conScope = applyScope(filter, 'c.company_id', 'c.mill_id', 'c.contract_date');
  const ordScope = applyScope(filter, 'o.company_id', 'o.mill_id', 'o.order_date');
  const dspScope = applyScope(filter, 'd.company_id', 'd.mill_id', 'd.dispatch_date');
  const invScope = applyScope(filter, 'i.company_id', 'i.mill_id', 'i.invoice_date');
  const rcpScope = applyScope(filter, 'r.company_id', 'r.mill_id', 'r.receipt_date');
  const compOnly = buildAnyClause(filter.companyIds, 'company_id', 1);
  const cScopeAlias = buildAnyClause(filter.companyIds, 'c.company_id', 1);

  const [
    conRes,
    ordRes,
    dspRes,
    invRes,
    tgtRes,
    qtRes,
    enqRes,
    tndRes,
    custRes,
    topCustomerRes,
    topMillRes,
    topProductRes,
    topGradeRes,
    brkCommRes,
    retRes,
    qualRes,
    cmpRes,
    prodRes,
    capRes,
    stockRes,
    advRes,
    wbRes,
    topCustContractRes,
    qualityMap,
  ] = await Promise.all([
    query<Record<string, number>>(
      `SELECT
        COALESCE(SUM(c.original_qty_mt), 0)::double precision AS original_qty,
        COALESCE(SUM(c.net_contract_qty_mt), 0)::double precision AS net_qty,
        COALESCE(SUM(c.delivered_qty_mt), 0)::double precision AS delivered_qty,
        COALESCE(SUM(c.pending_qty_mt), 0)::double precision AS pending_qty,
        COALESCE(SUM(c.cancelled_qty_mt), 0)::double precision AS cancelled_qty,
        COALESCE(SUM(CASE WHEN c.pending_qty_mt > 0 AND c.valid_to < TO_CHAR(CURRENT_DATE, 'YYYY-MM-DD') AND c.status NOT IN ('Cancelled','Closed','Completed') THEN c.pending_qty_mt ELSE 0 END), 0)::double precision AS overdue_qty,
        COALESCE(SUM(CASE WHEN c.broker_id IS NOT NULL THEN c.delivered_qty_mt ELSE 0 END), 0)::double precision AS broker_delivered,
        COALESCE(SUM(CASE WHEN c.broker_id IS NOT NULL THEN c.pending_qty_mt ELSE 0 END), 0)::double precision AS broker_pending,
        COALESCE(SUM(CASE WHEN c.broker_id IS NOT NULL THEN c.net_contract_qty_mt ELSE 0 END), 0)::double precision AS broker_net,
        COALESCE(SUM(CASE WHEN c.contract_type = 'Government' THEN c.delivered_qty_mt ELSE 0 END), 0)::double precision AS govt_delivered,
        COALESCE(SUM(CASE WHEN c.contract_type = 'Government' THEN c.net_contract_qty_mt ELSE 0 END), 0)::double precision AS govt_net,
        COALESCE(SUM(c.total_value_inr), 0)::double precision AS total_contract_value,
        COALESCE(SUM(c.rate_per_mt * c.net_contract_qty_mt), 0)::double precision AS actual_rate_weighted,
        COALESCE(SUM(c.benchmark_rate_inr * c.net_contract_qty_mt), 0)::double precision AS bench_rate_weighted
       FROM sales_contracts c
       WHERE c.status != 'Rejected' AND ${conScope.whereSql}`,
      conScope.params
    ),
    query<Record<string, number>>(
      `SELECT
        COALESCE(SUM(o.ordered_qty_mt), 0)::double precision AS total_ordered,
        COALESCE(SUM(o.open_qty_mt), 0)::double precision AS open_qty,
        COALESCE(SUM(CASE WHEN o.delivered_on_time = 1 AND o.delivered_in_full = 1 THEN 1 ELSE 0 END), 0)::int AS otif_orders,
        COALESCE(SUM(CASE WHEN o.delivered_on_time IS NOT NULL THEN 1 ELSE 0 END), 0)::int AS eligible_otif_orders,
        COALESCE(SUM(CASE WHEN o.status IN ('Completed','Partially Dispatched') THEN 1 ELSE 0 END), 0)::int AS delivered_orders
       FROM sales_orders o
       WHERE o.status != 'Cancelled' AND ${ordScope.whereSql}`,
      ordScope.params
    ),
    query<Record<string, number>>(
      `SELECT
        COALESCE(SUM(CASE WHEN d.delivered_on_time = 1 THEN 1 ELSE 0 END), 0)::int AS on_time_deliveries,
        COUNT(*)::int AS total_deliveries,
        COALESCE(SUM(d.planned_qty_mt), 0)::double precision AS planned_qty,
        COALESCE(SUM(d.dispatched_qty_mt), 0)::double precision AS actual_dispatch_qty,
        COALESCE(SUM(d.shortage_qty_mt), 0)::double precision AS shortage_qty,
        COALESCE(SUM(d.excess_qty_mt), 0)::double precision AS excess_qty,
        COALESCE(SUM(d.actual_freight_inr), 0)::double precision AS freight_cost
       FROM dispatches d
       WHERE d.status != 'Cancelled' AND ${dspScope.whereSql}`,
      dspScope.params
    ),
    query<Record<string, number>>(
      `SELECT
        COALESCE(SUM(i.total_invoice_inr), 0)::double precision AS total_billed,
        COALESCE(SUM(i.taxable_value_inr), 0)::double precision AS net_sales,
        COALESCE(SUM(i.gross_value_inr), 0)::double precision AS pre_discount,
        COALESCE(SUM(i.discount_value_inr), 0)::double precision AS total_discount,
        COALESCE(SUM(i.paid_amount_inr), 0)::double precision AS collected_on_inv,
        COALESCE(SUM(i.outstanding_inr), 0)::double precision AS total_outstanding,
        COALESCE(SUM(CASE WHEN i.status = 'Overdue' OR (i.outstanding_inr > 0 AND i.due_date < TO_CHAR(CURRENT_DATE, 'YYYY-MM-DD')) THEN i.outstanding_inr ELSE 0 END), 0)::double precision AS overdue_ar,
        COALESCE(SUM(i.cogs_inr), 0)::double precision AS total_cogs,
        COALESCE(SUM(CASE WHEN i.broker_id IS NOT NULL THEN i.total_invoice_inr ELSE 0 END), 0)::double precision AS broker_sales,
        COALESCE(SUM(CASE WHEN i.broker_id IS NOT NULL THEN i.taxable_value_inr ELSE 0 END), 0)::double precision AS broker_net_sales,
        COALESCE(SUM(CASE WHEN i.sale_channel = 'Export' THEN i.total_invoice_inr ELSE 0 END), 0)::double precision AS export_sales,
        COALESCE(SUM(CASE WHEN i.sale_channel = 'Domestic' THEN i.total_invoice_inr ELSE 0 END), 0)::double precision AS domestic_sales,
        COALESCE(SUM(CASE WHEN i.sale_channel = 'Government' THEN i.total_invoice_inr ELSE 0 END), 0)::double precision AS govt_sales,
        COALESCE(SUM(CASE WHEN substr(i.invoice_date,1,7) IN ('2026-10','2026-11') THEN i.total_invoice_inr ELSE 0 END), 0)::double precision AS current_period_sales,
        COALESCE(SUM(CASE WHEN substr(i.invoice_date,1,7) IN ('2026-08','2026-09') THEN i.total_invoice_inr ELSE 0 END), 0)::double precision AS prev_period_sales
       FROM sales_invoices i
       WHERE i.status != 'Cancelled' AND COALESCE(i.is_deleted, 0) = 0 AND ${invScope.whereSql}`,
      invScope.params
    ),
    query<{ target_val: number }>(
      `SELECT COALESCE(SUM(target_value_inr), 0)::double precision AS target_val
       FROM sales_targets WHERE target_dimension = 'Mill' AND ${compOnly.clause}`,
      compOnly.params
    ),
    query<{ converted: number; total: number }>(
      `SELECT
        COALESCE(SUM(CASE WHEN status = 'Converted' THEN 1 ELSE 0 END), 0)::int AS converted,
        COUNT(*)::int AS total
       FROM quotations WHERE status != 'Draft' AND ${compOnly.clause}`,
      compOnly.params
    ),
    query<{ converted: number; total: number }>(
      `SELECT
        COALESCE(SUM(CASE WHEN status = 'Converted' THEN 1 ELSE 0 END), 0)::int AS converted,
        COUNT(*)::int AS total
       FROM enquiries WHERE status != 'Cancelled' AND ${compOnly.clause}`,
      compOnly.params
    ),
    query<{ won: number; decided: number }>(
      `SELECT
        COALESCE(SUM(CASE WHEN status = 'Awarded' THEN 1 ELSE 0 END), 0)::int AS won,
        COALESCE(SUM(CASE WHEN status IN ('Awarded','Lost') THEN 1 ELSE 0 END), 0)::int AS decided
       FROM tenders WHERE ${compOnly.clause}`,
      compOnly.params
    ),
    query<Record<string, number>>(
      `SELECT
        COUNT(*)::int AS total_customers,
        COALESCE(SUM(retained_from_prior_fy), 0)::int AS retained_customers,
        COALESCE(SUM(credit_exposure_inr), 0)::double precision AS total_exposure,
        COALESCE(SUM(credit_limit_inr), 0)::double precision AS total_limit
       FROM customers WHERE ${compOnly.clause}`,
      compOnly.params
    ),
    query<{ name: string; val: number }>(
      `SELECT cu.name, COALESCE(SUM(i.total_invoice_inr), 0)::double precision AS val
       FROM customers cu JOIN sales_invoices i ON i.customer_id = cu.id
       WHERE i.status != 'Cancelled' AND COALESCE(i.is_deleted, 0) = 0 AND ${invScope.whereSql}
       GROUP BY cu.id, cu.name ORDER BY val DESC LIMIT 1`,
      invScope.params
    ),
    query<{ name: string; val: number }>(
      `SELECT m.name, COALESCE(SUM(i.total_invoice_inr), 0)::double precision AS val
       FROM mills m JOIN sales_invoices i ON i.mill_id = m.id
       WHERE i.status != 'Cancelled' AND COALESCE(i.is_deleted, 0) = 0 AND ${invScope.whereSql}
       GROUP BY m.id, m.name ORDER BY val DESC LIMIT 1`,
      invScope.params
    ),
    query<{ product_id: string | null; name: string; val: number }>(
      `SELECT COALESCE(NULLIF(i.product_id, ''), p.id) AS product_id,
              MAX(COALESCE(NULLIF(i.quality_name, ''), p.name, '')) AS name,
              COALESCE(SUM(i.total_invoice_inr), 0)::double precision AS val
       FROM sales_invoices i LEFT JOIN products p ON p.id = i.product_id
       WHERE i.status != 'Cancelled' AND COALESCE(i.is_deleted, 0) = 0 AND ${invScope.whereSql}
       GROUP BY COALESCE(NULLIF(i.product_id, ''), p.id) ORDER BY val DESC LIMIT 1`,
      invScope.params
    ),
    query<{ name: string; val: number }>(
      `SELECT g.name, COALESCE(SUM(i.total_invoice_inr), 0)::double precision AS val
       FROM product_grades g
       JOIN products p ON p.grade_id = g.id
       JOIN sales_invoices i ON i.product_id = p.id
       WHERE i.status != 'Cancelled' AND COALESCE(i.is_deleted, 0) = 0 AND ${invScope.whereSql}
       GROUP BY g.id, g.name ORDER BY val DESC LIMIT 1`,
      invScope.params
    ),
    query<{ comm: number }>(
      `SELECT COALESCE(SUM(commission_amount_inr), 0)::double precision AS comm
       FROM broker_commission_accruals WHERE status != 'Cancelled' AND ${compOnly.clause}`,
      compOnly.params
    ),
    query<Record<string, number>>(
      `SELECT
        COALESCE(SUM(returned_qty_mt), 0)::double precision AS returned_qty,
        COALESCE(SUM(approved_replacement_qty_mt), 0)::double precision AS approved_rep,
        COALESCE(SUM(replaced_qty_mt), 0)::double precision AS replaced_qty
       FROM sales_returns WHERE status != 'Rejected' AND ${compOnly.clause}`,
      compOnly.params
    ),
    query<Record<string, number>>(
      `SELECT
        COALESCE(SUM(inspected_qty_mt), 0)::double precision AS inspected,
        COALESCE(SUM(accepted_qty_mt), 0)::double precision AS accepted,
        COALESCE(SUM(rejected_qty_mt), 0)::double precision AS rejected
       FROM quality_inspections WHERE ${compOnly.clause}`,
      compOnly.params
    ),
    query<{ complaint_orders: number }>(
      `SELECT COUNT(DISTINCT sales_order_id)::int AS complaint_orders FROM customer_complaints WHERE ${compOnly.clause}`,
      compOnly.params
    ),
    query<{ actual: number; target: number }>(
      `SELECT COALESCE(SUM(actual_qty_mt), 0)::double precision AS actual,
              COALESCE(SUM(target_qty_mt), 0)::double precision AS target
       FROM production_plans WHERE ${compOnly.clause}`,
      compOnly.params
    ),
    query<{ used: number; avail: number }>(
      `SELECT COALESCE(SUM(used_capacity_mt), 0)::double precision AS used,
              COALESCE(SUM(available_capacity_mt), 0)::double precision AS avail
       FROM production_capacity WHERE ${compOnly.clause}`,
      compOnly.params
    ),
    query<{ total: number; reserved: number; avail: number }>(
      `SELECT COALESCE(SUM(total_qty_mt), 0)::double precision AS total,
              COALESCE(SUM(reserved_qty_mt), 0)::double precision AS reserved,
              COALESCE(SUM(available_qty_mt), 0)::double precision AS avail
       FROM inventory_batches WHERE quality_status = 'Approved' AND ${compOnly.clause}`,
      compOnly.params
    ),
    query<{ adv_amt: number }>(
      `SELECT COALESCE(SUM(r.allocated_amount_inr), 0)::double precision AS adv_amt
       FROM customer_receipts r
       WHERE r.receipt_type = 'Advance Receipt' AND r.status != 'Reversed' AND ${rcpScope.whereSql}`,
      rcpScope.params
    ),
    query<{ actual_kg: number; std_kg: number }>(
      `SELECT COALESCE(SUM(net_weight_kg), 0)::double precision AS actual_kg,
              COALESCE(SUM(standard_weight_kg), 0)::double precision AS std_kg
       FROM weighbridge_records WHERE ${compOnly.clause}`,
      compOnly.params
    ),
    query<{ name: string; deliv: number; pend: number; net: number }>(
      `SELECT cu.name,
              COALESCE(SUM(c.delivered_qty_mt), 0)::double precision AS deliv,
              COALESCE(SUM(c.pending_qty_mt), 0)::double precision AS pend,
              COALESCE(SUM(c.net_contract_qty_mt), 0)::double precision AS net
       FROM customers cu JOIN sales_contracts c ON c.customer_id = cu.id
       WHERE c.status != 'Rejected' AND ${cScopeAlias.clause}
       GROUP BY cu.id, cu.name ORDER BY net DESC LIMIT 1`,
      cScopeAlias.params
    ),
    buildQualityLookupMap(),
  ]);

  const con = conRes.rows[0] || {};
  const ord = ordRes.rows[0] || {};
  const dsp = dspRes.rows[0] || {};
  const inv = invRes.rows[0] || {};
  const tgt = tgtRes.rows[0] || { target_val: 0 };
  const qt = qtRes.rows[0] || { converted: 0, total: 0 };
  const enq = enqRes.rows[0] || { converted: 0, total: 0 };
  const tnd = tndRes.rows[0] || { won: 0, decided: 0 };
  const cust = custRes.rows[0] || {};
  const topCustomer = topCustomerRes.rows[0];
  const topMill = topMillRes.rows[0];
  const rawTopProduct = topProductRes.rows[0];
  const topProduct = rawTopProduct
    ? {
        ...rawTopProduct,
        name: rawTopProduct.name || qualityMap.get(String(rawTopProduct.product_id || ''))?.name || 'Top SKU',
      }
    : undefined;
  const topGrade = topGradeRes.rows[0];
  const brkComm = brkCommRes.rows[0] || { comm: 0 };
  const ret = retRes.rows[0] || {};
  const qual = qualRes.rows[0] || {};
  const cmp = cmpRes.rows[0] || { complaint_orders: 0 };
  const prod = prodRes.rows[0] || { actual: 0, target: 0 };
  const cap = capRes.rows[0] || { used: 0, avail: 0 };
  const stock = stockRes.rows[0] || { total: 0, reserved: 0, avail: 0 };
  const adv = advRes.rows[0] || { adv_amt: 0 };
  const wb = wbRes.rows[0] || { actual_kg: 0, std_kg: 0 };
  const topCustContract = topCustContractRes.rows[0];

  const actualWeightedRate = Number(con.net_qty || 0) > 0 ? Number(con.actual_rate_weighted || 0) / Number(con.net_qty) : 0;
  const benchWeightedRate = Number(con.net_qty || 0) > 0 ? Number(con.bench_rate_weighted || 0) / Number(con.net_qty) : 0;

  const metrics: PercentageMetricItem[] = [
    // Sales & Contract Analysis (121–130)
    { id: 121, category: 'Sales & Contract', name: 'Contract Fulfilment %', formula: 'Net delivered qty ÷ Net contracted qty × 100', numeratorLabel: 'Delivered Qty (MT)', numeratorValue: roundDecimal(con.delivered_qty), denominatorLabel: 'Net Contracted Qty (MT)', denominatorValue: roundDecimal(con.net_qty), unit: 'MT', valuePct: safePercentage(con.delivered_qty, con.net_qty), dataSource: 'sales_contracts', eligiblePopulation: 'All non-rejected contracts in scope' },
    { id: 122, category: 'Sales & Contract', name: 'Pending Quantity %', formula: 'Open contract qty ÷ Net contracted qty × 100', numeratorLabel: 'Pending Qty (MT)', numeratorValue: roundDecimal(con.pending_qty), denominatorLabel: 'Net Contracted Qty (MT)', denominatorValue: roundDecimal(con.net_qty), unit: 'MT', valuePct: safePercentage(con.pending_qty, con.net_qty), dataSource: 'sales_contracts', eligiblePopulation: 'Open balances across active contracts' },
    { id: 123, category: 'Sales & Contract', name: 'Overdue Quantity %', formula: 'Overdue open qty ÷ Net contracted qty × 100', numeratorLabel: 'Overdue Qty (MT)', numeratorValue: roundDecimal(con.overdue_qty), denominatorLabel: 'Net Contracted Qty (MT)', denominatorValue: roundDecimal(con.net_qty), unit: 'MT', valuePct: safePercentage(con.overdue_qty, con.net_qty), dataSource: 'sales_contracts', eligiblePopulation: 'Open qty past contract valid_to date' },
    { id: 124, category: 'Sales & Contract', name: 'Sales Target Achievement %', formula: 'Actual sales ÷ Target sales × 100', numeratorLabel: 'Actual Sales (INR)', numeratorValue: roundDecimal(inv.total_billed), denominatorLabel: 'Target Sales (INR)', denominatorValue: roundDecimal(tgt.target_val), unit: 'INR', valuePct: safePercentage(inv.total_billed, tgt.target_val), dataSource: 'sales_invoices / sales_targets', eligiblePopulation: 'Posted invoices vs Mill targets' },
    { id: 125, category: 'Sales & Contract', name: 'Sales Growth %', formula: '(Current period − Previous period) ÷ Previous period × 100', numeratorLabel: 'Growth Delta (Oct–Nov vs Aug–Sep)', numeratorValue: roundDecimal(Number(inv.current_period_sales || 0) - Number(inv.prev_period_sales || 0)), denominatorLabel: 'Previous Period Sales (INR)', denominatorValue: roundDecimal(inv.prev_period_sales), unit: 'INR', valuePct: safePercentage(Number(inv.current_period_sales || 0) - Number(inv.prev_period_sales || 0), inv.prev_period_sales), dataSource: 'sales_invoices', eligiblePopulation: 'Bi-monthly comparative invoiced revenue' },
    { id: 126, category: 'Sales & Contract', name: 'Quotation Conversion %', formula: 'Converted quotations ÷ Total eligible quotations × 100', numeratorLabel: 'Converted Quotes', numeratorValue: Number(qt.converted), denominatorLabel: 'Eligible Quotes', denominatorValue: Number(qt.total), unit: 'Count', valuePct: safePercentage(qt.converted, qt.total), dataSource: 'quotations', eligiblePopulation: 'All non-draft commercial quotations' },
    { id: 127, category: 'Sales & Contract', name: 'Contract Cancellation %', formula: 'Cancelled qty ÷ Original contracted qty × 100', numeratorLabel: 'Cancelled Qty (MT)', numeratorValue: roundDecimal(con.cancelled_qty), denominatorLabel: 'Original Contract Qty (MT)', denominatorValue: roundDecimal(con.original_qty), unit: 'MT', valuePct: safePercentage(con.cancelled_qty, con.original_qty), dataSource: 'sales_contracts', eligiblePopulation: 'All booked sales contracts' },
    { id: 128, category: 'Sales & Contract', name: 'On-Time Delivery %', formula: 'On-time deliveries ÷ Total completed deliveries × 100', numeratorLabel: 'On-Time Dispatches', numeratorValue: Number(dsp.on_time_deliveries), denominatorLabel: 'Completed Dispatches', denominatorValue: Number(dsp.total_deliveries), unit: 'Count', valuePct: safePercentage(dsp.on_time_deliveries, dsp.total_deliveries), dataSource: 'dispatches', eligiblePopulation: 'Delivered consignments with POD date' },
    { id: 129, category: 'Sales & Contract', name: 'OTIF %', formula: 'On-time and in-full orders ÷ Total eligible orders × 100', numeratorLabel: 'OTIF Orders', numeratorValue: Number(ord.otif_orders), denominatorLabel: 'Eligible Orders', denominatorValue: Number(ord.eligible_otif_orders), unit: 'Count', valuePct: safePercentage(ord.otif_orders, ord.eligible_otif_orders), dataSource: 'sales_orders', eligiblePopulation: 'Evaluated delivered sales orders' },
    { id: 130, category: 'Sales & Contract', name: 'Order Backlog %', formula: 'Open order qty ÷ Total net order qty × 100', numeratorLabel: 'Open Order Qty (MT)', numeratorValue: roundDecimal(ord.open_qty), denominatorLabel: 'Total Net Order Qty (MT)', denominatorValue: roundDecimal(ord.total_ordered), unit: 'MT', valuePct: safePercentage(ord.open_qty, ord.total_ordered), dataSource: 'sales_orders', eligiblePopulation: 'Non-cancelled sales orders' },

    // Customer & Broker Analysis (131–138)
    { id: 131, category: 'Customer & Broker', name: `Customer Sales Share % (${topCustomer?.name || 'Top Customer'})`, formula: 'Individual customer sales ÷ Total sales × 100', numeratorLabel: `${topCustomer?.name || 'Lead Customer'} Sales`, numeratorValue: roundDecimal(topCustomer?.val || 0), denominatorLabel: 'Total Sales (INR)', denominatorValue: roundDecimal(inv.total_billed), unit: 'INR', valuePct: safePercentage(topCustomer?.val || 0, inv.total_billed), dataSource: 'sales_invoices / customers', eligiblePopulation: 'Leading customer share of posted sales' },
    { id: 132, category: 'Customer & Broker', name: 'Broker Sales Share %', formula: 'Broker-generated sales ÷ Total sales × 100', numeratorLabel: 'Broker Sales (INR)', numeratorValue: roundDecimal(inv.broker_sales), denominatorLabel: 'Total Sales (INR)', denominatorValue: roundDecimal(inv.total_billed), unit: 'INR', valuePct: safePercentage(inv.broker_sales, inv.total_billed), dataSource: 'sales_invoices', eligiblePopulation: 'Invoices linked to registered brokers' },
    { id: 133, category: 'Customer & Broker', name: 'Broker Commission %', formula: 'Brokerage expense ÷ Related net sales × 100', numeratorLabel: 'Brokerage Accrued (INR)', numeratorValue: roundDecimal(brkComm.comm), denominatorLabel: 'Broker Net Sales (INR)', denominatorValue: roundDecimal(inv.broker_net_sales), unit: 'INR', valuePct: safePercentage(brkComm.comm, inv.broker_net_sales), dataSource: 'broker_commission_accruals / sales_invoices', eligiblePopulation: 'Brokered taxable invoice base' },
    { id: 134, category: 'Customer & Broker', name: 'Customer Retention %', formula: 'Retained customers ÷ Beginning-period customers × 100', numeratorLabel: 'Retained Buyers', numeratorValue: Number(cust.retained_customers || 0), denominatorLabel: 'Active Buyer Base', denominatorValue: Number(cust.total_customers || 0), unit: 'Count', valuePct: safePercentage(cust.retained_customers, cust.total_customers), dataSource: 'customers', eligiblePopulation: 'Repeat buyers across FY 2025-26 to FY 2026-27' },
    { id: 135, category: 'Customer & Broker', name: 'Customer Credit Utilisation %', formula: 'Credit exposure ÷ Approved credit limit × 100', numeratorLabel: 'Credit Exposure (INR)', numeratorValue: roundDecimal(cust.total_exposure), denominatorLabel: 'Approved Credit Limit (INR)', denominatorValue: roundDecimal(cust.total_limit), unit: 'INR', valuePct: safePercentage(cust.total_exposure, cust.total_limit), dataSource: 'customers', eligiblePopulation: 'All active customers with approved limits' },
    { id: 136, category: 'Customer & Broker', name: 'Customer Return %', formula: 'Returned qty ÷ Delivered qty × 100', numeratorLabel: 'Returned Qty (MT)', numeratorValue: roundDecimal(ret.returned_qty), denominatorLabel: 'Delivered Qty (MT)', denominatorValue: roundDecimal(dsp.actual_dispatch_qty), unit: 'MT', valuePct: safePercentage(ret.returned_qty, dsp.actual_dispatch_qty), dataSource: 'sales_returns / dispatches', eligiblePopulation: 'Authorised returns vs total dispatches' },
    { id: 137, category: 'Customer & Broker', name: 'Quality Acceptance %', formula: 'Accepted qty ÷ Inspected qty × 100', numeratorLabel: 'Accepted Qty (MT)', numeratorValue: roundDecimal(qual.accepted), denominatorLabel: 'Inspected Qty (MT)', denominatorValue: roundDecimal(qual.inspected), unit: 'MT', valuePct: safePercentage(qual.accepted, qual.inspected), dataSource: 'quality_inspections', eligiblePopulation: 'Pre-dispatch inspected batches' },
    { id: 138, category: 'Customer & Broker', name: 'Customer Complaint %', formula: 'Orders with complaints ÷ Total delivered orders × 100', numeratorLabel: 'Orders With Complaints', numeratorValue: Number(cmp.complaint_orders), denominatorLabel: 'Delivered Orders', denominatorValue: Number(ord.delivered_orders), unit: 'Count', valuePct: safePercentage(cmp.complaint_orders, ord.delivered_orders), dataSource: 'customer_complaints / sales_orders', eligiblePopulation: 'Unique orders logging formal complaints' },

    // Financial & Commercial Analysis (139–148) — ZERO Gross/Net Profit Margin!
    { id: 139, category: 'Financial & Commercial', name: 'Payment Collection %', formula: 'Collected amount ÷ Collectible amount × 100', numeratorLabel: 'Collected Amount (INR)', numeratorValue: roundDecimal(inv.collected_on_inv), denominatorLabel: 'Collectible Billed (INR)', denominatorValue: roundDecimal(inv.total_billed), unit: 'INR', valuePct: safePercentage(inv.collected_on_inv, inv.total_billed), dataSource: 'sales_invoices / customer_receipts', eligiblePopulation: 'Posted invoices & cleared receipts' },
    { id: 140, category: 'Financial & Commercial', name: 'Outstanding %', formula: 'Outstanding amount ÷ Relevant billed amount × 100', numeratorLabel: 'Outstanding AR (INR)', numeratorValue: roundDecimal(inv.total_outstanding), denominatorLabel: 'Total Billed (INR)', denominatorValue: roundDecimal(inv.total_billed), unit: 'INR', valuePct: safePercentage(inv.total_outstanding, inv.total_billed), dataSource: 'sales_invoices', eligiblePopulation: 'Open receivables on posted invoices' },
    { id: 141, category: 'Financial & Commercial', name: 'Overdue Receivable %', formula: 'Overdue receivables ÷ Total receivables × 100', numeratorLabel: 'Overdue AR (INR)', numeratorValue: roundDecimal(inv.overdue_ar), denominatorLabel: 'Total Receivables (INR)', denominatorValue: roundDecimal(inv.total_outstanding), unit: 'INR', valuePct: safePercentage(inv.overdue_ar, inv.total_outstanding), dataSource: 'sales_invoices', eligiblePopulation: 'Receivables past contractual due date' },
    { id: 142, category: 'Financial & Commercial', name: 'Freight Cost %', formula: 'Freight cost ÷ Net sales × 100', numeratorLabel: 'Actual Freight (INR)', numeratorValue: roundDecimal(dsp.freight_cost), denominatorLabel: 'Net Taxable Sales (INR)', denominatorValue: roundDecimal(inv.net_sales), unit: 'INR', valuePct: safePercentage(dsp.freight_cost, inv.net_sales), dataSource: 'dispatches / sales_invoices', eligiblePopulation: 'Actual carrier freight vs net sales' },
    { id: 143, category: 'Financial & Commercial', name: 'Discount %', formula: 'Discount value ÷ Pre-discount value × 100', numeratorLabel: 'Discount Value (INR)', numeratorValue: roundDecimal(inv.total_discount), denominatorLabel: 'Pre-Discount Gross Value (INR)', denominatorValue: roundDecimal(inv.pre_discount), unit: 'INR', valuePct: safePercentage(inv.total_discount, inv.pre_discount), dataSource: 'sales_invoices', eligiblePopulation: 'All commercial discounts on posted bills' },
    { id: 144, category: 'Financial & Commercial', name: 'Rate Variance %', formula: '(Actual rate − Benchmark rate) ÷ Benchmark rate × 100', numeratorLabel: 'Weighted Rate Delta (INR/MT)', numeratorValue: roundDecimal(actualWeightedRate - benchWeightedRate), denominatorLabel: 'Weighted Benchmark Rate (INR/MT)', denominatorValue: roundDecimal(benchWeightedRate), unit: 'INR/MT', valuePct: safePercentage(actualWeightedRate - benchWeightedRate, benchWeightedRate), dataSource: 'sales_contracts', eligiblePopulation: 'Quantity-weighted contract vs IJMA benchmark' },
    { id: 145, category: 'Financial & Commercial', name: 'Weight Shortage %', formula: 'Shortage weight ÷ Dispatch weight × 100', numeratorLabel: 'Shortage Qty (MT)', numeratorValue: roundDecimal(dsp.shortage_qty, 3), denominatorLabel: 'Dispatched Qty (MT)', denominatorValue: roundDecimal(dsp.actual_dispatch_qty, 2), unit: 'MT', valuePct: safePercentage(dsp.shortage_qty, dsp.actual_dispatch_qty, 3), dataSource: 'dispatches', eligiblePopulation: 'Transit weight loss against mill dispatch' },
    { id: 146, category: 'Financial & Commercial', name: 'Export Sales Share %', formula: 'Export sales ÷ Total sales × 100', numeratorLabel: 'Export Sales (INR)', numeratorValue: roundDecimal(inv.export_sales), denominatorLabel: 'Total Sales (INR)', denominatorValue: roundDecimal(inv.total_billed), unit: 'INR', valuePct: safePercentage(inv.export_sales, inv.total_billed), dataSource: 'sales_invoices', eligiblePopulation: 'Overseas export channel invoices' },
    { id: 147, category: 'Financial & Commercial', name: 'Domestic Sales Share %', formula: 'Domestic sales ÷ Total sales × 100', numeratorLabel: 'Domestic Sales (INR)', numeratorValue: roundDecimal(inv.domestic_sales), denominatorLabel: 'Total Sales (INR)', denominatorValue: roundDecimal(inv.total_billed), unit: 'INR', valuePct: safePercentage(inv.domestic_sales, inv.total_billed), dataSource: 'sales_invoices', eligiblePopulation: 'Indian commercial market invoices' },
    { id: 148, category: 'Financial & Commercial', name: 'Cost of Goods Sold %', formula: 'COGS ÷ Net sales × 100', numeratorLabel: 'Total COGS (INR)', numeratorValue: roundDecimal(inv.total_cogs), denominatorLabel: 'Net Taxable Sales (INR)', denominatorValue: roundDecimal(inv.net_sales), unit: 'INR', valuePct: safePercentage(inv.total_cogs, inv.net_sales), dataSource: 'sales_invoices / contract_cost_sheets', eligiblePopulation: 'Manufacturing & fibre COGS on billed qty' },

    // Corporate & Jute Industry Analysis (149–170)
    { id: 149, category: 'Corporate & Jute Industry', name: `Mill-Wise Sales Share % (${topMill?.name || 'Lead Mill'})`, formula: 'Individual mill sales ÷ Total group sales × 100', numeratorLabel: `${topMill?.name || 'Lead Mill'} Sales`, numeratorValue: roundDecimal(topMill?.val || 0), denominatorLabel: 'Total Group Sales (INR)', denominatorValue: roundDecimal(inv.total_billed), unit: 'INR', valuePct: safePercentage(topMill?.val || 0, inv.total_billed), dataSource: 'sales_invoices / mills', eligiblePopulation: 'Top contributing jute mill share' },
    { id: 150, category: 'Corporate & Jute Industry', name: `Product-Wise Sales Share % (${topProduct?.name || 'Top SKU'})`, formula: 'Individual product sales ÷ Total sales × 100', numeratorLabel: 'Top Product Sales (INR)', numeratorValue: roundDecimal(topProduct?.val || 0), denominatorLabel: 'Total Sales (INR)', denominatorValue: roundDecimal(inv.total_billed), unit: 'INR', valuePct: safePercentage(topProduct?.val || 0, inv.total_billed), dataSource: 'sales_invoices / products', eligiblePopulation: 'Leading jute product SKU share' },
    { id: 151, category: 'Corporate & Jute Industry', name: `Grade-Wise Sales Share % (${topGrade?.name || 'Lead Grade'})`, formula: 'Individual grade sales ÷ Total relevant sales × 100', numeratorLabel: 'Lead Grade Sales (INR)', numeratorValue: roundDecimal(topGrade?.val || 0), denominatorLabel: 'Total Sales (INR)', denominatorValue: roundDecimal(inv.total_billed), unit: 'INR', valuePct: safePercentage(topGrade?.val || 0, inv.total_billed), dataSource: 'sales_invoices / product_grades', eligiblePopulation: 'Leading BIS/commercial grade share' },
    { id: 152, category: 'Corporate & Jute Industry', name: 'Broker Contract Fulfilment %', formula: 'Broker delivered qty ÷ Broker net contracted qty × 100', numeratorLabel: 'Broker Delivered (MT)', numeratorValue: roundDecimal(con.broker_delivered), denominatorLabel: 'Broker Net Contracted (MT)', denominatorValue: roundDecimal(con.broker_net), unit: 'MT', valuePct: safePercentage(con.broker_delivered, con.broker_net), dataSource: 'sales_contracts', eligiblePopulation: 'Contracts booked through brokers' },
    { id: 153, category: 'Corporate & Jute Industry', name: 'Broker Pending Contract %', formula: 'Broker pending qty ÷ Broker net contracted qty × 100', numeratorLabel: 'Broker Pending (MT)', numeratorValue: roundDecimal(con.broker_pending), denominatorLabel: 'Broker Net Contracted (MT)', denominatorValue: roundDecimal(con.broker_net), unit: 'MT', valuePct: safePercentage(con.broker_pending, con.broker_net), dataSource: 'sales_contracts', eligiblePopulation: 'Open balances on brokered contracts' },
    { id: 154, category: 'Corporate & Jute Industry', name: `Customer Contract Fulfilment % (${topCustContract?.name || 'Lead Buyer'})`, formula: 'Customer delivered qty ÷ Customer net contracted qty × 100', numeratorLabel: 'Customer Delivered (MT)', numeratorValue: roundDecimal(topCustContract?.deliv || 0), denominatorLabel: 'Customer Net Contracted (MT)', denominatorValue: roundDecimal(topCustContract?.net || 0), unit: 'MT', valuePct: safePercentage(topCustContract?.deliv || 0, topCustContract?.net || 0), dataSource: 'sales_contracts / customers', eligiblePopulation: 'Top contracted buyer fulfilment rate' },
    { id: 155, category: 'Corporate & Jute Industry', name: `Customer Pending Contract % (${topCustContract?.name || 'Lead Buyer'})`, formula: 'Customer pending qty ÷ Customer net contracted qty × 100', numeratorLabel: 'Customer Pending (MT)', numeratorValue: roundDecimal(topCustContract?.pend || 0), denominatorLabel: 'Customer Net Contracted (MT)', denominatorValue: roundDecimal(topCustContract?.net || 0), unit: 'MT', valuePct: safePercentage(topCustContract?.pend || 0, topCustContract?.net || 0), dataSource: 'sales_contracts / customers', eligiblePopulation: 'Top contracted buyer open ratio' },
    { id: 156, category: 'Corporate & Jute Industry', name: 'Production Target Achievement %', formula: 'Actual production ÷ Target production × 100', numeratorLabel: 'Actual Production (MT)', numeratorValue: roundDecimal(prod.actual), denominatorLabel: 'Target Production (MT)', denominatorValue: roundDecimal(prod.target), unit: 'MT', valuePct: safePercentage(prod.actual, prod.target), dataSource: 'production_plans', eligiblePopulation: 'All active MTO/MTS mill plans' },
    { id: 157, category: 'Corporate & Jute Industry', name: 'Production Capacity Utilisation %', formula: 'Actual capacity used ÷ Available capacity × 100', numeratorLabel: 'Used Capacity (MT)', numeratorValue: roundDecimal(cap.used), denominatorLabel: 'Available Capacity (MT)', denominatorValue: roundDecimal(cap.avail), unit: 'MT', valuePct: safePercentage(cap.used, cap.avail), dataSource: 'production_capacity', eligiblePopulation: 'Looms & spinning frames across mills' },
    { id: 158, category: 'Corporate & Jute Industry', name: 'Stock Reservation %', formula: 'Reserved stock ÷ Total eligible stock × 100', numeratorLabel: 'Reserved Stock (MT)', numeratorValue: roundDecimal(stock.reserved), denominatorLabel: 'Eligible Stock (MT)', denominatorValue: roundDecimal(stock.total), unit: 'MT', valuePct: safePercentage(stock.reserved, stock.total), dataSource: 'inventory_batches', eligiblePopulation: 'QA-approved finished goods batches' },
    { id: 159, category: 'Corporate & Jute Industry', name: 'Available Stock %', formula: 'Unreserved saleable stock ÷ Total eligible stock × 100', numeratorLabel: 'Available Unreserved (MT)', numeratorValue: roundDecimal(stock.avail), denominatorLabel: 'Eligible Stock (MT)', denominatorValue: roundDecimal(stock.total), unit: 'MT', valuePct: safePercentage(stock.avail, stock.total), dataSource: 'inventory_batches', eligiblePopulation: 'ATP unreserved finished goods' },
    { id: 160, category: 'Corporate & Jute Industry', name: 'Quality Rejection %', formula: 'Rejected qty ÷ Inspected qty × 100', numeratorLabel: 'Rejected Qty (MT)', numeratorValue: roundDecimal(qual.rejected), denominatorLabel: 'Inspected Qty (MT)', denominatorValue: roundDecimal(qual.inspected), unit: 'MT', valuePct: safePercentage(qual.rejected, qual.inspected), dataSource: 'quality_inspections', eligiblePopulation: 'Rejected/quarantined inspection lots' },
    { id: 161, category: 'Corporate & Jute Industry', name: 'Excess Delivery %', formula: 'Excess delivered qty ÷ Net contracted qty × 100', numeratorLabel: 'Excess Qty (MT)', numeratorValue: roundDecimal(dsp.excess_qty), denominatorLabel: 'Net Contracted Qty (MT)', denominatorValue: roundDecimal(con.net_qty), unit: 'MT', valuePct: safePercentage(dsp.excess_qty, con.net_qty), dataSource: 'dispatches / sales_contracts', eligiblePopulation: 'Approved tolerance excess dispatches' },
    { id: 162, category: 'Corporate & Jute Industry', name: 'Dispatch Target Achievement %', formula: 'Actual dispatch qty ÷ Planned dispatch qty × 100', numeratorLabel: 'Actual Dispatched (MT)', numeratorValue: roundDecimal(dsp.actual_dispatch_qty), denominatorLabel: 'Planned Dispatch (MT)', denominatorValue: roundDecimal(dsp.planned_qty), unit: 'MT', valuePct: safePercentage(dsp.actual_dispatch_qty, dsp.planned_qty), dataSource: 'dispatches', eligiblePopulation: 'Executed vs planned dispatch volumes' },
    { id: 163, category: 'Corporate & Jute Industry', name: 'Transporter On-Time Delivery %', formula: 'On-time transporter deliveries ÷ Completed transporter deliveries × 100', numeratorLabel: 'Transporter On-Time Loads', numeratorValue: Number(dsp.on_time_deliveries), denominatorLabel: 'Completed Carrier Loads', denominatorValue: Number(dsp.total_deliveries), unit: 'Count', valuePct: safePercentage(dsp.on_time_deliveries, dsp.total_deliveries), dataSource: 'dispatches / transporters', eligiblePopulation: 'All carrier consignments with POD' },
    { id: 164, category: 'Corporate & Jute Industry', name: 'Government Sales Share %', formula: 'Government sales ÷ Total sales × 100', numeratorLabel: 'Government Sales (INR)', numeratorValue: roundDecimal(inv.govt_sales), denominatorLabel: 'Total Sales (INR)', denominatorValue: roundDecimal(inv.total_billed), unit: 'INR', valuePct: safePercentage(inv.govt_sales, inv.total_billed), dataSource: 'sales_invoices', eligiblePopulation: 'FCI / PUNSUP / JCO government billing' },
    { id: 165, category: 'Corporate & Jute Industry', name: 'Government Order Fulfilment %', formula: 'Govt delivered qty ÷ Net govt contracted qty × 100', numeratorLabel: 'Govt Delivered (MT)', numeratorValue: roundDecimal(con.govt_delivered), denominatorLabel: 'Govt Net Contracted (MT)', denominatorValue: roundDecimal(con.govt_net), unit: 'MT', valuePct: safePercentage(con.govt_delivered, con.govt_net), dataSource: 'sales_contracts / government_orders', eligiblePopulation: 'Mandatory Jute Packaging Act indents' },
    { id: 166, category: 'Corporate & Jute Industry', name: 'Advance Payment Coverage %', formula: 'Adjusted advance amount ÷ Relevant contract value × 100', numeratorLabel: 'Adjusted Advances (INR)', numeratorValue: roundDecimal(adv.adv_amt), denominatorLabel: 'Active Contract Value (INR)', denominatorValue: roundDecimal(con.total_contract_value), unit: 'INR', valuePct: safePercentage(adv.adv_amt, con.total_contract_value), dataSource: 'customer_receipts / sales_contracts', eligiblePopulation: 'Customer advance receipts vs contract book' },
    { id: 167, category: 'Corporate & Jute Industry', name: 'Tender Success %', formula: 'Successful tenders ÷ Total decided tenders × 100', numeratorLabel: 'Awarded Tenders', numeratorValue: Number(tnd.won), denominatorLabel: 'Decided Tenders', denominatorValue: Number(tnd.decided), unit: 'Count', valuePct: safePercentage(tnd.won, tnd.decided), dataSource: 'tenders', eligiblePopulation: 'Closed/decided Govt & private tenders' },
    { id: 168, category: 'Corporate & Jute Industry', name: 'Enquiry Conversion %', formula: 'Converted enquiries ÷ Total eligible enquiries × 100', numeratorLabel: 'Converted Enquiries', numeratorValue: Number(enq.converted), denominatorLabel: 'Eligible Enquiries', denominatorValue: Number(enq.total), unit: 'Count', valuePct: safePercentage(enq.converted, enq.total), dataSource: 'enquiries', eligiblePopulation: 'All non-cancelled customer/broker enquiries' },
    { id: 169, category: 'Corporate & Jute Industry', name: 'Sales Return Replacement %', formula: 'Replaced qty ÷ Approved replacement qty × 100', numeratorLabel: 'Replaced Qty (MT)', numeratorValue: roundDecimal(ret.replaced_qty), denominatorLabel: 'Approved Replacement Qty (MT)', denominatorValue: roundDecimal(ret.approved_rep), unit: 'MT', valuePct: safePercentage(ret.replaced_qty, ret.approved_rep), dataSource: 'sales_returns', eligiblePopulation: 'Authorised return replacement orders' },
    { id: 170, category: 'Corporate & Jute Industry', name: 'Actual Weight Variance %', formula: '(Actual weight − Standard weight) ÷ Standard weight × 100', numeratorLabel: 'Net Weight Variance (KG)', numeratorValue: roundDecimal(Number(wb.actual_kg || 0) - Number(wb.std_kg || 0)), denominatorLabel: 'Standard Weight (KG)', denominatorValue: roundDecimal(wb.std_kg), unit: 'KG', valuePct: safePercentage(Number(wb.actual_kg || 0) - Number(wb.std_kg || 0), wb.std_kg, 3), dataSource: 'weighbridge_records', eligiblePopulation: 'All verified mill weighbridge slips' },
  ];

  return {
    refreshedAt: new Date().toISOString(),
    reportingDate: new Date().toISOString().slice(0, 10),
    metrics,
  };
}

/**
 * Transparent Statistical Forecasting Engine (Requirements #5, #6, #116)
 * Uses linear trend + weighted moving average over actual PostgreSQL history.
 * Never fabricates insights when history is insufficient.
 */
export async function computeStatisticalForecasts(filter: ScopeFilter) {
  const invScope = applyScope(filter, 'i.company_id', 'i.mill_id');
  const compOnly = buildAnyClause(filter.companyIds, 'c.company_id', 1);
  const custComp = buildAnyClause(filter.companyIds, 'cu.company_id', 1);

  const [historyRes, contractRisksRes, paymentRisksRes, qualityMap] = await Promise.all([
    query<{ period: string; qty_mt: number; sales_inr: number; collected_inr: number }>(
      `SELECT
        substr(i.invoice_date, 1, 7) AS period,
        ROUND(COALESCE(SUM(i.billed_qty_mt), 0)::numeric, 2)::double precision AS qty_mt,
        ROUND(COALESCE(SUM(i.total_invoice_inr), 0)::numeric, 2)::double precision AS sales_inr,
        ROUND(COALESCE(SUM(i.paid_amount_inr), 0)::numeric, 2)::double precision AS collected_inr
       FROM sales_invoices i
       WHERE i.status != 'Cancelled' AND COALESCE(i.is_deleted, 0) = 0 AND ${invScope.whereSql}
       GROUP BY substr(i.invoice_date, 1, 7)
       ORDER BY period ASC`,
      invScope.params
    ),
    query<Record<string, unknown>>(
      `SELECT
        c.document_number, cu.name AS customer_name, c.product_id, c.buyer_quality, p.name AS product_name,
        c.pending_qty_mt, c.net_contract_qty_mt, c.valid_to, c.status,
        CASE WHEN c.valid_to ~ '^\\d{4}-\\d{2}-\\d{2}' THEN (substr(c.valid_to, 1, 10)::date - CURRENT_DATE)::int ELSE 0 END AS days_to_expiry
       FROM sales_contracts c
       JOIN customers cu ON cu.id = c.customer_id
       LEFT JOIN products p ON p.id = c.product_id
       WHERE c.pending_qty_mt > 0 AND c.status NOT IN ('Cancelled','Closed','Completed') AND ${compOnly.clause}
       ORDER BY days_to_expiry ASC`,
      compOnly.params
    ),
    query<Record<string, unknown>>(
      `SELECT
        cu.code, cu.name, cu.segment, cu.credit_limit_inr, cu.credit_exposure_inr,
        COALESCE(SUM(CASE WHEN i.outstanding_inr > 0 AND i.due_date < TO_CHAR(CURRENT_DATE, 'YYYY-MM-DD') THEN i.outstanding_inr ELSE 0 END), 0)::double precision AS overdue_inr,
        COALESCE(SUM(i.outstanding_inr), 0)::double precision AS total_ar_inr
       FROM customers cu
       LEFT JOIN sales_invoices i ON i.customer_id = cu.id AND i.status != 'Cancelled' AND COALESCE(i.is_deleted, 0) = 0
       WHERE ${custComp.clause}
       GROUP BY cu.id, cu.code, cu.name, cu.segment, cu.credit_limit_inr, cu.credit_exposure_inr
       ORDER BY overdue_inr DESC`,
      custComp.params
    ),
    buildQualityLookupMap(),
  ]);

  const history = historyRes.rows;
  const sufficient = history.length >= 3;
  const n = history.length;

  const projectSeries = (values: number[], horizon = 3) => {
    if (values.length < 2) return [];
    const meanX = (values.length - 1) / 2;
    const meanY = values.reduce((a, b) => a + b, 0) / values.length;
    let num = 0;
    let den = 0;
    for (let i = 0; i < values.length; i++) {
      num += (i - meanX) * (values[i] - meanY);
      den += (i - meanX) * (i - meanX);
    }
    const slope = den === 0 ? 0 : num / den;
    const intercept = meanY - slope * meanX;
    const residuals = values.map((v, i) => v - (intercept + slope * i));
    const variance = residuals.reduce((a, r) => a + r * r, 0) / Math.max(1, values.length - 1);
    const stdErr = Math.sqrt(variance);

    const out: Array<{ step: number; projected: number; low: number; high: number }> = [];
    for (let h = 1; h <= horizon; h++) {
      const raw = Math.max(0, intercept + slope * (values.length - 1 + h));
      out.push({
        step: h,
        projected: roundDecimal(raw, 2),
        low: roundDecimal(Math.max(0, raw - stdErr * 1.28), 2),
        high: roundDecimal(raw + stdErr * 1.28, 2),
      });
    }
    return out;
  };

  const nextMonths = ['2026-12', '2027-01', '2027-02'];
  const qtyProj = sufficient ? projectSeries(history.map((h) => Number(h.qty_mt)), 3) : [];
  const revProj = sufficient ? projectSeries(history.map((h) => Number(h.sales_inr)), 3) : [];
  const colProj = sufficient ? projectSeries(history.map((h) => Number(h.collected_inr)), 3) : [];

  const forecastRows = sufficient
    ? nextMonths.map((period, idx) => ({
        period,
        projectedQtyMt: qtyProj[idx]?.projected ?? 0,
        qtyLowMt: qtyProj[idx]?.low ?? 0,
        qtyHighMt: qtyProj[idx]?.high ?? 0,
        projectedSalesInr: revProj[idx]?.projected ?? 0,
        salesLowInr: revProj[idx]?.low ?? 0,
        salesHighInr: revProj[idx]?.high ?? 0,
        projectedCollectionInr: colProj[idx]?.projected ?? 0,
      }))
    : [];

  return {
    refreshedAt: new Date().toISOString(),
    dataSufficiency: sufficient ? 'Sufficient (OLS Linear Trend + 80% Residual Band)' : 'Insufficient Historical Periods (<3 months)',
    historicalPeriod: n > 0 ? `${history[0].period} to ${history[n - 1].period} (${n} periods)` : 'No invoice history',
    forecastPeriod: '2026-12 to 2027-02 (3-Month Horizon)',
    method: 'Ordinary Least Squares (OLS) Linear Trend with Residual Standard Error Band',
    assumptions: [
      'Derived strictly from posted non-cancelled sales_invoices and cleared customer_receipts.',
      'Assumes uninterrupted mill loom capacity and Rabi jute procurement seasonality.',
      'External AI LLM services are disabled by default to protect corporate commercial confidentiality.',
    ],
    history,
    forecastRows,
    contractRisks: contractRisksRes.rows.map((r) => {
      const days = Number(r.days_to_expiry ?? 0);
      const pendingRatio = Number(r.net_contract_qty_mt) > 0 ? Number(r.pending_qty_mt) / Number(r.net_contract_qty_mt) : 0;
      const riskLevel = days < 0 ? 'Critical' : days <= 20 && pendingRatio > 0.2 ? 'High' : days <= 40 ? 'Medium' : 'Low';
      const product_name = r.product_name || r.buyer_quality || qualityMap.get(String(r.product_id || ''))?.name || '';
      return { ...r, product_name, riskLevel };
    }),
    paymentRisks: paymentRisksRes.rows.map((r) => {
      const utilPct = safePercentage(Number(r.credit_exposure_inr), Number(r.credit_limit_inr)) ?? 0;
      const overdue = Number(r.overdue_inr);
      const riskLevel = overdue > 5000000 || utilPct > 85 ? 'High' : overdue > 0 || utilPct > 65 ? 'Medium' : 'Low';
      return { ...r, creditUtilPct: utilPct, riskLevel };
    }),
  };
}
