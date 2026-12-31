import { query, type SqlParam } from '../db/connection.ts';
import { roundDecimal, safePercentage } from '../../shared/formatters.ts';
import { computeStatisticalForecasts, type ScopeFilter } from './analytics.ts';
import { buildQualityLookupMap } from './qualityMaster.ts';
import { dateCond, inAny, qualityNameFallback, SAFE_DATE_REGEX, type ReportOutput } from './reportHelpers.ts';

export async function runReportGroupC(code: string, filter: ScopeFilter): Promise<ReportOutput | null> {
  const cComp = inAny(filter.companyIds, 'i.company_id', 1);
  const conComp = inAny(filter.companyIds, 'c.company_id', 1);
  const plainComp = inAny(filter.companyIds, 'company_id', 1);

  switch (code) {
    case 'R203': {
      const p: SqlParam[] = [...cComp.params];
      const d = dateCond('i.invoice_date', filter, p, cComp.nextIdx);
      const qMap = await buildQualityLookupMap();
      const res = await query<Record<string, unknown>>(
        `SELECT i.document_number, i.invoice_date, i.sale_channel, COALESCE(i.lorry_pass_no,'') AS lorry_pass_no,
                COALESCE(i.our_contract_no,'') AS our_contract_no, COALESCE(i.allocation_no,'') AS allocation_no,
                COALESCE(i.pcso_no,'') AS pcso_no, cu.name AS customer_name, COALESCE(i.party_gstin, cu.gstin,'') AS party_gstin,
                i.product_id, i.quality_name, pr.name AS product_name, COALESCE(i.packing_name,'') AS packing_name,
                COALESCE(i.net_weight_mt, i.billed_qty_mt) AS net_weight_mt, COALESCE(i.gross_weight_mt, i.billed_qty_mt) AS gross_weight_mt,
                COALESCE(i.material_value, i.gross_value_inr, 0)::double precision AS material_value,
                i.taxable_value_inr,
                (COALESCE(i.cgst_inr,0)+COALESCE(i.sgst_inr,0)+COALESCE(i.igst_inr,0))::double precision AS total_gst_inr,
                COALESCE(i.tcs_amount,0)::double precision AS tcs_amount,
                i.total_invoice_inr, i.outstanding_inr, i.status
         FROM sales_invoices i JOIN customers cu ON cu.id = i.customer_id LEFT JOIN products pr ON pr.id = i.product_id
         WHERE i.status != 'Cancelled' AND COALESCE(i.is_deleted, 0) = 0 AND ${cComp.sql} ${d.sql}
         ORDER BY i.invoice_date DESC, i.document_number DESC`,
        p
      );
      return {
        columns: [
          { key: 'document_number', label: 'Invoice No', type: 'text' },
          { key: 'invoice_date', label: 'Date', type: 'date' },
          { key: 'sale_channel', label: 'Channel', type: 'text' },
          { key: 'our_contract_no', label: 'Contract No', type: 'text' },
          { key: 'pcso_no', label: 'PCSO No', type: 'text' },
          { key: 'customer_name', label: 'Party', type: 'text' },
          { key: 'party_gstin', label: 'GSTIN', type: 'text' },
          { key: 'product_name', label: 'Quality', type: 'text' },
          { key: 'net_weight_mt', label: 'Net (MT)', type: 'number', summable: true },
          { key: 'material_value', label: 'Material (INR)', type: 'currency', summable: true },
          { key: 'taxable_value_inr', label: 'Taxable (INR)', type: 'currency', summable: true },
          { key: 'total_gst_inr', label: 'GST (INR)', type: 'currency', summable: true },
          { key: 'tcs_amount', label: 'TCS (INR)', type: 'currency', summable: true },
          { key: 'total_invoice_inr', label: 'Total (INR)', type: 'currency', summable: true },
          { key: 'outstanding_inr', label: 'Outstanding', type: 'currency', summable: true },
          { key: 'status', label: 'Status', type: 'status' },
        ],
        rows: res.rows.map((r) => ({ ...r, product_name: qualityNameFallback(r, qMap) })),
      };
    }

    case 'R204': {
      const p: SqlParam[] = [...cComp.params];
      const d = dateCond('i.invoice_date', filter, p, cComp.nextIdx);
      const res = await query<Record<string, unknown>>(
        `SELECT i.document_number, i.invoice_date, i.sale_channel, cu.name AS customer_name,
                COALESCE(NULLIF(TRIM(i.party_gstin),''), cu.gstin, 'EXPORT / URP') AS gstin,
                COALESCE(NULLIF(TRIM(i.party_state_code),''), cu.gst_state_code, '') AS state_code,
                i.hsn_code, i.taxable_value_inr, i.cgst_inr, i.sgst_inr, i.igst_inr,
                COALESCE(i.tcs_amount,0)::double precision AS tcs_amount, i.total_invoice_inr
         FROM sales_invoices i JOIN customers cu ON cu.id = i.customer_id
         WHERE i.status != 'Cancelled' AND COALESCE(i.is_deleted, 0) = 0 AND ${cComp.sql} ${d.sql}
         ORDER BY i.invoice_date DESC`,
        p
      );
      return {
        columns: [
          { key: 'document_number', label: 'Invoice No', type: 'text' },
          { key: 'invoice_date', label: 'Date', type: 'date' },
          { key: 'sale_channel', label: 'Channel', type: 'text' },
          { key: 'customer_name', label: 'Buyer', type: 'text' },
          { key: 'gstin', label: 'GSTIN', type: 'text' },
          { key: 'state_code', label: 'POS Code', type: 'text' },
          { key: 'hsn_code', label: 'HSN', type: 'text' },
          { key: 'taxable_value_inr', label: 'Taxable (INR)', type: 'currency', summable: true },
          { key: 'cgst_inr', label: 'CGST', type: 'currency', summable: true },
          { key: 'sgst_inr', label: 'SGST', type: 'currency', summable: true },
          { key: 'igst_inr', label: 'IGST', type: 'currency', summable: true },
          { key: 'tcs_amount', label: 'TCS', type: 'currency', summable: true },
          { key: 'total_invoice_inr', label: 'Total (INR)', type: 'currency', summable: true },
        ],
        rows: res.rows,
      };
    }

    case 'R205': {
      const p: SqlParam[] = [...cComp.params];
      const d = dateCond('i.invoice_date', filter, p, cComp.nextIdx);
      const res = await query<Record<string, unknown>>(
        `SELECT i.document_number, i.invoice_date, cu.name AS customer_name,
                COALESCE(NULLIF(TRIM(i.party_gstin),''), cu.gstin, 'URP') AS gstin,
                i.total_invoice_inr,
                CASE WHEN i.irn_status <> 'Processed' THEN COALESCE(i.irn_no,'') ELSE '' END AS irn_no,
                CASE WHEN i.irn_status = 'Processed' THEN 'Verify on Portal' ELSE COALESCE(i.irn_status, i.einvoice_status, 'Pending') END AS einvoice_status,
                COALESCE(i.waybill_no,'') AS waybill_no,
                COALESCE(i.eway_bill_status,'Pending') AS eway_bill_status,
                CASE WHEN (COALESCE(i.irn_no,'')='' OR COALESCE(i.waybill_no,'')='') AND i.total_invoice_inr >= 50000 THEN 'Action Required'
                     WHEN COALESCE(i.irn_no,'')='' THEN 'IRN Pending'
                     ELSE 'Compliant' END AS compliance_flag
         FROM sales_invoices i JOIN customers cu ON cu.id = i.customer_id
         WHERE i.status != 'Cancelled' AND COALESCE(i.is_deleted, 0) = 0 AND ${cComp.sql} ${d.sql}
         ORDER BY i.invoice_date DESC`,
        p
      );
      return {
        columns: [
          { key: 'document_number', label: 'Invoice No', type: 'text' },
          { key: 'invoice_date', label: 'Date', type: 'date' },
          { key: 'customer_name', label: 'Customer', type: 'text' },
          { key: 'gstin', label: 'GSTIN', type: 'text' },
          { key: 'total_invoice_inr', label: 'Bill Value (INR)', type: 'currency', summable: true },
          { key: 'irn_no', label: 'IRN Ref', type: 'text' },
          { key: 'einvoice_status', label: 'E-Invoice Status', type: 'status' },
          { key: 'waybill_no', label: 'E-Way Bill No', type: 'text' },
          { key: 'eway_bill_status', label: 'E-Way Status', type: 'status' },
          { key: 'compliance_flag', label: 'Action', type: 'status' },
        ],
        rows: res.rows,
      };
    }

    case 'R209': {
      const nComp = inAny(filter.companyIds, 'n.company_id', 1);
      const p: SqlParam[] = [...nComp.params];
      const d = dateCond('n.note_date', filter, p, nComp.nextIdx);
      const res = await query<Record<string, unknown>>(
        `SELECT n.document_number, n.note_type, n.note_date, cu.name AS customer_name,
                n.taxable_amount_inr, n.gst_amount_inr, n.total_amount_inr,
                COALESCE(n.irn_no,'') AS irn_no, n.reason, n.status
         FROM credit_debit_notes n JOIN customers cu ON cu.id = n.customer_id
         WHERE ${nComp.sql} ${d.sql} ORDER BY n.note_date DESC`,
        p
      );
      return {
        columns: [
          { key: 'document_number', label: 'Note No', type: 'text' },
          { key: 'note_type', label: 'Type', type: 'text' },
          { key: 'note_date', label: 'Date', type: 'date' },
          { key: 'customer_name', label: 'Customer', type: 'text' },
          { key: 'taxable_amount_inr', label: 'Taxable (INR)', type: 'currency', summable: true },
          { key: 'gst_amount_inr', label: 'GST (INR)', type: 'currency', summable: true },
          { key: 'total_amount_inr', label: 'Total (INR)', type: 'currency', summable: true },
          { key: 'irn_no', label: 'IRN Ref', type: 'text' },
          { key: 'reason', label: 'Reason', type: 'text' },
          { key: 'status', label: 'Status', type: 'status' },
        ],
        rows: res.rows,
      };
    }

    case 'R259': {
      const p: SqlParam[] = [...cComp.params];
      const d = dateCond('i.invoice_date', filter, p, cComp.nextIdx);
      const res = await query<Record<string, unknown>>(
        `SELECT COALESCE(NULLIF(TRIM(i.hsn_code),''), 'Unspecified') AS hsn_code,
                COUNT(*)::int AS invoice_count,
                ROUND(COALESCE(SUM(i.billed_qty_mt),0)::numeric,2)::double precision AS qty_mt,
                ROUND(COALESCE(SUM(i.taxable_value_inr),0)::numeric,2)::double precision AS taxable_inr,
                ROUND(COALESCE(SUM(i.cgst_inr),0)::numeric,2)::double precision AS cgst_inr,
                ROUND(COALESCE(SUM(i.sgst_inr),0)::numeric,2)::double precision AS sgst_inr,
                ROUND(COALESCE(SUM(i.igst_inr),0)::numeric,2)::double precision AS igst_inr,
                ROUND(COALESCE(SUM(COALESCE(i.cgst_inr,0)+COALESCE(i.sgst_inr,0)+COALESCE(i.igst_inr,0)),0)::numeric,2)::double precision AS total_gst_inr,
                ROUND(COALESCE(SUM(i.total_invoice_inr),0)::numeric,2)::double precision AS total_value_inr
         FROM sales_invoices i
         WHERE i.status!='Cancelled' AND COALESCE(i.is_deleted,0)=0 AND ${cComp.sql} ${d.sql}
         GROUP BY 1 ORDER BY total_value_inr DESC`,
        p
      );
      return {
        columns: [
          { key: 'hsn_code', label: 'HSN Code', type: 'text' },
          { key: 'invoice_count', label: 'Invoices', type: 'number', summable: true },
          { key: 'qty_mt', label: 'Total Qty (MT)', type: 'number', summable: true },
          { key: 'taxable_inr', label: 'Taxable (INR)', type: 'currency', summable: true },
          { key: 'cgst_inr', label: 'CGST', type: 'currency', summable: true },
          { key: 'sgst_inr', label: 'SGST', type: 'currency', summable: true },
          { key: 'igst_inr', label: 'IGST', type: 'currency', summable: true },
          { key: 'total_gst_inr', label: 'Total GST', type: 'currency', summable: true },
          { key: 'total_value_inr', label: 'Total Value (INR)', type: 'currency', summable: true },
        ],
        rows: res.rows,
      };
    }

    case 'R260': {
      const res = await query<Record<string, unknown>>(
        `SELECT group_name, group_code, gstn_no, tds_year, tds_month, last_date_of_month,
                taxable_value, tds_cgst, tds_sgst, tds_igst, total_amount
         FROM jc_tds_entries WHERE ${plainComp.sql} ORDER BY tds_year DESC, tds_month DESC`,
        plainComp.params
      );
      return {
        columns: [
          { key: 'group_name', label: 'Group / Deductor', type: 'text' },
          { key: 'group_code', label: 'Code', type: 'text' },
          { key: 'gstn_no', label: 'GSTIN', type: 'text' },
          { key: 'tds_year', label: 'Year', type: 'number' },
          { key: 'tds_month', label: 'Month', type: 'text' },
          { key: 'last_date_of_month', label: 'Month End', type: 'date' },
          { key: 'taxable_value', label: 'Taxable (INR)', type: 'currency', summable: true },
          { key: 'tds_cgst', label: 'TDS CGST', type: 'currency', summable: true },
          { key: 'tds_sgst', label: 'TDS SGST', type: 'currency', summable: true },
          { key: 'tds_igst', label: 'TDS IGST', type: 'currency', summable: true },
          { key: 'total_amount', label: 'Total TDS (INR)', type: 'currency', summable: true },
        ],
        rows: res.rows,
      };
    }

    case 'R261': {
      const p: SqlParam[] = [...cComp.params];
      const d = dateCond('i.invoice_date', filter, p, cComp.nextIdx);
      const rawRes = await query<Record<string, unknown>>(
        `SELECT i.document_number, i.invoice_date, i.sale_channel, cu.name AS customer_name,
                COALESCE(NULLIF(TRIM(i.party_gstin),''), cu.gstin, '') AS gstin,
                COALESCE(i.hsn_code,'') AS hsn_code, COALESCE(i.irn_no,'') AS irn_no,
                COALESCE(i.waybill_no,'') AS waybill_no, i.total_invoice_inr
         FROM sales_invoices i JOIN customers cu ON cu.id = i.customer_id
         WHERE i.status!='Cancelled' AND COALESCE(i.is_deleted,0)=0 AND ${cComp.sql} ${d.sql}
         ORDER BY i.invoice_date DESC`,
        p
      );
      const flagged = rawRes.rows
        .map((r) => {
          const issues: string[] = [];
          if (r.sale_channel !== 'Export' && !String(r.gstin || '').trim()) issues.push('Missing GSTIN');
          if (!String(r.hsn_code || '').trim()) issues.push('Missing HSN');
          if (!String(r.irn_no || '').trim()) issues.push('Missing IRN');
          if (Number(r.total_invoice_inr || 0) >= 50000 && !String(r.waybill_no || '').trim()) issues.push('Missing E-Way');
          return issues.length ? { ...r, missing_items: issues.join(', '), severity: issues.length >= 2 ? 'High' : 'Medium' } : null;
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);
      return {
        columns: [
          { key: 'document_number', label: 'Invoice No', type: 'text' },
          { key: 'invoice_date', label: 'Date', type: 'date' },
          { key: 'sale_channel', label: 'Channel', type: 'text' },
          { key: 'customer_name', label: 'Customer', type: 'text' },
          { key: 'total_invoice_inr', label: 'Value (INR)', type: 'currency', summable: true },
          { key: 'missing_items', label: 'Missing Compliance Fields', type: 'text' },
          { key: 'severity', label: 'Severity', type: 'status' },
        ],
        rows: flagged,
      };
    }

    case 'R262': {
      const p: SqlParam[] = [...cComp.params];
      const d = dateCond('i.invoice_date', filter, p, cComp.nextIdx);
      const res = await query<Record<string, unknown>>(
        `SELECT i.document_number, i.invoice_date, i.sale_channel, cu.name AS customer_name,
                i.billed_qty_mt, i.total_invoice_inr, i.status,
                COALESCE(i.delete_reason,'') AS delete_reason, i.last_mod_date
         FROM sales_invoices i JOIN customers cu ON cu.id = i.customer_id
         WHERE (COALESCE(i.is_deleted,0)=1 OR i.status='Cancelled') AND ${cComp.sql} ${d.sql}
         ORDER BY i.invoice_date DESC`,
        p
      );
      return {
        columns: [
          { key: 'document_number', label: 'Invoice No', type: 'text' },
          { key: 'invoice_date', label: 'Invoice Date', type: 'date' },
          { key: 'sale_channel', label: 'Channel', type: 'text' },
          { key: 'customer_name', label: 'Customer', type: 'text' },
          { key: 'billed_qty_mt', label: 'Qty (MT)', type: 'number', summable: true },
          { key: 'total_invoice_inr', label: 'Cancelled Value (INR)', type: 'currency', summable: true },
          { key: 'delete_reason', label: 'Delete / Cancel Reason', type: 'text' },
          { key: 'status', label: 'Status', type: 'status' },
        ],
        rows: res.rows,
      };
    }

    case 'R263': {
      const p: SqlParam[] = [...cComp.params];
      const d = dateCond('i.invoice_date', filter, p, cComp.nextIdx);
      const res = await query<Record<string, unknown>>(
        `SELECT i.document_number, i.invoice_date, cu.name AS customer_name,
                CASE WHEN COALESCE(i.is_misc,0)=1 THEN 'Misc' ELSE 'Standard' END AS inv_type,
                COALESCE(i.material_value,0)::double precision AS material_value,
                COALESCE(i.p_sht_value,0)::double precision AS p_sht_value,
                COALESCE(i.handling_charge_val,0)::double precision AS handling_charge,
                COALESCE(i.branding_charge_ps,0)::double precision AS branding_charge,
                COALESCE(i.other_charges_val,0)::double precision AS other_charges,
                COALESCE(i.discount_value_inr,0)::double precision AS discount_inr,
                COALESCE(i.tcs_amount,0)::double precision AS tcs_amount,
                i.taxable_value_inr, i.total_invoice_inr
         FROM sales_invoices i JOIN customers cu ON cu.id = i.customer_id
         WHERE i.status!='Cancelled' AND COALESCE(i.is_deleted,0)=0
           AND (COALESCE(i.is_misc,0)=1 OR COALESCE(i.handling_charge_val,0)>0 OR COALESCE(i.branding_charge_ps,0)>0
                OR COALESCE(i.p_sht_value,0)>0 OR COALESCE(i.other_charges_val,0)>0 OR COALESCE(i.tcs_amount,0)>0)
           AND ${cComp.sql} ${d.sql}
         ORDER BY i.invoice_date DESC`,
        p
      );
      return {
        columns: [
          { key: 'document_number', label: 'Invoice No', type: 'text' },
          { key: 'invoice_date', label: 'Date', type: 'date' },
          { key: 'customer_name', label: 'Customer', type: 'text' },
          { key: 'inv_type', label: 'Type', type: 'text' },
          { key: 'material_value', label: 'Material', type: 'currency', summable: true },
          { key: 'p_sht_value', label: 'P/Sht Val', type: 'currency', summable: true },
          { key: 'handling_charge', label: 'Handling', type: 'currency', summable: true },
          { key: 'branding_charge', label: 'Branding', type: 'currency', summable: true },
          { key: 'other_charges', label: 'Other Chg', type: 'currency', summable: true },
          { key: 'discount_inr', label: 'Discount', type: 'currency', summable: true },
          { key: 'tcs_amount', label: 'TCS', type: 'currency', summable: true },
          { key: 'taxable_value_inr', label: 'Taxable', type: 'currency', summable: true },
        ],
        rows: res.rows,
      };
    }

    case 'R206':
    case 'R208': {
      const rComp = inAny(filter.companyIds, 'r.company_id', 1);
      const p: SqlParam[] = [...rComp.params];
      const d = dateCond('r.receipt_date', filter, p, rComp.nextIdx);
      const extra = code === 'R208' ? ` AND r.receipt_type IN ('Advance Receipt', 'On-Account')` : '';
      const res = await query<Record<string, unknown>>(
        `SELECT r.document_number, r.receipt_date, r.receipt_type, cu.name AS customer_name,
                r.payment_mode, r.bank_reference, r.amount_inr,
                COALESCE(r.allocated_amount_inr,0)::double precision AS allocated_amount_inr,
                GREATEST(0, COALESCE(r.amount_inr,0) - COALESCE(r.allocated_amount_inr,0))::double precision AS unallocated_inr,
                r.status
         FROM customer_receipts r JOIN customers cu ON cu.id = r.customer_id
         WHERE ${rComp.sql} ${extra} ${d.sql} ORDER BY r.receipt_date DESC`,
        p
      );
      return {
        columns: [
          { key: 'document_number', label: 'Receipt No', type: 'text' },
          { key: 'receipt_date', label: 'Date', type: 'date' },
          { key: 'receipt_type', label: 'Type', type: 'text' },
          { key: 'customer_name', label: 'Customer', type: 'text' },
          { key: 'payment_mode', label: 'Mode', type: 'text' },
          { key: 'bank_reference', label: 'UTR / Bank Ref', type: 'text' },
          { key: 'amount_inr', label: 'Received (INR)', type: 'currency', summable: true },
          { key: 'allocated_amount_inr', label: 'Allocated (INR)', type: 'currency', summable: true },
          { key: 'unallocated_inr', label: code === 'R208' ? 'Open Advance (INR)' : 'Unallocated (INR)', type: 'currency', summable: true },
          { key: 'status', label: 'Status', type: 'status' },
        ],
        rows: res.rows,
      };
    }

    case 'R207': {
      const rawRes = await query<Record<string, unknown>>(
        `SELECT i.document_number, cu.name AS customer_name, i.due_date, i.outstanding_inr,
                CASE WHEN i.due_date ~ '${SAFE_DATE_REGEX}' THEN (CURRENT_DATE - substr(i.due_date, 1, 10)::date)::int ELSE 0 END AS overdue_days
         FROM sales_invoices i JOIN customers cu ON cu.id = i.customer_id
         WHERE i.outstanding_inr > 0 AND i.status != 'Cancelled' AND COALESCE(i.is_deleted, 0) = 0 AND ${cComp.sql}
         ORDER BY overdue_days DESC`,
        cComp.params
      );
      return {
        columns: [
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
        ],
        rows: rawRes.rows.map((r) => {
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
        }),
      };
    }

    case 'R264': {
      const rComp = inAny(filter.companyIds, 'company_id', 1);
      const p: SqlParam[] = [...rComp.params];
      const d = dateCond('receipt_date', filter, p, rComp.nextIdx);
      const res = await query<Record<string, unknown>>(
        `SELECT payment_mode, COUNT(*)::int AS receipt_count,
                ROUND(COALESCE(SUM(amount_inr),0)::numeric,2)::double precision AS total_inr,
                ROUND(COALESCE(SUM(allocated_amount_inr),0)::numeric,2)::double precision AS allocated_inr,
                ROUND(COALESCE(SUM(GREATEST(0, COALESCE(amount_inr,0)-COALESCE(allocated_amount_inr,0))),0)::numeric,2)::double precision AS unallocated_inr
         FROM customer_receipts WHERE status!='Reversed' AND ${rComp.sql} ${d.sql}
         GROUP BY payment_mode ORDER BY total_inr DESC`,
        p
      );
      const grand = res.rows.reduce((s, r) => s + Number(r.total_inr || 0), 0);
      return {
        columns: [
          { key: 'payment_mode', label: 'Payment Mode', type: 'text' },
          { key: 'receipt_count', label: 'Receipts', type: 'number', summable: true },
          { key: 'total_inr', label: 'Total Collected (INR)', type: 'currency', summable: true },
          { key: 'allocated_inr', label: 'Allocated (INR)', type: 'currency', summable: true },
          { key: 'unallocated_inr', label: 'Unallocated (INR)', type: 'currency', summable: true },
          { key: 'share_pct', label: 'Share %', type: 'percent' },
        ],
        rows: res.rows.map((r) => ({ ...r, share_pct: safePercentage(Number(r.total_inr), grand) })),
      };
    }

    case 'R265': {
      const pInv: SqlParam[] = [...filter.companyIds];
      const dInv = dateCond('invoice_date', filter, pInv, 2);
      const pRcp: SqlParam[] = [...filter.companyIds];
      const dRcp = dateCond('receipt_date', filter, pRcp, 2);
      const [invRes, rcpRes] = await Promise.all([
        query<{ period: string; invoiced_inr: number }>(
          `SELECT substr(invoice_date,1,7) AS period, ROUND(COALESCE(SUM(total_invoice_inr),0)::numeric,2)::double precision AS invoiced_inr
           FROM sales_invoices WHERE status!='Cancelled' AND COALESCE(is_deleted,0)=0 AND company_id=ANY($1::text[]) ${dInv.sql}
           GROUP BY 1 ORDER BY 1`,
          pInv
        ),
        query<{ period: string; collected_inr: number }>(
          `SELECT substr(receipt_date,1,7) AS period, ROUND(COALESCE(SUM(amount_inr),0)::numeric,2)::double precision AS collected_inr
           FROM customer_receipts WHERE status!='Reversed' AND company_id=ANY($1::text[]) ${dRcp.sql}
           GROUP BY 1 ORDER BY 1`,
          pRcp
        ),
      ]);
      const months = Array.from(new Set([...invRes.rows.map((r) => r.period), ...rcpRes.rows.map((r) => r.period)])).sort();
      const invMap = new Map(invRes.rows.map((r) => [r.period, Number(r.invoiced_inr || 0)]));
      const rcpMap = new Map(rcpRes.rows.map((r) => [r.period, Number(r.collected_inr || 0)]));
      return {
        columns: [
          { key: 'period', label: 'Month', type: 'text' },
          { key: 'invoiced_inr', label: 'Invoiced Sales (INR)', type: 'currency', summable: true },
          { key: 'collected_inr', label: 'Collected Receipts (INR)', type: 'currency', summable: true },
          { key: 'gap_inr', label: 'Net Cashflow Gap (INR)', type: 'currency', summable: true },
          { key: 'efficiency_pct', label: 'Collection Eff %', type: 'percent' },
        ],
        rows: months.map((m) => {
          const inv = invMap.get(m) || 0;
          const rcp = rcpMap.get(m) || 0;
          return {
            period: m,
            invoiced_inr: inv,
            collected_inr: rcp,
            gap_inr: roundDecimal(inv - rcp, 2),
            efficiency_pct: safePercentage(rcp, inv),
          };
        }),
      };
    }

    case 'R266': {
      const res = await query<Record<string, unknown>>(
        `SELECT i.document_number, i.invoice_date, i.due_date, cu.name AS customer_name,
                COALESCE(cu.phone,'') AS phone, COALESCE(i.broker_name,'Direct') AS broker_name,
                CASE WHEN i.due_date ~ '${SAFE_DATE_REGEX}' THEN GREATEST(0, (CURRENT_DATE - substr(i.due_date,1,10)::date)::int) ELSE 0 END AS overdue_days,
                i.total_invoice_inr, i.outstanding_inr
         FROM sales_invoices i JOIN customers cu ON cu.id = i.customer_id
         WHERE i.outstanding_inr > 0 AND i.due_date < TO_CHAR(CURRENT_DATE,'YYYY-MM-DD')
           AND i.status!='Cancelled' AND COALESCE(i.is_deleted,0)=0 AND ${cComp.sql}
         ORDER BY overdue_days DESC, i.outstanding_inr DESC`,
        cComp.params
      );
      return {
        columns: [
          { key: 'document_number', label: 'Invoice No', type: 'text' },
          { key: 'due_date', label: 'Due Date', type: 'date' },
          { key: 'overdue_days', label: 'Overdue Days', type: 'number' },
          { key: 'customer_name', label: 'Customer', type: 'text' },
          { key: 'phone', label: 'Phone', type: 'text' },
          { key: 'broker_name', label: 'Broker', type: 'text' },
          { key: 'total_invoice_inr', label: 'Bill Value (INR)', type: 'currency', summable: true },
          { key: 'outstanding_inr', label: 'Overdue Balance (INR)', type: 'currency', summable: true },
        ],
        rows: res.rows,
      };
    }

    case 'R213': {
      const p: SqlParam[] = [...plainComp.params];
      const d = dateCond('submission_date', filter, p, plainComp.nextIdx);
      const res = await query<Record<string, unknown>>(
        `SELECT document_number, tender_ref, tender_type, issuing_authority, submission_date, tender_qty_mt, bid_rate_inr, emd_amount_inr, status
         FROM tenders WHERE ${plainComp.sql} ${d.sql} ORDER BY submission_date DESC`,
        p
      );
      return {
        columns: [
          { key: 'document_number', label: 'Tender ID', type: 'text' },
          { key: 'tender_ref', label: 'Authority Ref', type: 'text' },
          { key: 'tender_type', label: 'Type', type: 'text' },
          { key: 'issuing_authority', label: 'Issuing Authority', type: 'text' },
          { key: 'submission_date', label: 'Submitted', type: 'date' },
          { key: 'tender_qty_mt', label: 'Qty (MT)', type: 'number', summable: true },
          { key: 'bid_rate_inr', label: 'Bid Rate (INR/MT)', type: 'currency' },
          { key: 'emd_amount_inr', label: 'EMD (INR)', type: 'currency', summable: true },
          { key: 'status', label: 'Status', type: 'status' },
        ],
        rows: res.rows,
      };
    }

    case 'R267': {
      const res = await query<Record<string, unknown>>(
        `SELECT document_number, company_name, contact_name, segment, source, product_interest,
                estimated_qty_mt, estimated_value_inr, COALESCE(assigned_to,'Unassigned') AS assigned_to, status
         FROM leads WHERE ${plainComp.sql} ORDER BY document_number DESC`,
        plainComp.params
      );
      return {
        columns: [
          { key: 'document_number', label: 'Lead No', type: 'text' },
          { key: 'company_name', label: 'Prospect', type: 'text' },
          { key: 'contact_name', label: 'Contact', type: 'text' },
          { key: 'segment', label: 'Segment', type: 'text' },
          { key: 'source', label: 'Source', type: 'text' },
          { key: 'product_interest', label: 'Interest', type: 'text' },
          { key: 'estimated_qty_mt', label: 'Est MT', type: 'number', summable: true },
          { key: 'estimated_value_inr', label: 'Est Value (INR)', type: 'currency', summable: true },
          { key: 'assigned_to', label: 'Owner', type: 'text' },
          { key: 'status', label: 'Status', type: 'status' },
        ],
        rows: res.rows,
      };
    }

    case 'R268': {
      const oComp = inAny(filter.companyIds, 'o.company_id', 1);
      const res = await query<Record<string, unknown>>(
        `SELECT o.document_number, o.title, COALESCE(cu.name,'Prospect') AS customer_name, o.stage,
                o.probability_pct, o.expected_qty_mt, o.expected_value_inr,
                ROUND((COALESCE(o.expected_value_inr,0) * COALESCE(o.probability_pct,0) / 100.0)::numeric,2)::double precision AS weighted_value_inr,
                o.expected_close_date, COALESCE(o.owner_name,'') AS owner_name, o.status
         FROM opportunities o LEFT JOIN customers cu ON cu.id = o.customer_id
         WHERE ${oComp.sql} ORDER BY o.expected_value_inr DESC`,
        oComp.params
      );
      return {
        columns: [
          { key: 'document_number', label: 'Opp No', type: 'text' },
          { key: 'title', label: 'Opportunity', type: 'text' },
          { key: 'customer_name', label: 'Customer', type: 'text' },
          { key: 'stage', label: 'Stage', type: 'status' },
          { key: 'probability_pct', label: 'Prob %', type: 'percent' },
          { key: 'expected_qty_mt', label: 'Est MT', type: 'number', summable: true },
          { key: 'expected_value_inr', label: 'Pipeline (INR)', type: 'currency', summable: true },
          { key: 'weighted_value_inr', label: 'Weighted (INR)', type: 'currency', summable: true },
          { key: 'expected_close_date', label: 'Target Close', type: 'date' },
          { key: 'status', label: 'Status', type: 'status' },
        ],
        rows: res.rows,
      };
    }

    case 'R269': {
      const eComp = inAny(filter.companyIds, 'e.company_id', 1);
      const p: SqlParam[] = [...eComp.params];
      const d = dateCond('e.enquiry_date', filter, p, eComp.nextIdx);
      const qMap = await buildQualityLookupMap();
      const res = await query<Record<string, unknown>>(
        `SELECT e.document_number, e.enquiry_date, cu.name AS customer_name, COALESCE(b.name,'Direct') AS broker_name,
                e.product_id, pr.name AS product_name, e.quantity_mt, e.target_rate_inr,
                COALESCE(e.delivery_timeline,'') AS delivery_timeline, e.status
         FROM enquiries e JOIN customers cu ON cu.id = e.customer_id
         LEFT JOIN brokers b ON b.id = e.broker_id LEFT JOIN products pr ON pr.id = e.product_id
         WHERE ${eComp.sql} ${d.sql} ORDER BY e.enquiry_date DESC`,
        p
      );
      return {
        columns: [
          { key: 'document_number', label: 'Enquiry No', type: 'text' },
          { key: 'enquiry_date', label: 'Date', type: 'date' },
          { key: 'customer_name', label: 'Customer', type: 'text' },
          { key: 'broker_name', label: 'Broker', type: 'text' },
          { key: 'product_name', label: 'Product', type: 'text' },
          { key: 'quantity_mt', label: 'Qty (MT)', type: 'number', summable: true },
          { key: 'target_rate_inr', label: 'Target Rate', type: 'currency' },
          { key: 'delivery_timeline', label: 'Delivery Window', type: 'text' },
          { key: 'status', label: 'Status', type: 'status' },
        ],
        rows: res.rows.map((r) => ({ ...r, product_name: qualityNameFallback(r, qMap) })),
      };
    }

    case 'R270': {
      const qtComp = inAny(filter.companyIds, 'qt.company_id', 1);
      const p: SqlParam[] = [...qtComp.params];
      const d = dateCond('qt.quote_date', filter, p, qtComp.nextIdx);
      const qMap = await buildQualityLookupMap();
      const res = await query<Record<string, unknown>>(
        `SELECT qt.document_number, qt.revision_no, qt.quote_date, qt.valid_until,
                cu.name AS customer_name, COALESCE(b.name,'Direct') AS broker_name,
                qt.product_id, pr.name AS product_name, qt.quantity_mt, qt.rate_per_mt,
                qt.discount_pct, qt.freight_per_mt, qt.net_value_inr, qt.status
         FROM quotations qt JOIN customers cu ON cu.id = qt.customer_id
         LEFT JOIN brokers b ON b.id = qt.broker_id LEFT JOIN products pr ON pr.id = qt.product_id
         WHERE ${qtComp.sql} ${d.sql} ORDER BY qt.quote_date DESC`,
        p
      );
      return {
        columns: [
          { key: 'document_number', label: 'Quote No', type: 'text' },
          { key: 'revision_no', label: 'Rev', type: 'number' },
          { key: 'quote_date', label: 'Date', type: 'date' },
          { key: 'valid_until', label: 'Valid Until', type: 'date' },
          { key: 'customer_name', label: 'Customer', type: 'text' },
          { key: 'broker_name', label: 'Broker', type: 'text' },
          { key: 'product_name', label: 'Product', type: 'text' },
          { key: 'quantity_mt', label: 'Qty (MT)', type: 'number', summable: true },
          { key: 'rate_per_mt', label: 'Rate/MT', type: 'currency' },
          { key: 'discount_pct', label: 'Disc %', type: 'percent' },
          { key: 'net_value_inr', label: 'Net Value (INR)', type: 'currency', summable: true },
          { key: 'status', label: 'Status', type: 'status' },
        ],
        rows: res.rows.map((r) => ({ ...r, product_name: qualityNameFallback(r, qMap) })),
      };
    }

    case 'R271': {
      const pnComp = inAny(filter.companyIds, 'pn.company_id', 1);
      const res = await query<Record<string, unknown>>(
        `SELECT pn.negotiation_date, qt.document_number AS quote_no, cu.name AS customer_name, pn.round_no,
                pn.offered_rate_inr, pn.customer_counter_rate_inr, COALESCE(pn.agreed_rate_inr,0)::double precision AS agreed_rate_inr,
                (COALESCE(pn.offered_rate_inr,0) - COALESCE(pn.customer_counter_rate_inr,0))::double precision AS gap_inr,
                COALESCE(pn.negotiated_by,'') AS negotiated_by, pn.status
         FROM price_negotiations pn
         JOIN quotations qt ON qt.id = pn.quotation_id
         JOIN customers cu ON cu.id = pn.customer_id
         WHERE ${pnComp.sql} ORDER BY pn.negotiation_date DESC`,
        pnComp.params
      );
      return {
        columns: [
          { key: 'negotiation_date', label: 'Date', type: 'date' },
          { key: 'quote_no', label: 'Quote No', type: 'text' },
          { key: 'customer_name', label: 'Customer', type: 'text' },
          { key: 'round_no', label: 'Round', type: 'number' },
          { key: 'offered_rate_inr', label: 'Offered Rate', type: 'currency' },
          { key: 'customer_counter_rate_inr', label: 'Counter Rate', type: 'currency' },
          { key: 'agreed_rate_inr', label: 'Agreed Rate', type: 'currency' },
          { key: 'gap_inr', label: 'Spread (INR)', type: 'currency' },
          { key: 'negotiated_by', label: 'Negotiator', type: 'text' },
          { key: 'status', label: 'Status', type: 'status' },
        ],
        rows: res.rows,
      };
    }

    case 'R272': {
      const psComp = inAny(filter.companyIds, 'ps.company_id', 1);
      const p: SqlParam[] = [...psComp.params];
      const d = dateCond('ps.dispatch_date', filter, p, psComp.nextIdx);
      const qMap = await buildQualityLookupMap();
      const res = await query<Record<string, unknown>>(
        `SELECT ps.document_number, ps.dispatch_date, cu.name AS customer_name, ps.product_id, pr.name AS product_name,
                ps.sample_qty_kg, COALESCE(ps.courier_ref,'') AS courier_ref, COALESCE(ps.lab_report_ref,'') AS lab_report_ref,
                COALESCE(ps.customer_feedback,'') AS customer_feedback, ps.status
         FROM product_samples ps JOIN customers cu ON cu.id = ps.customer_id LEFT JOIN products pr ON pr.id = ps.product_id
         WHERE ${psComp.sql} ${d.sql} ORDER BY ps.dispatch_date DESC`,
        p
      );
      return {
        columns: [
          { key: 'document_number', label: 'Sample No', type: 'text' },
          { key: 'dispatch_date', label: 'Dispatch Date', type: 'date' },
          { key: 'customer_name', label: 'Customer', type: 'text' },
          { key: 'product_name', label: 'Product', type: 'text' },
          { key: 'sample_qty_kg', label: 'Sample (KG)', type: 'number', summable: true },
          { key: 'courier_ref', label: 'Courier AWB', type: 'text' },
          { key: 'lab_report_ref', label: 'Lab Ref', type: 'text' },
          { key: 'customer_feedback', label: 'Feedback', type: 'text' },
          { key: 'status', label: 'Status', type: 'status' },
        ],
        rows: res.rows.map((r) => ({ ...r, product_name: qualityNameFallback(r, qMap) })),
      };
    }

    case 'R214': {
      const rawRes = await query<Record<string, unknown>>(
        `SELECT target_dimension, dimension_name, period_label, target_qty_mt, achieved_qty_mt,
                target_value_inr, achieved_value_inr
         FROM sales_targets WHERE ${plainComp.sql}`,
        plainComp.params
      );
      return {
        columns: [
          { key: 'target_dimension', label: 'Dimension', type: 'text' },
          { key: 'dimension_name', label: 'Unit / Executive', type: 'text' },
          { key: 'period_label', label: 'Period', type: 'text' },
          { key: 'target_qty_mt', label: 'Target (MT)', type: 'number', summable: true },
          { key: 'achieved_qty_mt', label: 'Actual (MT)', type: 'number', summable: true },
          { key: 'target_value_inr', label: 'Target (INR)', type: 'currency', summable: true },
          { key: 'achieved_value_inr', label: 'Actual (INR)', type: 'currency', summable: true },
          { key: 'gap_inr', label: 'Gap (INR)', type: 'currency', summable: true },
          { key: 'achievement_pct', label: 'Achievement %', type: 'percent' },
        ],
        rows: rawRes.rows.map((r) => ({
          ...r,
          gap_inr: roundDecimal(Number(r.achieved_value_inr || 0) - Number(r.target_value_inr || 0), 2),
          achievement_pct: safePercentage(Number(r.achieved_value_inr), Number(r.target_value_inr)),
        })),
      };
    }

    case 'R216':
    case 'R217':
    case 'R218': {
      const fc = await computeStatisticalForecasts(filter);
      if (code === 'R217') {
        return {
          columns: [
            { key: 'period', label: 'Forecast Month', type: 'text' },
            { key: 'projectedQtyMt', label: 'Projected Demand (MT)', type: 'number', summable: true },
            { key: 'projectedSalesInr', label: 'Implied Revenue (INR)', type: 'currency', summable: true },
          ],
          rows: fc.forecastRows as unknown as Array<Record<string, unknown>>,
        };
      }
      if (code === 'R218') {
        return {
          columns: [
            { key: 'period', label: 'Forecast Month', type: 'text' },
            { key: 'projectedCollectionInr', label: 'Projected Collection (INR)', type: 'currency', summable: true },
            { key: 'projectedSalesInr', label: 'Projected Billing (INR)', type: 'currency', summable: true },
          ],
          rows: fc.forecastRows as unknown as Array<Record<string, unknown>>,
        };
      }
      return {
        columns: [
          { key: 'period', label: 'Forecast Month', type: 'text' },
          { key: 'projectedSalesInr', label: 'Projected Sales (INR)', type: 'currency', summable: true },
          { key: 'salesLowInr', label: 'Lower 80% Band (INR)', type: 'currency', summable: true },
          { key: 'salesHighInr', label: 'Upper 80% Band (INR)', type: 'currency', summable: true },
          { key: 'projectedQtyMt', label: 'Projected Qty (MT)', type: 'number', summable: true },
        ],
        rows: fc.forecastRows as unknown as Array<Record<string, unknown>>,
      };
    }

    case 'R219': {
      const qComp = inAny(filter.companyIds, 'q.company_id', 1);
      const ccComp = inAny(filter.companyIds, 'cc.company_id', 1);
      const gComp = inAny(filter.companyIds, 'g.company_id', 1);
      const [overdueContractsRes, overdueInvoicesRes, openClaimsRes, openComplaintsRes, pdlscHoldRes] = await Promise.all([
        query<Record<string, unknown>>(
          `SELECT 'Overdue Contract' AS exception_type, c.document_number, cu.name AS party_name,
                  c.pending_qty_mt::text || ' MT open past ' || c.valid_to AS metric_detail, 'Critical' AS severity
           FROM sales_contracts c JOIN customers cu ON cu.id = c.customer_id
           WHERE c.pending_qty_mt > 0 AND c.valid_to < TO_CHAR(CURRENT_DATE, 'YYYY-MM-DD') AND COALESCE(c.is_deleted,0)=0 AND ${conComp.sql}`,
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
        query<Record<string, unknown>>(
          `SELECT 'Customer Complaint' AS exception_type, cc.document_number, cu.name AS party_name,
                  cc.category || ' (' || cc.severity || ')' AS metric_detail, cc.severity
           FROM customer_complaints cc JOIN customers cu ON cu.id = cc.customer_id
           WHERE cc.status NOT IN ('Closed','Resolved') AND ${ccComp.sql}`,
          ccComp.params
        ),
        query<Record<string, unknown>>(
          `SELECT 'PCSO PDLSC Hold/Pending' AS exception_type, g.document_number, g.agency_name AS party_name,
                  'PDLSC: ' || COALESCE(g.pdlsc_status,'Pending') || ' · ' || g.pending_qty_mt::text || ' MT' AS metric_detail,
                  CASE WHEN g.pdlsc_status='Hold' THEN 'Critical' ELSE 'High' END AS severity
           FROM government_orders g
           WHERE COALESCE(g.is_deleted,0)=0 AND g.pdlsc_status IN ('Pending','Hold') AND g.pending_qty_mt > 0 AND ${gComp.sql}`,
          gComp.params
        ),
      ]);
      return {
        columns: [
          { key: 'exception_type', label: 'Exception Category', type: 'text' },
          { key: 'document_number', label: 'Document No', type: 'text' },
          { key: 'party_name', label: 'Customer / Agency', type: 'text' },
          { key: 'metric_detail', label: 'Exposure / Detail', type: 'text' },
          { key: 'severity', label: 'Severity', type: 'status' },
        ],
        rows: [...overdueContractsRes.rows, ...overdueInvoicesRes.rows, ...openClaimsRes.rows, ...openComplaintsRes.rows, ...pdlscHoldRes.rows],
      };
    }

    case 'R273': {
      const bRes = await query<Record<string, unknown>>(
        `SELECT b.document_number, b.period_type, b.period_label, b.product_category,
                b.budget_qty_mt, b.budget_value_inr, b.status,
                ROUND(COALESCE((SELECT SUM(i.billed_qty_mt) FROM sales_invoices i LEFT JOIN products pr ON pr.id=i.product_id
                                WHERE pr.category=b.product_category AND i.status!='Cancelled' AND COALESCE(i.is_deleted,0)=0 AND i.company_id=b.company_id), 0)::numeric,2)::double precision AS actual_qty_mt,
                ROUND(COALESCE((SELECT SUM(i.total_invoice_inr) FROM sales_invoices i LEFT JOIN products pr ON pr.id=i.product_id
                                WHERE pr.category=b.product_category AND i.status!='Cancelled' AND COALESCE(i.is_deleted,0)=0 AND i.company_id=b.company_id), 0)::numeric,2)::double precision AS actual_value_inr
         FROM sales_budgets b WHERE ${inAny(filter.companyIds, 'b.company_id', 1).sql} ORDER BY b.period_label DESC`,
        filter.companyIds.length ? [filter.companyIds] : []
      );
      return {
        columns: [
          { key: 'document_number', label: 'Budget No', type: 'text' },
          { key: 'period_label', label: 'Period', type: 'text' },
          { key: 'product_category', label: 'Category', type: 'text' },
          { key: 'budget_qty_mt', label: 'Budget (MT)', type: 'number', summable: true },
          { key: 'actual_qty_mt', label: 'Actual (MT)', type: 'number', summable: true },
          { key: 'budget_value_inr', label: 'Budget (INR)', type: 'currency', summable: true },
          { key: 'actual_value_inr', label: 'Actual (INR)', type: 'currency', summable: true },
          { key: 'variance_inr', label: 'Variance (INR)', type: 'currency', summable: true },
          { key: 'achievement_pct', label: 'Achv %', type: 'percent' },
        ],
        rows: bRes.rows.map((r) => ({
          ...r,
          variance_inr: roundDecimal(Number(r.actual_value_inr || 0) - Number(r.budget_value_inr || 0), 2),
          achievement_pct: safePercentage(Number(r.actual_value_inr), Number(r.budget_value_inr)),
        })),
      };
    }

    case 'R274': {
      const aComp = inAny(filter.companyIds, 'company_id', 1);
      const [al, ct, pf] = await Promise.all([
        query<Record<string, unknown>>(
          `SELECT 'Sales Allocation' AS module_name, allocation_no AS doc_no, allocation_date AS doc_date, buyer_name AS party_name, COALESCE(weight_mt,0)::double precision AS qty_mt, 'Pending HO' AS status
           FROM sales_allocations WHERE COALESCE(is_deleted,0)=0 AND COALESCE(authorised_by_ho,0)=0 AND ${aComp.sql}`,
          aComp.params
        ),
        query<Record<string, unknown>>(
          `SELECT 'Sales Contract' AS module_name, c.document_number AS doc_no, c.contract_date AS doc_date, cu.name AS party_name, COALESCE(c.net_contract_qty_mt,0)::double precision AS qty_mt, 'Pending HO' AS status
           FROM sales_contracts c JOIN customers cu ON cu.id=c.customer_id WHERE COALESCE(c.is_deleted,0)=0 AND COALESCE(c.authorised_by_ho,0)=0 AND ${conComp.sql}`,
          conComp.params
        ),
        query<Record<string, unknown>>(
          `SELECT 'Proforma Invoice' AS module_name, prof_inv_no AS doc_no, prof_inv_date AS doc_date, party_name, COALESCE(net_weight_mt,0)::double precision AS qty_mt, 'Pending HO' AS status
           FROM proforma_invoices WHERE COALESCE(is_deleted,0)=0 AND COALESCE(authorised_by_ho,0)=0 AND ${aComp.sql}`,
          aComp.params
        ),
      ]);
      return {
        columns: [
          { key: 'module_name', label: 'Module', type: 'text' },
          { key: 'doc_no', label: 'Document No', type: 'text' },
          { key: 'doc_date', label: 'Date', type: 'date' },
          { key: 'party_name', label: 'Party', type: 'text' },
          { key: 'qty_mt', label: 'Weight (MT)', type: 'number', summable: true },
          { key: 'status', label: 'HO Auth Status', type: 'status' },
        ],
        rows: [...al.rows, ...ct.rows, ...pf.rows],
      };
    }

    case 'R275': {
      const cuComp = inAny(filter.companyIds, 'company_id', 1);
      const [custRes, brkRes] = await Promise.all([
        query<Record<string, unknown>>(
          `SELECT 'Customer' AS master_type, code, name, COALESCE(gstin,'') AS gstin, COALESCE(pan,'') AS pan, COALESCE(phone,'') AS phone, COALESCE(kyc_status,'Pending') AS kyc_status
           FROM customers WHERE status='Active' AND ${cuComp.sql}`,
          cuComp.params
        ),
        query<Record<string, unknown>>(
          `SELECT 'Broker' AS master_type, code, name, COALESCE(gstin,'') AS gstin, '' AS pan, COALESCE(phone,'') AS phone, 'N/A' AS kyc_status
           FROM brokers WHERE status='Active' AND ${cuComp.sql}`,
          cuComp.params
        ),
      ]);
      const rows = [...custRes.rows, ...brkRes.rows]
        .map((r) => {
          const miss: string[] = [];
          if (!String(r.gstin).trim()) miss.push('GSTIN');
          if (r.master_type === 'Customer' && !String(r.pan).trim()) miss.push('PAN');
          if (!String(r.phone).trim()) miss.push('Phone');
          if (r.master_type === 'Customer' && String(r.kyc_status) !== 'Verified') miss.push(`KYC:${r.kyc_status}`);
          return miss.length ? { ...r, missing_fields: miss.join(', '), audit_status: 'Incomplete' } : null;
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);
      return {
        columns: [
          { key: 'master_type', label: 'Master', type: 'text' },
          { key: 'code', label: 'Code', type: 'text' },
          { key: 'name', label: 'Party / Firm Name', type: 'text' },
          { key: 'gstin', label: 'GSTIN', type: 'text' },
          { key: 'phone', label: 'Phone', type: 'text' },
          { key: 'kyc_status', label: 'KYC Status', type: 'status' },
          { key: 'missing_fields', label: 'Missing / Pending', type: 'text' },
          { key: 'audit_status', label: 'Audit', type: 'status' },
        ],
        rows,
      };
    }

    case 'R276': {
      const res = await query<Record<string, unknown>>(
        `SELECT created_at, username, action, module_code, COALESCE(document_number,'') AS document_number,
                COALESCE(result,'OK') AS result, COALESCE(ip_address,'') AS ip_address
         FROM audit_logs ORDER BY created_at DESC LIMIT 300`
      );
      return {
        columns: [
          { key: 'created_at', label: 'Timestamp', type: 'text' },
          { key: 'username', label: 'User', type: 'text' },
          { key: 'action', label: 'Action', type: 'text' },
          { key: 'module_code', label: 'Module', type: 'text' },
          { key: 'document_number', label: 'Document No', type: 'text' },
          { key: 'result', label: 'Result', type: 'status' },
          { key: 'ip_address', label: 'IP Address', type: 'text' },
        ],
        rows: res.rows,
      };
    }

    case 'R220': {
      const mComp = inAny(filter.companyIds, 'm.company_id', 1);
      const res = await query<Record<string, unknown>>(
        `SELECT co.name AS company_name, m.name AS mill_name,
                ROUND(COALESCE((SELECT SUM(c.net_contract_qty_mt) FROM sales_contracts c WHERE c.mill_id = m.id AND c.status != 'Cancelled' AND COALESCE(c.is_deleted,0)=0), 0)::numeric, 2)::double precision AS contract_qty_mt,
                ROUND(COALESCE((SELECT SUM(i.billed_qty_mt) FROM sales_invoices i WHERE i.mill_id = m.id AND i.status != 'Cancelled' AND COALESCE(i.is_deleted, 0) = 0), 0)::numeric, 2)::double precision AS invoiced_qty_mt,
                ROUND(COALESCE((SELECT SUM(i.total_invoice_inr) FROM sales_invoices i WHERE i.mill_id = m.id AND i.status != 'Cancelled' AND COALESCE(i.is_deleted, 0) = 0), 0)::numeric, 2)::double precision AS sales_value_inr,
                ROUND(COALESCE((SELECT SUM(i.paid_amount_inr) FROM sales_invoices i WHERE i.mill_id = m.id AND i.status != 'Cancelled' AND COALESCE(i.is_deleted, 0) = 0), 0)::numeric, 2)::double precision AS collected_inr,
                ROUND(COALESCE((SELECT SUM(i.outstanding_inr) FROM sales_invoices i WHERE i.mill_id = m.id AND i.status != 'Cancelled' AND COALESCE(i.is_deleted, 0) = 0), 0)::numeric, 2)::double precision AS outstanding_inr,
                ROUND(COALESCE((SELECT SUM(d.actual_freight_inr) FROM dispatches d WHERE d.mill_id = m.id AND d.status != 'Cancelled'), 0)::numeric, 2)::double precision AS freight_inr
         FROM mills m JOIN companies co ON co.id = m.company_id
         WHERE ${mComp.sql}`,
        mComp.params
      );
      return {
        columns: [
          { key: 'company_name', label: 'Company', type: 'text' },
          { key: 'mill_name', label: 'Mill', type: 'text' },
          { key: 'contract_qty_mt', label: 'Contracted (MT)', type: 'number', summable: true },
          { key: 'invoiced_qty_mt', label: 'Invoiced (MT)', type: 'number', summable: true },
          { key: 'sales_value_inr', label: 'Sales Value (INR)', type: 'currency', summable: true },
          { key: 'collected_inr', label: 'Collected (INR)', type: 'currency', summable: true },
          { key: 'outstanding_inr', label: 'Outstanding (INR)', type: 'currency', summable: true },
          { key: 'freight_inr', label: 'Actual Freight (INR)', type: 'currency', summable: true },
        ],
        rows: res.rows,
      };
    }

    default:
      return null;
  }
}
