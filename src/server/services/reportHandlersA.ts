import { query, type SqlParam } from '../db/connection.ts';
import { roundDecimal, safePercentage } from '../../shared/formatters.ts';
import type { ScopeFilter } from './analytics.ts';
import { buildQualityLookupMap } from './qualityMaster.ts';
import { dateCond, inAny, qualityNameFallback, SAFE_DATE_REGEX, type ReportOutput } from './reportHelpers.ts';

export async function runReportGroupA(code: string, filter: ScopeFilter): Promise<ReportOutput | null> {
  const cComp = inAny(filter.companyIds, 'i.company_id', 1);
  const conComp = inAny(filter.companyIds, 'c.company_id', 1);

  switch (code) {
    case 'R171': {
      const p: SqlParam[] = [...cComp.params];
      const d = dateCond('i.invoice_date', filter, p, cComp.nextIdx);
      const qMap = await buildQualityLookupMap();
      const res = await query<Record<string, unknown>>(
        `SELECT i.invoice_date, i.document_number, i.sale_channel, m.name AS mill_name, cu.name AS customer_name,
                i.product_id, i.quality_name, pr.name AS product_name,
                COALESCE(i.no_of_unit, 0) AS no_of_unit, COALESCE(i.unit_name, '') AS unit_name,
                COALESCE(i.transport_mode, '') AS transport_mode,
                i.billed_qty_mt, i.taxable_value_inr,
                (COALESCE(i.cgst_inr, 0) + COALESCE(i.sgst_inr, 0) + COALESCE(i.igst_inr, 0))::double precision AS total_tax_inr,
                COALESCE(i.tcs_amount, 0)::double precision AS tcs_amount,
                i.total_invoice_inr, i.outstanding_inr, i.status
         FROM sales_invoices i
         JOIN mills m ON m.id = i.mill_id
         JOIN customers cu ON cu.id = i.customer_id
         LEFT JOIN products pr ON pr.id = i.product_id
         WHERE i.status != 'Cancelled' AND COALESCE(i.is_deleted, 0) = 0 AND ${cComp.sql} ${d.sql}
         ORDER BY i.invoice_date DESC, i.document_number DESC`,
        p
      );
      return {
        columns: [
          { key: 'invoice_date', label: 'Invoice Date', type: 'date' },
          { key: 'document_number', label: 'Invoice No', type: 'text' },
          { key: 'sale_channel', label: 'Channel', type: 'text' },
          { key: 'customer_name', label: 'Customer', type: 'text' },
          { key: 'product_name', label: 'Quality / Product', type: 'text' },
          { key: 'no_of_unit', label: 'Units', type: 'number', summable: true },
          { key: 'unit_name', label: 'UOM', type: 'text' },
          { key: 'billed_qty_mt', label: 'Qty (MT)', type: 'number', summable: true },
          { key: 'taxable_value_inr', label: 'Taxable (INR)', type: 'currency', summable: true },
          { key: 'total_tax_inr', label: 'GST (INR)', type: 'currency', summable: true },
          { key: 'tcs_amount', label: 'TCS (INR)', type: 'currency', summable: true },
          { key: 'total_invoice_inr', label: 'Invoice Value (INR)', type: 'currency', summable: true },
          { key: 'transport_mode', label: 'Transport', type: 'text' },
          { key: 'status', label: 'Status', type: 'status' },
        ],
        rows: res.rows.map((r) => ({ ...r, product_name: qualityNameFallback(r, qMap) })),
      };
    }

    case 'R172':
    case 'R173':
    case 'R174':
    case 'R215': {
      const groupExpr =
        code === 'R173'
          ? `CASE WHEN substr(i.invoice_date, 6, 2) ~ '^[0-9]{2}$' THEN substr(i.invoice_date,1,4) || '-Q' || ((CAST(substr(i.invoice_date,6,2) AS INTEGER) - 1) / 3 + 1)::text ELSE 'Unknown' END`
          : code === 'R174'
          ? `substr(i.invoice_date,1,4)`
          : `substr(i.invoice_date,1,7)`;
      const p: SqlParam[] = [...cComp.params];
      const d = dateCond('i.invoice_date', filter, p, cComp.nextIdx);
      const rawRes = await query<Record<string, unknown>>(
        `SELECT ${groupExpr} AS period,
                COUNT(*)::int AS invoice_count,
                ROUND(COALESCE(SUM(i.billed_qty_mt), 0)::numeric, 2)::double precision AS qty_mt,
                ROUND(COALESCE(SUM(CASE WHEN i.sale_channel = 'Domestic' THEN i.total_invoice_inr ELSE 0 END), 0)::numeric, 2)::double precision AS domestic_inr,
                ROUND(COALESCE(SUM(CASE WHEN i.sale_channel = 'Export' THEN i.total_invoice_inr ELSE 0 END), 0)::numeric, 2)::double precision AS export_inr,
                ROUND(COALESCE(SUM(CASE WHEN i.sale_channel = 'Government' THEN i.total_invoice_inr ELSE 0 END), 0)::numeric, 2)::double precision AS govt_inr,
                ROUND(COALESCE(SUM(i.taxable_value_inr), 0)::numeric, 2)::double precision AS taxable_inr,
                ROUND(COALESCE(SUM(COALESCE(i.cgst_inr,0)+COALESCE(i.sgst_inr,0)+COALESCE(i.igst_inr,0)), 0)::numeric, 2)::double precision AS gst_inr,
                ROUND(COALESCE(SUM(i.total_invoice_inr), 0)::numeric, 2)::double precision AS total_sales_inr,
                ROUND(COALESCE(SUM(i.paid_amount_inr), 0)::numeric, 2)::double precision AS collected_inr,
                ROUND(COALESCE(SUM(i.outstanding_inr), 0)::numeric, 2)::double precision AS outstanding_inr
         FROM sales_invoices i
         WHERE i.status != 'Cancelled' AND COALESCE(i.is_deleted, 0) = 0 AND ${cComp.sql} ${d.sql}
         GROUP BY period ORDER BY period ASC`,
        p
      );
      const raw = rawRes.rows;
      if (code === 'R215') {
        return {
          columns: [
            { key: 'period', label: 'Month', type: 'text' },
            { key: 'invoice_count', label: 'Invoices', type: 'number', summable: true },
            { key: 'qty_mt', label: 'Qty (MT)', type: 'number', summable: true },
            { key: 'qty_growth_pct', label: 'Vol Growth %', type: 'percent' },
            { key: 'total_sales_inr', label: 'Sales (INR)', type: 'currency', summable: true },
            { key: 'value_growth_pct', label: 'Value Growth %', type: 'percent' },
            { key: 'avg_rate_per_mt', label: 'Avg Rate (INR/MT)', type: 'currency' },
            { key: 'rate_change_pct', label: 'Realization Δ %', type: 'percent' },
          ],
          rows: raw.map((row, idx) => {
            const avgRate = Number(row.qty_mt) > 0 ? roundDecimal(Number(row.taxable_inr) / Number(row.qty_mt), 2) : 0;
            const prev = idx > 0 ? raw[idx - 1] : null;
            const prevAvg = prev && Number(prev.qty_mt) > 0 ? Number(prev.taxable_inr) / Number(prev.qty_mt) : null;
            return {
              ...row,
              avg_rate_per_mt: avgRate,
              qty_growth_pct: prev ? safePercentage(Number(row.qty_mt) - Number(prev.qty_mt), Number(prev.qty_mt)) : null,
              value_growth_pct: prev ? safePercentage(Number(row.total_sales_inr) - Number(prev.total_sales_inr), Number(prev.total_sales_inr)) : null,
              rate_change_pct: prevAvg ? safePercentage(avgRate - prevAvg, prevAvg) : null,
            };
          }),
        };
      }
      if (code === 'R174') {
        return {
          columns: [
            { key: 'period', label: 'Year', type: 'text' },
            { key: 'invoice_count', label: 'Invoices', type: 'number', summable: true },
            { key: 'qty_mt', label: 'Qty (MT)', type: 'number', summable: true },
            { key: 'taxable_inr', label: 'Taxable (INR)', type: 'currency', summable: true },
            { key: 'gst_inr', label: 'GST (INR)', type: 'currency', summable: true },
            { key: 'total_sales_inr', label: 'Total Sales (INR)', type: 'currency', summable: true },
            { key: 'collected_inr', label: 'Collected (INR)', type: 'currency', summable: true },
            { key: 'outstanding_inr', label: 'Outstanding (INR)', type: 'currency', summable: true },
            { key: 'yoy_growth_pct', label: 'YoY Growth %', type: 'percent' },
          ],
          rows: raw.map((row, idx) => {
            const prev = idx > 0 ? Number(raw[idx - 1].total_sales_inr) : null;
            return { ...row, yoy_growth_pct: prev !== null ? safePercentage(Number(row.total_sales_inr) - prev, prev) : null };
          }),
        };
      }
      return {
        columns: [
          { key: 'period', label: code === 'R173' ? 'Quarter' : 'Month', type: 'text' },
          { key: 'invoice_count', label: 'Invoices', type: 'number', summable: true },
          { key: 'qty_mt', label: 'Sales Qty (MT)', type: 'number', summable: true },
          { key: 'domestic_inr', label: 'Domestic (INR)', type: 'currency', summable: true },
          { key: 'export_inr', label: 'Export (INR)', type: 'currency', summable: true },
          { key: 'govt_inr', label: 'Government (INR)', type: 'currency', summable: true },
          { key: 'total_sales_inr', label: 'Total Sales (INR)', type: 'currency', summable: true },
          { key: 'collected_inr', label: 'Collected (INR)', type: 'currency', summable: true },
          { key: 'avg_rate_per_mt', label: 'Avg Rate/MT', type: 'currency' },
          { key: 'growth_pct', label: 'Period Growth %', type: 'percent' },
        ],
        rows: raw.map((row, idx) => {
          const prev = idx > 0 ? Number(raw[idx - 1].total_sales_inr) : null;
          const curr = Number(row.total_sales_inr);
          return {
            ...row,
            avg_rate_per_mt: Number(row.qty_mt) > 0 ? roundDecimal(Number(row.taxable_inr) / Number(row.qty_mt), 2) : 0,
            growth_pct: prev !== null ? safePercentage(curr - prev, prev) : null,
          };
        }),
      };
    }

    case 'R210': {
      const p: SqlParam[] = [...cComp.params];
      const d = dateCond('i.invoice_date', filter, p, cComp.nextIdx);
      const qMap = await buildQualityLookupMap();
      const res = await query<Record<string, unknown>>(
        `SELECT i.document_number, i.invoice_date, cu.name AS customer_name, COALESCE(i.party_state_code, cu.gst_state_code, '') AS state_code,
                COALESCE(i.lorry_pass_no, '') AS lorry_pass_no, COALESCE(i.transport_mode, '') AS transport_mode,
                i.product_id, i.quality_name, pr.name AS product_name, i.billed_qty_mt,
                i.taxable_value_inr, i.cgst_inr, i.sgst_inr, i.igst_inr, i.total_invoice_inr, i.outstanding_inr, i.status
         FROM sales_invoices i
         JOIN customers cu ON cu.id = i.customer_id
         LEFT JOIN products pr ON pr.id = i.product_id
         WHERE i.sale_channel IN ('Domestic', 'Local') AND i.status != 'Cancelled' AND COALESCE(i.is_deleted, 0) = 0 AND ${cComp.sql} ${d.sql}
         ORDER BY i.invoice_date DESC`,
        p
      );
      return {
        columns: [
          { key: 'document_number', label: 'Invoice No', type: 'text' },
          { key: 'invoice_date', label: 'Date', type: 'date' },
          { key: 'customer_name', label: 'Buyer', type: 'text' },
          { key: 'state_code', label: 'State Code', type: 'text' },
          { key: 'lorry_pass_no', label: 'Lorry Pass', type: 'text' },
          { key: 'transport_mode', label: 'Mode', type: 'text' },
          { key: 'product_name', label: 'Quality', type: 'text' },
          { key: 'billed_qty_mt', label: 'Qty (MT)', type: 'number', summable: true },
          { key: 'taxable_value_inr', label: 'Taxable (INR)', type: 'currency', summable: true },
          { key: 'cgst_inr', label: 'CGST', type: 'currency', summable: true },
          { key: 'sgst_inr', label: 'SGST', type: 'currency', summable: true },
          { key: 'igst_inr', label: 'IGST', type: 'currency', summable: true },
          { key: 'total_invoice_inr', label: 'Total (INR)', type: 'currency', summable: true },
          { key: 'status', label: 'Status', type: 'status' },
        ],
        rows: res.rows.map((r) => ({ ...r, product_name: qualityNameFallback(r, qMap) })),
      };
    }

    case 'R211': {
      const p: SqlParam[] = [...cComp.params];
      const d = dateCond('i.invoice_date', filter, p, cComp.nextIdx);
      const qMap = await buildQualityLookupMap();
      const res = await query<Record<string, unknown>>(
        `SELECT i.document_number, i.invoice_date, cu.name AS customer_name, i.product_id, i.quality_name, pr.name AS product_name,
                i.billed_qty_mt, i.currency, COALESCE(i.total_dollar, 0)::double precision AS total_dollar,
                COALESCE(i.conversion_rate, i.exchange_rate, 1)::double precision AS conversion_rate,
                COALESCE(i.fob_value, 0)::double precision AS fob_value,
                COALESCE(i.shipping_bill_no, '') AS shipping_bill_no,
                i.total_invoice_inr, i.outstanding_inr, i.status
         FROM sales_invoices i
         JOIN customers cu ON cu.id = i.customer_id
         LEFT JOIN products pr ON pr.id = i.product_id
         WHERE i.sale_channel = 'Export' AND i.status != 'Cancelled' AND COALESCE(i.is_deleted, 0) = 0 AND ${cComp.sql} ${d.sql}
         ORDER BY i.invoice_date DESC`,
        p
      );
      return {
        columns: [
          { key: 'document_number', label: 'Invoice No', type: 'text' },
          { key: 'invoice_date', label: 'Date', type: 'date' },
          { key: 'customer_name', label: 'Overseas Buyer', type: 'text' },
          { key: 'product_name', label: 'Product', type: 'text' },
          { key: 'billed_qty_mt', label: 'Qty (MT)', type: 'number', summable: true },
          { key: 'currency', label: 'Curr', type: 'text' },
          { key: 'total_dollar', label: 'Total FX', type: 'number', summable: true },
          { key: 'conversion_rate', label: 'FX Rate', type: 'number' },
          { key: 'fob_value', label: 'FOB Value (INR)', type: 'currency', summable: true },
          { key: 'shipping_bill_no', label: 'Shipping Bill', type: 'text' },
          { key: 'total_invoice_inr', label: 'Invoice (INR)', type: 'currency', summable: true },
          { key: 'status', label: 'Status', type: 'status' },
        ],
        rows: res.rows.map((r) => ({ ...r, product_name: qualityNameFallback(r, qMap) })),
      };
    }

    case 'R212': {
      const p: SqlParam[] = [...cComp.params];
      const d = dateCond('i.invoice_date', filter, p, cComp.nextIdx);
      const qMap = await buildQualityLookupMap();
      const res = await query<Record<string, unknown>>(
        `SELECT i.document_number, i.invoice_date, cu.name AS customer_name, COALESCE(i.pcso_no, '') AS pcso_no,
                COALESCE(i.colour_code, '') AS colour_code,
                CASE WHEN COALESCE(i.is_nafed, 0) = 1 THEN 'Yes' ELSE 'No' END AS nafed_flag,
                i.product_id, i.quality_name, i.order_qlty, pr.name AS product_name,
                i.billed_qty_mt, COALESCE(i.branding_charge_ps, 0)::double precision AS branding_charge_ps,
                i.taxable_value_inr, i.total_invoice_inr, i.outstanding_inr, i.status
         FROM sales_invoices i
         JOIN customers cu ON cu.id = i.customer_id
         LEFT JOIN products pr ON pr.id = i.product_id
         WHERE i.sale_channel = 'Government' AND i.status != 'Cancelled' AND COALESCE(i.is_deleted, 0) = 0 AND ${cComp.sql} ${d.sql}
         ORDER BY i.invoice_date DESC`,
        p
      );
      return {
        columns: [
          { key: 'document_number', label: 'Invoice No', type: 'text' },
          { key: 'invoice_date', label: 'Date', type: 'date' },
          { key: 'customer_name', label: 'Govt Agency / Party', type: 'text' },
          { key: 'pcso_no', label: 'PCSO No', type: 'text' },
          { key: 'colour_code', label: 'Colour Code', type: 'text' },
          { key: 'nafed_flag', label: 'NAFED', type: 'text' },
          { key: 'product_name', label: 'Quality', type: 'text' },
          { key: 'billed_qty_mt', label: 'Qty (MT)', type: 'number', summable: true },
          { key: 'branding_charge_ps', label: 'Branding (INR)', type: 'currency', summable: true },
          { key: 'total_invoice_inr', label: 'Invoice (INR)', type: 'currency', summable: true },
          { key: 'outstanding_inr', label: 'Outstanding (INR)', type: 'currency', summable: true },
          { key: 'status', label: 'Status', type: 'status' },
        ],
        rows: res.rows.map((r) => ({ ...r, product_name: qualityNameFallback(r, qMap) || String(r.order_qlty || '') })),
      };
    }

    case 'R221': {
      const pInv: SqlParam[] = [...filter.companyIds];
      const dInv = dateCond('invoice_date', filter, pInv, 2);
      const pCon: SqlParam[] = [...filter.companyIds];
      const dCon = dateCond('contract_date', filter, pCon, 2);
      const pAll: SqlParam[] = [...filter.companyIds];
      const dAll = dateCond('allocation_date', filter, pAll, 2);
      const pPro: SqlParam[] = [...filter.companyIds];
      const dPro = dateCond('prof_inv_date', filter, pPro, 2);
      const pDsp: SqlParam[] = [...filter.companyIds];
      const dDsp = dateCond('dispatch_date', filter, pDsp, 2);
      const pRcp: SqlParam[] = [...filter.companyIds];
      const dRcp = dateCond('receipt_date', filter, pRcp, 2);
      const pClm: SqlParam[] = [...filter.companyIds];
      const dClm = dateCond('claim_date', filter, pClm, 2);

      const [invR, conR, allR, proR, dspR, rcpR, clmR] = await Promise.all([
        query<Record<string, unknown>>(
          `SELECT COUNT(*)::int AS cnt, COALESCE(SUM(billed_qty_mt),0)::double precision AS qty, COALESCE(SUM(total_invoice_inr),0)::double precision AS val
           FROM sales_invoices WHERE status!='Cancelled' AND COALESCE(is_deleted,0)=0 AND company_id=ANY($1::text[]) ${dInv.sql}`,
          pInv
        ),
        query<Record<string, unknown>>(
          `SELECT COUNT(*)::int AS cnt, COALESCE(SUM(net_contract_qty_mt),0)::double precision AS qty, COALESCE(SUM(total_value_inr),0)::double precision AS val
           FROM sales_contracts WHERE status!='Cancelled' AND COALESCE(is_deleted,0)=0 AND company_id=ANY($1::text[]) ${dCon.sql}`,
          pCon
        ),
        query<Record<string, unknown>>(
          `SELECT COUNT(*)::int AS cnt, COALESCE(SUM(weight_mt),0)::double precision AS qty, 0::double precision AS val
           FROM sales_allocations WHERE COALESCE(is_deleted,0)=0 AND company_id=ANY($1::text[]) ${dAll.sql}`,
          pAll
        ),
        query<Record<string, unknown>>(
          `SELECT COUNT(*)::int AS cnt, COALESCE(SUM(net_weight_mt),0)::double precision AS qty, COALESCE(SUM(net_amount),0)::double precision AS val
           FROM proforma_invoices WHERE COALESCE(is_deleted,0)=0 AND company_id=ANY($1::text[]) ${dPro.sql}`,
          pPro
        ),
        query<Record<string, unknown>>(
          `SELECT COUNT(*)::int AS cnt, COALESCE(SUM(dispatched_qty_mt),0)::double precision AS qty, COALESCE(SUM(actual_freight_inr),0)::double precision AS val
           FROM dispatches WHERE status!='Cancelled' AND company_id=ANY($1::text[]) ${dDsp.sql}`,
          pDsp
        ),
        query<Record<string, unknown>>(
          `SELECT COUNT(*)::int AS cnt, 0::double precision AS qty, COALESCE(SUM(amount_inr),0)::double precision AS val
           FROM customer_receipts WHERE status!='Reversed' AND company_id=ANY($1::text[]) ${dRcp.sql}`,
          pRcp
        ),
        query<Record<string, unknown>>(
          `SELECT COUNT(*)::int AS cnt, COALESCE(SUM(affected_qty_mt),0)::double precision AS qty, COALESCE(SUM(claim_amount_inr),0)::double precision AS val
           FROM quality_claims WHERE status NOT IN ('Closed','Rejected') AND company_id=ANY($1::text[]) ${dClm.sql}`,
          pClm
        ),
      ]);
      const mk = (metric: string, stage: string, row: Record<string, unknown> | undefined) => ({
        stage,
        metric,
        doc_count: Number(row?.cnt || 0),
        qty_mt: roundDecimal(Number(row?.qty || 0), 2),
        value_inr: roundDecimal(Number(row?.val || 0), 2),
      });
      return {
        columns: [
          { key: 'stage', label: 'Commercial Stage', type: 'text' },
          { key: 'metric', label: 'Activity Metric', type: 'text' },
          { key: 'doc_count', label: 'Documents', type: 'number', summable: true },
          { key: 'qty_mt', label: 'Volume (MT)', type: 'number', summable: false },
          { key: 'value_inr', label: 'Value (INR)', type: 'currency', summable: false },
        ],
        rows: [
          mk('Head Office Sales Allocations', '1. Allocation', allR.rows[0]),
          mk('Booked Sales Contracts (Sauda)', '2. Contract', conR.rows[0]),
          mk('Proforma Invoices / Lorry Passes', '3. Proforma', proR.rows[0]),
          mk('Tax Invoices Posted (incl. GST)', '4. Billing', invR.rows[0]),
          mk('Mill Dispatches (Value = Freight)', '5. Dispatch', dspR.rows[0]),
          mk('Cleared Customer Receipts', '6. Collection', rcpR.rows[0]),
          mk('Open Quality / Weight Claims', '7. Claims', clmR.rows[0]),
        ],
      };
    }

    case 'R222': {
      const p: SqlParam[] = [...cComp.params];
      const d = dateCond('i.invoice_date', filter, p, cComp.nextIdx);
      const res = await query<Record<string, unknown>>(
        `SELECT COALESCE(NULLIF(TRIM(i.party_state_code),''), NULLIF(TRIM(cu.gst_state_code),''), 'N/A') AS state_code,
                COALESCE(NULLIF(TRIM(cu.state),''), i.sale_channel) AS state_name,
                COUNT(*)::int AS invoice_count,
                ROUND(COALESCE(SUM(i.billed_qty_mt), 0)::numeric, 2)::double precision AS qty_mt,
                ROUND(COALESCE(SUM(i.taxable_value_inr), 0)::numeric, 2)::double precision AS taxable_inr,
                ROUND(COALESCE(SUM(i.cgst_inr), 0)::numeric, 2)::double precision AS cgst_inr,
                ROUND(COALESCE(SUM(i.sgst_inr), 0)::numeric, 2)::double precision AS sgst_inr,
                ROUND(COALESCE(SUM(i.igst_inr), 0)::numeric, 2)::double precision AS igst_inr,
                ROUND(COALESCE(SUM(i.total_invoice_inr), 0)::numeric, 2)::double precision AS total_invoice_inr
         FROM sales_invoices i JOIN customers cu ON cu.id = i.customer_id
         WHERE i.status != 'Cancelled' AND COALESCE(i.is_deleted, 0) = 0 AND ${cComp.sql} ${d.sql}
         GROUP BY 1, 2 ORDER BY total_invoice_inr DESC`,
        p
      );
      const grand = res.rows.reduce((s, r) => s + Number(r.total_invoice_inr || 0), 0);
      return {
        columns: [
          { key: 'state_code', label: 'GST State Code', type: 'text' },
          { key: 'state_name', label: 'State / Supply Region', type: 'text' },
          { key: 'invoice_count', label: 'Invoices', type: 'number', summable: true },
          { key: 'qty_mt', label: 'Qty (MT)', type: 'number', summable: true },
          { key: 'taxable_inr', label: 'Taxable (INR)', type: 'currency', summable: true },
          { key: 'cgst_inr', label: 'CGST', type: 'currency', summable: true },
          { key: 'sgst_inr', label: 'SGST', type: 'currency', summable: true },
          { key: 'igst_inr', label: 'IGST', type: 'currency', summable: true },
          { key: 'total_invoice_inr', label: 'Total (INR)', type: 'currency', summable: true },
          { key: 'share_pct', label: 'Share %', type: 'percent' },
        ],
        rows: res.rows.map((r) => ({ ...r, share_pct: safePercentage(Number(r.total_invoice_inr), grand) })),
      };
    }

    case 'R223': {
      const p: SqlParam[] = [...cComp.params];
      const d = dateCond('i.invoice_date', filter, p, cComp.nextIdx);
      const res = await query<Record<string, unknown>>(
        `SELECT COALESCE(NULLIF(TRIM(i.unit_name),''), 'Unspecified') AS unit_name,
                COALESCE(NULLIF(TRIM(i.rate_basis),''), 'Auto') AS rate_basis,
                COUNT(*)::int AS invoice_count,
                ROUND(COALESCE(SUM(i.no_of_unit), 0)::numeric, 2)::double precision AS total_units,
                ROUND(COALESCE(SUM(i.billed_qty_mt), 0)::numeric, 2)::double precision AS qty_mt,
                ROUND(COALESCE(SUM(i.material_value), 0)::numeric, 2)::double precision AS material_value_inr,
                ROUND(COALESCE(SUM(i.total_invoice_inr), 0)::numeric, 2)::double precision AS total_invoice_inr
         FROM sales_invoices i
         WHERE i.status != 'Cancelled' AND COALESCE(i.is_deleted, 0) = 0 AND ${cComp.sql} ${d.sql}
         GROUP BY 1, 2 ORDER BY total_invoice_inr DESC`,
        p
      );
      return {
        columns: [
          { key: 'unit_name', label: 'Packing Unit (Rolls/Bales/etc)', type: 'text' },
          { key: 'rate_basis', label: 'Rate Basis', type: 'text' },
          { key: 'invoice_count', label: 'Invoices', type: 'number', summable: true },
          { key: 'total_units', label: 'Total Units', type: 'number', summable: true },
          { key: 'qty_mt', label: 'Net Weight (MT)', type: 'number', summable: true },
          { key: 'material_value_inr', label: 'Material Value (INR)', type: 'currency', summable: true },
          { key: 'total_invoice_inr', label: 'Invoice Total (INR)', type: 'currency', summable: true },
          { key: 'avg_rate_per_mt', label: 'Avg Rate (INR/MT)', type: 'currency' },
        ],
        rows: res.rows.map((r) => ({
          ...r,
          avg_rate_per_mt: Number(r.qty_mt) > 0 ? roundDecimal(Number(r.material_value_inr) / Number(r.qty_mt), 2) : 0,
        })),
      };
    }

    case 'R175':
    case 'R176':
    case 'R177':
    case 'R178':
    case 'R179': {
      let extra = '';
      if (code === 'R176') extra = ` AND c.pending_qty_mt > 0`;
      if (code === 'R177') extra = ` AND c.pending_qty_mt > 0 AND c.valid_to < TO_CHAR(CURRENT_DATE, 'YYYY-MM-DD')`;
      if (code === 'R178') extra = ` AND c.pending_qty_mt > 0`;
      if (code === 'R179') extra = ` AND c.valid_to ~ '${SAFE_DATE_REGEX}' AND (substr(c.valid_to, 1, 10)::date - CURRENT_DATE) <= 60`;
      const p: SqlParam[] = [...conComp.params];
      const d = dateCond('c.contract_date', filter, p, conComp.nextIdx);
      const qMap = await buildQualityLookupMap();
      const rawRes = await query<Record<string, unknown>>(
        `SELECT c.document_number, COALESCE(c.allocation_no,'') AS allocation_no, COALESCE(c.party_contract_no,'') AS party_contract_no,
                c.contract_date, c.valid_to, cu.name AS customer_name, COALESCE(b.name, 'Direct') AS broker_name,
                c.product_id, c.buyer_quality, pr.name AS product_name,
                c.net_contract_qty_mt, c.delivered_qty_mt, c.pending_qty_mt, c.rate_per_mt,
                CASE WHEN COALESCE(c.authorised_by_ho, 0) = 1 THEN 'Authorised' ELSE 'Pending HO' END AS ho_auth,
                CASE WHEN c.contract_date ~ '${SAFE_DATE_REGEX}' THEN (CURRENT_DATE - substr(c.contract_date, 1, 10)::date)::int ELSE 0 END AS age_days,
                CASE WHEN c.valid_to ~ '${SAFE_DATE_REGEX}' THEN (substr(c.valid_to, 1, 10)::date - CURRENT_DATE)::int ELSE 0 END AS days_to_expiry,
                c.total_value_inr, c.status
         FROM sales_contracts c
         JOIN customers cu ON cu.id = c.customer_id
         LEFT JOIN brokers b ON b.id = c.broker_id
         LEFT JOIN products pr ON pr.id = c.product_id
         WHERE COALESCE(c.is_deleted, 0) = 0 AND ${conComp.sql} ${extra} ${d.sql}
         ORDER BY c.contract_date DESC`,
        p
      );
      if (code === 'R178') {
        return {
          columns: [
            { key: 'document_number', label: 'Contract No', type: 'text' },
            { key: 'contract_date', label: 'Booking Date', type: 'date' },
            { key: 'customer_name', label: 'Customer', type: 'text' },
            { key: 'product_name', label: 'Quality', type: 'text' },
            { key: 'age_days', label: 'Age (Days)', type: 'number' },
            { key: 'b_0_30', label: '0–30 Days (MT)', type: 'number', summable: true },
            { key: 'b_31_60', label: '31–60 Days (MT)', type: 'number', summable: true },
            { key: 'b_61_90', label: '61–90 Days (MT)', type: 'number', summable: true },
            { key: 'b_90_plus', label: '90+ Days (MT)', type: 'number', summable: true },
            { key: 'pending_value_inr', label: 'Pending Value (INR)', type: 'currency', summable: true },
          ],
          rows: rawRes.rows.map((r) => {
            const age = Math.max(0, Number(r.age_days || 0));
            const pend = Number(r.pending_qty_mt || 0);
            return {
              ...r,
              age_days: age,
              product_name: qualityNameFallback(r, qMap),
              b_0_30: age <= 30 ? pend : 0,
              b_31_60: age > 30 && age <= 60 ? pend : 0,
              b_61_90: age > 60 && age <= 90 ? pend : 0,
              b_90_plus: age > 90 ? pend : 0,
              pending_value_inr: roundDecimal(pend * Number(r.rate_per_mt || 0), 2),
            };
          }),
        };
      }
      return {
        columns: [
          { key: 'document_number', label: 'Contract No', type: 'text' },
          { key: 'allocation_no', label: 'Alloc No', type: 'text' },
          { key: 'contract_date', label: 'Date', type: 'date' },
          { key: 'valid_to', label: 'Valid To', type: 'date' },
          { key: 'customer_name', label: 'Customer', type: 'text' },
          { key: 'broker_name', label: 'Broker', type: 'text' },
          { key: 'product_name', label: 'Quality', type: 'text' },
          { key: 'net_contract_qty_mt', label: 'Net (MT)', type: 'number', summable: true },
          { key: 'delivered_qty_mt', label: 'Delivered (MT)', type: 'number', summable: true },
          { key: 'pending_qty_mt', label: 'Pending (MT)', type: 'number', summable: true },
          { key: 'pending_value_inr', label: 'Balance Value (INR)', type: 'currency', summable: true },
          { key: 'fulfilment_pct', label: 'Fulfilment %', type: 'percent' },
          { key: code === 'R177' ? 'overdue_days' : 'days_to_expiry', label: code === 'R177' ? 'Overdue Days' : 'Days Left', type: 'number' },
          { key: 'ho_auth', label: 'HO Auth', type: 'status' },
          { key: 'status', label: 'Status', type: 'status' },
        ],
        rows: rawRes.rows.map((r) => ({
          ...r,
          product_name: qualityNameFallback(r, qMap),
          pending_value_inr: roundDecimal(Number(r.pending_qty_mt || 0) * Number(r.rate_per_mt || 0), 2),
          fulfilment_pct: safePercentage(Number(r.delivered_qty_mt), Number(r.net_contract_qty_mt)),
          overdue_days: Math.max(0, -Number(r.days_to_expiry || 0)),
        })),
      };
    }

    case 'R180': {
      const p: SqlParam[] = [...conComp.params];
      const d = dateCond('a.amendment_date', filter, p, conComp.nextIdx);
      const res = await query<Record<string, unknown>>(
        `SELECT a.document_number, c.document_number AS contract_no, a.amendment_date,
                a.previous_qty_mt, a.new_qty_mt,
                (COALESCE(a.new_qty_mt,0) - COALESCE(a.previous_qty_mt,0))::double precision AS qty_delta_mt,
                a.previous_rate, a.new_rate,
                (COALESCE(a.new_rate,0) - COALESCE(a.previous_rate,0))::double precision AS rate_delta_inr,
                a.new_valid_to, a.reason, a.status
         FROM contract_amendments a JOIN sales_contracts c ON c.id = a.contract_id
         WHERE ${conComp.sql} ${d.sql} ORDER BY a.amendment_date DESC`,
        p
      );
      return {
        columns: [
          { key: 'document_number', label: 'Amendment No', type: 'text' },
          { key: 'contract_no', label: 'Contract No', type: 'text' },
          { key: 'amendment_date', label: 'Date', type: 'date' },
          { key: 'previous_qty_mt', label: 'Prev Qty (MT)', type: 'number' },
          { key: 'new_qty_mt', label: 'New Qty (MT)', type: 'number' },
          { key: 'qty_delta_mt', label: 'Qty Δ (MT)', type: 'number', summable: true },
          { key: 'previous_rate', label: 'Prev Rate', type: 'currency' },
          { key: 'new_rate', label: 'New Rate', type: 'currency' },
          { key: 'rate_delta_inr', label: 'Rate Δ (INR)', type: 'currency' },
          { key: 'new_valid_to', label: 'Revised Validity', type: 'date' },
          { key: 'reason', label: 'Reason', type: 'text' },
          { key: 'status', label: 'Status', type: 'status' },
        ],
        rows: res.rows,
      };
    }

    case 'R224':
    case 'R225': {
      const aComp = inAny(filter.companyIds, 'a.company_id', 1);
      const p: SqlParam[] = [...aComp.params];
      const d = dateCond('a.allocation_date', filter, p, aComp.nextIdx);
      const pendingSql =
        code === 'R225'
          ? ` AND (COALESCE(a.authorised_by_ho, 0) = 0 OR NOT EXISTS (SELECT 1 FROM sales_contracts sc WHERE sc.allocation_no = a.allocation_no AND COALESCE(sc.is_deleted,0)=0))`
          : '';
      const res = await query<Record<string, unknown>>(
        `SELECT a.allocation_no, a.allocation_date, a.sale_type, COALESCE(a.broker_name,'Direct') AS broker_name,
                a.buyer_name, a.buyer_quality, COALESCE(a.packing_name,'Not Decided') AS packing_name,
                a.quantity, a.quantity_uom, a.converted_qty, a.converted_uom, a.weight_mt,
                a.basic_price, a.actual_price, a.rate_per_mt, a.due_date,
                CASE WHEN COALESCE(a.authorised_by_ho,0)=1 THEN 'Authorised' ELSE 'Pending HO' END AS ho_auth,
                CASE WHEN EXISTS (SELECT 1 FROM sales_contracts sc WHERE sc.allocation_no = a.allocation_no AND COALESCE(sc.is_deleted,0)=0) THEN 'Converted' ELSE 'Open' END AS contract_status
         FROM sales_allocations a
         WHERE COALESCE(a.is_deleted, 0) = 0 AND ${aComp.sql} ${pendingSql} ${d.sql}
         ORDER BY a.allocation_date DESC, a.allocation_no DESC`,
        p
      );
      return {
        columns: [
          { key: 'allocation_no', label: 'Allocation No', type: 'text' },
          { key: 'allocation_date', label: 'Date', type: 'date' },
          { key: 'sale_type', label: 'Sale Type', type: 'text' },
          { key: 'broker_name', label: 'Broker', type: 'text' },
          { key: 'buyer_name', label: 'Buyer', type: 'text' },
          { key: 'buyer_quality', label: 'Quality', type: 'text' },
          { key: 'packing_name', label: 'Packing', type: 'text' },
          { key: 'quantity', label: 'Qty', type: 'number', summable: true },
          { key: 'quantity_uom', label: 'UOM', type: 'text' },
          { key: 'converted_qty', label: 'Converted Qty', type: 'number', summable: true },
          { key: 'weight_mt', label: 'Weight (MT)', type: 'number', summable: true },
          { key: 'basic_price', label: 'Basic Price', type: 'currency' },
          { key: 'actual_price', label: 'Actual Price', type: 'currency' },
          { key: 'rate_per_mt', label: 'Rate/MT', type: 'currency' },
          { key: 'ho_auth', label: 'HO Auth', type: 'status' },
          { key: 'contract_status', label: 'Contract Link', type: 'status' },
        ],
        rows: res.rows,
      };
    }

    case 'R226': {
      const pComp = inAny(filter.companyIds, 'pf.company_id', 1);
      const p: SqlParam[] = [...pComp.params];
      const d = dateCond('pf.prof_inv_date', filter, p, pComp.nextIdx);
      const res = await query<Record<string, unknown>>(
        `SELECT pf.prof_inv_no, pf.prof_inv_date, pf.sale_type, COALESCE(pf.sdo_no,'') AS sdo_no, COALESCE(pf.pdo_no,'') AS pdo_no,
                COALESCE(pf.our_contract_no,'') AS our_contract_no, COALESCE(pf.allocation_no,'') AS allocation_no,
                pf.party_name, CASE WHEN COALESCE(pf.is_nafed,0)=1 THEN 'Yes' ELSE 'No' END AS is_nafed,
                COALESCE(pf.quality_name,'') AS quality_name, pf.quantity, pf.qty_uom,
                pf.net_weight_mt, pf.gross_weight_mt, pf.basic_amount,
                (COALESCE(pf.cgst_amount,0)+COALESCE(pf.sgst_amount,0)+COALESCE(pf.igst_amount,0))::double precision AS gst_amount,
                COALESCE(pf.lorry_hire,0)::double precision AS lorry_hire, pf.net_amount,
                CASE WHEN COALESCE(pf.authorised_by_ho,0)=1 THEN 'Authorised' ELSE 'Pending HO' END AS ho_auth
         FROM proforma_invoices pf
         WHERE COALESCE(pf.is_deleted, 0) = 0 AND ${pComp.sql} ${d.sql}
         ORDER BY pf.prof_inv_date DESC, pf.prof_inv_no DESC`,
        p
      );
      return {
        columns: [
          { key: 'prof_inv_no', label: 'Proforma No', type: 'text' },
          { key: 'prof_inv_date', label: 'Date', type: 'date' },
          { key: 'sale_type', label: 'Type', type: 'text' },
          { key: 'our_contract_no', label: 'Contract No', type: 'text' },
          { key: 'allocation_no', label: 'Allocation No', type: 'text' },
          { key: 'sdo_no', label: 'SDO No', type: 'text' },
          { key: 'party_name', label: 'Party', type: 'text' },
          { key: 'is_nafed', label: 'NAFED', type: 'text' },
          { key: 'quality_name', label: 'Quality', type: 'text' },
          { key: 'net_weight_mt', label: 'Net Wt (MT)', type: 'number', summable: true },
          { key: 'basic_amount', label: 'Basic (INR)', type: 'currency', summable: true },
          { key: 'gst_amount', label: 'GST (INR)', type: 'currency', summable: true },
          { key: 'lorry_hire', label: 'Lorry Hire', type: 'currency', summable: true },
          { key: 'net_amount', label: 'Net Amount (INR)', type: 'currency', summable: true },
          { key: 'ho_auth', label: 'HO Auth', type: 'status' },
        ],
        rows: res.rows,
      };
    }

    case 'R227': {
      const sComp = inAny(filter.companyIds, 'so.company_id', 1);
      const p: SqlParam[] = [...sComp.params];
      const d = dateCond('so.order_date', filter, p, sComp.nextIdx);
      const qMap = await buildQualityLookupMap();
      const res = await query<Record<string, unknown>>(
        `SELECT so.document_number, so.order_type, so.order_date, so.requested_delivery_date,
                cu.name AS customer_name, so.product_id, pr.name AS product_name,
                so.ordered_qty_mt, so.delivered_qty_mt, so.open_qty_mt, so.order_value_inr,
                so.credit_check_status, so.stock_status, so.status
         FROM sales_orders so
         JOIN customers cu ON cu.id = so.customer_id
         LEFT JOIN products pr ON pr.id = so.product_id
         WHERE ${sComp.sql} ${d.sql} ORDER BY so.order_date DESC`,
        p
      );
      return {
        columns: [
          { key: 'document_number', label: 'Order No', type: 'text' },
          { key: 'order_type', label: 'Order Type', type: 'text' },
          { key: 'order_date', label: 'Order Date', type: 'date' },
          { key: 'requested_delivery_date', label: 'Req Delivery', type: 'date' },
          { key: 'customer_name', label: 'Customer', type: 'text' },
          { key: 'product_name', label: 'Product', type: 'text' },
          { key: 'ordered_qty_mt', label: 'Ordered (MT)', type: 'number', summable: true },
          { key: 'delivered_qty_mt', label: 'Delivered (MT)', type: 'number', summable: true },
          { key: 'open_qty_mt', label: 'Open (MT)', type: 'number', summable: true },
          { key: 'order_value_inr', label: 'Value (INR)', type: 'currency', summable: true },
          { key: 'credit_check_status', label: 'Credit Check', type: 'status' },
          { key: 'stock_status', label: 'ATP Stock', type: 'status' },
          { key: 'status', label: 'Status', type: 'status' },
        ],
        rows: res.rows.map((r) => ({ ...r, product_name: qualityNameFallback(r, qMap) })),
      };
    }

    case 'R228': {
      const aComp = inAny(filter.companyIds, 'a.company_id', 1);
      const p: SqlParam[] = [...aComp.params];
      const d = dateCond('a.allocation_date', filter, p, aComp.nextIdx);
      const res = await query<Record<string, unknown>>(
        `SELECT a.allocation_no, a.allocation_date, a.buyer_name, a.buyer_quality,
                COALESCE(a.weight_mt,0)::double precision AS alloc_mt,
                COALESCE(c.document_number, '—') AS contract_no,
                COALESCE(c.net_contract_qty_mt,0)::double precision AS contract_mt,
                COALESCE(pf.prof_inv_no, '—') AS proforma_no,
                COALESCE(inv.document_number, '—') AS invoice_no,
                COALESCE(inv.billed_qty_mt,0)::double precision AS invoiced_mt,
                COALESCE(inv.total_invoice_inr,0)::double precision AS invoice_val_inr
         FROM sales_allocations a
         LEFT JOIN sales_contracts c ON c.allocation_no = a.allocation_no AND COALESCE(c.is_deleted,0)=0
         LEFT JOIN proforma_invoices pf ON (pf.allocation_no = a.allocation_no OR (c.document_number IS NOT NULL AND pf.our_contract_no = c.document_number)) AND COALESCE(pf.is_deleted,0)=0
         LEFT JOIN sales_invoices inv ON (inv.allocation_no = a.allocation_no OR (pf.prof_inv_no IS NOT NULL AND inv.proforma_inv_no = pf.prof_inv_no)) AND COALESCE(inv.is_deleted,0)=0 AND inv.status!='Cancelled'
         WHERE COALESCE(a.is_deleted,0)=0 AND ${aComp.sql} ${d.sql}
         ORDER BY a.allocation_date DESC, a.allocation_no DESC`,
        p
      );
      return {
        columns: [
          { key: 'allocation_no', label: '1. Allocation No', type: 'text' },
          { key: 'allocation_date', label: 'Alloc Date', type: 'date' },
          { key: 'buyer_name', label: 'Buyer', type: 'text' },
          { key: 'buyer_quality', label: 'Quality', type: 'text' },
          { key: 'alloc_mt', label: 'Alloc MT', type: 'number', summable: true },
          { key: 'contract_no', label: '2. Contract No', type: 'text' },
          { key: 'contract_mt', label: 'Contract MT', type: 'number', summable: true },
          { key: 'proforma_no', label: '3. Proforma No', type: 'text' },
          { key: 'invoice_no', label: '4. Tax Invoice No', type: 'text' },
          { key: 'invoiced_mt', label: 'Invoiced MT', type: 'number', summable: true },
          { key: 'invoice_val_inr', label: 'Invoiced (INR)', type: 'currency', summable: true },
        ],
        rows: res.rows,
      };
    }

    case 'R229': {
      const raComp = inAny(filter.companyIds, 'ra.company_id', 1);
      const p: SqlParam[] = [...raComp.params];
      const d = dateCond('ra.adjustment_date', filter, p, raComp.nextIdx);
      const res = await query<Record<string, unknown>>(
        `SELECT ra.document_number, ra.adjustment_date, c.document_number AS contract_no, cu.name AS customer_name,
                ra.original_rate_inr, ra.revised_rate_inr, ra.applicable_qty_mt, ra.difference_value_inr, ra.reason, ra.status
         FROM contract_rate_adjustments ra
         JOIN sales_contracts c ON c.id = ra.contract_id
         JOIN customers cu ON cu.id = c.customer_id
         WHERE ${raComp.sql} ${d.sql} ORDER BY ra.adjustment_date DESC`,
        p
      );
      return {
        columns: [
          { key: 'document_number', label: 'Adj No', type: 'text' },
          { key: 'adjustment_date', label: 'Date', type: 'date' },
          { key: 'contract_no', label: 'Contract No', type: 'text' },
          { key: 'customer_name', label: 'Customer', type: 'text' },
          { key: 'original_rate_inr', label: 'Orig Rate', type: 'currency' },
          { key: 'revised_rate_inr', label: 'Revised Rate', type: 'currency' },
          { key: 'applicable_qty_mt', label: 'Qty (MT)', type: 'number', summable: true },
          { key: 'difference_value_inr', label: 'Diff Value (INR)', type: 'currency', summable: true },
          { key: 'reason', label: 'Reason', type: 'text' },
          { key: 'status', label: 'Status', type: 'status' },
        ],
        rows: res.rows,
      };
    }

    case 'R230': {
      const csComp = inAny(filter.companyIds, 'cs.company_id', 1);
      const qMap = await buildQualityLookupMap();
      const res = await query<Record<string, unknown>>(
        `SELECT cs.document_number, c.document_number AS contract_no, cs.product_id, pr.name AS product_name,
                cs.quantity_mt, cs.raw_jute_cost_inr, cs.labour_conversion_inr, cs.power_overhead_inr,
                cs.freight_logistics_inr, cs.brokerage_expense_inr, cs.total_expenditure_inr, cs.cost_per_mt_inr, cs.status
         FROM contract_cost_sheets cs
         JOIN sales_contracts c ON c.id = cs.contract_id
         LEFT JOIN products pr ON pr.id = cs.product_id
         WHERE ${csComp.sql} ORDER BY cs.document_number DESC`,
        csComp.params
      );
      return {
        columns: [
          { key: 'document_number', label: 'Cost Sheet No', type: 'text' },
          { key: 'contract_no', label: 'Contract No', type: 'text' },
          { key: 'product_name', label: 'Product', type: 'text' },
          { key: 'quantity_mt', label: 'Qty (MT)', type: 'number', summable: true },
          { key: 'raw_jute_cost_inr', label: 'Raw Jute (INR)', type: 'currency', summable: true },
          { key: 'labour_conversion_inr', label: 'Labour/Conv', type: 'currency', summable: true },
          { key: 'power_overhead_inr', label: 'Power & OH', type: 'currency', summable: true },
          { key: 'freight_logistics_inr', label: 'Freight', type: 'currency', summable: true },
          { key: 'brokerage_expense_inr', label: 'Brokerage', type: 'currency', summable: true },
          { key: 'total_expenditure_inr', label: 'Total Exp (INR)', type: 'currency', summable: true },
          { key: 'cost_per_mt_inr', label: 'Cost/MT (INR)', type: 'currency' },
          { key: 'status', label: 'Status', type: 'status' },
        ],
        rows: res.rows.map((r) => ({ ...r, product_name: qualityNameFallback(r, qMap) })),
      };
    }

    case 'R231': {
      const gComp = inAny(filter.companyIds, 'g.company_id', 1);
      const p: SqlParam[] = [...gComp.params];
      const d = dateCond('g.order_date', filter, p, gComp.nextIdx);
      const qMap = await buildQualityLookupMap();
      const res = await query<Record<string, unknown>>(
        `SELECT g.document_number, g.jco_indent_number, g.allocation_month, g.agency_name, g.consignee_name,
                g.product_id, pr.name AS product_name, COALESCE(g.colour_code,'') AS colour_code,
                g.order_date, g.delivery_deadline, COALESCE(g.extension_date,'') AS extension_date,
                g.allocated_bales, g.allocated_bags, g.ordered_qty_mt,
                COALESCE(g.delivered_qty_mt,0)::double precision AS delivered_qty_mt,
                g.pending_qty_mt, g.rate_per_mt_inr, g.total_value_inr,
                COALESCE(g.icall_number,'') AS icall_number, COALESCE(g.inote_status,'Pending') AS inote_status,
                COALESCE(g.pdlsc_status,'Pending') AS pdlsc_status, g.status
         FROM government_orders g LEFT JOIN products pr ON pr.id = g.product_id
         WHERE COALESCE(g.is_deleted,0)=0 AND ${gComp.sql} ${d.sql}
         ORDER BY g.order_date DESC`,
        p
      );
      return {
        columns: [
          { key: 'document_number', label: 'PCSO No', type: 'text' },
          { key: 'jco_indent_number', label: 'JCO Indent', type: 'text' },
          { key: 'allocation_month', label: 'Month', type: 'text' },
          { key: 'agency_name', label: 'Govt Agency', type: 'text' },
          { key: 'colour_code', label: 'Colour Code', type: 'text' },
          { key: 'product_name', label: 'Quality', type: 'text' },
          { key: 'delivery_deadline', label: 'Supply Window', type: 'date' },
          { key: 'allocated_bales', label: 'Bales', type: 'number', summable: true },
          { key: 'allocated_bags', label: 'Bags', type: 'number', summable: true },
          { key: 'ordered_qty_mt', label: 'Ordered (MT)', type: 'number', summable: true },
          { key: 'delivered_qty_mt', label: 'Supplied (MT)', type: 'number', summable: true },
          { key: 'pending_qty_mt', label: 'Pending (MT)', type: 'number', summable: true },
          { key: 'total_value_inr', label: 'Value (INR)', type: 'currency', summable: true },
          { key: 'inote_status', label: 'INOTE', type: 'status' },
          { key: 'pdlsc_status', label: 'PDLSC', type: 'status' },
          { key: 'status', label: 'Status', type: 'status' },
        ],
        rows: res.rows.map((r) => ({ ...r, product_name: qualityNameFallback(r, qMap) })),
      };
    }

    case 'R232': {
      const gComp = inAny(filter.companyIds, 'g.company_id', 1);
      const res = await query<Record<string, unknown>>(
        `SELECT g.agency_name, COALESCE(NULLIF(TRIM(g.colour_code),''), 'Unspecified') AS colour_code,
                COUNT(*)::int AS pcso_count,
                COALESCE(SUM(g.allocated_bales),0)::int AS bales,
                COALESCE(SUM(g.allocated_bags),0)::int AS bags,
                ROUND(COALESCE(SUM(g.ordered_qty_mt),0)::numeric,2)::double precision AS ordered_mt,
                ROUND(COALESCE(SUM(COALESCE(g.delivered_qty_mt,0)),0)::numeric,2)::double precision AS supplied_mt,
                ROUND(COALESCE(SUM(g.pending_qty_mt),0)::numeric,2)::double precision AS pending_mt,
                ROUND(COALESCE(SUM(g.total_value_inr),0)::numeric,2)::double precision AS value_inr
         FROM government_orders g
         WHERE COALESCE(g.is_deleted,0)=0 AND ${gComp.sql}
         GROUP BY 1, 2 ORDER BY ordered_mt DESC`,
        gComp.params
      );
      return {
        columns: [
          { key: 'agency_name', label: 'Govt Agency', type: 'text' },
          { key: 'colour_code', label: 'Colour Code (Marka)', type: 'text' },
          { key: 'pcso_count', label: 'PCSO Count', type: 'number', summable: true },
          { key: 'bales', label: 'Bales', type: 'number', summable: true },
          { key: 'bags', label: 'Bags', type: 'number', summable: true },
          { key: 'ordered_mt', label: 'Ordered (MT)', type: 'number', summable: true },
          { key: 'supplied_mt', label: 'Supplied (MT)', type: 'number', summable: true },
          { key: 'pending_mt', label: 'Pending (MT)', type: 'number', summable: true },
          { key: 'fulfilment_pct', label: 'Fulfilment %', type: 'percent' },
          { key: 'value_inr', label: 'Order Value (INR)', type: 'currency', summable: true },
        ],
        rows: res.rows.map((r) => ({ ...r, fulfilment_pct: safePercentage(Number(r.supplied_mt), Number(r.ordered_mt)) })),
      };
    }

    case 'R233': {
      const pcComp = inAny(filter.companyIds, 'pc.company_id', 1);
      const p: SqlParam[] = [...pcComp.params];
      const d = dateCond('pc.loading_date', filter, p, pcComp.nextIdx);
      const res = await query<Record<string, unknown>>(
        `SELECT pc.document_number, pc.loading_date, g.document_number AS pcso_no, g.agency_name,
                pc.inspection_agency, pc.supervisor_name, COALESCE(pc.icall_number,'') AS icall_number,
                pc.inote_number, pc.accepted_lot_ref, pc.supervised_bales, pc.vehicle_number, pc.seal_numbers, pc.status
         FROM pdlsc_certificates pc
         LEFT JOIN government_orders g ON g.id = pc.government_order_id
         WHERE ${pcComp.sql} ${d.sql} ORDER BY pc.loading_date DESC`,
        p
      );
      return {
        columns: [
          { key: 'document_number', label: 'PDLSC No', type: 'text' },
          { key: 'loading_date', label: 'Loading Date', type: 'date' },
          { key: 'pcso_no', label: 'PCSO No', type: 'text' },
          { key: 'agency_name', label: 'Govt Agency', type: 'text' },
          { key: 'supervisor_name', label: 'Supervisor', type: 'text' },
          { key: 'inote_number', label: 'INOTE Ref', type: 'text' },
          { key: 'accepted_lot_ref', label: 'Lot Ref', type: 'text' },
          { key: 'supervised_bales', label: 'Bales', type: 'number', summable: true },
          { key: 'vehicle_number', label: 'Vehicle', type: 'text' },
          { key: 'seal_numbers', label: 'Seal Nos', type: 'text' },
          { key: 'status', label: 'Status', type: 'status' },
        ],
        rows: res.rows,
      };
    }

    case 'R234': {
      const eComp = inAny(filter.companyIds, 'eo.company_id', 1);
      const p: SqlParam[] = [...eComp.params];
      const d = dateCond('eo.order_date', filter, p, eComp.nextIdx);
      const qMap = await buildQualityLookupMap();
      const res = await query<Record<string, unknown>>(
        `SELECT eo.document_number, eo.order_date, cu.name AS customer_name, eo.product_id, pr.name AS product_name,
                eo.destination_country, eo.discharge_port, eo.incoterm, COALESCE(eo.container_number,'') AS container_number,
                COALESCE(eo.lc_number,'') AS lc_number, eo.lc_expiry_date, eo.currency, eo.foreign_value,
                eo.quantity_mt, eo.inr_value, eo.status
         FROM export_orders eo
         JOIN customers cu ON cu.id = eo.customer_id
         LEFT JOIN products pr ON pr.id = eo.product_id
         WHERE ${eComp.sql} ${d.sql} ORDER BY eo.order_date DESC`,
        p
      );
      return {
        columns: [
          { key: 'document_number', label: 'Export No', type: 'text' },
          { key: 'order_date', label: 'Date', type: 'date' },
          { key: 'customer_name', label: 'Overseas Buyer', type: 'text' },
          { key: 'product_name', label: 'Product', type: 'text' },
          { key: 'destination_country', label: 'Country', type: 'text' },
          { key: 'discharge_port', label: 'Discharge Port', type: 'text' },
          { key: 'incoterm', label: 'Incoterm', type: 'text' },
          { key: 'container_number', label: 'Container', type: 'text' },
          { key: 'lc_number', label: 'LC No', type: 'text' },
          { key: 'lc_expiry_date', label: 'LC Expiry', type: 'date' },
          { key: 'currency', label: 'Curr', type: 'text' },
          { key: 'foreign_value', label: 'FX Value', type: 'number', summable: true },
          { key: 'quantity_mt', label: 'Qty (MT)', type: 'number', summable: true },
          { key: 'inr_value', label: 'INR Value', type: 'currency', summable: true },
          { key: 'status', label: 'Status', type: 'status' },
        ],
        rows: res.rows.map((r) => ({ ...r, product_name: qualityNameFallback(r, qMap) })),
      };
    }

    case 'R235': {
      const aComp = inAny(filter.companyIds, 'company_id', 1);
      const res = await query<Record<string, unknown>>(
        `SELECT arn_no, effective_date, status FROM export_arn_entries WHERE ${aComp.sql} ORDER BY effective_date DESC`,
        aComp.params
      );
      return {
        columns: [
          { key: 'arn_no', label: 'Export LUT / ARN Number', type: 'text' },
          { key: 'effective_date', label: 'Effective Date', type: 'date' },
          { key: 'status', label: 'Status', type: 'status' },
        ],
        rows: res.rows,
      };
    }

    case 'R181':
    case 'R182':
    case 'R184': {
      const custComp = inAny(filter.companyIds, 'cu.company_id', 1);
      const p: SqlParam[] = [...custComp.params];
      const rawRes = await query<Record<string, unknown>>(
        `SELECT cu.code, cu.name AS customer_name, cu.segment, cu.credit_limit_inr, cu.credit_exposure_inr,
                COUNT(i.id)::int AS invoice_count,
                MIN(CASE WHEN i.outstanding_inr > 0 THEN i.due_date ELSE NULL END) AS oldest_due_date,
                ROUND(COALESCE(SUM(CASE WHEN i.outstanding_inr > 0 AND i.due_date < TO_CHAR(CURRENT_DATE,'YYYY-MM-DD') THEN i.outstanding_inr ELSE 0 END), 0)::numeric, 2)::double precision AS overdue_inr,
                MAX(CASE WHEN i.outstanding_inr > 0 AND i.due_date ~ '${SAFE_DATE_REGEX}' THEN GREATEST(0, (CURRENT_DATE - substr(i.due_date,1,10)::date)::int) ELSE 0 END)::int AS max_overdue_days,
                ROUND(COALESCE(SUM(i.billed_qty_mt), 0)::numeric, 2)::double precision AS qty_mt,
                ROUND(COALESCE(SUM(i.taxable_value_inr), 0)::numeric, 2)::double precision AS taxable_inr,
                ROUND(COALESCE(SUM(COALESCE(i.cgst_inr,0)+COALESCE(i.sgst_inr,0)+COALESCE(i.igst_inr,0)), 0)::numeric, 2)::double precision AS gst_inr,
                ROUND(COALESCE(SUM(i.total_invoice_inr), 0)::numeric, 2)::double precision AS billed_inr,
                ROUND(COALESCE(SUM(i.paid_amount_inr), 0)::numeric, 2)::double precision AS paid_inr,
                ROUND(COALESCE(SUM(i.outstanding_inr), 0)::numeric, 2)::double precision AS outstanding_inr
         FROM customers cu
         LEFT JOIN sales_invoices i ON i.customer_id = cu.id AND i.status != 'Cancelled' AND COALESCE(i.is_deleted, 0) = 0
         WHERE ${custComp.sql}
         GROUP BY cu.id, cu.code, cu.name, cu.segment, cu.credit_limit_inr, cu.credit_exposure_inr
         ${code === 'R182' ? 'HAVING COALESCE(SUM(i.outstanding_inr), 0) > 0' : ''}
         ORDER BY ${code === 'R182' ? 'outstanding_inr' : code === 'R184' ? 'credit_exposure_inr' : 'billed_inr'} DESC`,
        p
      );
      if (code === 'R182') {
        return {
          columns: [
            { key: 'code', label: 'Code', type: 'text' },
            { key: 'customer_name', label: 'Debtor Name', type: 'text' },
            { key: 'segment', label: 'Segment', type: 'text' },
            { key: 'invoice_count', label: 'Invoices', type: 'number', summable: true },
            { key: 'billed_inr', label: 'Billed (INR)', type: 'currency', summable: true },
            { key: 'paid_inr', label: 'Collected (INR)', type: 'currency', summable: true },
            { key: 'outstanding_inr', label: 'Outstanding (INR)', type: 'currency', summable: true },
            { key: 'overdue_inr', label: 'Overdue (INR)', type: 'currency', summable: true },
            { key: 'oldest_due_date', label: 'Oldest Due', type: 'date' },
            { key: 'max_overdue_days', label: 'Max Overdue Days', type: 'number' },
          ],
          rows: rawRes.rows,
        };
      }
      if (code === 'R184') {
        return {
          columns: [
            { key: 'code', label: 'Code', type: 'text' },
            { key: 'customer_name', label: 'Customer', type: 'text' },
            { key: 'segment', label: 'Segment', type: 'text' },
            { key: 'credit_limit_inr', label: 'Credit Limit (INR)', type: 'currency', summable: true },
            { key: 'credit_exposure_inr', label: 'Exposure (INR)', type: 'currency', summable: true },
            { key: 'headroom_inr', label: 'Available Limit (INR)', type: 'currency', summable: true },
            { key: 'credit_util_pct', label: 'Utilisation %', type: 'percent' },
            { key: 'risk_flag', label: 'Risk Status', type: 'status' },
          ],
          rows: rawRes.rows.map((r) => {
            const limit = Number(r.credit_limit_inr || 0);
            const exp = Number(r.credit_exposure_inr || 0);
            const pct = safePercentage(exp, limit) ?? 0;
            return {
              ...r,
              headroom_inr: roundDecimal(limit - exp, 2),
              credit_util_pct: safePercentage(exp, limit),
              risk_flag: limit > 0 && exp > limit ? 'Exceeded' : pct >= 80 ? 'Watch' : 'Safe',
            };
          }),
        };
      }
      const totalBilled = rawRes.rows.reduce((s, r) => s + Number(r.billed_inr || 0), 0);
      return {
        columns: [
          { key: 'code', label: 'Code', type: 'text' },
          { key: 'customer_name', label: 'Customer', type: 'text' },
          { key: 'segment', label: 'Segment', type: 'text' },
          { key: 'invoice_count', label: 'Invoices', type: 'number', summable: true },
          { key: 'qty_mt', label: 'Billed Qty (MT)', type: 'number', summable: true },
          { key: 'taxable_inr', label: 'Taxable (INR)', type: 'currency', summable: true },
          { key: 'gst_inr', label: 'GST (INR)', type: 'currency', summable: true },
          { key: 'billed_inr', label: 'Total Sales (INR)', type: 'currency', summable: true },
          { key: 'share_pct', label: 'Share %', type: 'percent' },
        ],
        rows: rawRes.rows.map((r) => ({ ...r, share_pct: safePercentage(Number(r.billed_inr), totalBilled) })),
      };
    }

    case 'R183': {
      const invCo = inAny(filter.companyIds, 'i.company_id', 1);
      const p1: SqlParam[] = [...invCo.params];
      const d1 = dateCond('i.invoice_date', filter, p1, invCo.nextIdx);
      const rcpCo = inAny(filter.companyIds, 'r.company_id', d1.nextIdx);
      const p2 = [...p1, ...rcpCo.params];
      const d2 = dateCond('r.receipt_date', filter, p2, rcpCo.nextIdx);
      const cdnCo = inAny(filter.companyIds, 'n.company_id', d2.nextIdx);
      const p3 = [...p2, ...cdnCo.params];
      const d3 = dateCond('n.note_date', filter, p3, cdnCo.nextIdx);
      const res = await query<Record<string, unknown>>(
        `SELECT i.invoice_date AS entry_date, cu.name AS customer_name, 'Sales Invoice' AS entry_type,
                i.document_number, i.total_invoice_inr AS debit_inr, 0::double precision AS credit_inr
         FROM sales_invoices i JOIN customers cu ON cu.id = i.customer_id
         WHERE i.status != 'Cancelled' AND COALESCE(i.is_deleted, 0) = 0 AND ${invCo.sql} ${d1.sql}
         UNION ALL
         SELECT r.receipt_date AS entry_date, cu.name AS customer_name, r.receipt_type AS entry_type,
                r.document_number, 0::double precision AS debit_inr, r.amount_inr AS credit_inr
         FROM customer_receipts r JOIN customers cu ON cu.id = r.customer_id
         WHERE r.status != 'Reversed' AND ${rcpCo.sql} ${d2.sql}
         UNION ALL
         SELECT n.note_date AS entry_date, cu.name AS customer_name, n.note_type AS entry_type,
                n.document_number,
                CASE WHEN n.note_type = 'Debit Note' THEN n.total_amount_inr ELSE 0 END::double precision AS debit_inr,
                CASE WHEN n.note_type = 'Credit Note' THEN n.total_amount_inr ELSE 0 END::double precision AS credit_inr
         FROM credit_debit_notes n JOIN customers cu ON cu.id = n.customer_id
         WHERE n.status NOT IN ('Rejected') AND ${cdnCo.sql} ${d3.sql}
         ORDER BY entry_date DESC`,
        p3
      );
      return {
        columns: [
          { key: 'entry_date', label: 'Date', type: 'date' },
          { key: 'customer_name', label: 'Customer', type: 'text' },
          { key: 'entry_type', label: 'Voucher Type', type: 'text' },
          { key: 'document_number', label: 'Document No', type: 'text' },
          { key: 'debit_inr', label: 'Debit (INR)', type: 'currency', summable: true },
          { key: 'credit_inr', label: 'Credit (INR)', type: 'currency', summable: true },
        ],
        rows: res.rows,
      };
    }

    case 'R185':
    case 'R187': {
      const bComp = inAny(filter.companyIds, 'b.company_id', 1);
      const rawRes = await query<Record<string, unknown>>(
        `SELECT b.code, b.name AS broker_name, b.commission_basis, b.commission_rate,
                COUNT(c.id)::int AS contract_count,
                COUNT(CASE WHEN c.pending_qty_mt > 0 THEN 1 END)::int AS open_contracts,
                ROUND(COALESCE(SUM(c.net_contract_qty_mt), 0)::numeric, 2)::double precision AS contract_qty_mt,
                ROUND(COALESCE(SUM(c.delivered_qty_mt), 0)::numeric, 2)::double precision AS delivered_qty_mt,
                ROUND(COALESCE(SUM(c.pending_qty_mt), 0)::numeric, 2)::double precision AS pending_qty_mt,
                ROUND(COALESCE(SUM(c.pending_qty_mt * c.rate_per_mt), 0)::numeric, 2)::double precision AS pending_value_inr,
                ROUND(COALESCE(SUM(c.total_value_inr), 0)::numeric, 2)::double precision AS contract_value_inr
         FROM brokers b
         LEFT JOIN sales_contracts c ON c.broker_id = b.id AND c.status != 'Cancelled' AND COALESCE(c.is_deleted,0)=0
         WHERE ${bComp.sql}
         GROUP BY b.id, b.code, b.name, b.commission_basis, b.commission_rate
         ${code === 'R187' ? 'HAVING COALESCE(SUM(c.pending_qty_mt), 0) > 0' : ''}
         ORDER BY ${code === 'R187' ? 'pending_qty_mt' : 'contract_value_inr'} DESC`,
        bComp.params
      );
      const totalVal = rawRes.rows.reduce((s, r) => s + Number(r.contract_value_inr || 0), 0);
      return {
        columns:
          code === 'R187'
            ? [
                { key: 'code', label: 'Broker Code', type: 'text' },
                { key: 'broker_name', label: 'Broker Name', type: 'text' },
                { key: 'open_contracts', label: 'Open Contracts', type: 'number', summable: true },
                { key: 'contract_qty_mt', label: 'Contracted (MT)', type: 'number', summable: true },
                { key: 'delivered_qty_mt', label: 'Delivered (MT)', type: 'number', summable: true },
                { key: 'pending_qty_mt', label: 'Pending (MT)', type: 'number', summable: true },
                { key: 'pending_value_inr', label: 'Pending Value (INR)', type: 'currency', summable: true },
                { key: 'fulfilment_pct', label: 'Fulfilment %', type: 'percent' },
              ]
            : [
                { key: 'code', label: 'Broker Code', type: 'text' },
                { key: 'broker_name', label: 'Broker Name', type: 'text' },
                { key: 'commission_basis', label: 'Basis', type: 'text' },
                { key: 'commission_rate', label: 'Rate', type: 'number' },
                { key: 'contract_count', label: 'Contracts', type: 'number', summable: true },
                { key: 'contract_qty_mt', label: 'Contracted (MT)', type: 'number', summable: true },
                { key: 'delivered_qty_mt', label: 'Delivered (MT)', type: 'number', summable: true },
                { key: 'contract_value_inr', label: 'Contract Value (INR)', type: 'currency', summable: true },
                { key: 'share_pct', label: 'Share %', type: 'percent' },
              ],
        rows: rawRes.rows.map((r) => ({
          ...r,
          fulfilment_pct: safePercentage(Number(r.delivered_qty_mt), Number(r.contract_qty_mt)),
          share_pct: safePercentage(Number(r.contract_value_inr), totalVal),
        })),
      };
    }

    case 'R186': {
      const aComp = inAny(filter.companyIds, 'a.company_id', 1);
      const p: SqlParam[] = [...aComp.params];
      const d = dateCond('a.accrual_date', filter, p, aComp.nextIdx);
      const res = await query<Record<string, unknown>>(
        `SELECT a.document_number, a.accrual_date, b.name AS broker_name, c.document_number AS contract_no,
                a.eligible_sales_inr, a.commission_basis, a.commission_amount_inr, a.tds_inr, a.net_payable_inr, a.status
         FROM broker_commission_accruals a
         JOIN brokers b ON b.id = a.broker_id
         JOIN sales_contracts c ON c.id = a.contract_id
         WHERE ${aComp.sql} ${d.sql} ORDER BY a.accrual_date DESC`,
        p
      );
      return {
        columns: [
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
        ],
        rows: res.rows,
      };
    }

    case 'R236': {
      const custComp = inAny(filter.companyIds, 'cu.company_id', 1);
      const res = await query<Record<string, unknown>>(
        `SELECT cu.code, cu.name AS customer_name, cu.segment, COALESCE(cu.phone,'') AS phone,
                cu.credit_limit_inr, MAX(i.invoice_date) AS last_invoice_date,
                COALESCE(SUM(i.total_invoice_inr),0)::double precision AS lifetime_billed_inr,
                COALESCE(SUM(i.outstanding_inr),0)::double precision AS outstanding_inr
         FROM customers cu
         LEFT JOIN sales_invoices i ON i.customer_id = cu.id AND i.status!='Cancelled' AND COALESCE(i.is_deleted,0)=0
         WHERE cu.status='Active' AND ${custComp.sql}
         GROUP BY cu.id, cu.code, cu.name, cu.segment, cu.phone, cu.credit_limit_inr
         HAVING MAX(i.invoice_date) IS NULL OR MAX(i.invoice_date) < TO_CHAR(CURRENT_DATE - 90, 'YYYY-MM-DD')
         ORDER BY last_invoice_date ASC NULLS FIRST`,
        custComp.params
      );
      return {
        columns: [
          { key: 'code', label: 'Code', type: 'text' },
          { key: 'customer_name', label: 'Customer', type: 'text' },
          { key: 'segment', label: 'Segment', type: 'text' },
          { key: 'phone', label: 'Phone', type: 'text' },
          { key: 'last_invoice_date', label: 'Last Invoice Date', type: 'date' },
          { key: 'lifetime_billed_inr', label: 'Historical Sales (INR)', type: 'currency', summable: true },
          { key: 'outstanding_inr', label: 'Outstanding (INR)', type: 'currency', summable: true },
          { key: 'credit_limit_inr', label: 'Credit Limit (INR)', type: 'currency' },
        ],
        rows: res.rows,
      };
    }

    case 'R237': {
      const custComp = inAny(filter.companyIds, 'cu.company_id', 1);
      const res = await query<Record<string, unknown>>(
        `SELECT cu.code, cu.name AS customer_name, COALESCE(cu.gstin,'') AS gstin,
                COALESCE(cu.cumulative_sale_inr,0)::double precision AS cumulative_sale_inr,
                ROUND(COALESCE(SUM(i.tcs_amount),0)::numeric,2)::double precision AS tcs_billed_inr,
                CASE WHEN COALESCE(cu.is_above_50l,0)=1 OR COALESCE(cu.cumulative_sale_inr,0)>=5000000 THEN 'Above 50L'
                     WHEN COALESCE(cu.cumulative_sale_inr,0)>=4000000 THEN 'Approaching 50L'
                     ELSE 'Below 40L' END AS threshold_status
         FROM customers cu
         LEFT JOIN sales_invoices i ON i.customer_id=cu.id AND i.status!='Cancelled' AND COALESCE(i.is_deleted,0)=0
         WHERE ${custComp.sql}
         GROUP BY cu.id, cu.code, cu.name, cu.gstin, cu.cumulative_sale_inr, cu.is_above_50l
         ORDER BY cumulative_sale_inr DESC`,
        custComp.params
      );
      return {
        columns: [
          { key: 'code', label: 'Code', type: 'text' },
          { key: 'customer_name', label: 'Customer', type: 'text' },
          { key: 'gstin', label: 'GSTIN', type: 'text' },
          { key: 'cumulative_sale_inr', label: 'Cumulative Sales (INR)', type: 'currency', summable: true },
          { key: 'tcs_billed_inr', label: 'TCS Billed (INR)', type: 'currency', summable: true },
          { key: 'threshold_status', label: 'TCS Threshold', type: 'status' },
        ],
        rows: res.rows,
      };
    }

    case 'R238': {
      const brComp = inAny(filter.companyIds, 'br.company_id', 1);
      const res = await query<Record<string, unknown>>(
        `SELECT br.code, b.name AS broker_name, br.product_category, br.basis, br.rate_value,
                br.eligibility_stage, br.valid_from, br.valid_to, br.status
         FROM brokerage_rules br JOIN brokers b ON b.id = br.broker_id
         WHERE ${brComp.sql} ORDER BY b.name ASC`,
        brComp.params
      );
      return {
        columns: [
          { key: 'code', label: 'Rule Code', type: 'text' },
          { key: 'broker_name', label: 'Broker', type: 'text' },
          { key: 'product_category', label: 'Category', type: 'text' },
          { key: 'basis', label: 'Basis', type: 'text' },
          { key: 'rate_value', label: 'Rate', type: 'number' },
          { key: 'eligibility_stage', label: 'Eligibility Stage', type: 'text' },
          { key: 'valid_from', label: 'Valid From', type: 'date' },
          { key: 'valid_to', label: 'Valid To', type: 'date' },
          { key: 'status', label: 'Status', type: 'status' },
        ],
        rows: res.rows,
      };
    }

    case 'R239': {
      const p: SqlParam[] = [...cComp.params];
      const d = dateCond('i.invoice_date', filter, p, cComp.nextIdx);
      const qMap = await buildQualityLookupMap();
      const res = await query<Record<string, unknown>>(
        `SELECT i.document_number, i.invoice_date, i.sale_channel,
                CASE WHEN COALESCE(i.is_nafed,0)=1 THEN 'NAFED' ELSE 'Government' END AS supply_type,
                cu.name AS customer_name, COALESCE(i.pcso_no,'') AS pcso_no,
                i.product_id, i.quality_name, pr.name AS product_name,
                i.billed_qty_mt, i.taxable_value_inr, i.total_invoice_inr, i.outstanding_inr, i.status
         FROM sales_invoices i JOIN customers cu ON cu.id = i.customer_id LEFT JOIN products pr ON pr.id = i.product_id
         WHERE (COALESCE(i.is_nafed,0)=1 OR i.sale_channel='Government') AND i.status!='Cancelled' AND COALESCE(i.is_deleted,0)=0 AND ${cComp.sql} ${d.sql}
         ORDER BY i.invoice_date DESC`,
        p
      );
      return {
        columns: [
          { key: 'document_number', label: 'Invoice No', type: 'text' },
          { key: 'invoice_date', label: 'Date', type: 'date' },
          { key: 'supply_type', label: 'Type', type: 'text' },
          { key: 'customer_name', label: 'Party / Agency', type: 'text' },
          { key: 'pcso_no', label: 'PCSO No', type: 'text' },
          { key: 'product_name', label: 'Quality', type: 'text' },
          { key: 'billed_qty_mt', label: 'Qty (MT)', type: 'number', summable: true },
          { key: 'taxable_value_inr', label: 'Taxable (INR)', type: 'currency', summable: true },
          { key: 'total_invoice_inr', label: 'Total (INR)', type: 'currency', summable: true },
          { key: 'outstanding_inr', label: 'Outstanding (INR)', type: 'currency', summable: true },
          { key: 'status', label: 'Status', type: 'status' },
        ],
        rows: res.rows.map((r) => ({ ...r, product_name: qualityNameFallback(r, qMap) })),
      };
    }

    default:
      return null;
  }
}
