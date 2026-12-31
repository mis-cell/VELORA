import { query, type SqlParam } from '../db/connection.ts';
import { roundDecimal, safePercentage } from '../../shared/formatters.ts';
import type { ScopeFilter } from './analytics.ts';
import { buildQualityLookupMap } from './qualityMaster.ts';
import { dateCond, inAny, qualityNameFallback, SAFE_DATE_REGEX, type ReportOutput } from './reportHelpers.ts';

export async function runReportGroupB(code: string, filter: ScopeFilter): Promise<ReportOutput | null> {
  const cComp = inAny(filter.companyIds, 'i.company_id', 1);
  const conComp = inAny(filter.companyIds, 'c.company_id', 1);
  const plainComp = inAny(filter.companyIds, 'company_id', 1);

  switch (code) {
    case 'R188':
    case 'R189': {
      const qMap = await buildQualityLookupMap();
      const p: SqlParam[] = [...cComp.params];
      const d = dateCond('i.invoice_date', filter, p, cComp.nextIdx);
      const sql =
        code === 'R189'
          ? `SELECT g.name, g.category, g.moisture_max_pct,
                    ROUND(COALESCE(SUM(i.billed_qty_mt), 0)::numeric, 2)::double precision AS qty_mt,
                    ROUND(COALESCE(SUM(i.total_invoice_inr), 0)::numeric, 2)::double precision AS sales_inr,
                    ROUND((SUM(i.taxable_value_inr) / NULLIF(SUM(i.billed_qty_mt), 0))::numeric, 2)::double precision AS avg_rate_inr
             FROM product_grades g JOIN products pr ON pr.grade_id = g.id JOIN sales_invoices i ON i.product_id = pr.id
             WHERE i.status != 'Cancelled' AND COALESCE(i.is_deleted, 0) = 0 AND ${cComp.sql} ${d.sql}
             GROUP BY g.id, g.name, g.category, g.moisture_max_pct ORDER BY sales_inr DESC`
          : `SELECT COALESCE(NULLIF(i.product_id, ''), pr.id) AS product_id,
                    MAX(COALESCE(NULLIF(i.quality_name, ''), pr.name, '')) AS name,
                    COALESCE(pr.category, 'Jute') AS category,
                    MAX(COALESCE(i.hsn_code, pr.hsn_code, '')) AS hsn_code,
                    ROUND(COALESCE(SUM(i.billed_qty_mt), 0)::numeric, 2)::double precision AS qty_mt,
                    ROUND(COALESCE(SUM(i.total_invoice_inr), 0)::numeric, 2)::double precision AS sales_inr,
                    ROUND((SUM(i.taxable_value_inr) / NULLIF(SUM(i.billed_qty_mt), 0))::numeric, 2)::double precision AS avg_rate_inr
             FROM sales_invoices i LEFT JOIN products pr ON pr.id = i.product_id
             WHERE i.status != 'Cancelled' AND COALESCE(i.is_deleted, 0) = 0 AND ${cComp.sql} ${d.sql}
             GROUP BY COALESCE(NULLIF(i.product_id, ''), pr.id), pr.category ORDER BY sales_inr DESC`;
      const rawRes = await query<Record<string, unknown>>(sql, p);
      const totalSales = rawRes.rows.reduce((s, r) => s + Number(r.sales_inr || 0), 0);
      return {
        columns:
          code === 'R189'
            ? [
                { key: 'name', label: 'Grade', type: 'text' },
                { key: 'category', label: 'Category', type: 'text' },
                { key: 'moisture_max_pct', label: 'Max Moist %', type: 'percent' },
                { key: 'qty_mt', label: 'Billed Qty (MT)', type: 'number', summable: true },
                { key: 'avg_rate_inr', label: 'Avg Rate (INR/MT)', type: 'currency' },
                { key: 'sales_inr', label: 'Sales Value (INR)', type: 'currency', summable: true },
                { key: 'share_pct', label: 'Share %', type: 'percent' },
              ]
            : [
                { key: 'name', label: 'Quality / Product', type: 'text' },
                { key: 'category', label: 'Category', type: 'text' },
                { key: 'hsn_code', label: 'HSN', type: 'text' },
                { key: 'qty_mt', label: 'Billed Qty (MT)', type: 'number', summable: true },
                { key: 'avg_rate_inr', label: 'Avg Rate (INR/MT)', type: 'currency' },
                { key: 'sales_inr', label: 'Sales Value (INR)', type: 'currency', summable: true },
                { key: 'share_pct', label: 'Share %', type: 'percent' },
              ],
        rows: rawRes.rows.map((r) => {
          const q = qMap.get(String(r.product_id || ''));
          return {
            ...r,
            name: r.name || q?.name || String(r.product_id || ''),
            category: r.category || q?.category || 'Jute',
            share_pct: safePercentage(Number(r.sales_inr), totalSales),
          };
        }),
      };
    }

    case 'R190': {
      const mComp = inAny(filter.companyIds, 'm.company_id', 1);
      const rawRes = await query<Record<string, unknown>>(
        `SELECT m.code, m.name,
                ROUND(COALESCE((SELECT SUM(c.net_contract_qty_mt) FROM sales_contracts c WHERE c.mill_id = m.id AND c.status!='Cancelled' AND COALESCE(c.is_deleted,0)=0), 0)::numeric, 2)::double precision AS contract_qty_mt,
                ROUND(COALESCE(SUM(i.billed_qty_mt), 0)::numeric, 2)::double precision AS qty_mt,
                ROUND(COALESCE(SUM(i.total_invoice_inr), 0)::numeric, 2)::double precision AS sales_inr,
                ROUND(COALESCE(SUM(i.paid_amount_inr), 0)::numeric, 2)::double precision AS collected_inr,
                ROUND(COALESCE(SUM(i.outstanding_inr), 0)::numeric, 2)::double precision AS outstanding_inr
         FROM mills m LEFT JOIN sales_invoices i ON i.mill_id = m.id AND i.status != 'Cancelled' AND COALESCE(i.is_deleted, 0) = 0
         WHERE ${mComp.sql} GROUP BY m.id, m.code, m.name ORDER BY sales_inr DESC`,
        mComp.params
      );
      const totalSales = rawRes.rows.reduce((s, r) => s + Number(r.sales_inr || 0), 0);
      return {
        columns: [
          { key: 'code', label: 'Mill Code', type: 'text' },
          { key: 'name', label: 'Mill Name', type: 'text' },
          { key: 'contract_qty_mt', label: 'Contracted (MT)', type: 'number', summable: true },
          { key: 'qty_mt', label: 'Invoiced (MT)', type: 'number', summable: true },
          { key: 'sales_inr', label: 'Sales Value (INR)', type: 'currency', summable: true },
          { key: 'collected_inr', label: 'Collected (INR)', type: 'currency', summable: true },
          { key: 'outstanding_inr', label: 'Outstanding (INR)', type: 'currency', summable: true },
          { key: 'share_pct', label: 'Group Share %', type: 'percent' },
        ],
        rows: rawRes.rows.map((r) => ({ ...r, share_pct: safePercentage(Number(r.sales_inr), totalSales) })),
      };
    }

    case 'R191': {
      const mrComp = inAny(filter.companyIds, 'mr.company_id', 1);
      const p: SqlParam[] = [...mrComp.params];
      const d = dateCond('mr.rate_date', filter, p, mrComp.nextIdx);
      const qMap = await buildQualityLookupMap();
      const res = await query<Record<string, unknown>>(
        `SELECT mr.rate_date, mr.product_id, pr.name AS product_name, mr.market_name,
                mr.previous_rate_inr, mr.rate_per_mt_inr, mr.change_pct, mr.source
         FROM market_rates mr LEFT JOIN products pr ON pr.id = mr.product_id
         WHERE ${mrComp.sql} ${d.sql} ORDER BY mr.rate_date DESC`,
        p
      );
      return {
        columns: [
          { key: 'rate_date', label: 'Rate Date', type: 'date' },
          { key: 'product_name', label: 'Product', type: 'text' },
          { key: 'market_name', label: 'Market Hub', type: 'text' },
          { key: 'previous_rate_inr', label: 'Prev Rate (INR/MT)', type: 'currency' },
          { key: 'rate_per_mt_inr', label: 'Current Rate (INR/MT)', type: 'currency' },
          { key: 'change_pct', label: 'Change %', type: 'percent' },
          { key: 'source', label: 'Source', type: 'text' },
        ],
        rows: res.rows.map((r) => ({ ...r, product_name: qualityNameFallback(r, qMap) })),
      };
    }

    case 'R192': {
      const qMap = await buildQualityLookupMap();
      const rawRes = await query<Record<string, unknown>>(
        `SELECT c.document_number, cu.name AS customer_name, c.product_id, c.buyer_quality, pr.name AS product_name,
                c.net_contract_qty_mt, c.benchmark_rate_inr, c.rate_per_mt
         FROM sales_contracts c JOIN customers cu ON cu.id = c.customer_id LEFT JOIN products pr ON pr.id = c.product_id
         WHERE COALESCE(c.is_deleted,0)=0 AND ${conComp.sql}`,
        conComp.params
      );
      return {
        columns: [
          { key: 'document_number', label: 'Contract No', type: 'text' },
          { key: 'customer_name', label: 'Customer', type: 'text' },
          { key: 'product_name', label: 'Quality', type: 'text' },
          { key: 'net_contract_qty_mt', label: 'Qty (MT)', type: 'number', summable: true },
          { key: 'benchmark_rate_inr', label: 'Benchmark (INR/MT)', type: 'currency' },
          { key: 'rate_per_mt', label: 'Contract Rate (INR/MT)', type: 'currency' },
          { key: 'variance_inr', label: 'Diff (INR/MT)', type: 'currency' },
          { key: 'variance_pct', label: 'Variance %', type: 'percent' },
        ],
        rows: rawRes.rows.map((r) => ({
          ...r,
          product_name: qualityNameFallback(r, qMap),
          variance_inr: roundDecimal(Number(r.rate_per_mt || 0) - Number(r.benchmark_rate_inr || 0), 2),
          variance_pct: safePercentage(Number(r.rate_per_mt) - Number(r.benchmark_rate_inr), Number(r.benchmark_rate_inr)),
        })),
      };
    }

    case 'R240': {
      const miComp = inAny(filter.companyIds, 'company_id', 1);
      const p: SqlParam[] = [...miComp.params];
      const d = dateCond('record_date', filter, p, miComp.nextIdx);
      const res = await query<Record<string, unknown>>(
        `SELECT record_date, product_category, grade_name, competitor_name, market_hub,
                competitor_rate_inr, velora_rate_inr,
                (COALESCE(velora_rate_inr,0) - COALESCE(competitor_rate_inr,0))::double precision AS diff_inr,
                trend
         FROM market_intelligence WHERE ${miComp.sql} ${d.sql} ORDER BY record_date DESC`,
        p
      );
      return {
        columns: [
          { key: 'record_date', label: 'Date', type: 'date' },
          { key: 'product_category', label: 'Category', type: 'text' },
          { key: 'grade_name', label: 'Grade', type: 'text' },
          { key: 'competitor_name', label: 'Competitor / Index', type: 'text' },
          { key: 'market_hub', label: 'Market Hub', type: 'text' },
          { key: 'competitor_rate_inr', label: 'Competitor (INR/MT)', type: 'currency' },
          { key: 'velora_rate_inr', label: 'Our Rate (INR/MT)', type: 'currency' },
          { key: 'diff_inr', label: 'Gap (INR/MT)', type: 'currency' },
          { key: 'trend', label: 'Trend', type: 'status' },
        ],
        rows: res.rows,
      };
    }

    case 'R241': {
      const res = await query<Record<string, unknown>>(
        `SELECT code, name, rule_type, min_qty_mt, discount_pct, valid_from, valid_to, status
         FROM discount_rules WHERE ${plainComp.sql} ORDER BY valid_to DESC`,
        plainComp.params
      );
      return {
        columns: [
          { key: 'code', label: 'Rule Code', type: 'text' },
          { key: 'name', label: 'Scheme Name', type: 'text' },
          { key: 'rule_type', label: 'Type', type: 'text' },
          { key: 'min_qty_mt', label: 'Min Qty (MT)', type: 'number' },
          { key: 'discount_pct', label: 'Discount %', type: 'percent' },
          { key: 'valid_from', label: 'Valid From', type: 'date' },
          { key: 'valid_to', label: 'Valid To', type: 'date' },
          { key: 'status', label: 'Status', type: 'status' },
        ],
        rows: res.rows,
      };
    }

    case 'R242': {
      const prComp = inAny(filter.companyIds, 'pr.company_id', 1);
      const res = await query<Record<string, unknown>>(
        `SELECT pr.code, pr.name, pr.category, COALESCE(g.name,'—') AS grade_name,
                COALESCE(sp.gsm,0) AS gsm, COALESCE(sp.width_inch,0) AS width_inch, COALESCE(sp.length_inch,0) AS length_inch,
                COALESCE(sp.standard_weight_g,0) AS std_wt_g, COALESCE(sp.weight_tolerance_pct,0) AS tol_pct,
                pr.hsn_code, pr.gst_rate_pct, pr.standard_rate_inr, pr.status
         FROM products pr
         LEFT JOIN product_grades g ON g.id = pr.grade_id
         LEFT JOIN product_specifications sp ON sp.id = pr.spec_id
         WHERE ${prComp.sql} ORDER BY pr.category, pr.name`,
        prComp.params
      );
      return {
        columns: [
          { key: 'code', label: 'SKU', type: 'text' },
          { key: 'name', label: 'Product Name', type: 'text' },
          { key: 'category', label: 'Category', type: 'text' },
          { key: 'grade_name', label: 'Grade', type: 'text' },
          { key: 'gsm', label: 'GSM', type: 'number' },
          { key: 'width_inch', label: 'Width (in)', type: 'number' },
          { key: 'length_inch', label: 'Length (in)', type: 'number' },
          { key: 'std_wt_g', label: 'Std Wt (g)', type: 'number' },
          { key: 'tol_pct', label: 'Tol %', type: 'percent' },
          { key: 'hsn_code', label: 'HSN', type: 'text' },
          { key: 'gst_rate_pct', label: 'GST %', type: 'percent' },
          { key: 'standard_rate_inr', label: 'Std Rate (INR/MT)', type: 'currency' },
        ],
        rows: res.rows,
      };
    }

    case 'R243': {
      const p: SqlParam[] = [...cComp.params];
      const d = dateCond('i.invoice_date', filter, p, cComp.nextIdx);
      const qMap = await buildQualityLookupMap();
      const res = await query<Record<string, unknown>>(
        `SELECT i.document_number, i.invoice_date, cu.name AS customer_name,
                i.product_id, i.quality_name, pr.name AS product_name,
                i.billed_qty_mt, COALESCE(pr.standard_rate_inr, 0)::double precision AS std_rate_inr,
                ROUND((i.taxable_value_inr / NULLIF(i.billed_qty_mt, 0))::numeric, 2)::double precision AS actual_rate_inr
         FROM sales_invoices i JOIN customers cu ON cu.id = i.customer_id LEFT JOIN products pr ON pr.id = i.product_id
         WHERE i.status!='Cancelled' AND COALESCE(i.is_deleted,0)=0 AND ${cComp.sql} ${d.sql}
         ORDER BY i.invoice_date DESC`,
        p
      );
      return {
        columns: [
          { key: 'document_number', label: 'Invoice No', type: 'text' },
          { key: 'invoice_date', label: 'Date', type: 'date' },
          { key: 'customer_name', label: 'Customer', type: 'text' },
          { key: 'product_name', label: 'Product', type: 'text' },
          { key: 'billed_qty_mt', label: 'Qty (MT)', type: 'number', summable: true },
          { key: 'std_rate_inr', label: 'Std Rate (INR/MT)', type: 'currency' },
          { key: 'actual_rate_inr', label: 'Actual (INR/MT)', type: 'currency' },
          { key: 'variance_value_inr', label: 'Value Variance (INR)', type: 'currency', summable: true },
          { key: 'variance_pct', label: 'Var %', type: 'percent' },
        ],
        rows: res.rows.map((r) => {
          const std = Number(r.std_rate_inr || 0);
          const act = Number(r.actual_rate_inr || 0);
          const qty = Number(r.billed_qty_mt || 0);
          return {
            ...r,
            product_name: qualityNameFallback(r, qMap),
            variance_value_inr: std > 0 ? roundDecimal((act - std) * qty, 2) : 0,
            variance_pct: std > 0 ? safePercentage(act - std, std) : null,
          };
        }),
      };
    }

    case 'R193': {
      const ppComp = inAny(filter.companyIds, 'pp.company_id', 1);
      const qMap = await buildQualityLookupMap();
      const rawRes = await query<Record<string, unknown>>(
        `SELECT pp.document_number, m.name AS mill_name, pp.product_id, pr.name AS product_name, pp.plan_type,
                pp.plan_period, pp.target_qty_mt, pp.actual_qty_mt, pp.atp_qty_mt, pp.status
         FROM production_plans pp JOIN mills m ON m.id = pp.mill_id LEFT JOIN products pr ON pr.id = pp.product_id
         WHERE ${ppComp.sql} ORDER BY pp.start_date DESC`,
        ppComp.params
      );
      return {
        columns: [
          { key: 'document_number', label: 'Plan No', type: 'text' },
          { key: 'plan_period', label: 'Period', type: 'text' },
          { key: 'mill_name', label: 'Mill', type: 'text' },
          { key: 'product_name', label: 'Product', type: 'text' },
          { key: 'plan_type', label: 'Mode', type: 'text' },
          { key: 'target_qty_mt', label: 'Target (MT)', type: 'number', summable: true },
          { key: 'actual_qty_mt', label: 'Actual (MT)', type: 'number', summable: true },
          { key: 'atp_qty_mt', label: 'ATP Stock (MT)', type: 'number', summable: true },
          { key: 'achievement_pct', label: 'Achievement %', type: 'percent' },
          { key: 'status', label: 'Status', type: 'status' },
        ],
        rows: rawRes.rows.map((r) => ({
          ...r,
          product_name: qualityNameFallback(r, qMap),
          achievement_pct: safePercentage(Number(r.actual_qty_mt), Number(r.target_qty_mt)),
        })),
      };
    }

    case 'R194': {
      const bComp = inAny(filter.companyIds, 'ib.company_id', 1);
      const qMap = await buildQualityLookupMap();
      const res = await query<Record<string, unknown>>(
        `SELECT ib.batch_number, ib.lot_number, ib.manufactured_date, m.name AS mill_name,
                ib.product_id, pr.name AS product_name,
                ib.total_qty_mt, ib.reserved_qty_mt, ib.available_qty_mt, ib.bales_count, ib.quality_status
         FROM inventory_batches ib JOIN mills m ON m.id = ib.mill_id LEFT JOIN products pr ON pr.id = ib.product_id
         WHERE ${bComp.sql} ORDER BY ib.manufactured_date DESC`,
        bComp.params
      );
      return {
        columns: [
          { key: 'batch_number', label: 'Batch No', type: 'text' },
          { key: 'lot_number', label: 'Lot No', type: 'text' },
          { key: 'manufactured_date', label: 'Mfg Date', type: 'date' },
          { key: 'mill_name', label: 'Mill', type: 'text' },
          { key: 'product_name', label: 'Product', type: 'text' },
          { key: 'total_qty_mt', label: 'Total (MT)', type: 'number', summable: true },
          { key: 'reserved_qty_mt', label: 'Reserved (MT)', type: 'number', summable: true },
          { key: 'available_qty_mt', label: 'Available (MT)', type: 'number', summable: true },
          { key: 'bales_count', label: 'Bales', type: 'number', summable: true },
          { key: 'quality_status', label: 'QA Status', type: 'status' },
        ],
        rows: res.rows.map((r) => ({ ...r, product_name: qualityNameFallback(r, qMap) })),
      };
    }

    case 'R244': {
      const p: SqlParam[] = [...plainComp.params];
      const d = dateCond('stock_date', filter, p, plainComp.nextIdx);
      const res = await query<Record<string, unknown>>(
        `SELECT stock_date, quality_group, quality_name, packing_name, unit_qty, unit_uom,
                gross_weight_mt, pack_sheet_weight_mt, quantity_myp, qty_myp_uom
         FROM pack_stock_entries WHERE ${plainComp.sql} ${d.sql} ORDER BY stock_date DESC`,
        p
      );
      return {
        columns: [
          { key: 'stock_date', label: 'Stock Date', type: 'date' },
          { key: 'quality_group', label: 'Quality Group', type: 'text' },
          { key: 'quality_name', label: 'Quality', type: 'text' },
          { key: 'packing_name', label: 'Packing', type: 'text' },
          { key: 'unit_qty', label: 'Units', type: 'number', summable: true },
          { key: 'unit_uom', label: 'UOM', type: 'text' },
          { key: 'gross_weight_mt', label: 'Gross Wt (MT)', type: 'number', summable: true },
          { key: 'pack_sheet_weight_mt', label: 'P/Sht Wt (MT)', type: 'number', summable: true },
          { key: 'quantity_myp', label: 'Qty (MYP)', type: 'number', summable: true },
          { key: 'qty_myp_uom', label: 'MYP UOM', type: 'text' },
        ],
        rows: res.rows,
      };
    }

    case 'R245': {
      const blComp = inAny(filter.companyIds, 'bl.company_id', 1);
      const p: SqlParam[] = [...blComp.params];
      const d = dateCond('bl.press_date', filter, p, blComp.nextIdx);
      const qMap = await buildQualityLookupMap();
      const res = await query<Record<string, unknown>>(
        `SELECT bl.document_number, bl.barcode_qr, bl.lot_number, bl.press_date, bl.press_shift,
                bl.product_id, pr.name AS product_name, bl.bags_per_bale,
                bl.gross_weight_kg, bl.tare_weight_kg, bl.net_weight_kg, bl.avg_bag_weight_g,
                COALESCE(g.name,'—') AS godown_name, bl.bin_location, bl.inspection_status, bl.stock_status
         FROM bales bl LEFT JOIN products pr ON pr.id = bl.product_id LEFT JOIN godowns g ON g.id = bl.godown_id
         WHERE ${blComp.sql} ${d.sql} ORDER BY bl.press_date DESC, bl.document_number DESC`,
        p
      );
      return {
        columns: [
          { key: 'document_number', label: 'Bale No', type: 'text' },
          { key: 'lot_number', label: 'Lot No', type: 'text' },
          { key: 'press_date', label: 'Press Date', type: 'date' },
          { key: 'press_shift', label: 'Shift', type: 'text' },
          { key: 'product_name', label: 'Product', type: 'text' },
          { key: 'bags_per_bale', label: 'Bags', type: 'number', summable: true },
          { key: 'gross_weight_kg', label: 'Gross (KG)', type: 'number', summable: true },
          { key: 'net_weight_kg', label: 'Net (KG)', type: 'number', summable: true },
          { key: 'avg_bag_weight_g', label: 'Avg Bag (g)', type: 'number' },
          { key: 'godown_name', label: 'Godown', type: 'text' },
          { key: 'bin_location', label: 'Bin', type: 'text' },
          { key: 'inspection_status', label: 'Inspection', type: 'status' },
          { key: 'stock_status', label: 'Stock Status', type: 'status' },
        ],
        rows: res.rows.map((r) => ({ ...r, product_name: qualityNameFallback(r, qMap) })),
      };
    }

    case 'R246': {
      const gComp = inAny(filter.companyIds, 'g.company_id', 1);
      const res = await query<Record<string, unknown>>(
        `SELECT g.code, g.name, g.godown_type, g.bin_zones, COALESCE(g.supervisor_name,'') AS supervisor_name,
                g.capacity_bales, g.capacity_mt,
                COUNT(bl.id)::int AS stored_bales,
                ROUND((COALESCE(SUM(bl.net_weight_kg),0) / 1000.0)::numeric, 2)::double precision AS stored_mt,
                g.status
         FROM godowns g
         LEFT JOIN bales bl ON bl.godown_id = g.id AND bl.stock_status NOT IN ('Dispatched','Delivered','Rejected')
         WHERE ${gComp.sql}
         GROUP BY g.id, g.code, g.name, g.godown_type, g.bin_zones, g.supervisor_name, g.capacity_bales, g.capacity_mt, g.status
         ORDER BY g.code`,
        gComp.params
      );
      return {
        columns: [
          { key: 'code', label: 'Code', type: 'text' },
          { key: 'name', label: 'Godown Name', type: 'text' },
          { key: 'godown_type', label: 'Category', type: 'text' },
          { key: 'capacity_bales', label: 'Cap (Bales)', type: 'number', summable: true },
          { key: 'stored_bales', label: 'Stored Bales', type: 'number', summable: true },
          { key: 'capacity_mt', label: 'Cap (MT)', type: 'number', summable: true },
          { key: 'stored_mt', label: 'Stored (MT)', type: 'number', summable: true },
          { key: 'util_pct', label: 'Utilisation %', type: 'percent' },
          { key: 'supervisor_name', label: 'Supervisor', type: 'text' },
          { key: 'status', label: 'Status', type: 'status' },
        ],
        rows: res.rows.map((r) => ({ ...r, util_pct: safePercentage(Number(r.stored_mt), Number(r.capacity_mt)) })),
      };
    }

    case 'R247': {
      const srComp = inAny(filter.companyIds, 'sr.company_id', 1);
      const res = await query<Record<string, unknown>>(
        `SELECT sr.document_number, sr.reserved_date, ib.batch_number, cu.name AS customer_name,
                COALESCE(c.document_number,'—') AS contract_no, sr.reserved_qty_mt, sr.reserved_bales, sr.status
         FROM stock_reservations sr
         JOIN inventory_batches ib ON ib.id = sr.batch_id
         JOIN customers cu ON cu.id = sr.customer_id
         LEFT JOIN sales_contracts c ON c.id = sr.contract_id
         WHERE ${srComp.sql} ORDER BY sr.reserved_date DESC`,
        srComp.params
      );
      return {
        columns: [
          { key: 'document_number', label: 'Reservation No', type: 'text' },
          { key: 'reserved_date', label: 'Date', type: 'date' },
          { key: 'batch_number', label: 'Batch No', type: 'text' },
          { key: 'customer_name', label: 'Customer', type: 'text' },
          { key: 'contract_no', label: 'Contract No', type: 'text' },
          { key: 'reserved_qty_mt', label: 'Reserved (MT)', type: 'number', summable: true },
          { key: 'reserved_bales', label: 'Bales', type: 'number', summable: true },
          { key: 'status', label: 'Status', type: 'status' },
        ],
        rows: res.rows,
      };
    }

    case 'R248': {
      const pcComp = inAny(filter.companyIds, 'pc.company_id', 1);
      const res = await query<Record<string, unknown>>(
        `SELECT pc.period_label, m.name AS mill_name, pc.machine_group, pc.machine_count,
                pc.available_capacity_mt, pc.used_capacity_mt, pc.efficiency_pct, pc.status
         FROM production_capacity pc JOIN mills m ON m.id = pc.mill_id
         WHERE ${pcComp.sql} ORDER BY pc.period_label DESC, pc.machine_group`,
        pcComp.params
      );
      return {
        columns: [
          { key: 'period_label', label: 'Period', type: 'text' },
          { key: 'mill_name', label: 'Mill', type: 'text' },
          { key: 'machine_group', label: 'Machine / Loom Group', type: 'text' },
          { key: 'machine_count', label: 'Units / Looms', type: 'number', summable: true },
          { key: 'available_capacity_mt', label: 'Available (MT)', type: 'number', summable: true },
          { key: 'used_capacity_mt', label: 'Used (MT)', type: 'number', summable: true },
          { key: 'util_pct', label: 'Utilisation %', type: 'percent' },
          { key: 'efficiency_pct', label: 'Efficiency %', type: 'percent' },
          { key: 'status', label: 'Status', type: 'status' },
        ],
        rows: res.rows.map((r) => ({ ...r, util_pct: safePercentage(Number(r.used_capacity_mt), Number(r.available_capacity_mt)) })),
      };
    }

    case 'R249': {
      const mrComp = inAny(filter.companyIds, 'mr.company_id', 1);
      const res = await query<Record<string, unknown>>(
        `SELECT mr.material_name, mr.material_grade, mr.required_qty_mt, mr.available_stock_mt,
                mr.procurement_qty_mt, mr.estimated_cost_inr, COALESCE(mr.procurement_ref,'') AS procurement_ref,
                mr.required_by_date, mr.status
         FROM material_requirements mr WHERE ${mrComp.sql} ORDER BY mr.required_by_date ASC`,
        mrComp.params
      );
      return {
        columns: [
          { key: 'material_name', label: 'Material', type: 'text' },
          { key: 'material_grade', label: 'Grade / Spec', type: 'text' },
          { key: 'required_qty_mt', label: 'Required (MT)', type: 'number', summable: true },
          { key: 'available_stock_mt', label: 'Stock (MT)', type: 'number', summable: true },
          { key: 'procurement_qty_mt', label: 'To Procure (MT)', type: 'number', summable: true },
          { key: 'estimated_cost_inr', label: 'Est. Cost (INR)', type: 'currency', summable: true },
          { key: 'procurement_ref', label: 'PO Ref', type: 'text' },
          { key: 'required_by_date', label: 'Required By', type: 'date' },
          { key: 'status', label: 'Status', type: 'status' },
        ],
        rows: res.rows,
      };
    }

    case 'R195':
    case 'R198':
    case 'R201':
    case 'R255': {
      const dComp = inAny(filter.companyIds, 'd.company_id', 1);
      const p: SqlParam[] = [...dComp.params];
      const dt = dateCond('d.dispatch_date', filter, p, dComp.nextIdx);
      const extra =
        code === 'R201'
          ? ' AND d.shortage_qty_mt > 0'
          : code === 'R255'
          ? ` AND d.pod_status NOT IN ('Delivered', 'POD Verified') AND d.status NOT IN ('Cancelled','Closed')`
          : '';
      const res = await query<Record<string, unknown>>(
        `SELECT d.dispatch_date, d.document_number, m.name AS mill_name, cu.name AS customer_name,
                COALESCE(tr.name,'—') AS transporter_name, d.vehicle_number, d.lr_number,
                d.bales_loaded, d.planned_qty_mt, d.dispatched_qty_mt, d.shortage_qty_mt,
                d.agreed_freight_inr, d.actual_freight_inr, d.pod_status, d.status,
                CASE WHEN d.dispatch_date ~ '${SAFE_DATE_REGEX}' THEN GREATEST(0, (CURRENT_DATE - substr(d.dispatch_date,1,10)::date)::int) ELSE 0 END AS transit_days
         FROM dispatches d
         JOIN mills m ON m.id = d.mill_id
         JOIN customers cu ON cu.id = d.customer_id
         LEFT JOIN transporters tr ON tr.id = d.transporter_id
         WHERE ${dComp.sql} ${extra} ${dt.sql} ORDER BY d.dispatch_date DESC`,
        p
      );
      if (code === 'R198') {
        return {
          columns: [
            { key: 'dispatch_date', label: 'Date', type: 'date' },
            { key: 'document_number', label: 'Dispatch No', type: 'text' },
            { key: 'transporter_name', label: 'Transporter', type: 'text' },
            { key: 'customer_name', label: 'Customer', type: 'text' },
            { key: 'dispatched_qty_mt', label: 'Qty (MT)', type: 'number', summable: true },
            { key: 'agreed_freight_inr', label: 'Agreed Freight', type: 'currency', summable: true },
            { key: 'actual_freight_inr', label: 'Actual Freight', type: 'currency', summable: true },
            { key: 'freight_var_inr', label: 'Variance (INR)', type: 'currency', summable: true },
            { key: 'freight_var_pct', label: 'Var %', type: 'percent' },
            { key: 'freight_per_mt', label: 'Cost/MT (INR)', type: 'currency' },
          ],
          rows: res.rows.map((r) => {
            const ag = Number(r.agreed_freight_inr || 0);
            const ac = Number(r.actual_freight_inr || 0);
            const qty = Number(r.dispatched_qty_mt || 0);
            return {
              ...r,
              freight_var_inr: roundDecimal(ac - ag, 2),
              freight_var_pct: safePercentage(ac - ag, ag),
              freight_per_mt: qty > 0 ? roundDecimal(ac / qty, 2) : 0,
            };
          }),
        };
      }
      if (code === 'R201') {
        return {
          columns: [
            { key: 'dispatch_date', label: 'Date', type: 'date' },
            { key: 'document_number', label: 'Dispatch No', type: 'text' },
            { key: 'customer_name', label: 'Customer', type: 'text' },
            { key: 'transporter_name', label: 'Transporter', type: 'text' },
            { key: 'vehicle_number', label: 'Vehicle', type: 'text' },
            { key: 'lr_number', label: 'LR No', type: 'text' },
            { key: 'dispatched_qty_mt', label: 'Dispatched (MT)', type: 'number', summable: true },
            { key: 'shortage_qty_mt', label: 'Shortage (MT)', type: 'number', summable: true },
            { key: 'shortage_pct', label: 'Shortage %', type: 'percent' },
            { key: 'pod_status', label: 'POD Status', type: 'status' },
          ],
          rows: res.rows.map((r) => ({ ...r, shortage_pct: safePercentage(Number(r.shortage_qty_mt), Number(r.dispatched_qty_mt)) })),
        };
      }
      return {
        columns: [
          { key: 'dispatch_date', label: 'Dispatch Date', type: 'date' },
          { key: 'document_number', label: 'Dispatch No', type: 'text' },
          { key: 'customer_name', label: 'Customer', type: 'text' },
          { key: 'transporter_name', label: 'Transporter', type: 'text' },
          { key: 'vehicle_number', label: 'Vehicle', type: 'text' },
          { key: 'lr_number', label: 'LR No', type: 'text' },
          { key: 'bales_loaded', label: 'Bales', type: 'number', summable: true },
          { key: 'dispatched_qty_mt', label: 'Dispatched (MT)', type: 'number', summable: true },
          { key: code === 'R255' ? 'transit_days' : 'actual_freight_inr', label: code === 'R255' ? 'Days in Transit' : 'Freight (INR)', type: code === 'R255' ? 'number' : 'currency', summable: code !== 'R255' },
          { key: 'pod_status', label: 'POD Status', type: 'status' },
        ],
        rows: res.rows,
      };
    }

    case 'R196': {
      const tComp = inAny(filter.companyIds, 't.company_id', 1);
      const rawRes = await query<Record<string, unknown>>(
        `SELECT t.code, t.name, COUNT(d.id)::int AS loads,
                ROUND(COALESCE(SUM(d.dispatched_qty_mt), 0)::numeric, 2)::double precision AS total_qty_mt,
                ROUND(COALESCE(SUM(d.actual_freight_inr), 0)::numeric, 2)::double precision AS total_freight_inr,
                COALESCE(SUM(d.delivered_on_time), 0)::int AS ot_loads
         FROM transporters t LEFT JOIN dispatches d ON d.transporter_id = t.id
         WHERE ${tComp.sql} GROUP BY t.id, t.code, t.name ORDER BY total_qty_mt DESC`,
        tComp.params
      );
      return {
        columns: [
          { key: 'code', label: 'Code', type: 'text' },
          { key: 'name', label: 'Transporter', type: 'text' },
          { key: 'loads', label: 'Loads', type: 'number', summable: true },
          { key: 'total_qty_mt', label: 'Moved (MT)', type: 'number', summable: true },
          { key: 'total_freight_inr', label: 'Total Freight (INR)', type: 'currency', summable: true },
          { key: 'avg_freight_mt', label: 'Avg Freight/MT', type: 'currency' },
          { key: 'on_time_pct', label: 'On-Time %', type: 'percent' },
        ],
        rows: rawRes.rows.map((r) => ({
          ...r,
          avg_freight_mt: Number(r.total_qty_mt) > 0 ? roundDecimal(Number(r.total_freight_inr) / Number(r.total_qty_mt), 2) : 0,
          on_time_pct: safePercentage(Number(r.ot_loads), Number(r.loads)),
        })),
      };
    }

    case 'R197': {
      const res = await query<Record<string, unknown>>(
        `SELECT document_number, weighment_time, vehicle_number, gross_weight_kg, tare_weight_kg, net_weight_kg, standard_weight_kg, variance_pct, operator_name
         FROM weighbridge_records WHERE ${plainComp.sql} ORDER BY weighment_time DESC`,
        plainComp.params
      );
      return {
        columns: [
          { key: 'document_number', label: 'Slip No', type: 'text' },
          { key: 'weighment_time', label: 'Timestamp', type: 'text' },
          { key: 'vehicle_number', label: 'Vehicle', type: 'text' },
          { key: 'gross_weight_kg', label: 'Gross (KG)', type: 'number', summable: true },
          { key: 'tare_weight_kg', label: 'Tare (KG)', type: 'number', summable: true },
          { key: 'net_weight_kg', label: 'Net (KG)', type: 'number', summable: true },
          { key: 'standard_weight_kg', label: 'Standard (KG)', type: 'number', summable: true },
          { key: 'variance_pct', label: 'Variance %', type: 'percent' },
          { key: 'operator_name', label: 'Operator', type: 'text' },
        ],
        rows: res.rows,
      };
    }

    case 'R250': {
      const doComp = inAny(filter.companyIds, 'd.company_id', 1);
      const p: SqlParam[] = [...doComp.params];
      const dt = dateCond('d.do_date', filter, p, doComp.nextIdx);
      const qMap = await buildQualityLookupMap();
      const res = await query<Record<string, unknown>>(
        `SELECT d.document_number, d.do_date, d.valid_until, cu.name AS customer_name, d.product_id, pr.name AS product_name,
                COALESCE(g.name,'—') AS godown_name, d.ordered_bales, d.allocated_bales, d.dispatched_bales,
                GREATEST(0, COALESCE(d.ordered_bales,0) - COALESCE(d.dispatched_bales,0)) AS pending_bales,
                d.quantity_mt, COALESCE(d.vehicle_number,'') AS vehicle_number, d.status
         FROM delivery_orders d
         JOIN customers cu ON cu.id = d.customer_id
         LEFT JOIN products pr ON pr.id = d.product_id
         LEFT JOIN godowns g ON g.id = d.godown_id
         WHERE ${doComp.sql} ${dt.sql} ORDER BY d.do_date DESC`,
        p
      );
      return {
        columns: [
          { key: 'document_number', label: 'DO No', type: 'text' },
          { key: 'do_date', label: 'DO Date', type: 'date' },
          { key: 'valid_until', label: 'Valid Until', type: 'date' },
          { key: 'customer_name', label: 'Customer', type: 'text' },
          { key: 'product_name', label: 'Product', type: 'text' },
          { key: 'godown_name', label: 'Godown', type: 'text' },
          { key: 'ordered_bales', label: 'DO Bales', type: 'number', summable: true },
          { key: 'dispatched_bales', label: 'Dispatched', type: 'number', summable: true },
          { key: 'pending_bales', label: 'Pending', type: 'number', summable: true },
          { key: 'quantity_mt', label: 'Qty (MT)', type: 'number', summable: true },
          { key: 'vehicle_number', label: 'Vehicle', type: 'text' },
          { key: 'status', label: 'Status', type: 'status' },
        ],
        rows: res.rows.map((r) => ({ ...r, product_name: qualityNameFallback(r, qMap) })),
      };
    }

    case 'R251': {
      const dsComp = inAny(filter.companyIds, 'ds.company_id', 1);
      const p: SqlParam[] = [...dsComp.params];
      const dt = dateCond('ds.scheduled_date', filter, p, dsComp.nextIdx);
      const qMap = await buildQualityLookupMap();
      const res = await query<Record<string, unknown>>(
        `SELECT ds.document_number, ds.scheduled_date, ds.priority, cu.name AS customer_name,
                ds.product_id, pr.name AS product_name, ds.destination,
                ds.planned_qty_mt, ds.dispatched_qty_mt,
                GREATEST(0, COALESCE(ds.planned_qty_mt,0)-COALESCE(ds.dispatched_qty_mt,0))::double precision AS pending_qty_mt,
                ds.status
         FROM delivery_schedules ds JOIN customers cu ON cu.id = ds.customer_id LEFT JOIN products pr ON pr.id = ds.product_id
         WHERE ${dsComp.sql} ${dt.sql} ORDER BY ds.scheduled_date DESC`,
        p
      );
      return {
        columns: [
          { key: 'document_number', label: 'Schedule No', type: 'text' },
          { key: 'scheduled_date', label: 'Planned Date', type: 'date' },
          { key: 'priority', label: 'Priority', type: 'status' },
          { key: 'customer_name', label: 'Customer', type: 'text' },
          { key: 'product_name', label: 'Product', type: 'text' },
          { key: 'destination', label: 'Destination', type: 'text' },
          { key: 'planned_qty_mt', label: 'Planned (MT)', type: 'number', summable: true },
          { key: 'dispatched_qty_mt', label: 'Dispatched (MT)', type: 'number', summable: true },
          { key: 'pending_qty_mt', label: 'Pending (MT)', type: 'number', summable: true },
          { key: 'status', label: 'Status', type: 'status' },
        ],
        rows: res.rows.map((r) => ({ ...r, product_name: qualityNameFallback(r, qMap) })),
      };
    }

    case 'R252': {
      const p: SqlParam[] = [...plainComp.params];
      const dt = dateCond('pass_date', filter, p, plainComp.nextIdx);
      const res = await query<Record<string, unknown>>(
        `SELECT document_number, pass_date, pass_type, vehicle_number, driver_name, bales_count, net_weight_kg,
                CASE WHEN COALESCE(invoice_verified,0)=1 THEN 'OK' ELSE 'Missing' END AS inv_ok,
                CASE WHEN COALESCE(eway_verified,0)=1 THEN 'OK' ELSE 'Missing' END AS eway_ok,
                CASE WHEN COALESCE(pdlsc_verified,0)=1 THEN 'OK' ELSE 'N/A' END AS pdlsc_ok,
                COALESCE(seal_number,'') AS seal_number, security_officer, status
         FROM gate_passes WHERE ${plainComp.sql} ${dt.sql} ORDER BY pass_date DESC`,
        p
      );
      return {
        columns: [
          { key: 'document_number', label: 'Gate Pass No', type: 'text' },
          { key: 'pass_date', label: 'Date', type: 'date' },
          { key: 'pass_type', label: 'Movement', type: 'text' },
          { key: 'vehicle_number', label: 'Vehicle', type: 'text' },
          { key: 'driver_name', label: 'Driver', type: 'text' },
          { key: 'bales_count', label: 'Bales', type: 'number', summable: true },
          { key: 'net_weight_kg', label: 'Net Wt (KG)', type: 'number', summable: true },
          { key: 'inv_ok', label: 'Inv OK', type: 'status' },
          { key: 'eway_ok', label: 'E-Way OK', type: 'status' },
          { key: 'pdlsc_ok', label: 'PDLSC OK', type: 'text' },
          { key: 'seal_number', label: 'Seal No', type: 'text' },
          { key: 'status', label: 'Status', type: 'status' },
        ],
        rows: res.rows,
      };
    }

    case 'R253': {
      const p: SqlParam[] = [...plainComp.params];
      const dt = dateCond('inv_date', filter, p, plainComp.nextIdx);
      const res = await query<Record<string, unknown>>(
        `SELECT inv_no, inv_date, iw_no, COALESCE(no_of_bales,0) AS no_of_bales,
                COALESCE(container_no,'') AS container_no,
                COALESCE(iw_tax_inv1,'') AS iw_tax_inv1, iw_tax_date, COALESCE(iw_value,0)::double precision AS iw_value,
                COALESCE(container_inv_no,'') AS container_inv_no, container_inv_date,
                COALESCE(container_value,0)::double precision AS container_value,
                COALESCE(cont_reverse,0)::double precision AS cont_reverse
         FROM iw_entries WHERE ${plainComp.sql} ${dt.sql} ORDER BY inv_date DESC, inv_no ASC`,
        p
      );
      return {
        columns: [
          { key: 'inv_no', label: 'Invoice No', type: 'text' },
          { key: 'inv_date', label: 'Date', type: 'date' },
          { key: 'iw_no', label: 'IW No', type: 'text' },
          { key: 'no_of_bales', label: 'Bales', type: 'number', summable: true },
          { key: 'container_no', label: 'Container No', type: 'text' },
          { key: 'iw_tax_inv1', label: 'IW Tax Inv', type: 'text' },
          { key: 'iw_value', label: 'IW Value (INR)', type: 'currency', summable: true },
          { key: 'container_inv_no', label: 'Cont Inv No', type: 'text' },
          { key: 'container_value', label: 'Cont Value (INR)', type: 'currency', summable: true },
          { key: 'cont_reverse', label: 'Cont Reverse (INR)', type: 'currency', summable: true },
        ],
        rows: res.rows,
      };
    }

    case 'R254': {
      const p: SqlParam[] = [...plainComp.params];
      const dt = dateCond('iw_tax_invoice_date', filter, p, plainComp.nextIdx);
      const res = await query<Record<string, unknown>>(
        `SELECT iw_no, iw_tax_invoice_no, iw_tax_invoice_date, no_of_cont,
                total_value, total_cgst, total_sgst, total_reverse_value
         FROM freight_entries WHERE ${plainComp.sql} ${dt.sql} ORDER BY iw_tax_invoice_date DESC`,
        p
      );
      return {
        columns: [
          { key: 'iw_no', label: 'IW No', type: 'text' },
          { key: 'iw_tax_invoice_no', label: 'IW Tax Inv No', type: 'text' },
          { key: 'iw_tax_invoice_date', label: 'Inv Date', type: 'date' },
          { key: 'no_of_cont', label: 'Containers', type: 'number', summable: true },
          { key: 'total_value', label: 'Total Value (INR)', type: 'currency', summable: true },
          { key: 'total_cgst', label: 'CGST (INR)', type: 'currency', summable: true },
          { key: 'total_sgst', label: 'SGST (INR)', type: 'currency', summable: true },
          { key: 'total_reverse_value', label: 'Reverse Value (INR)', type: 'currency', summable: true },
        ],
        rows: res.rows,
      };
    }

    case 'R199':
    case 'R200': {
      const qComp = inAny(filter.companyIds, 'q.company_id', 1);
      const p: SqlParam[] = [...qComp.params];
      const dt = dateCond('q.inspection_date', filter, p, qComp.nextIdx);
      const qMap = await buildQualityLookupMap();
      const extra = code === 'R200' ? ' AND q.rejected_qty_mt > 0' : '';
      const rawRes = await query<Record<string, unknown>>(
        `SELECT q.document_number, q.inspection_date, m.name AS mill_name, q.product_id, pr.name AS product_name,
                q.bis_standard, q.inspector_name, q.inspected_qty_mt, q.accepted_qty_mt, q.rejected_qty_mt, q.result,
                COALESCE(q.remarks,'') AS remarks
         FROM quality_inspections q JOIN mills m ON m.id = q.mill_id LEFT JOIN products pr ON pr.id = q.product_id
         WHERE ${qComp.sql} ${extra} ${dt.sql} ORDER BY q.inspection_date DESC`,
        p
      );
      return {
        columns: [
          { key: 'document_number', label: 'Inspection No', type: 'text' },
          { key: 'inspection_date', label: 'Date', type: 'date' },
          { key: 'mill_name', label: 'Mill', type: 'text' },
          { key: 'product_name', label: 'Product', type: 'text' },
          { key: 'bis_standard', label: 'BIS Std', type: 'text' },
          { key: 'inspector_name', label: 'Inspector', type: 'text' },
          { key: 'inspected_qty_mt', label: 'Inspected (MT)', type: 'number', summable: true },
          { key: code === 'R200' ? 'rejected_qty_mt' : 'accepted_qty_mt', label: code === 'R200' ? 'Rejected (MT)' : 'Accepted (MT)', type: 'number', summable: true },
          { key: code === 'R200' ? 'rejection_pct' : 'acceptance_pct', label: code === 'R200' ? 'Rejection %' : 'Acceptance %', type: 'percent' },
          { key: 'result', label: 'Result', type: 'status' },
        ],
        rows: rawRes.rows.map((r) => ({
          ...r,
          product_name: qualityNameFallback(r, qMap),
          acceptance_pct: safePercentage(Number(r.accepted_qty_mt), Number(r.inspected_qty_mt)),
          rejection_pct: safePercentage(Number(r.rejected_qty_mt), Number(r.inspected_qty_mt)),
        })),
      };
    }

    case 'R202': {
      const srComp = inAny(filter.companyIds, 'sr.company_id', 1);
      const p: SqlParam[] = [...srComp.params];
      const dt = dateCond('sr.return_date', filter, p, srComp.nextIdx);
      const qMap = await buildQualityLookupMap();
      const res = await query<Record<string, unknown>>(
        `SELECT sr.document_number, sr.return_date, cu.name AS customer_name, sr.product_id, pr.name AS product_name,
                sr.returned_qty_mt, COALESCE(sr.approved_replacement_qty_mt,0)::double precision AS approved_rep_mt,
                sr.replaced_qty_mt, sr.return_value_inr, sr.reason, sr.status
         FROM sales_returns sr JOIN customers cu ON cu.id = sr.customer_id LEFT JOIN products pr ON pr.id = sr.product_id
         WHERE ${srComp.sql} ${dt.sql} ORDER BY sr.return_date DESC`,
        p
      );
      return {
        columns: [
          { key: 'document_number', label: 'Return No', type: 'text' },
          { key: 'return_date', label: 'Date', type: 'date' },
          { key: 'customer_name', label: 'Customer', type: 'text' },
          { key: 'product_name', label: 'Product', type: 'text' },
          { key: 'returned_qty_mt', label: 'Returned (MT)', type: 'number', summable: true },
          { key: 'approved_rep_mt', label: 'Approved Rep (MT)', type: 'number', summable: true },
          { key: 'replaced_qty_mt', label: 'Replaced (MT)', type: 'number', summable: true },
          { key: 'return_value_inr', label: 'Value (INR)', type: 'currency', summable: true },
          { key: 'reason', label: 'Reason', type: 'text' },
          { key: 'status', label: 'Status', type: 'status' },
        ],
        rows: res.rows.map((r) => ({ ...r, product_name: qualityNameFallback(r, qMap) })),
      };
    }

    case 'R256': {
      const ltComp = inAny(filter.companyIds, 'lt.company_id', 1);
      const p: SqlParam[] = [...ltComp.params];
      const dt = dateCond('lt.test_date', filter, p, ltComp.nextIdx);
      const qMap = await buildQualityLookupMap();
      const res = await query<Record<string, unknown>>(
        `SELECT lt.document_number, lt.certificate_number, lt.test_date, lt.product_id, pr.name AS product_name,
                lt.moisture_pct, lt.max_moisture_allowed_pct, lt.measured_gsm, lt.tensile_strength_kgf,
                lt.oil_content_pct, lt.lab_chemist, lt.compliance_status
         FROM laboratory_tests lt LEFT JOIN products pr ON pr.id = lt.product_id
         WHERE ${ltComp.sql} ${dt.sql} ORDER BY lt.test_date DESC`,
        p
      );
      return {
        columns: [
          { key: 'document_number', label: 'Lab Test No', type: 'text' },
          { key: 'certificate_number', label: 'COA Cert No', type: 'text' },
          { key: 'test_date', label: 'Test Date', type: 'date' },
          { key: 'product_name', label: 'Product', type: 'text' },
          { key: 'moisture_pct', label: 'Moisture %', type: 'percent' },
          { key: 'max_moisture_allowed_pct', label: 'Max %', type: 'percent' },
          { key: 'measured_gsm', label: 'GSM', type: 'number' },
          { key: 'tensile_strength_kgf', label: 'Strength (kgf)', type: 'number' },
          { key: 'oil_content_pct', label: 'Oil %', type: 'percent' },
          { key: 'lab_chemist', label: 'Chemist', type: 'text' },
          { key: 'compliance_status', label: 'Compliance', type: 'status' },
        ],
        rows: res.rows.map((r) => ({ ...r, product_name: qualityNameFallback(r, qMap) })),
      };
    }

    case 'R257': {
      const qcComp = inAny(filter.companyIds, 'qc.company_id', 1);
      const p: SqlParam[] = [...qcComp.params];
      const dt = dateCond('qc.claim_date', filter, p, qcComp.nextIdx);
      const res = await query<Record<string, unknown>>(
        `SELECT qc.document_number, qc.claim_date, qc.claim_type, cu.name AS customer_name,
                COALESCE(c.document_number,'—') AS contract_no, qc.affected_qty_mt,
                qc.moisture_deduction_pct, qc.claim_amount_inr, COALESCE(qc.corrective_action,'') AS capa, qc.status
         FROM quality_claims qc
         JOIN customers cu ON cu.id = qc.customer_id
         LEFT JOIN sales_contracts c ON c.id = qc.contract_id
         WHERE ${qcComp.sql} ${dt.sql} ORDER BY qc.claim_date DESC`,
        p
      );
      return {
        columns: [
          { key: 'document_number', label: 'Claim No', type: 'text' },
          { key: 'claim_date', label: 'Date', type: 'date' },
          { key: 'claim_type', label: 'Claim Type', type: 'text' },
          { key: 'customer_name', label: 'Customer', type: 'text' },
          { key: 'contract_no', label: 'Contract No', type: 'text' },
          { key: 'affected_qty_mt', label: 'Affected (MT)', type: 'number', summable: true },
          { key: 'moisture_deduction_pct', label: 'Moist Ded %', type: 'percent' },
          { key: 'claim_amount_inr', label: 'Claim Amt (INR)', type: 'currency', summable: true },
          { key: 'capa', label: 'CAPA Action', type: 'text' },
          { key: 'status', label: 'Status', type: 'status' },
        ],
        rows: res.rows,
      };
    }

    case 'R258': {
      const ccComp = inAny(filter.companyIds, 'cc.company_id', 1);
      const p: SqlParam[] = [...ccComp.params];
      const dt = dateCond('cc.complaint_date', filter, p, ccComp.nextIdx);
      const res = await query<Record<string, unknown>>(
        `SELECT cc.document_number, cc.complaint_date, cu.name AS customer_name, cc.category, cc.severity,
                CASE WHEN cc.complaint_date ~ '${SAFE_DATE_REGEX}' THEN GREATEST(0, (CURRENT_DATE - substr(cc.complaint_date,1,10)::date)::int) ELSE 0 END AS age_days,
                COALESCE(cc.owner_name,'Unassigned') AS owner_name, cc.description, cc.status
         FROM customer_complaints cc JOIN customers cu ON cu.id = cc.customer_id
         WHERE ${ccComp.sql} ${dt.sql} ORDER BY cc.complaint_date DESC`,
        p
      );
      return {
        columns: [
          { key: 'document_number', label: 'Ticket No', type: 'text' },
          { key: 'complaint_date', label: 'Date', type: 'date' },
          { key: 'age_days', label: 'Age (Days)', type: 'number' },
          { key: 'customer_name', label: 'Customer', type: 'text' },
          { key: 'category', label: 'Category', type: 'text' },
          { key: 'severity', label: 'Severity', type: 'status' },
          { key: 'owner_name', label: 'Owner', type: 'text' },
          { key: 'description', label: 'Description', type: 'text' },
          { key: 'status', label: 'Status', type: 'status' },
        ],
        rows: res.rows,
      };
    }

    default:
      return null;
  }
}
