import type { SQLInputValue } from 'node:sqlite';
import { getDb } from '../db/connection.ts';
import { roundDecimal, safePercentage } from '../../shared/formatters.ts';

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

function buildInClause(values: string[], column: string): { clause: string; params: string[] } {
  if (!values.length) {
    return { clause: '1 = 0', params: [] };
  }
  const placeholders = values.map(() => '?').join(',');
  return { clause: `${column} IN (${placeholders})`, params: values };
}

function applyScope(
  filter: ScopeFilter,
  companyCol: string,
  millCol?: string,
  dateCol?: string
): { whereSql: string; params: SQLInputValue[] } {
  const parts: string[] = [];
  const params: SQLInputValue[] = [];

  const comp = buildInClause(filter.companyIds, companyCol);
  parts.push(comp.clause);
  params.push(...comp.params);

  if (millCol && filter.millIds.length > 0) {
    const mill = buildInClause(filter.millIds, millCol);
    parts.push(`(${millCol} IS NULL OR ${mill.clause})`);
    params.push(...mill.params);
  }

  if (dateCol && filter.startDate) {
    parts.push(`${dateCol} >= ?`);
    params.push(filter.startDate);
  }
  if (dateCol && filter.endDate) {
    parts.push(`${dateCol} <= ?`);
    params.push(filter.endDate);
  }

  return { whereSql: parts.join(' AND '), params };
}

/**
 * Computes Executive Dashboard KPIs & Charts directly from database transactions.
 * STRICT EXCLUSION: Contains ZERO Gross Profit Margin or Net Profit Margin calculations.
 */
export async function computeExecutiveDashboard(filter: ScopeFilter) {
  const db = getDb();

  const invScope = applyScope(filter, 'i.company_id', 'i.mill_id', 'i.invoice_date');
  const conScope = applyScope(filter, 'c.company_id', 'c.mill_id', 'c.contract_date');
  const rcpScope = applyScope(filter, 'r.company_id', 'r.mill_id', 'r.receipt_date');
  const tgtScope = applyScope(filter, 't.company_id', 't.mill_id');

  const invAgg = (await db
    .prepare(
      `SELECT
        COALESCE(SUM(i.billed_qty_mt), 0) AS sales_qty_mt,
        COALESCE(SUM(i.total_invoice_inr), 0) AS sales_value_inr,
        COALESCE(SUM(i.taxable_value_inr), 0) AS net_sales_inr,
        COALESCE(SUM(i.outstanding_inr), 0) AS outstanding_inr,
        COALESCE(SUM(CASE WHEN i.status = 'Overdue' OR (i.outstanding_inr > 0 AND i.due_date < date('now')) THEN i.outstanding_inr ELSE 0 END), 0) AS overdue_receivable_inr,
        COALESCE(SUM(CASE WHEN i.sale_channel = 'Domestic' THEN i.total_invoice_inr ELSE 0 END), 0) AS domestic_sales_inr,
        COALESCE(SUM(CASE WHEN i.sale_channel = 'Export' THEN i.total_invoice_inr ELSE 0 END), 0) AS export_sales_inr,
        COALESCE(SUM(CASE WHEN i.sale_channel = 'Government' THEN i.total_invoice_inr ELSE 0 END), 0) AS govt_sales_inr,
        COUNT(*) AS invoice_count
       FROM sales_invoices i
       WHERE i.status != 'Cancelled' AND ${invScope.whereSql}`
    )
    .get(...invScope.params)) as Record<string, number>;

  const conAgg = (await db
    .prepare(
      `SELECT
        COALESCE(SUM(c.net_contract_qty_mt), 0) AS contract_qty_mt,
        COALESCE(SUM(c.delivered_qty_mt), 0) AS delivered_qty_mt,
        COALESCE(SUM(c.pending_qty_mt), 0) AS pending_qty_mt,
        COALESCE(SUM(CASE WHEN c.pending_qty_mt > 0 AND c.valid_to < date('now') AND c.status NOT IN ('Cancelled', 'Closed', 'Completed') THEN c.pending_qty_mt ELSE 0 END), 0) AS overdue_qty_mt,
        COALESCE(SUM(c.total_value_inr), 0) AS contract_value_inr,
        COUNT(*) AS contract_count
       FROM sales_contracts c
       WHERE c.status NOT IN ('Cancelled', 'Rejected') AND ${conScope.whereSql}`
    )
    .get(...conScope.params)) as Record<string, number>;

  const rcpAgg = (await db
    .prepare(
      `SELECT COALESCE(SUM(r.amount_inr), 0) AS collected_inr
       FROM customer_receipts r
       WHERE r.status != 'Reversed' AND ${rcpScope.whereSql}`
    )
    .get(...rcpScope.params)) as { collected_inr: number };

  const tgtAgg = (await db
    .prepare(
      `SELECT COALESCE(SUM(t.target_value_inr), 0) AS target_value_inr, COALESCE(SUM(t.target_qty_mt), 0) AS target_qty_mt
       FROM sales_targets t
       WHERE t.target_dimension = 'Mill' AND ${tgtScope.whereSql}`
    )
    .get(...tgtScope.params)) as { target_value_inr: number; target_qty_mt: number };

  const monthlyTrends = await db
    .prepare(
      `SELECT
        substr(i.invoice_date, 1, 7) AS month,
        ROUND(SUM(i.billed_qty_mt), 2) AS qty_mt,
        ROUND(SUM(i.total_invoice_inr), 2) AS sales_inr,
        ROUND(SUM(CASE WHEN i.sale_channel = 'Domestic' THEN i.total_invoice_inr ELSE 0 END), 2) AS domestic_inr,
        ROUND(SUM(CASE WHEN i.sale_channel = 'Export' THEN i.total_invoice_inr ELSE 0 END), 2) AS export_inr,
        ROUND(SUM(CASE WHEN i.sale_channel = 'Government' THEN i.total_invoice_inr ELSE 0 END), 2) AS govt_inr
       FROM sales_invoices i
       WHERE i.status != 'Cancelled' AND ${invScope.whereSql}
       GROUP BY substr(i.invoice_date, 1, 7)
       ORDER BY month ASC`
    )
    .all(...invScope.params);

  const millPerformance = await db
    .prepare(
      `SELECT
        m.id, m.code, m.name,
        ROUND(COALESCE(SUM(i.billed_qty_mt), 0), 2) AS qty_mt,
        ROUND(COALESCE(SUM(i.total_invoice_inr), 0), 2) AS sales_inr,
        ROUND(COALESCE(SUM(i.outstanding_inr), 0), 2) AS outstanding_inr
       FROM mills m
       LEFT JOIN sales_invoices i ON i.mill_id = m.id AND i.status != 'Cancelled' AND ${invScope.whereSql}
       WHERE m.company_id IN (${filter.companyIds.map(() => '?').join(',') || "''"})
       GROUP BY m.id, m.code, m.name
       ORDER BY sales_inr DESC`
    )
    .all(...invScope.params, ...filter.companyIds);

  const customerPerformance = await db
    .prepare(
      `SELECT
        cu.id, cu.code, cu.name, cu.segment,
        ROUND(COALESCE(SUM(i.billed_qty_mt), 0), 2) AS qty_mt,
        ROUND(COALESCE(SUM(i.total_invoice_inr), 0), 2) AS sales_inr,
        ROUND(COALESCE(SUM(i.outstanding_inr), 0), 2) AS outstanding_inr,
        cu.credit_limit_inr
       FROM customers cu
       JOIN sales_invoices i ON i.customer_id = cu.id AND i.status != 'Cancelled' AND ${invScope.whereSql}
       GROUP BY cu.id, cu.code, cu.name, cu.segment, cu.credit_limit_inr
       ORDER BY sales_inr DESC
       LIMIT 8`
    )
    .all(...invScope.params);

  const brokerPerformance = await db
    .prepare(
      `SELECT
        b.id, b.code, b.name,
        ROUND(COALESCE(SUM(c.net_contract_qty_mt), 0), 2) AS contracted_qty_mt,
        ROUND(COALESCE(SUM(c.delivered_qty_mt), 0), 2) AS delivered_qty_mt,
        ROUND(COALESCE(SUM(c.total_value_inr), 0), 2) AS contract_value_inr
       FROM brokers b
       LEFT JOIN sales_contracts c ON c.broker_id = b.id AND c.status NOT IN ('Cancelled', 'Rejected') AND ${conScope.whereSql}
       GROUP BY b.id, b.code, b.name
       ORDER BY contract_value_inr DESC`
    )
    .all(...conScope.params);

  const productPerformance = await db
    .prepare(
      `SELECT
        p.id, p.code, p.name, p.category,
        ROUND(COALESCE(SUM(i.billed_qty_mt), 0), 2) AS qty_mt,
        ROUND(COALESCE(SUM(i.total_invoice_inr), 0), 2) AS sales_inr
       FROM products p
       JOIN sales_invoices i ON i.product_id = p.id AND i.status != 'Cancelled' AND ${invScope.whereSql}
       GROUP BY p.id, p.code, p.name, p.category
       ORDER BY sales_inr DESC`
    )
    .all(...invScope.params);

  const pendingApprovals = (await db
    .prepare(
      `SELECT COUNT(*) AS cnt FROM approval_requests
       WHERE status = 'Pending Approval' AND company_id IN (${filter.companyIds.map(() => '?').join(',') || "''"})`
    )
    .get(...filter.companyIds)) as { cnt: number };

  const fulfilmentPct = safePercentage(conAgg.delivered_qty_mt, conAgg.contract_qty_mt);
  const targetAchievementPct = safePercentage(invAgg.sales_value_inr, tgtAgg.target_value_inr);
  const collectionPct = safePercentage(rcpAgg.collected_inr, invAgg.sales_value_inr);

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
      pendingApprovalsCount: pendingApprovals.cnt,
      activeContractCount: conAgg.contract_count,
      invoiceCount: invAgg.invoice_count,
    },
    channelMix: [
      { channel: 'Domestic', valueInr: roundDecimal(invAgg.domestic_sales_inr, 2), sharePct: safePercentage(invAgg.domestic_sales_inr, invAgg.sales_value_inr) },
      { channel: 'Export', valueInr: roundDecimal(invAgg.export_sales_inr, 2), sharePct: safePercentage(invAgg.export_sales_inr, invAgg.sales_value_inr) },
      { channel: 'Government', valueInr: roundDecimal(invAgg.govt_sales_inr, 2), sharePct: safePercentage(invAgg.govt_sales_inr, invAgg.sales_value_inr) },
    ],
    monthlyTrends,
    millPerformance,
    customerPerformance,
    brokerPerformance,
    productPerformance,
  };
}

/**
 * Computes ALL 50 Advanced Percentage Analysis KPIs (#121–#170) strictly from database transactions.
 * Follows all Section 16 Calculation Rules:
 * - Zero denominator returns null (displayed as N/A)
 * - Totals computed from underlying sums, never averaging percentages
 * - ZERO Gross Profit Margin % or Net Profit Margin %
 */
export function compute50PercentageAnalytics(filter: ScopeFilter): {
  refreshedAt: string;
  reportingDate: string;
  metrics: PercentageMetricItem[];
} {
  const db = getDb();
  const conScope = applyScope(filter, 'c.company_id', 'c.mill_id', 'c.contract_date');
  const ordScope = applyScope(filter, 'o.company_id', 'o.mill_id', 'o.order_date');
  const dspScope = applyScope(filter, 'd.company_id', 'd.mill_id', 'd.dispatch_date');
  const invScope = applyScope(filter, 'i.company_id', 'i.mill_id', 'i.invoice_date');
  const rcpScope = applyScope(filter, 'r.company_id', 'r.mill_id', 'r.receipt_date');
  const compOnly = buildInClause(filter.companyIds, 'company_id');
  const compOnlyAlias = (alias: string) => buildInClause(filter.companyIds, `${alias}.company_id`);

  const con = db
    .prepare(
      `SELECT
        COALESCE(SUM(c.original_qty_mt), 0) AS original_qty,
        COALESCE(SUM(c.net_contract_qty_mt), 0) AS net_qty,
        COALESCE(SUM(c.delivered_qty_mt), 0) AS delivered_qty,
        COALESCE(SUM(c.pending_qty_mt), 0) AS pending_qty,
        COALESCE(SUM(c.cancelled_qty_mt), 0) AS cancelled_qty,
        COALESCE(SUM(CASE WHEN c.pending_qty_mt > 0 AND c.valid_to < date('now') AND c.status NOT IN ('Cancelled','Closed','Completed') THEN c.pending_qty_mt ELSE 0 END), 0) AS overdue_qty,
        COALESCE(SUM(CASE WHEN c.broker_id IS NOT NULL THEN c.delivered_qty_mt ELSE 0 END), 0) AS broker_delivered,
        COALESCE(SUM(CASE WHEN c.broker_id IS NOT NULL THEN c.pending_qty_mt ELSE 0 END), 0) AS broker_pending,
        COALESCE(SUM(CASE WHEN c.broker_id IS NOT NULL THEN c.net_contract_qty_mt ELSE 0 END), 0) AS broker_net,
        COALESCE(SUM(CASE WHEN c.contract_type = 'Government' THEN c.delivered_qty_mt ELSE 0 END), 0) AS govt_delivered,
        COALESCE(SUM(CASE WHEN c.contract_type = 'Government' THEN c.net_contract_qty_mt ELSE 0 END), 0) AS govt_net,
        COALESCE(SUM(c.total_value_inr), 0) AS total_contract_value,
        COALESCE(SUM(c.rate_per_mt * c.net_contract_qty_mt), 0) AS actual_rate_weighted,
        COALESCE(SUM(c.benchmark_rate_inr * c.net_contract_qty_mt), 0) AS bench_rate_weighted
       FROM sales_contracts c
       WHERE c.status != 'Rejected' AND ${conScope.whereSql}`
    )
    .get(...conScope.params) as Record<string, number>;

  const ord = db
    .prepare(
      `SELECT
        COALESCE(SUM(o.ordered_qty_mt), 0) AS total_ordered,
        COALESCE(SUM(o.open_qty_mt), 0) AS open_qty,
        COALESCE(SUM(CASE WHEN o.delivered_on_time = 1 AND o.delivered_in_full = 1 THEN 1 ELSE 0 END), 0) AS otif_orders,
        COALESCE(SUM(CASE WHEN o.delivered_on_time IS NOT NULL THEN 1 ELSE 0 END), 0) AS eligible_otif_orders,
        COALESCE(SUM(CASE WHEN o.status IN ('Completed','Partially Dispatched') THEN 1 ELSE 0 END), 0) AS delivered_orders
       FROM sales_orders o
       WHERE o.status != 'Cancelled' AND ${ordScope.whereSql}`
    )
    .get(...ordScope.params) as Record<string, number>;

  const dsp = db
    .prepare(
      `SELECT
        COALESCE(SUM(CASE WHEN d.delivered_on_time = 1 THEN 1 ELSE 0 END), 0) AS on_time_deliveries,
        COUNT(*) AS total_deliveries,
        COALESCE(SUM(d.planned_qty_mt), 0) AS planned_qty,
        COALESCE(SUM(d.dispatched_qty_mt), 0) AS actual_dispatch_qty,
        COALESCE(SUM(d.shortage_qty_mt), 0) AS shortage_qty,
        COALESCE(SUM(d.excess_qty_mt), 0) AS excess_qty,
        COALESCE(SUM(d.actual_freight_inr), 0) AS freight_cost
       FROM dispatches d
       WHERE d.status != 'Cancelled' AND ${dspScope.whereSql}`
    )
    .get(...dspScope.params) as Record<string, number>;

  const inv = db
    .prepare(
      `SELECT
        COALESCE(SUM(i.total_invoice_inr), 0) AS total_billed,
        COALESCE(SUM(i.taxable_value_inr), 0) AS net_sales,
        COALESCE(SUM(i.gross_value_inr), 0) AS pre_discount,
        COALESCE(SUM(i.discount_value_inr), 0) AS total_discount,
        COALESCE(SUM(i.paid_amount_inr), 0) AS collected_on_inv,
        COALESCE(SUM(i.outstanding_inr), 0) AS total_outstanding,
        COALESCE(SUM(CASE WHEN i.status = 'Overdue' OR (i.outstanding_inr > 0 AND i.due_date < date('now')) THEN i.outstanding_inr ELSE 0 END), 0) AS overdue_ar,
        COALESCE(SUM(i.cogs_inr), 0) AS total_cogs,
        COALESCE(SUM(CASE WHEN i.broker_id IS NOT NULL THEN i.total_invoice_inr ELSE 0 END), 0) AS broker_sales,
        COALESCE(SUM(CASE WHEN i.broker_id IS NOT NULL THEN i.taxable_value_inr ELSE 0 END), 0) AS broker_net_sales,
        COALESCE(SUM(CASE WHEN i.sale_channel = 'Export' THEN i.total_invoice_inr ELSE 0 END), 0) AS export_sales,
        COALESCE(SUM(CASE WHEN i.sale_channel = 'Domestic' THEN i.total_invoice_inr ELSE 0 END), 0) AS domestic_sales,
        COALESCE(SUM(CASE WHEN i.sale_channel = 'Government' THEN i.total_invoice_inr ELSE 0 END), 0) AS govt_sales,
        COALESCE(SUM(CASE WHEN substr(i.invoice_date,1,7) IN ('2026-10','2026-11') THEN i.total_invoice_inr ELSE 0 END), 0) AS current_period_sales,
        COALESCE(SUM(CASE WHEN substr(i.invoice_date,1,7) IN ('2026-08','2026-09') THEN i.total_invoice_inr ELSE 0 END), 0) AS prev_period_sales
       FROM sales_invoices i
       WHERE i.status != 'Cancelled' AND ${invScope.whereSql}`
    )
    .get(...invScope.params) as Record<string, number>;

  const tgt = db
    .prepare(
      `SELECT COALESCE(SUM(target_value_inr), 0) AS target_val FROM sales_targets WHERE target_dimension = 'Mill' AND ${compOnly.clause}`
    )
    .get(...compOnly.params) as { target_val: number };

  const qt = db
    .prepare(
      `SELECT
        COALESCE(SUM(CASE WHEN status = 'Converted' THEN 1 ELSE 0 END), 0) AS converted,
        COUNT(*) AS total
       FROM quotations WHERE status != 'Draft' AND ${compOnly.clause}`
    )
    .get(...compOnly.params) as { converted: number; total: number };

  const enq = db
    .prepare(
      `SELECT
        COALESCE(SUM(CASE WHEN status = 'Converted' THEN 1 ELSE 0 END), 0) AS converted,
        COUNT(*) AS total
       FROM enquiries WHERE status != 'Cancelled' AND ${compOnly.clause}`
    )
    .get(...compOnly.params) as { converted: number; total: number };

  const tnd = db
    .prepare(
      `SELECT
        COALESCE(SUM(CASE WHEN status = 'Awarded' THEN 1 ELSE 0 END), 0) AS won,
        COALESCE(SUM(CASE WHEN status IN ('Awarded','Lost') THEN 1 ELSE 0 END), 0) AS decided
       FROM tenders WHERE ${compOnly.clause}`
    )
    .get(...compOnly.params) as { won: number; decided: number };

  const cust = db
    .prepare(
      `SELECT
        COUNT(*) AS total_customers,
        COALESCE(SUM(retained_from_prior_fy), 0) AS retained_customers,
        COALESCE(SUM(credit_exposure_inr), 0) AS total_exposure,
        COALESCE(SUM(credit_limit_inr), 0) AS total_limit
       FROM customers WHERE ${compOnly.clause}`
    )
    .get(...compOnly.params) as Record<string, number>;

  const topCustomer = db
    .prepare(
      `SELECT cu.name, COALESCE(SUM(i.total_invoice_inr), 0) AS val
       FROM customers cu JOIN sales_invoices i ON i.customer_id = cu.id
       WHERE i.status != 'Cancelled' AND ${invScope.whereSql}
       GROUP BY cu.id, cu.name ORDER BY val DESC LIMIT 1`
    )
    .get(...invScope.params) as { name: string; val: number } | undefined;

  const topMill = db
    .prepare(
      `SELECT m.name, COALESCE(SUM(i.total_invoice_inr), 0) AS val
       FROM mills m JOIN sales_invoices i ON i.mill_id = m.id
       WHERE i.status != 'Cancelled' AND ${invScope.whereSql}
       GROUP BY m.id, m.name ORDER BY val DESC LIMIT 1`
    )
    .get(...invScope.params) as { name: string; val: number } | undefined;

  const topProduct = db
    .prepare(
      `SELECT p.name, COALESCE(SUM(i.total_invoice_inr), 0) AS val
       FROM products p JOIN sales_invoices i ON i.product_id = p.id
       WHERE i.status != 'Cancelled' AND ${invScope.whereSql}
       GROUP BY p.id, p.name ORDER BY val DESC LIMIT 1`
    )
    .get(...invScope.params) as { name: string; val: number } | undefined;

  const topGrade = db
    .prepare(
      `SELECT g.name, COALESCE(SUM(i.total_invoice_inr), 0) AS val
       FROM product_grades g
       JOIN products p ON p.grade_id = g.id
       JOIN sales_invoices i ON i.product_id = p.id
       WHERE i.status != 'Cancelled' AND ${invScope.whereSql}
       GROUP BY g.id, g.name ORDER BY val DESC LIMIT 1`
    )
    .get(...invScope.params) as { name: string; val: number } | undefined;

  const brkComm = db
    .prepare(`SELECT COALESCE(SUM(commission_amount_inr), 0) AS comm FROM broker_commission_accruals WHERE status != 'Cancelled' AND ${compOnly.clause}`)
    .get(...compOnly.params) as { comm: number };

  const ret = db
    .prepare(
      `SELECT
        COALESCE(SUM(returned_qty_mt), 0) AS returned_qty,
        COALESCE(SUM(approved_replacement_qty_mt), 0) AS approved_rep,
        COALESCE(SUM(replaced_qty_mt), 0) AS replaced_qty
       FROM sales_returns WHERE status != 'Rejected' AND ${compOnly.clause}`
    )
    .get(...compOnly.params) as Record<string, number>;

  const qual = db
    .prepare(
      `SELECT
        COALESCE(SUM(inspected_qty_mt), 0) AS inspected,
        COALESCE(SUM(accepted_qty_mt), 0) AS accepted,
        COALESCE(SUM(rejected_qty_mt), 0) AS rejected
       FROM quality_inspections WHERE ${compOnly.clause}`
    )
    .get(...compOnly.params) as Record<string, number>;

  const cmp = db
    .prepare(`SELECT COUNT(DISTINCT sales_order_id) AS complaint_orders FROM customer_complaints WHERE ${compOnly.clause}`)
    .get(...compOnly.params) as { complaint_orders: number };

  const prod = db
    .prepare(`SELECT COALESCE(SUM(actual_qty_mt), 0) AS actual, COALESCE(SUM(target_qty_mt), 0) AS target FROM production_plans WHERE ${compOnly.clause}`)
    .get(...compOnly.params) as { actual: number; target: number };

  const cap = db
    .prepare(`SELECT COALESCE(SUM(used_capacity_mt), 0) AS used, COALESCE(SUM(available_capacity_mt), 0) AS avail FROM production_capacity WHERE ${compOnly.clause}`)
    .get(...compOnly.params) as { used: number; avail: number };

  const stock = db
    .prepare(`SELECT COALESCE(SUM(total_qty_mt), 0) AS total, COALESCE(SUM(reserved_qty_mt), 0) AS reserved, COALESCE(SUM(available_qty_mt), 0) AS avail FROM inventory_batches WHERE quality_status = 'Approved' AND ${compOnly.clause}`)
    .get(...compOnly.params) as { total: number; reserved: number; avail: number };

  const adv = db
    .prepare(
      `SELECT COALESCE(SUM(r.allocated_amount_inr), 0) AS adv_amt
       FROM customer_receipts r
       WHERE r.receipt_type = 'Advance Receipt' AND r.status != 'Reversed' AND ${rcpScope.whereSql}`
    )
    .get(...rcpScope.params) as { adv_amt: number };

  const wb = db
    .prepare(`SELECT COALESCE(SUM(net_weight_kg), 0) AS actual_kg, COALESCE(SUM(standard_weight_kg), 0) AS std_kg FROM weighbridge_records WHERE ${compOnly.clause}`)
    .get(...compOnly.params) as { actual_kg: number; std_kg: number };

  const cScopeAlias = compOnlyAlias('c');
  const topCustContract = db
    .prepare(
      `SELECT cu.name, COALESCE(SUM(c.delivered_qty_mt), 0) AS deliv, COALESCE(SUM(c.pending_qty_mt), 0) AS pend, COALESCE(SUM(c.net_contract_qty_mt), 0) AS net
       FROM customers cu JOIN sales_contracts c ON c.customer_id = cu.id
       WHERE c.status != 'Rejected' AND ${cScopeAlias.clause}
       GROUP BY cu.id, cu.name ORDER BY net DESC LIMIT 1`
    )
    .get(...cScopeAlias.params) as { name: string; deliv: number; pend: number; net: number } | undefined;

  const actualWeightedRate = con.net_qty > 0 ? con.actual_rate_weighted / con.net_qty : 0;
  const benchWeightedRate = con.net_qty > 0 ? con.bench_rate_weighted / con.net_qty : 0;

  const metrics: PercentageMetricItem[] = [
    // Sales & Contract Analysis (121–130)
    { id: 121, category: 'Sales & Contract', name: 'Contract Fulfilment %', formula: 'Net delivered qty ÷ Net contracted qty × 100', numeratorLabel: 'Delivered Qty (MT)', numeratorValue: roundDecimal(con.delivered_qty), denominatorLabel: 'Net Contracted Qty (MT)', denominatorValue: roundDecimal(con.net_qty), unit: 'MT', valuePct: safePercentage(con.delivered_qty, con.net_qty), dataSource: 'sales_contracts', eligiblePopulation: 'All non-rejected contracts in scope' },
    { id: 122, category: 'Sales & Contract', name: 'Pending Quantity %', formula: 'Open contract qty ÷ Net contracted qty × 100', numeratorLabel: 'Pending Qty (MT)', numeratorValue: roundDecimal(con.pending_qty), denominatorLabel: 'Net Contracted Qty (MT)', denominatorValue: roundDecimal(con.net_qty), unit: 'MT', valuePct: safePercentage(con.pending_qty, con.net_qty), dataSource: 'sales_contracts', eligiblePopulation: 'Open balances across active contracts' },
    { id: 123, category: 'Sales & Contract', name: 'Overdue Quantity %', formula: 'Overdue open qty ÷ Net contracted qty × 100', numeratorLabel: 'Overdue Qty (MT)', numeratorValue: roundDecimal(con.overdue_qty), denominatorLabel: 'Net Contracted Qty (MT)', denominatorValue: roundDecimal(con.net_qty), unit: 'MT', valuePct: safePercentage(con.overdue_qty, con.net_qty), dataSource: 'sales_contracts', eligiblePopulation: 'Open qty past contract valid_to date' },
    { id: 124, category: 'Sales & Contract', name: 'Sales Target Achievement %', formula: 'Actual sales ÷ Target sales × 100', numeratorLabel: 'Actual Sales (INR)', numeratorValue: roundDecimal(inv.total_billed), denominatorLabel: 'Target Sales (INR)', denominatorValue: roundDecimal(tgt.target_val), unit: 'INR', valuePct: safePercentage(inv.total_billed, tgt.target_val), dataSource: 'sales_invoices / sales_targets', eligiblePopulation: 'Posted invoices vs Mill targets' },
    { id: 125, category: 'Sales & Contract', name: 'Sales Growth %', formula: '(Current period − Previous period) ÷ Previous period × 100', numeratorLabel: 'Growth Delta (Oct–Nov vs Aug–Sep)', numeratorValue: roundDecimal(inv.current_period_sales - inv.prev_period_sales), denominatorLabel: 'Previous Period Sales (INR)', denominatorValue: roundDecimal(inv.prev_period_sales), unit: 'INR', valuePct: safePercentage(inv.current_period_sales - inv.prev_period_sales, inv.prev_period_sales), dataSource: 'sales_invoices', eligiblePopulation: 'Bi-monthly comparative invoiced revenue' },
    { id: 126, category: 'Sales & Contract', name: 'Quotation Conversion %', formula: 'Converted quotations ÷ Total eligible quotations × 100', numeratorLabel: 'Converted Quotes', numeratorValue: qt.converted, denominatorLabel: 'Eligible Quotes', denominatorValue: qt.total, unit: 'Count', valuePct: safePercentage(qt.converted, qt.total), dataSource: 'quotations', eligiblePopulation: 'All non-draft commercial quotations' },
    { id: 127, category: 'Sales & Contract', name: 'Contract Cancellation %', formula: 'Cancelled qty ÷ Original contracted qty × 100', numeratorLabel: 'Cancelled Qty (MT)', numeratorValue: roundDecimal(con.cancelled_qty), denominatorLabel: 'Original Contract Qty (MT)', denominatorValue: roundDecimal(con.original_qty), unit: 'MT', valuePct: safePercentage(con.cancelled_qty, con.original_qty), dataSource: 'sales_contracts', eligiblePopulation: 'All booked sales contracts' },
    { id: 128, category: 'Sales & Contract', name: 'On-Time Delivery %', formula: 'On-time deliveries ÷ Total completed deliveries × 100', numeratorLabel: 'On-Time Dispatches', numeratorValue: dsp.on_time_deliveries, denominatorLabel: 'Completed Dispatches', denominatorValue: dsp.total_deliveries, unit: 'Count', valuePct: safePercentage(dsp.on_time_deliveries, dsp.total_deliveries), dataSource: 'dispatches', eligiblePopulation: 'Delivered consignments with POD date' },
    { id: 129, category: 'Sales & Contract', name: 'OTIF %', formula: 'On-time and in-full orders ÷ Total eligible orders × 100', numeratorLabel: 'OTIF Orders', numeratorValue: ord.otif_orders, denominatorLabel: 'Eligible Orders', denominatorValue: ord.eligible_otif_orders, unit: 'Count', valuePct: safePercentage(ord.otif_orders, ord.eligible_otif_orders), dataSource: 'sales_orders', eligiblePopulation: 'Evaluated delivered sales orders' },
    { id: 130, category: 'Sales & Contract', name: 'Order Backlog %', formula: 'Open order qty ÷ Total net order qty × 100', numeratorLabel: 'Open Order Qty (MT)', numeratorValue: roundDecimal(ord.open_qty), denominatorLabel: 'Total Net Order Qty (MT)', denominatorValue: roundDecimal(ord.total_ordered), unit: 'MT', valuePct: safePercentage(ord.open_qty, ord.total_ordered), dataSource: 'sales_orders', eligiblePopulation: 'Non-cancelled sales orders' },

    // Customer & Broker Analysis (131–138)
    { id: 131, category: 'Customer & Broker', name: `Customer Sales Share % (${topCustomer?.name || 'Top Customer'})`, formula: 'Individual customer sales ÷ Total sales × 100', numeratorLabel: `${topCustomer?.name || 'Lead Customer'} Sales`, numeratorValue: roundDecimal(topCustomer?.val || 0), denominatorLabel: 'Total Sales (INR)', denominatorValue: roundDecimal(inv.total_billed), unit: 'INR', valuePct: safePercentage(topCustomer?.val || 0, inv.total_billed), dataSource: 'sales_invoices / customers', eligiblePopulation: 'Leading customer share of posted sales' },
    { id: 132, category: 'Customer & Broker', name: 'Broker Sales Share %', formula: 'Broker-generated sales ÷ Total sales × 100', numeratorLabel: 'Broker Sales (INR)', numeratorValue: roundDecimal(inv.broker_sales), denominatorLabel: 'Total Sales (INR)', denominatorValue: roundDecimal(inv.total_billed), unit: 'INR', valuePct: safePercentage(inv.broker_sales, inv.total_billed), dataSource: 'sales_invoices', eligiblePopulation: 'Invoices linked to registered brokers' },
    { id: 133, category: 'Customer & Broker', name: 'Broker Commission %', formula: 'Brokerage expense ÷ Related net sales × 100', numeratorLabel: 'Brokerage Accrued (INR)', numeratorValue: roundDecimal(brkComm.comm), denominatorLabel: 'Broker Net Sales (INR)', denominatorValue: roundDecimal(inv.broker_net_sales), unit: 'INR', valuePct: safePercentage(brkComm.comm, inv.broker_net_sales), dataSource: 'broker_commission_accruals / sales_invoices', eligiblePopulation: 'Brokered taxable invoice base' },
    { id: 134, category: 'Customer & Broker', name: 'Customer Retention %', formula: 'Retained customers ÷ Beginning-period customers × 100', numeratorLabel: 'Retained Buyers', numeratorValue: cust.retained_customers, denominatorLabel: 'Active Buyer Base', denominatorValue: cust.total_customers, unit: 'Count', valuePct: safePercentage(cust.retained_customers, cust.total_customers), dataSource: 'customers', eligiblePopulation: 'Repeat buyers across FY 2025-26 to FY 2026-27' },
    { id: 135, category: 'Customer & Broker', name: 'Customer Credit Utilisation %', formula: 'Credit exposure ÷ Approved credit limit × 100', numeratorLabel: 'Credit Exposure (INR)', numeratorValue: roundDecimal(cust.total_exposure), denominatorLabel: 'Approved Credit Limit (INR)', denominatorValue: roundDecimal(cust.total_limit), unit: 'INR', valuePct: safePercentage(cust.total_exposure, cust.total_limit), dataSource: 'customers', eligiblePopulation: 'All active customers with approved limits' },
    { id: 136, category: 'Customer & Broker', name: 'Customer Return %', formula: 'Returned qty ÷ Delivered qty × 100', numeratorLabel: 'Returned Qty (MT)', numeratorValue: roundDecimal(ret.returned_qty), denominatorLabel: 'Delivered Qty (MT)', denominatorValue: roundDecimal(dsp.actual_dispatch_qty), unit: 'MT', valuePct: safePercentage(ret.returned_qty, dsp.actual_dispatch_qty), dataSource: 'sales_returns / dispatches', eligiblePopulation: 'Authorised returns vs total dispatches' },
    { id: 137, category: 'Customer & Broker', name: 'Quality Acceptance %', formula: 'Accepted qty ÷ Inspected qty × 100', numeratorLabel: 'Accepted Qty (MT)', numeratorValue: roundDecimal(qual.accepted), denominatorLabel: 'Inspected Qty (MT)', denominatorValue: roundDecimal(qual.inspected), unit: 'MT', valuePct: safePercentage(qual.accepted, qual.inspected), dataSource: 'quality_inspections', eligiblePopulation: 'Pre-dispatch inspected batches' },
    { id: 138, category: 'Customer & Broker', name: 'Customer Complaint %', formula: 'Orders with complaints ÷ Total delivered orders × 100', numeratorLabel: 'Orders With Complaints', numeratorValue: cmp.complaint_orders, denominatorLabel: 'Delivered Orders', denominatorValue: ord.delivered_orders, unit: 'Count', valuePct: safePercentage(cmp.complaint_orders, ord.delivered_orders), dataSource: 'customer_complaints / sales_orders', eligiblePopulation: 'Unique orders logging formal complaints' },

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
    { id: 163, category: 'Corporate & Jute Industry', name: 'Transporter On-Time Delivery %', formula: 'On-time transporter deliveries ÷ Completed transporter deliveries × 100', numeratorLabel: 'Transporter On-Time Loads', numeratorValue: dsp.on_time_deliveries, denominatorLabel: 'Completed Carrier Loads', denominatorValue: dsp.total_deliveries, unit: 'Count', valuePct: safePercentage(dsp.on_time_deliveries, dsp.total_deliveries), dataSource: 'dispatches / transporters', eligiblePopulation: 'All carrier consignments with POD' },
    { id: 164, category: 'Corporate & Jute Industry', name: 'Government Sales Share %', formula: 'Government sales ÷ Total sales × 100', numeratorLabel: 'Government Sales (INR)', numeratorValue: roundDecimal(inv.govt_sales), denominatorLabel: 'Total Sales (INR)', denominatorValue: roundDecimal(inv.total_billed), unit: 'INR', valuePct: safePercentage(inv.govt_sales, inv.total_billed), dataSource: 'sales_invoices', eligiblePopulation: 'FCI / PUNSUP / JCO government billing' },
    { id: 165, category: 'Corporate & Jute Industry', name: 'Government Order Fulfilment %', formula: 'Govt delivered qty ÷ Net govt contracted qty × 100', numeratorLabel: 'Govt Delivered (MT)', numeratorValue: roundDecimal(con.govt_delivered), denominatorLabel: 'Govt Net Contracted (MT)', denominatorValue: roundDecimal(con.govt_net), unit: 'MT', valuePct: safePercentage(con.govt_delivered, con.govt_net), dataSource: 'sales_contracts / government_orders', eligiblePopulation: 'Mandatory Jute Packaging Act indents' },
    { id: 166, category: 'Corporate & Jute Industry', name: 'Advance Payment Coverage %', formula: 'Adjusted advance amount ÷ Relevant contract value × 100', numeratorLabel: 'Adjusted Advances (INR)', numeratorValue: roundDecimal(adv.adv_amt), denominatorLabel: 'Active Contract Value (INR)', denominatorValue: roundDecimal(con.total_contract_value), unit: 'INR', valuePct: safePercentage(adv.adv_amt, con.total_contract_value), dataSource: 'customer_receipts / sales_contracts', eligiblePopulation: 'Customer advance receipts vs contract book' },
    { id: 167, category: 'Corporate & Jute Industry', name: 'Tender Success %', formula: 'Successful tenders ÷ Total decided tenders × 100', numeratorLabel: 'Awarded Tenders', numeratorValue: tnd.won, denominatorLabel: 'Decided Tenders', denominatorValue: tnd.decided, unit: 'Count', valuePct: safePercentage(tnd.won, tnd.decided), dataSource: 'tenders', eligiblePopulation: 'Closed/decided Govt & private tenders' },
    { id: 168, category: 'Corporate & Jute Industry', name: 'Enquiry Conversion %', formula: 'Converted enquiries ÷ Total eligible enquiries × 100', numeratorLabel: 'Converted Enquiries', numeratorValue: enq.converted, denominatorLabel: 'Eligible Enquiries', denominatorValue: enq.total, unit: 'Count', valuePct: safePercentage(enq.converted, enq.total), dataSource: 'enquiries', eligiblePopulation: 'All non-cancelled customer/broker enquiries' },
    { id: 169, category: 'Corporate & Jute Industry', name: 'Sales Return Replacement %', formula: 'Replaced qty ÷ Approved replacement qty × 100', numeratorLabel: 'Replaced Qty (MT)', numeratorValue: roundDecimal(ret.replaced_qty), denominatorLabel: 'Approved Replacement Qty (MT)', denominatorValue: roundDecimal(ret.approved_rep), unit: 'MT', valuePct: safePercentage(ret.replaced_qty, ret.approved_rep), dataSource: 'sales_returns', eligiblePopulation: 'Authorised return replacement orders' },
    { id: 170, category: 'Corporate & Jute Industry', name: 'Actual Weight Variance %', formula: '(Actual weight − Standard weight) ÷ Standard weight × 100', numeratorLabel: 'Net Weight Variance (KG)', numeratorValue: roundDecimal(wb.actual_kg - wb.std_kg), denominatorLabel: 'Standard Weight (KG)', denominatorValue: roundDecimal(wb.std_kg), unit: 'KG', valuePct: safePercentage(wb.actual_kg - wb.std_kg, wb.std_kg, 3), dataSource: 'weighbridge_records', eligiblePopulation: 'All verified mill weighbridge slips' },
  ];

  return {
    refreshedAt: new Date().toISOString(),
    reportingDate: new Date().toISOString().slice(0, 10),
    metrics,
  };
}

/**
 * Transparent Statistical Forecasting Engine (Requirements #5, #6, #116)
 * Uses linear trend + weighted moving average over actual SQL history.
 * Never fabricates insights when history is insufficient.
 */
export function computeStatisticalForecasts(filter: ScopeFilter) {
  const db = getDb();
  const invScope = applyScope(filter, 'i.company_id', 'i.mill_id');

  const history = db
    .prepare(
      `SELECT
        substr(i.invoice_date, 1, 7) AS period,
        ROUND(SUM(i.billed_qty_mt), 2) AS qty_mt,
        ROUND(SUM(i.total_invoice_inr), 2) AS sales_inr,
        ROUND(SUM(i.paid_amount_inr), 2) AS collected_inr
       FROM sales_invoices i
       WHERE i.status != 'Cancelled' AND ${invScope.whereSql}
       GROUP BY substr(i.invoice_date, 1, 7)
       ORDER BY period ASC`
    )
    .all(...invScope.params) as Array<{ period: string; qty_mt: number; sales_inr: number; collected_inr: number }>;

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
    // Residual std error for transparent confidence band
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
  const qtyProj = sufficient ? projectSeries(history.map((h) => h.qty_mt), 3) : [];
  const revProj = sufficient ? projectSeries(history.map((h) => h.sales_inr), 3) : [];
  const colProj = sufficient ? projectSeries(history.map((h) => h.collected_inr), 3) : [];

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

  // Risk Scoring directly from real contract & receivable tables
  const compOnly = buildInClause(filter.companyIds, 'c.company_id');
  const contractRisks = db
    .prepare(
      `SELECT
        c.document_number, cu.name AS customer_name, p.name AS product_name,
        c.pending_qty_mt, c.net_contract_qty_mt, c.valid_to, c.status,
        CAST(julianday(c.valid_to) - julianday('now') AS INTEGER) AS days_to_expiry
       FROM sales_contracts c
       JOIN customers cu ON cu.id = c.customer_id
       JOIN products p ON p.id = c.product_id
       WHERE c.pending_qty_mt > 0 AND c.status NOT IN ('Cancelled','Closed','Completed') AND ${compOnly.clause}
       ORDER BY days_to_expiry ASC`
    )
    .all(...compOnly.params) as Array<Record<string, unknown>>;

  const paymentRisks = db
    .prepare(
      `SELECT
        cu.code, cu.name, cu.segment, cu.credit_limit_inr, cu.credit_exposure_inr,
        COALESCE(SUM(CASE WHEN i.outstanding_inr > 0 AND i.due_date < date('now') THEN i.outstanding_inr ELSE 0 END), 0) AS overdue_inr,
        COALESCE(SUM(i.outstanding_inr), 0) AS total_ar_inr
       FROM customers cu
       LEFT JOIN sales_invoices i ON i.customer_id = cu.id AND i.status != 'Cancelled'
       WHERE cu.company_id IN (${filter.companyIds.map(() => '?').join(',') || "''"})
       GROUP BY cu.id, cu.code, cu.name, cu.segment, cu.credit_limit_inr, cu.credit_exposure_inr
       ORDER BY overdue_inr DESC`
    )
    .all(...filter.companyIds) as Array<Record<string, unknown>>;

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
    contractRisks: contractRisks.map((r) => {
      const days = Number(r.days_to_expiry ?? 0);
      const pendingRatio = Number(r.net_contract_qty_mt) > 0 ? Number(r.pending_qty_mt) / Number(r.net_contract_qty_mt) : 0;
      const riskLevel = days < 0 ? 'Critical' : days <= 20 && pendingRatio > 0.2 ? 'High' : days <= 40 ? 'Medium' : 'Low';
      return { ...r, riskLevel };
    }),
    paymentRisks: paymentRisks.map((r) => {
      const utilPct = safePercentage(Number(r.credit_exposure_inr), Number(r.credit_limit_inr)) ?? 0;
      const overdue = Number(r.overdue_inr);
      const riskLevel = overdue > 5000000 || utilPct > 85 ? 'High' : overdue > 0 || utilPct > 65 ? 'Medium' : 'Low';
      return { ...r, creditUtilPct: utilPct, riskLevel };
    }),
  };
}
