import { query, type SqlParam } from '../db/connection.ts';
import { roundDecimal, safePercentage } from '../../shared/formatters.ts';
import { computeStatisticalForecasts, type ScopeFilter } from './analytics.ts';
import { buildQualityLookupMap } from './qualityMaster.ts';

export interface MisReportMeta {
  id: number;
  code: string;
  name: string;
  category:
    | 'Sales Periodicals'
    | 'Contract & Order MIS'
    | 'Customer & Broker MIS'
    | 'Product, Rate & Mill MIS'
    | 'Production, Stock & Logistics'
    | 'Quality, Returns & Exceptions'
    | 'Billing, GST & Finance'
    | 'Trade, Targets & Forecasts';
  description: string;
}

export const ALL_50_MIS_REPORTS: MisReportMeta[] = [
  { id: 171, code: 'R171', name: 'Daily Sales Report', category: 'Sales Periodicals', description: 'Day-wise posted sales invoices, quantities, taxes and totals.' },
  { id: 172, code: 'R172', name: 'Monthly Sales Report', category: 'Sales Periodicals', description: 'Month-wise revenue, MT volume, channel split and collections.' },
  { id: 173, code: 'R173', name: 'Quarterly Sales Report', category: 'Sales Periodicals', description: 'Quarter-wise consolidated sales value, quantity and outstanding.' },
  { id: 174, code: 'R174', name: 'Annual Sales Report', category: 'Sales Periodicals', description: 'Financial year consolidated revenue and volume performance.' },
  { id: 175, code: 'R175', name: 'Sales Contract Register', category: 'Contract & Order MIS', description: 'Master register of booked contracts with delivered and pending quantities.' },
  { id: 176, code: 'R176', name: 'Pending Contract Report', category: 'Contract & Order MIS', description: 'All open contracts with unfulfilled pending balances.' },
  { id: 177, code: 'R177', name: 'Overdue Contract Report', category: 'Contract & Order MIS', description: 'Contracts with open quantities past validity end date.' },
  { id: 178, code: 'R178', name: 'Contract Ageing Report', category: 'Contract & Order MIS', description: 'Ageing brackets of open sales contracts from booking date.' },
  { id: 179, code: 'R179', name: 'Contract Expiry Report', category: 'Contract & Order MIS', description: 'Contracts expiring within 60 days or already expired.' },
  { id: 180, code: 'R180', name: 'Contract Amendment Report', category: 'Contract & Order MIS', description: 'Audit log of contract quantity, rate and validity revisions.' },
  { id: 181, code: 'R181', name: 'Customer Sales Report', category: 'Customer & Broker MIS', description: 'Customer-wise invoiced MT, net value, tax and share.' },
  { id: 182, code: 'R182', name: 'Customer Outstanding Report', category: 'Customer & Broker MIS', description: 'Customer-wise billed, paid, outstanding and overdue receivables.' },
  { id: 183, code: 'R183', name: 'Customer Ledger Report', category: 'Customer & Broker MIS', description: 'Chronological debit/credit customer ledger across invoices, receipts and notes.' },
  { id: 184, code: 'R184', name: 'Customer Credit Exposure Report', category: 'Customer & Broker MIS', description: 'Approved credit limits vs live exposure and utilisation %.' },
  { id: 185, code: 'R185', name: 'Broker Sales Report', category: 'Customer & Broker MIS', description: 'Broker-wise contracted volume, billed value and sales share.' },
  { id: 186, code: 'R186', name: 'Broker Commission Report', category: 'Customer & Broker MIS', description: 'Commission accruals, TDS, net payable and settlement status.' },
  { id: 187, code: 'R187', name: 'Broker Pending Contract Report', category: 'Customer & Broker MIS', description: 'Open pending contract volumes tracked by broker.' },
  { id: 188, code: 'R188', name: 'Product-Wise Sales Report', category: 'Product, Rate & Mill MIS', description: 'SKU and category sales volume, average rate and revenue.' },
  { id: 189, code: 'R189', name: 'Grade-Wise Sales Report', category: 'Product, Rate & Mill MIS', description: 'BIS and commercial jute grade sales distribution.' },
  { id: 190, code: 'R190', name: 'Mill-Wise Sales Report', category: 'Product, Rate & Mill MIS', description: 'Mill-level sales output, invoiced value and open receivables.' },
  { id: 191, code: 'R191', name: 'Market Rate History Report', category: 'Product, Rate & Mill MIS', description: 'IJMA and exchange spot rate movements across jute grades.' },
  { id: 192, code: 'R192', name: 'Contract Rate Comparison Report', category: 'Product, Rate & Mill MIS', description: 'Booked contract rate vs market benchmark and variance %.' },
  { id: 193, code: 'R193', name: 'Production vs Sales Report', category: 'Production, Stock & Logistics', description: 'Mill production plans vs invoiced sales and ATP balance.' },
  { id: 194, code: 'R194', name: 'Stock Availability Report', category: 'Production, Stock & Logistics', description: 'Warehouse batch stock: total, reserved, available and standard/actual weight.' },
  { id: 195, code: 'R195', name: 'Daily Dispatch Report', category: 'Production, Stock & Logistics', description: 'Mill dispatches, bales loaded, vehicle, LR and POD status.' },
  { id: 196, code: 'R196', name: 'Vehicle & Transporter Report', category: 'Production, Stock & Logistics', description: 'Transporter volume, on-time rate and freight efficiency.' },
  { id: 197, code: 'R197', name: 'Weighbridge Report', category: 'Production, Stock & Logistics', description: 'Gross, tare, net and standard weights with tolerance check.' },
  { id: 198, code: 'R198', name: 'Freight Analysis Report', category: 'Production, Stock & Logistics', description: 'Agreed vs actual freight cost and freight per MT variance.' },
  { id: 199, code: 'R199', name: 'Quality Inspection Report', category: 'Quality, Returns & Exceptions', description: 'Pre-dispatch inspection outcomes, accepted vs rejected MT.' },
  { id: 200, code: 'R200', name: 'Quality Rejection Report', category: 'Quality, Returns & Exceptions', description: 'Rejected quantities, lab moisture deviations and CAPA claims.' },
  { id: 201, code: 'R201', name: 'Weight Shortage Report', category: 'Quality, Returns & Exceptions', description: 'Dispatches with transit weight shortage and shortage %.' },
  { id: 202, code: 'R202', name: 'Sales Return Report', category: 'Quality, Returns & Exceptions', description: 'Customer returns, replacement quantities and credit impact.' },
  { id: 203, code: 'R203', name: 'Sales Invoice Register', category: 'Billing, GST & Finance', description: 'Complete posted sales invoice register with payment status.' },
  { id: 204, code: 'R204', name: 'GST Sales Register', category: 'Billing, GST & Finance', description: 'HSN, customer GSTIN, taxable value, CGST, SGST and IGST ledger.' },
  { id: 205, code: 'R205', name: 'E-Invoice & E-Way Bill Report', category: 'Billing, GST & Finance', description: 'Statutory compliance readiness and external GSP status per invoice.' },
  { id: 206, code: 'R206', name: 'Payment Collection Report', category: 'Billing, GST & Finance', description: 'Cleared receipts by mode (RTGS, NEFT, LC, SWIFT) and allocation.' },
  { id: 207, code: 'R207', name: 'Receivable Ageing Report', category: 'Billing, GST & Finance', description: 'Invoice ageing across Current, 1–30, 31–60, 61–90 and 90+ days.' },
  { id: 208, code: 'R208', name: 'Advance Payment Report', category: 'Billing, GST & Finance', description: 'Customer advance receipts, invoice adjustments and open advances.' },
  { id: 209, code: 'R209', name: 'Credit & Debit Note Report', category: 'Billing, GST & Finance', description: 'Commercial adjustments, moisture credits and rate debit notes.' },
  { id: 210, code: 'R210', name: 'Domestic Sales Report', category: 'Trade, Targets & Forecasts', description: 'Indian domestic market sales by customer, state and product.' },
  { id: 211, code: 'R211', name: 'Export Sales Report', category: 'Trade, Targets & Forecasts', description: 'International shipments, currencies, LCs, containers and ports.' },
  { id: 212, code: 'R212', name: 'Government Sales Report', category: 'Trade, Targets & Forecasts', description: 'FCI / PUNSUP / JCO government supply obligations and fulfilment.' },
  { id: 213, code: 'R213', name: 'Tender Performance Report', category: 'Trade, Targets & Forecasts', description: 'Government & private tender bids, EMD and award outcomes.' },
  { id: 214, code: 'R214', name: 'Sales Target vs Actual Report', category: 'Trade, Targets & Forecasts', description: 'Mill and executive sales targets vs achieved MT and INR.' },
  { id: 215, code: 'R215', name: 'Sales Growth Report', category: 'Trade, Targets & Forecasts', description: 'Month-over-month sales volume and revenue growth analysis.' },
  { id: 216, code: 'R216', name: 'Sales Forecast Report', category: 'Trade, Targets & Forecasts', description: 'Statistical 3-month revenue projection with confidence range.' },
  { id: 217, code: 'R217', name: 'Demand Forecast Report', category: 'Trade, Targets & Forecasts', description: 'Statistical 3-month jute MT tonnage demand projection.' },
  { id: 218, code: 'R218', name: 'Collection Forecast Report', category: 'Trade, Targets & Forecasts', description: 'Expected cash collection schedule from open receivables and trend.' },
  { id: 219, code: 'R219', name: 'Sales Exception Report', category: 'Trade, Targets & Forecasts', description: 'Unified exceptions: overdue contracts, delayed dispatches, claims & overdue AR.' },
  { id: 220, code: 'R220', name: 'Consolidated Corporate MIS Report', category: 'Trade, Targets & Forecasts', description: 'Group company & mill executive MIS summary (no profit margin calculations).' },
];

export interface MisColumn {
  key: string;
  label: string;
  type: 'text' | 'currency' | 'number' | 'percent' | 'date' | 'status';
  summable?: boolean;
}

export interface MisReportResult {
  meta: MisReportMeta;
  refreshedAt: string;
  columns: MisColumn[];
  rows: Array<Record<string, unknown>>;
  totals: Record<string, number>;
}

function inAny(vals: string[], col: string, startIdx = 1): { sql: string; params: SqlParam[]; nextIdx: number } {
  if (!vals.length) return { sql: '1 = 0', params: [], nextIdx: startIdx };
  return { sql: `${col} = ANY($${startIdx}::text[])`, params: [vals], nextIdx: startIdx + 1 };
}

function computeTotals(columns: MisColumn[], rows: Array<Record<string, unknown>>): Record<string, number> {
  const totals: Record<string, number> = {};
  for (const col of columns) {
    if (col.summable) {
      totals[col.key] = roundDecimal(
        rows.reduce((acc, r) => acc + (Number(r[col.key]) || 0), 0),
        2
      );
    }
  }
  return totals;
}

export async function generateMisReport(reportCode: string, filter: ScopeFilter): Promise<MisReportResult> {
  const meta = ALL_50_MIS_REPORTS.find((r) => r.code === reportCode) || ALL_50_MIS_REPORTS[0];
  const cComp = inAny(filter.companyIds, 'i.company_id', 1);
  const conComp = inAny(filter.companyIds, 'c.company_id', 1);
  const plainComp = inAny(filter.companyIds, 'company_id', 1);

  const dateCond = (col: string, params: SqlParam[], startIdx: number) => {
    let sql = '';
    let idx = startIdx;
    if (filter.startDate) {
      sql += ` AND ${col} >= $${idx++}`;
      params.push(filter.startDate);
    }
    if (filter.endDate) {
      sql += ` AND ${col} <= $${idx++}`;
      params.push(filter.endDate);
    }
    return sql;
  };

  let columns: MisColumn[] = [];
  let rows: Array<Record<string, unknown>> = [];

  switch (meta.code) {
    case 'R171':
    case 'R203': {
      columns = [
        { key: 'invoice_date', label: 'Invoice Date', type: 'date' },
        { key: 'document_number', label: 'Invoice No', type: 'text' },
        { key: 'sale_channel', label: 'Channel', type: 'text' },
        { key: 'mill_name', label: 'Mill', type: 'text' },
        { key: 'customer_name', label: 'Customer', type: 'text' },
        { key: 'product_name', label: 'Product', type: 'text' },
        { key: 'billed_qty_mt', label: 'Qty (MT)', type: 'number', summable: true },
        { key: 'taxable_value_inr', label: 'Taxable (INR)', type: 'currency', summable: true },
        { key: 'total_tax_inr', label: 'GST (INR)', type: 'currency', summable: true },
        { key: 'total_invoice_inr', label: 'Invoice Value (INR)', type: 'currency', summable: true },
        { key: 'outstanding_inr', label: 'Outstanding (INR)', type: 'currency', summable: true },
        { key: 'status', label: 'Status', type: 'status' },
      ];
      const p: SqlParam[] = [...cComp.params];
      const dSql = dateCond('i.invoice_date', p, cComp.nextIdx);
      const qualityMap = await buildQualityLookupMap();
      const res = await query<Record<string, unknown>>(
        `SELECT i.invoice_date, i.document_number, i.sale_channel, m.name AS mill_name, cu.name AS customer_name,
                i.product_id, i.quality_name, pr.name AS product_name, i.billed_qty_mt, i.taxable_value_inr,
                (COALESCE(i.cgst_inr, 0) + COALESCE(i.sgst_inr, 0) + COALESCE(i.igst_inr, 0))::double precision AS total_tax_inr,
                i.total_invoice_inr, i.outstanding_inr, i.status
         FROM sales_invoices i
         JOIN mills m ON m.id = i.mill_id
         JOIN customers cu ON cu.id = i.customer_id
         LEFT JOIN products pr ON pr.id = i.product_id
         WHERE i.status != 'Cancelled' AND COALESCE(i.is_deleted, 0) = 0 AND ${cComp.sql} ${dSql}
         ORDER BY i.invoice_date DESC`,
        p
      );
      rows = res.rows.map((r) => ({
        ...r,
        product_name: r.product_name || r.quality_name || qualityMap.get(String(r.product_id || ''))?.name || '',
      }));
      break;
    }

    case 'R172':
    case 'R173':
    case 'R174':
    case 'R215': {
      const groupExpr =
        meta.code === 'R173'
          ? `CASE WHEN substr(i.invoice_date, 6, 2) ~ '^[0-9]{2}$' THEN substr(i.invoice_date,1,4) || '-Q' || ((CAST(substr(i.invoice_date,6,2) AS INTEGER) - 1) / 3 + 1)::text ELSE 'Unknown' END`
          : meta.code === 'R174'
          ? `substr(i.invoice_date,1,4)`
          : `substr(i.invoice_date,1,7)`;
      columns = [
        { key: 'period', label: 'Period', type: 'text' },
        { key: 'invoice_count', label: 'Invoices', type: 'number', summable: true },
        { key: 'qty_mt', label: 'Sales Qty (MT)', type: 'number', summable: true },
        { key: 'domestic_inr', label: 'Domestic (INR)', type: 'currency', summable: true },
        { key: 'export_inr', label: 'Export (INR)', type: 'currency', summable: true },
        { key: 'govt_inr', label: 'Government (INR)', type: 'currency', summable: true },
        { key: 'total_sales_inr', label: 'Total Sales (INR)', type: 'currency', summable: true },
        { key: 'collected_inr', label: 'Collected (INR)', type: 'currency', summable: true },
        { key: 'growth_pct', label: 'Period Growth %', type: 'percent' },
      ];
      const p: SqlParam[] = [...cComp.params];
      const dSql = dateCond('i.invoice_date', p, cComp.nextIdx);
      const rawRes = await query<Record<string, unknown>>(
        `SELECT ${groupExpr} AS period,
                COUNT(*)::int AS invoice_count,
                ROUND(COALESCE(SUM(i.billed_qty_mt), 0)::numeric, 2)::double precision AS qty_mt,
                ROUND(COALESCE(SUM(CASE WHEN i.sale_channel = 'Domestic' THEN i.total_invoice_inr ELSE 0 END), 0)::numeric, 2)::double precision AS domestic_inr,
                ROUND(COALESCE(SUM(CASE WHEN i.sale_channel = 'Export' THEN i.total_invoice_inr ELSE 0 END), 0)::numeric, 2)::double precision AS export_inr,
                ROUND(COALESCE(SUM(CASE WHEN i.sale_channel = 'Government' THEN i.total_invoice_inr ELSE 0 END), 0)::numeric, 2)::double precision AS govt_inr,
                ROUND(COALESCE(SUM(i.total_invoice_inr), 0)::numeric, 2)::double precision AS total_sales_inr,
                ROUND(COALESCE(SUM(i.paid_amount_inr), 0)::numeric, 2)::double precision AS collected_inr
         FROM sales_invoices i
         WHERE i.status != 'Cancelled' AND COALESCE(i.is_deleted, 0) = 0 AND ${cComp.sql} ${dSql}
         GROUP BY period ORDER BY period ASC`,
        p
      );
      const raw = rawRes.rows;
      rows = raw.map((row, idx) => {
        const prev = idx > 0 ? Number(raw[idx - 1].total_sales_inr) : null;
        const curr = Number(row.total_sales_inr);
        return {
          ...row,
          growth_pct: prev !== null ? safePercentage(curr - prev, prev) : null,
        };
      });
      break;
    }

    case 'R175':
    case 'R176':
    case 'R177':
    case 'R178':
    case 'R179': {
      columns = [
        { key: 'document_number', label: 'Contract No', type: 'text' },
        { key: 'contract_date', label: 'Date', type: 'date' },
        { key: 'valid_to', label: 'Valid To', type: 'date' },
        { key: 'customer_name', label: 'Customer', type: 'text' },
        { key: 'broker_name', label: 'Broker', type: 'text' },
        { key: 'product_name', label: 'Product', type: 'text' },
        { key: 'net_contract_qty_mt', label: 'Net Qty (MT)', type: 'number', summable: true },
        { key: 'delivered_qty_mt', label: 'Delivered (MT)', type: 'number', summable: true },
        { key: 'pending_qty_mt', label: 'Pending (MT)', type: 'number', summable: true },
        { key: 'fulfilment_pct', label: 'Fulfilment %', type: 'percent' },
        { key: 'age_days', label: 'Age (Days)', type: 'number' },
        { key: 'total_value_inr', label: 'Contract Value (INR)', type: 'currency', summable: true },
        { key: 'status', label: 'Status', type: 'status' },
      ];
      let extra = '';
      if (meta.code === 'R176') extra = ` AND c.pending_qty_mt > 0`;
      if (meta.code === 'R177') extra = ` AND c.pending_qty_mt > 0 AND c.valid_to < TO_CHAR(CURRENT_DATE, 'YYYY-MM-DD')`;
      if (meta.code === 'R179') {
        extra = ` AND c.valid_to ~ '^\\d{4}-\\d{2}-\\d{2}' AND (substr(c.valid_to, 1, 10)::date - CURRENT_DATE) <= 60`;
      }
      const qualityMap = await buildQualityLookupMap();
      const rawRes = await query<Record<string, unknown>>(
        `SELECT c.document_number, c.contract_date, c.valid_to, cu.name AS customer_name,
                COALESCE(b.name, 'Direct') AS broker_name, c.product_id, c.buyer_quality, pr.name AS product_name,
                c.net_contract_qty_mt, c.delivered_qty_mt, c.pending_qty_mt,
                CASE WHEN c.contract_date ~ '^\\d{4}-\\d{2}-\\d{2}' THEN (CURRENT_DATE - substr(c.contract_date, 1, 10)::date)::int ELSE 0 END AS age_days,
                c.total_value_inr, c.status
         FROM sales_contracts c
         JOIN customers cu ON cu.id = c.customer_id
         LEFT JOIN brokers b ON b.id = c.broker_id
         LEFT JOIN products pr ON pr.id = c.product_id
         WHERE ${conComp.sql} ${extra}
         ORDER BY c.contract_date DESC`,
        conComp.params
      );
      rows = rawRes.rows.map((r) => ({
        ...r,
        product_name: r.product_name || r.buyer_quality || qualityMap.get(String(r.product_id || ''))?.name || '',
        fulfilment_pct: safePercentage(Number(r.delivered_qty_mt), Number(r.net_contract_qty_mt)),
      }));
      break;
    }

    case 'R180': {
      columns = [
        { key: 'document_number', label: 'Amendment No', type: 'text' },
        { key: 'contract_no', label: 'Contract No', type: 'text' },
        { key: 'amendment_date', label: 'Date', type: 'date' },
        { key: 'previous_qty_mt', label: 'Prev Qty (MT)', type: 'number' },
        { key: 'new_qty_mt', label: 'New Qty (MT)', type: 'number' },
        { key: 'previous_rate', label: 'Prev Rate (INR)', type: 'currency' },
        { key: 'new_rate', label: 'New Rate (INR)', type: 'currency' },
        { key: 'new_valid_to', label: 'Revised Validity', type: 'date' },
        { key: 'reason', label: 'Reason', type: 'text' },
        { key: 'status', label: 'Status', type: 'status' },
      ];
      const res = await query<Record<string, unknown>>(
        `SELECT a.document_number, c.document_number AS contract_no, a.amendment_date,
                a.previous_qty_mt, a.new_qty_mt, a.previous_rate, a.new_rate, a.new_valid_to, a.reason, a.status
         FROM contract_amendments a
         JOIN sales_contracts c ON c.id = a.contract_id
         WHERE ${conComp.sql} ORDER BY a.amendment_date DESC`,
        conComp.params
      );
      rows = res.rows;
      break;
    }

    case 'R181':
    case 'R182':
    case 'R184': {
      columns = [
        { key: 'code', label: 'Code', type: 'text' },
        { key: 'customer_name', label: 'Customer', type: 'text' },
        { key: 'segment', label: 'Segment', type: 'text' },
        { key: 'qty_mt', label: 'Billed Qty (MT)', type: 'number', summable: true },
        { key: 'billed_inr', label: 'Billed (INR)', type: 'currency', summable: true },
        { key: 'paid_inr', label: 'Collected (INR)', type: 'currency', summable: true },
        { key: 'outstanding_inr', label: 'Outstanding (INR)', type: 'currency', summable: true },
        { key: 'credit_limit_inr', label: 'Credit Limit (INR)', type: 'currency', summable: true },
        { key: 'credit_util_pct', label: 'Credit Util %', type: 'percent' },
      ];
      const custComp = inAny(filter.companyIds, 'cu.company_id', 1);
      const rawRes = await query<Record<string, unknown>>(
        `SELECT cu.code, cu.name AS customer_name, cu.segment, cu.credit_limit_inr, cu.credit_exposure_inr,
                ROUND(COALESCE(SUM(i.billed_qty_mt), 0)::numeric, 2)::double precision AS qty_mt,
                ROUND(COALESCE(SUM(i.total_invoice_inr), 0)::numeric, 2)::double precision AS billed_inr,
                ROUND(COALESCE(SUM(i.paid_amount_inr), 0)::numeric, 2)::double precision AS paid_inr,
                ROUND(COALESCE(SUM(i.outstanding_inr), 0)::numeric, 2)::double precision AS outstanding_inr
         FROM customers cu
         LEFT JOIN sales_invoices i ON i.customer_id = cu.id AND i.status != 'Cancelled' AND COALESCE(i.is_deleted, 0) = 0
         WHERE ${custComp.sql}
         GROUP BY cu.id, cu.code, cu.name, cu.segment, cu.credit_limit_inr, cu.credit_exposure_inr
         ORDER BY billed_inr DESC`,
        custComp.params
      );
      rows = rawRes.rows.map((r) => ({
        ...r,
        credit_util_pct: safePercentage(Number(r.credit_exposure_inr), Number(r.credit_limit_inr)),
      }));
      break;
    }

    case 'R183': {
      columns = [
        { key: 'entry_date', label: 'Date', type: 'date' },
        { key: 'customer_name', label: 'Customer', type: 'text' },
        { key: 'entry_type', label: 'Voucher Type', type: 'text' },
        { key: 'document_number', label: 'Document No', type: 'text' },
        { key: 'debit_inr', label: 'Debit (INR)', type: 'currency', summable: true },
        { key: 'credit_inr', label: 'Credit (INR)', type: 'currency', summable: true },
      ];
      const invCo = inAny(filter.companyIds, 'i.company_id', 1);
      const rcpCo = inAny(filter.companyIds, 'r.company_id', invCo.nextIdx);
      const res = await query<Record<string, unknown>>(
        `SELECT i.invoice_date AS entry_date, cu.name AS customer_name, 'Sales Invoice' AS entry_type,
                i.document_number, i.total_invoice_inr AS debit_inr, 0::double precision AS credit_inr
         FROM sales_invoices i JOIN customers cu ON cu.id = i.customer_id
         WHERE i.status != 'Cancelled' AND COALESCE(i.is_deleted, 0) = 0 AND ${invCo.sql}
         UNION ALL
         SELECT r.receipt_date AS entry_date, cu.name AS customer_name, r.receipt_type AS entry_type,
                r.document_number, 0::double precision AS debit_inr, r.amount_inr AS credit_inr
         FROM customer_receipts r JOIN customers cu ON cu.id = r.customer_id
         WHERE r.status != 'Reversed' AND ${rcpCo.sql}
         ORDER BY entry_date DESC`,
        [...invCo.params, ...rcpCo.params]
      );
      rows = res.rows;
      break;
    }

    case 'R185':
    case 'R187': {
      columns = [
        { key: 'code', label: 'Broker Code', type: 'text' },
        { key: 'broker_name', label: 'Broker Name', type: 'text' },
        { key: 'commission_basis', label: 'Basis', type: 'text' },
        { key: 'contract_qty_mt', label: 'Contracted (MT)', type: 'number', summable: true },
        { key: 'delivered_qty_mt', label: 'Delivered (MT)', type: 'number', summable: true },
        { key: 'pending_qty_mt', label: 'Pending (MT)', type: 'number', summable: true },
        { key: 'fulfilment_pct', label: 'Fulfilment %', type: 'percent' },
        { key: 'contract_value_inr', label: 'Contract Value (INR)', type: 'currency', summable: true },
      ];
      const bComp = inAny(filter.companyIds, 'b.company_id', 1);
      const rawRes = await query<Record<string, unknown>>(
        `SELECT b.code, b.name AS broker_name, b.commission_basis,
                ROUND(COALESCE(SUM(c.net_contract_qty_mt), 0)::numeric, 2)::double precision AS contract_qty_mt,
                ROUND(COALESCE(SUM(c.delivered_qty_mt), 0)::numeric, 2)::double precision AS delivered_qty_mt,
                ROUND(COALESCE(SUM(c.pending_qty_mt), 0)::numeric, 2)::double precision AS pending_qty_mt,
                ROUND(COALESCE(SUM(c.total_value_inr), 0)::numeric, 2)::double precision AS contract_value_inr
         FROM brokers b
         LEFT JOIN sales_contracts c ON c.broker_id = b.id AND c.status != 'Cancelled'
         WHERE ${bComp.sql}
         GROUP BY b.id, b.code, b.name, b.commission_basis
         ORDER BY contract_value_inr DESC`,
        bComp.params
      );
      rows = rawRes.rows.map((r) => ({
        ...r,
        fulfilment_pct: safePercentage(Number(r.delivered_qty_mt), Number(r.contract_qty_mt)),
      }));
      break;
    }

    case 'R186': {
      columns = [
        { key: 'document_number', label: 'Settlement No', type: 'text' },
        { key: 'accrual_date', label: 'Accrual Date', type: 'date' },
        { key: 'broker_name', label: 'Broker', type: 'text' },
        { key: 'contract_no', label: 'Contract', type: 'text' },
        { key: 'eligible_sales_inr', label: 'Eligible Sales (INR)', type: 'currency', summable: true },
        { key: 'commission_basis', label: 'Basis', type: 'text' },
        { key: 'commission_amount_inr', label: 'Commission (INR)', type: 'currency', summable: true },
        { key: 'tds_inr', label: 'TDS (INR)', type: 'currency', summable: true },
        { key: 'net_payable_inr', label: 'Net Payable (INR)', type: 'currency', summable: true },
        { key: 'status', label: 'Status', type: 'status' },
      ];
      const aComp = inAny(filter.companyIds, 'a.company_id', 1);
      const res = await query<Record<string, unknown>>(
        `SELECT a.document_number, a.accrual_date, b.name AS broker_name, c.document_number AS contract_no,
                a.eligible_sales_inr, a.commission_basis, a.commission_amount_inr, a.tds_inr, a.net_payable_inr, a.status
         FROM broker_commission_accruals a
         JOIN brokers b ON b.id = a.broker_id
         JOIN sales_contracts c ON c.id = a.contract_id
         WHERE ${aComp.sql} ORDER BY a.accrual_date DESC`,
        aComp.params
      );
      rows = res.rows;
      break;
    }

    case 'R188':
    case 'R189':
    case 'R190': {
      if (meta.code === 'R190') {
        columns = [
          { key: 'code', label: 'Mill Code', type: 'text' },
          { key: 'name', label: 'Mill Name', type: 'text' },
          { key: 'qty_mt', label: 'Sales Qty (MT)', type: 'number', summable: true },
          { key: 'sales_inr', label: 'Invoiced Sales (INR)', type: 'currency', summable: true },
          { key: 'outstanding_inr', label: 'Outstanding (INR)', type: 'currency', summable: true },
          { key: 'share_pct', label: 'Group Share %', type: 'percent' },
        ];
        const mComp = inAny(filter.companyIds, 'm.company_id', 1);
        const rawRes = await query<Record<string, unknown>>(
          `SELECT m.code, m.name,
                  ROUND(COALESCE(SUM(i.billed_qty_mt), 0)::numeric, 2)::double precision AS qty_mt,
                  ROUND(COALESCE(SUM(i.total_invoice_inr), 0)::numeric, 2)::double precision AS sales_inr,
                  ROUND(COALESCE(SUM(i.outstanding_inr), 0)::numeric, 2)::double precision AS outstanding_inr
           FROM mills m LEFT JOIN sales_invoices i ON i.mill_id = m.id AND i.status != 'Cancelled' AND COALESCE(i.is_deleted, 0) = 0
           WHERE ${mComp.sql} GROUP BY m.id, m.code, m.name ORDER BY sales_inr DESC`,
          mComp.params
        );
        const totalSales = rawRes.rows.reduce((s, r) => s + Number(r.sales_inr), 0);
        rows = rawRes.rows.map((r) => ({ ...r, share_pct: safePercentage(Number(r.sales_inr), totalSales) }));
      } else {
        columns = [
          { key: 'name', label: meta.code === 'R189' ? 'Grade' : 'Product', type: 'text' },
          { key: 'category', label: 'Category', type: 'text' },
          { key: 'qty_mt', label: 'Billed Qty (MT)', type: 'number', summable: true },
          { key: 'avg_rate_inr', label: 'Avg Rate (INR/MT)', type: 'currency' },
          { key: 'sales_inr', label: 'Sales Value (INR)', type: 'currency', summable: true },
          { key: 'share_pct', label: 'Sales Share %', type: 'percent' },
        ];
        const qualityMap = await buildQualityLookupMap();
        const sql =
          meta.code === 'R189'
            ? `SELECT g.name, g.category,
                      ROUND(COALESCE(SUM(i.billed_qty_mt), 0)::numeric, 2)::double precision AS qty_mt,
                      ROUND(COALESCE(SUM(i.total_invoice_inr), 0)::numeric, 2)::double precision AS sales_inr,
                      ROUND((SUM(i.taxable_value_inr) / NULLIF(SUM(i.billed_qty_mt), 0))::numeric, 2)::double precision AS avg_rate_inr
               FROM product_grades g JOIN products p ON p.grade_id = g.id JOIN sales_invoices i ON i.product_id = p.id
               WHERE i.status != 'Cancelled' AND COALESCE(i.is_deleted, 0) = 0 AND ${cComp.sql}
               GROUP BY g.id, g.name, g.category ORDER BY sales_inr DESC`
            : `SELECT COALESCE(NULLIF(i.product_id, ''), p.id) AS product_id,
                      MAX(COALESCE(NULLIF(i.quality_name, ''), p.name, '')) AS name,
                      p.category,
                      ROUND(COALESCE(SUM(i.billed_qty_mt), 0)::numeric, 2)::double precision AS qty_mt,
                      ROUND(COALESCE(SUM(i.total_invoice_inr), 0)::numeric, 2)::double precision AS sales_inr,
                      ROUND((SUM(i.taxable_value_inr) / NULLIF(SUM(i.billed_qty_mt), 0))::numeric, 2)::double precision AS avg_rate_inr
               FROM sales_invoices i LEFT JOIN products p ON p.id = i.product_id
               WHERE i.status != 'Cancelled' AND COALESCE(i.is_deleted, 0) = 0 AND ${cComp.sql}
               GROUP BY COALESCE(NULLIF(i.product_id, ''), p.id), p.category ORDER BY sales_inr DESC`;
        const rawRes = await query<Record<string, unknown>>(sql, cComp.params);
        const totalSales = rawRes.rows.reduce((s, r) => s + Number(r.sales_inr), 0);
        rows = rawRes.rows.map((r) => {
          const q = meta.code === 'R188' ? qualityMap.get(String(r.product_id || '')) : undefined;
          return {
            ...r,
            name: r.name || q?.name || String(r.product_id || ''),
            category: r.category || q?.category || 'Jute',
            share_pct: safePercentage(Number(r.sales_inr), totalSales),
          };
        });
      }
      break;
    }

    case 'R191': {
      columns = [
        { key: 'rate_date', label: 'Rate Date', type: 'date' },
        { key: 'product_name', label: 'Product', type: 'text' },
        { key: 'market_name', label: 'Market Hub', type: 'text' },
        { key: 'previous_rate_inr', label: 'Previous Rate (INR/MT)', type: 'currency' },
        { key: 'rate_per_mt_inr', label: 'Current Rate (INR/MT)', type: 'currency' },
        { key: 'change_pct', label: 'Change %', type: 'percent' },
        { key: 'source', label: 'Source', type: 'text' },
      ];
      const mrComp = inAny(filter.companyIds, 'mr.company_id', 1);
      const qualityMap = await buildQualityLookupMap();
      const res = await query<Record<string, unknown>>(
        `SELECT mr.rate_date, mr.product_id, p.name AS product_name, mr.market_name, mr.previous_rate_inr, mr.rate_per_mt_inr, mr.change_pct, mr.source
         FROM market_rates mr LEFT JOIN products p ON p.id = mr.product_id
         WHERE ${mrComp.sql} ORDER BY mr.rate_date DESC`,
        mrComp.params
      );
      rows = res.rows.map((r) => ({
        ...r,
        product_name: r.product_name || qualityMap.get(String(r.product_id || ''))?.name || '',
      }));
      break;
    }

    case 'R192': {
      columns = [
        { key: 'document_number', label: 'Contract No', type: 'text' },
        { key: 'customer_name', label: 'Customer', type: 'text' },
        { key: 'product_name', label: 'Product', type: 'text' },
        { key: 'net_contract_qty_mt', label: 'Qty (MT)', type: 'number', summable: true },
        { key: 'benchmark_rate_inr', label: 'Benchmark (INR/MT)', type: 'currency' },
        { key: 'rate_per_mt', label: 'Contract Rate (INR/MT)', type: 'currency' },
        { key: 'variance_pct', label: 'Rate Variance %', type: 'percent' },
      ];
      const qualityMap = await buildQualityLookupMap();
      const rawRes = await query<Record<string, unknown>>(
        `SELECT c.document_number, cu.name AS customer_name, c.product_id, c.buyer_quality, p.name AS product_name,
                c.net_contract_qty_mt, c.benchmark_rate_inr, c.rate_per_mt
         FROM sales_contracts c JOIN customers cu ON cu.id = c.customer_id LEFT JOIN products p ON p.id = c.product_id
         WHERE ${conComp.sql}`,
        conComp.params
      );
      rows = rawRes.rows.map((r) => ({
        ...r,
        product_name: r.product_name || r.buyer_quality || qualityMap.get(String(r.product_id || ''))?.name || '',
        variance_pct: safePercentage(Number(r.rate_per_mt) - Number(r.benchmark_rate_inr), Number(r.benchmark_rate_inr)),
      }));
      break;
    }

    case 'R193': {
      columns = [
        { key: 'document_number', label: 'Plan No', type: 'text' },
        { key: 'mill_name', label: 'Mill', type: 'text' },
        { key: 'product_name', label: 'Product', type: 'text' },
        { key: 'plan_type', label: 'Mode', type: 'text' },
        { key: 'target_qty_mt', label: 'Target Prod (MT)', type: 'number', summable: true },
        { key: 'actual_qty_mt', label: 'Actual Prod (MT)', type: 'number', summable: true },
        { key: 'atp_qty_mt', label: 'ATP Stock (MT)', type: 'number', summable: true },
        { key: 'achievement_pct', label: 'Achievement %', type: 'percent' },
        { key: 'status', label: 'Status', type: 'status' },
      ];
      const ppComp = inAny(filter.companyIds, 'pp.company_id', 1);
      const qualityMap = await buildQualityLookupMap();
      const rawRes = await query<Record<string, unknown>>(
        `SELECT pp.document_number, m.name AS mill_name, pp.product_id, p.name AS product_name, pp.plan_type,
                pp.target_qty_mt, pp.actual_qty_mt, pp.atp_qty_mt, pp.status
         FROM production_plans pp JOIN mills m ON m.id = pp.mill_id LEFT JOIN products p ON p.id = pp.product_id
         WHERE ${ppComp.sql}`,
        ppComp.params
      );
      rows = rawRes.rows.map((r) => ({
        ...r,
        product_name: r.product_name || qualityMap.get(String(r.product_id || ''))?.name || '',
        achievement_pct: safePercentage(Number(r.actual_qty_mt), Number(r.target_qty_mt)),
      }));
      break;
    }

    case 'R194': {
      columns = [
        { key: 'batch_number', label: 'Batch No', type: 'text' },
        { key: 'mill_name', label: 'Mill', type: 'text' },
        { key: 'product_name', label: 'Product', type: 'text' },
        { key: 'total_qty_mt', label: 'Total (MT)', type: 'number', summable: true },
        { key: 'reserved_qty_mt', label: 'Reserved (MT)', type: 'number', summable: true },
        { key: 'available_qty_mt', label: 'Available (MT)', type: 'number', summable: true },
        { key: 'bales_count', label: 'Bales', type: 'number', summable: true },
        { key: 'quality_status', label: 'QA Status', type: 'status' },
      ];
      const bComp = inAny(filter.companyIds, 'ib.company_id', 1);
      const qualityMap = await buildQualityLookupMap();
      const res = await query<Record<string, unknown>>(
        `SELECT ib.batch_number, m.name AS mill_name, ib.product_id, p.name AS product_name,
                ib.total_qty_mt, ib.reserved_qty_mt, ib.available_qty_mt, ib.bales_count, ib.quality_status
         FROM inventory_batches ib JOIN mills m ON m.id = ib.mill_id LEFT JOIN products p ON p.id = ib.product_id
         WHERE ${bComp.sql} ORDER BY ib.manufactured_date DESC`,
        bComp.params
      );
      rows = res.rows.map((r) => ({
        ...r,
        product_name: r.product_name || qualityMap.get(String(r.product_id || ''))?.name || '',
      }));
      break;
    }

    case 'R195':
    case 'R198':
    case 'R201': {
      columns = [
        { key: 'dispatch_date', label: 'Dispatch Date', type: 'date' },
        { key: 'document_number', label: 'Dispatch No', type: 'text' },
        { key: 'mill_name', label: 'Mill', type: 'text' },
        { key: 'customer_name', label: 'Customer', type: 'text' },
        { key: 'vehicle_number', label: 'Vehicle', type: 'text' },
        { key: 'dispatched_qty_mt', label: 'Dispatched (MT)', type: 'number', summable: true },
        { key: 'shortage_qty_mt', label: 'Shortage (MT)', type: 'number', summable: true },
        { key: 'agreed_freight_inr', label: 'Agreed Freight', type: 'currency', summable: true },
        { key: 'actual_freight_inr', label: 'Actual Freight', type: 'currency', summable: true },
        { key: 'pod_status', label: 'POD Status', type: 'status' },
      ];
      const dComp = inAny(filter.companyIds, 'd.company_id', 1);
      const extra = meta.code === 'R201' ? ' AND d.shortage_qty_mt > 0' : '';
      const res = await query<Record<string, unknown>>(
        `SELECT d.dispatch_date, d.document_number, m.name AS mill_name, cu.name AS customer_name,
                d.vehicle_number, d.dispatched_qty_mt, d.shortage_qty_mt, d.agreed_freight_inr, d.actual_freight_inr, d.pod_status
         FROM dispatches d JOIN mills m ON m.id = d.mill_id JOIN customers cu ON cu.id = d.customer_id
         WHERE ${dComp.sql} ${extra} ORDER BY d.dispatch_date DESC`,
        dComp.params
      );
      rows = res.rows;
      break;
    }

    case 'R196': {
      columns = [
        { key: 'code', label: 'Code', type: 'text' },
        { key: 'name', label: 'Transporter', type: 'text' },
        { key: 'loads', label: 'Loads', type: 'number', summable: true },
        { key: 'total_qty_mt', label: 'Moved (MT)', type: 'number', summable: true },
        { key: 'total_freight_inr', label: 'Total Freight (INR)', type: 'currency', summable: true },
        { key: 'on_time_pct', label: 'On-Time %', type: 'percent' },
      ];
      const tComp = inAny(filter.companyIds, 't.company_id', 1);
      const rawRes = await query<Record<string, unknown>>(
        `SELECT t.code, t.name, COUNT(d.id)::int AS loads,
                ROUND(COALESCE(SUM(d.dispatched_qty_mt), 0)::numeric, 2)::double precision AS total_qty_mt,
                ROUND(COALESCE(SUM(d.actual_freight_inr), 0)::numeric, 2)::double precision AS total_freight_inr,
                COALESCE(SUM(d.delivered_on_time), 0)::int AS ot_loads
         FROM transporters t LEFT JOIN dispatches d ON d.transporter_id = t.id
         WHERE ${tComp.sql} GROUP BY t.id, t.code, t.name`,
        tComp.params
      );
      rows = rawRes.rows.map((r) => ({ ...r, on_time_pct: safePercentage(Number(r.ot_loads), Number(r.loads)) }));
      break;
    }

    case 'R197': {
      columns = [
        { key: 'document_number', label: 'Slip No', type: 'text' },
        { key: 'weighment_time', label: 'Timestamp', type: 'text' },
        { key: 'vehicle_number', label: 'Vehicle', type: 'text' },
        { key: 'gross_weight_kg', label: 'Gross (KG)', type: 'number', summable: true },
        { key: 'tare_weight_kg', label: 'Tare (KG)', type: 'number', summable: true },
        { key: 'net_weight_kg', label: 'Net (KG)', type: 'number', summable: true },
        { key: 'standard_weight_kg', label: 'Standard (KG)', type: 'number', summable: true },
        { key: 'variance_pct', label: 'Variance %', type: 'percent' },
        { key: 'operator_name', label: 'Operator', type: 'text' },
      ];
      const res = await query<Record<string, unknown>>(
        `SELECT document_number, weighment_time, vehicle_number, gross_weight_kg, tare_weight_kg, net_weight_kg, standard_weight_kg, variance_pct, operator_name
         FROM weighbridge_records WHERE ${plainComp.sql} ORDER BY weighment_time DESC`,
        plainComp.params
      );
      rows = res.rows;
      break;
    }

    case 'R199':
    case 'R200': {
      columns = [
        { key: 'document_number', label: 'Inspection No', type: 'text' },
        { key: 'inspection_date', label: 'Date', type: 'date' },
        { key: 'mill_name', label: 'Mill', type: 'text' },
        { key: 'product_name', label: 'Product', type: 'text' },
        { key: 'inspected_qty_mt', label: 'Inspected (MT)', type: 'number', summable: true },
        { key: 'accepted_qty_mt', label: 'Accepted (MT)', type: 'number', summable: true },
        { key: 'rejected_qty_mt', label: 'Rejected (MT)', type: 'number', summable: true },
        { key: 'acceptance_pct', label: 'Acceptance %', type: 'percent' },
        { key: 'result', label: 'Result', type: 'status' },
      ];
      const qComp = inAny(filter.companyIds, 'q.company_id', 1);
      const qualityMap = await buildQualityLookupMap();
      const extra = meta.code === 'R200' ? ' AND q.rejected_qty_mt > 0' : '';
      const rawRes = await query<Record<string, unknown>>(
        `SELECT q.document_number, q.inspection_date, m.name AS mill_name, q.product_id, p.name AS product_name,
                q.inspected_qty_mt, q.accepted_qty_mt, q.rejected_qty_mt, q.result
         FROM quality_inspections q JOIN mills m ON m.id = q.mill_id LEFT JOIN products p ON p.id = q.product_id
         WHERE ${qComp.sql} ${extra} ORDER BY q.inspection_date DESC`,
        qComp.params
      );
      rows = rawRes.rows.map((r) => ({
        ...r,
        product_name: r.product_name || qualityMap.get(String(r.product_id || ''))?.name || '',
        acceptance_pct: safePercentage(Number(r.accepted_qty_mt), Number(r.inspected_qty_mt)),
      }));
      break;
    }

    case 'R202': {
      columns = [
        { key: 'document_number', label: 'Return No', type: 'text' },
        { key: 'return_date', label: 'Date', type: 'date' },
        { key: 'customer_name', label: 'Customer', type: 'text' },
        { key: 'product_name', label: 'Product', type: 'text' },
        { key: 'returned_qty_mt', label: 'Returned (MT)', type: 'number', summable: true },
        { key: 'replaced_qty_mt', label: 'Replaced (MT)', type: 'number', summable: true },
        { key: 'return_value_inr', label: 'Return Value (INR)', type: 'currency', summable: true },
        { key: 'reason', label: 'Reason', type: 'text' },
        { key: 'status', label: 'Status', type: 'status' },
      ];
      const srComp = inAny(filter.companyIds, 'sr.company_id', 1);
      const qualityMap = await buildQualityLookupMap();
      const res = await query<Record<string, unknown>>(
        `SELECT sr.document_number, sr.return_date, cu.name AS customer_name, sr.product_id, p.name AS product_name,
                sr.returned_qty_mt, sr.replaced_qty_mt, sr.return_value_inr, sr.reason, sr.status
         FROM sales_returns sr JOIN customers cu ON cu.id = sr.customer_id LEFT JOIN products p ON p.id = sr.product_id
         WHERE ${srComp.sql}`,
        srComp.params
      );
      rows = res.rows.map((r) => ({
        ...r,
        product_name: r.product_name || qualityMap.get(String(r.product_id || ''))?.name || '',
      }));
      break;
    }

    case 'R204':
    case 'R205': {
      columns = [
        { key: 'document_number', label: 'Invoice No', type: 'text' },
        { key: 'invoice_date', label: 'Date', type: 'date' },
        { key: 'customer_name', label: 'Customer', type: 'text' },
        { key: 'gstin', label: 'Customer GSTIN', type: 'text' },
        { key: 'hsn_code', label: 'HSN', type: 'text' },
        { key: 'taxable_value_inr', label: 'Taxable (INR)', type: 'currency', summable: true },
        { key: 'cgst_inr', label: 'CGST', type: 'currency', summable: true },
        { key: 'sgst_inr', label: 'SGST', type: 'currency', summable: true },
        { key: 'igst_inr', label: 'IGST', type: 'currency', summable: true },
        { key: 'einvoice_status', label: 'E-Invoice Status', type: 'text' },
        { key: 'eway_bill_status', label: 'E-Way Bill Status', type: 'text' },
      ];
      const res = await query<Record<string, unknown>>(
        `SELECT i.document_number, i.invoice_date, cu.name AS customer_name, COALESCE(cu.gstin, 'EXPORT / URP') AS gstin,
                i.hsn_code, i.taxable_value_inr, i.cgst_inr, i.sgst_inr, i.igst_inr,
                CASE WHEN i.irn_status = 'Processed' THEN 'Legacy reference - verify on portal' ELSE i.einvoice_status END AS einvoice_status,
                i.eway_bill_status
         FROM sales_invoices i JOIN customers cu ON cu.id = i.customer_id
         WHERE i.status != 'Cancelled' AND COALESCE(i.is_deleted, 0) = 0 AND ${cComp.sql} ORDER BY i.invoice_date DESC`,
        cComp.params
      );
      rows = res.rows;
      break;
    }

    case 'R206':
    case 'R208': {
      columns = [
        { key: 'document_number', label: 'Receipt No', type: 'text' },
        { key: 'receipt_date', label: 'Date', type: 'date' },
        { key: 'receipt_type', label: 'Type', type: 'text' },
        { key: 'customer_name', label: 'Customer', type: 'text' },
        { key: 'payment_mode', label: 'Mode', type: 'text' },
        { key: 'bank_reference', label: 'Bank Reference', type: 'text' },
        { key: 'amount_inr', label: 'Amount (INR)', type: 'currency', summable: true },
        { key: 'allocated_amount_inr', label: 'Allocated (INR)', type: 'currency', summable: true },
        { key: 'status', label: 'Status', type: 'status' },
      ];
      const rComp = inAny(filter.companyIds, 'r.company_id', 1);
      const extra = meta.code === 'R208' ? ` AND r.receipt_type = 'Advance Receipt'` : '';
      const res = await query<Record<string, unknown>>(
        `SELECT r.document_number, r.receipt_date, r.receipt_type, cu.name AS customer_name,
                r.payment_mode, r.bank_reference, r.amount_inr, r.allocated_amount_inr, r.status
         FROM customer_receipts r JOIN customers cu ON cu.id = r.customer_id
         WHERE ${rComp.sql} ${extra} ORDER BY r.receipt_date DESC`,
        rComp.params
      );
      rows = res.rows;
      break;
    }

    case 'R207': {
      columns = [
        { key: 'document_number', label: 'Invoice No', type: 'text' },
        { key: 'customer_name', label: 'Customer', type: 'text' },
        { key: 'due_date', label: 'Due Date', type: 'date' },
        { key: 'overdue_days', label: 'Days Overdue', type: 'number' },
        { key: 'current_inr', label: 'Current', type: 'currency', summable: true },
        { key: 'bucket_30_inr', label: '1–30 Days', type: 'currency', summable: true },
        { key: 'bucket_60_inr', label: '31–60 Days', type: 'currency', summable: true },
        { key: 'bucket_90_inr', label: '61–90 Days', type: 'currency', summable: true },
        { key: 'bucket_180_inr', label: '90+ Days', type: 'currency', summable: true },
        { key: 'outstanding_inr', label: 'Total Outstanding', type: 'currency', summable: true },
      ];
      const rawRes = await query<Record<string, unknown>>(
        `SELECT i.document_number, cu.name AS customer_name, i.due_date, i.outstanding_inr,
                CASE WHEN i.due_date ~ '^\\d{4}-\\d{2}-\\d{2}' THEN (CURRENT_DATE - substr(i.due_date, 1, 10)::date)::int ELSE 0 END AS overdue_days
         FROM sales_invoices i JOIN customers cu ON cu.id = i.customer_id
         WHERE i.outstanding_inr > 0 AND i.status != 'Cancelled' AND COALESCE(i.is_deleted, 0) = 0 AND ${cComp.sql}`,
        cComp.params
      );
      rows = rawRes.rows.map((r) => {
        const d = Number(r.overdue_days);
        const amt = Number(r.outstanding_inr);
        return {
          ...r,
          overdue_days: Math.max(0, d),
          current_inr: d <= 0 ? amt : 0,
          bucket_30_inr: d > 0 && d <= 30 ? amt : 0,
          bucket_60_inr: d > 30 && d <= 60 ? amt : 0,
          bucket_90_inr: d > 60 && d <= 90 ? amt : 0,
          bucket_180_inr: d > 90 ? amt : 0,
        };
      });
      break;
    }

    case 'R209': {
      columns = [
        { key: 'document_number', label: 'Note No', type: 'text' },
        { key: 'note_type', label: 'Type', type: 'text' },
        { key: 'note_date', label: 'Date', type: 'date' },
        { key: 'customer_name', label: 'Customer', type: 'text' },
        { key: 'taxable_amount_inr', label: 'Taxable (INR)', type: 'currency', summable: true },
        { key: 'gst_amount_inr', label: 'GST (INR)', type: 'currency', summable: true },
        { key: 'total_amount_inr', label: 'Total (INR)', type: 'currency', summable: true },
        { key: 'reason', label: 'Reason', type: 'text' },
        { key: 'status', label: 'Status', type: 'status' },
      ];
      const nComp = inAny(filter.companyIds, 'n.company_id', 1);
      const res = await query<Record<string, unknown>>(
        `SELECT n.document_number, n.note_type, n.note_date, cu.name AS customer_name,
                n.taxable_amount_inr, n.gst_amount_inr, n.total_amount_inr, n.reason, n.status
         FROM credit_debit_notes n JOIN customers cu ON cu.id = n.customer_id
         WHERE ${nComp.sql}`,
        nComp.params
      );
      rows = res.rows;
      break;
    }

    case 'R210':
    case 'R211':
    case 'R212': {
      const channel = meta.code === 'R210' ? 'Domestic' : meta.code === 'R211' ? 'Export' : 'Government';
      columns = [
        { key: 'document_number', label: 'Invoice No', type: 'text' },
        { key: 'invoice_date', label: 'Date', type: 'date' },
        { key: 'customer_name', label: 'Customer', type: 'text' },
        { key: 'product_name', label: 'Product', type: 'text' },
        { key: 'billed_qty_mt', label: 'Qty (MT)', type: 'number', summable: true },
        { key: 'currency', label: 'Currency', type: 'text' },
        { key: 'total_invoice_inr', label: 'Total Value (INR)', type: 'currency', summable: true },
        { key: 'outstanding_inr', label: 'Outstanding (INR)', type: 'currency', summable: true },
        { key: 'status', label: 'Status', type: 'status' },
      ];
      const chComp = inAny(filter.companyIds, 'i.company_id', 2);
      const qualityMap = await buildQualityLookupMap();
      const res = await query<Record<string, unknown>>(
        `SELECT i.document_number, i.invoice_date, cu.name AS customer_name, i.product_id, i.quality_name, p.name AS product_name,
                i.billed_qty_mt, i.currency, i.total_invoice_inr, i.outstanding_inr, i.status
         FROM sales_invoices i JOIN customers cu ON cu.id = i.customer_id LEFT JOIN products p ON p.id = i.product_id
         WHERE i.sale_channel = $1 AND i.status != 'Cancelled' AND COALESCE(i.is_deleted, 0) = 0 AND ${chComp.sql}`,
        [channel, ...chComp.params]
      );
      rows = res.rows.map((r) => ({
        ...r,
        product_name: r.product_name || r.quality_name || qualityMap.get(String(r.product_id || ''))?.name || '',
      }));
      break;
    }

    case 'R213': {
      columns = [
        { key: 'document_number', label: 'Tender ID', type: 'text' },
        { key: 'tender_ref', label: 'Authority Ref', type: 'text' },
        { key: 'issuing_authority', label: 'Issuing Authority', type: 'text' },
        { key: 'submission_date', label: 'Submitted', type: 'date' },
        { key: 'tender_qty_mt', label: 'Qty (MT)', type: 'number', summable: true },
        { key: 'bid_rate_inr', label: 'Bid Rate (INR/MT)', type: 'currency' },
        { key: 'emd_amount_inr', label: 'EMD (INR)', type: 'currency', summable: true },
        { key: 'status', label: 'Status', type: 'status' },
      ];
      const res = await query<Record<string, unknown>>(
        `SELECT document_number, tender_ref, issuing_authority, submission_date, tender_qty_mt, bid_rate_inr, emd_amount_inr, status
         FROM tenders WHERE ${plainComp.sql}`,
        plainComp.params
      );
      rows = res.rows;
      break;
    }

    case 'R214': {
      columns = [
        { key: 'target_dimension', label: 'Dimension', type: 'text' },
        { key: 'dimension_name', label: 'Unit / Executive', type: 'text' },
        { key: 'period_label', label: 'Period', type: 'text' },
        { key: 'target_qty_mt', label: 'Target Qty (MT)', type: 'number', summable: true },
        { key: 'achieved_qty_mt', label: 'Actual Qty (MT)', type: 'number', summable: true },
        { key: 'target_value_inr', label: 'Target (INR)', type: 'currency', summable: true },
        { key: 'achieved_value_inr', label: 'Actual (INR)', type: 'currency', summable: true },
        { key: 'achievement_pct', label: 'Achievement %', type: 'percent' },
      ];
      const rawRes = await query<Record<string, unknown>>(
        `SELECT target_dimension, dimension_name, period_label, target_qty_mt, achieved_qty_mt, target_value_inr, achieved_value_inr
         FROM sales_targets WHERE ${plainComp.sql}`,
        plainComp.params
      );
      rows = rawRes.rows.map((r) => ({ ...r, achievement_pct: safePercentage(Number(r.achieved_value_inr), Number(r.target_value_inr)) }));
      break;
    }

    case 'R216':
    case 'R217':
    case 'R218': {
      const fc = await computeStatisticalForecasts(filter);
      columns = [
        { key: 'period', label: 'Forecast Month', type: 'text' },
        { key: 'projectedQtyMt', label: 'Projected Demand (MT)', type: 'number', summable: true },
        { key: 'projectedSalesInr', label: 'Projected Sales (INR)', type: 'currency', summable: true },
        { key: 'salesLowInr', label: 'Lower 80% Band (INR)', type: 'currency', summable: true },
        { key: 'salesHighInr', label: 'Upper 80% Band (INR)', type: 'currency', summable: true },
        { key: 'projectedCollectionInr', label: 'Projected Collection (INR)', type: 'currency', summable: true },
      ];
      rows = fc.forecastRows as unknown as Array<Record<string, unknown>>;
      break;
    }

    case 'R219': {
      columns = [
        { key: 'exception_type', label: 'Exception Category', type: 'text' },
        { key: 'document_number', label: 'Document No', type: 'text' },
        { key: 'party_name', label: 'Customer / Party', type: 'text' },
        { key: 'metric_detail', label: 'Exposure / Detail', type: 'text' },
        { key: 'severity', label: 'Severity', type: 'status' },
      ];
      const qComp = inAny(filter.companyIds, 'q.company_id', 1);
      const [overdueContractsRes, overdueInvoicesRes, openClaimsRes] = await Promise.all([
        query<Record<string, unknown>>(
          `SELECT 'Overdue Contract' AS exception_type, c.document_number, cu.name AS party_name,
                  c.pending_qty_mt::text || ' MT open past ' || c.valid_to AS metric_detail, 'Critical' AS severity
           FROM sales_contracts c JOIN customers cu ON cu.id = c.customer_id
           WHERE c.pending_qty_mt > 0 AND c.valid_to < TO_CHAR(CURRENT_DATE, 'YYYY-MM-DD') AND ${conComp.sql}`,
          conComp.params
        ),
        query<Record<string, unknown>>(
          `SELECT 'Overdue Receivable' AS exception_type, i.document_number, cu.name AS party_name,
                  '₹' || ROUND(COALESCE(i.outstanding_inr, 0)::numeric, 0)::text || ' past due ' || i.due_date AS metric_detail, 'High' AS severity
           FROM sales_invoices i JOIN customers cu ON cu.id = i.customer_id
           WHERE i.outstanding_inr > 0 AND i.due_date < TO_CHAR(CURRENT_DATE, 'YYYY-MM-DD') AND COALESCE(i.is_deleted, 0) = 0 AND ${cComp.sql}`,
          cComp.params
        ),
        query<Record<string, unknown>>(
          `SELECT 'Quality / Weight Claim' AS exception_type, q.document_number, cu.name AS party_name,
                  q.claim_type || ' — ' || q.affected_qty_mt::text || ' MT' AS metric_detail, 'Medium' AS severity
           FROM quality_claims q JOIN customers cu ON cu.id = q.customer_id
           WHERE q.status NOT IN ('Closed','Rejected') AND ${qComp.sql}`,
          qComp.params
        ),
      ]);
      rows = [...overdueContractsRes.rows, ...overdueInvoicesRes.rows, ...openClaimsRes.rows];
      break;
    }

    case 'R220':
    default: {
      columns = [
        { key: 'company_name', label: 'Company', type: 'text' },
        { key: 'mill_name', label: 'Mill', type: 'text' },
        { key: 'contract_qty_mt', label: 'Contracted (MT)', type: 'number', summable: true },
        { key: 'invoiced_qty_mt', label: 'Invoiced (MT)', type: 'number', summable: true },
        { key: 'sales_value_inr', label: 'Sales Value (INR)', type: 'currency', summable: true },
        { key: 'collected_inr', label: 'Collected (INR)', type: 'currency', summable: true },
        { key: 'outstanding_inr', label: 'Outstanding (INR)', type: 'currency', summable: true },
        { key: 'freight_inr', label: 'Actual Freight (INR)', type: 'currency', summable: true },
      ];
      const mComp = inAny(filter.companyIds, 'm.company_id', 1);
      const res = await query<Record<string, unknown>>(
        `SELECT co.name AS company_name, m.name AS mill_name,
                ROUND(COALESCE((SELECT SUM(c.net_contract_qty_mt) FROM sales_contracts c WHERE c.mill_id = m.id AND c.status != 'Cancelled'), 0)::numeric, 2)::double precision AS contract_qty_mt,
                ROUND(COALESCE((SELECT SUM(i.billed_qty_mt) FROM sales_invoices i WHERE i.mill_id = m.id AND i.status != 'Cancelled' AND COALESCE(i.is_deleted, 0) = 0), 0)::numeric, 2)::double precision AS invoiced_qty_mt,
                ROUND(COALESCE((SELECT SUM(i.total_invoice_inr) FROM sales_invoices i WHERE i.mill_id = m.id AND i.status != 'Cancelled' AND COALESCE(i.is_deleted, 0) = 0), 0)::numeric, 2)::double precision AS sales_value_inr,
                ROUND(COALESCE((SELECT SUM(i.paid_amount_inr) FROM sales_invoices i WHERE i.mill_id = m.id AND i.status != 'Cancelled' AND COALESCE(i.is_deleted, 0) = 0), 0)::numeric, 2)::double precision AS collected_inr,
                ROUND(COALESCE((SELECT SUM(i.outstanding_inr) FROM sales_invoices i WHERE i.mill_id = m.id AND i.status != 'Cancelled' AND COALESCE(i.is_deleted, 0) = 0), 0)::numeric, 2)::double precision AS outstanding_inr,
                ROUND(COALESCE((SELECT SUM(d.actual_freight_inr) FROM dispatches d WHERE d.mill_id = m.id AND d.status != 'Cancelled'), 0)::numeric, 2)::double precision AS freight_inr
         FROM mills m JOIN companies co ON co.id = m.company_id
         WHERE ${mComp.sql}`,
        mComp.params
      );
      rows = res.rows;
      break;
    }
  }

  return {
    meta,
    refreshedAt: new Date().toISOString(),
    columns,
    rows,
    totals: computeTotals(columns, rows),
  };
}
