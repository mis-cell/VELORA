import {
  GOVERNMENT_COLOUR_CODES,
  HANDLING_TRANSPORT_RATES,
  PACKING_UNITS,
  TAX_INVOICE_QUANTITY_UNITS,
  invoiceDispatchFields,
  readInvoiceDispatchDetails,
  readProformaDetails,
} from '../../shared/proformaDetails.ts';
import crypto from 'node:crypto';
import { Router } from 'express';
import {
  computeProformaMaterialValuation,
  computeTaxInvoiceMaterialValuation,
  normalizeRateBasis,
  type UnitLookupEntry,
} from '../../shared/uomCalculations.ts';
import { getDb, runInTransaction } from '../db/connection.ts';
import { roundDecimal } from '../../shared/formatters.ts';
import { requireAuth, requirePermission, writeAuditLog, type VeloraRequest } from '../security/auth.ts';

export const veloraRouter = Router();
veloraRouter.use(requireAuth);

const COMPANY_ID = 'comp-bjcl';
const MILL_ID = 'mill-bally';
const FY_ID = 'fy-2627';

function nextSeqCode(table: string, col: string, prefix: string, digits = 5): string {
  const db = getDb();
  const rows = db
    .prepare(`SELECT ${col} AS code FROM ${table} WHERE ${col} LIKE ? ORDER BY ${col} DESC LIMIT 50`)
    .all(`${prefix}%`) as Array<{ code: string }>;
  let maxNum = 0;
  for (const r of rows) {
    const tail = r.code.split('/').pop() || '';
    const n = parseInt(tail, 10);
    if (!Number.isNaN(n) && n > maxNum) maxNum = n;
  }
  return `${prefix}${String(maxNum + 1).padStart(digits, '0')}`;
}

function parseInvoiceRangeExpression(expr: string, allInvoices: Array<Record<string, unknown>>): Array<Record<string, unknown>> {
  const trimmed = expr.trim();
  if (!trimmed) return allInvoices;

  const tokens = trimmed.split(',').map((t) => t.trim()).filter(Boolean);
  const selectedIndices = new Set<number>();
  const matchedCodes = new Set<string>();

  for (const tok of tokens) {
    if (tok.includes('-') && /^\d+\s*-\s*\d+$/.test(tok)) {
      const [a, b] = tok.split('-').map((x) => parseInt(x.trim(), 10));
      const lo = Math.min(a, b);
      const hi = Math.max(a, b);
      for (let i = lo; i <= hi; i++) selectedIndices.add(i);
    } else if (/^\d+$/.test(tok)) {
      selectedIndices.add(parseInt(tok, 10));
    } else {
      matchedCodes.add(tok.toLowerCase());
    }
  }

  return allInvoices.filter((inv, idx) => {
    const doc = String(inv.document_number || '');
    const serial = idx + 1;
    const tail = parseInt(doc.split('/').pop() || '', 10);
    if (selectedIndices.has(serial) || (!Number.isNaN(tail) && selectedIndices.has(tail))) return true;
    if (matchedCodes.has(doc.toLowerCase())) return true;
    return false;
  });
}

// =========================================================================
// 1. MASTER & TRANSACTION LOOKUPS (FOR F11 PICKERS)
// =========================================================================
veloraRouter.get('/lookups', (_req: VeloraRequest, res) => {
  const db = getDb();
  res.json({
    customers: db
      .prepare(
        `SELECT id, code, name, segment, gstin, gst_state_code, city, state, address, tds_tcs_flag, is_above_50l, cumulative_sale_inr,
                COALESCE(NULLIF(rate_basis, ''), 'Auto') AS rate_basis
         FROM customers WHERE company_id = ? ORDER BY name`
      )
      .all(COMPANY_ID),
    brokers: db
      .prepare(`SELECT id, code, name, gstin, substr(COALESCE(gstin, '19'), 1, 2) AS state_code, commission_basis, commission_rate FROM brokers WHERE company_id = ? ORDER BY name`)
      .all(COMPANY_ID),
    products: db
      .prepare(
        `SELECT id, code, name, category, hsn_code, gst_rate_pct, standard_rate_inr, primary_uom, secondary_uom, kg_per_secondary_unit
         FROM products
         WHERE company_id = ? AND status = 'Active'
         ORDER BY CASE WHEN code GLOB '[0-9]*' THEN CAST(code AS INTEGER) ELSE 999999 END ASC, name ASC`
      )
      .all(COMPANY_ID),
    packaging_types: db.prepare(`SELECT id, code, name, standard_bale_weight_kg, pieces_per_bale FROM packaging_types ORDER BY name`).all(),
    packing_master: db
      .prepare(`SELECT id, code, uom, packing, qty, sort_order, status FROM Packing_Master WHERE status = 'Active' ORDER BY sort_order ASC, id ASC`)
      .all(),
    allocations: db.prepare(`SELECT * FROM sales_allocations WHERE is_deleted = 0 ORDER BY allocation_no DESC`).all(),
    contracts: db
      .prepare(
        `SELECT c.*, cust.name AS customer_name, brk.name AS broker_name, prod.name AS product_name
         FROM sales_contracts c
         LEFT JOIN customers cust ON cust.id = c.customer_id
         LEFT JOIN brokers brk ON brk.id = c.broker_id
         LEFT JOIN products prod ON prod.id = c.product_id
         WHERE c.is_deleted = 0 ORDER BY c.contract_date DESC`
      )
      .all(),
    proformas: db.prepare(`SELECT * FROM proforma_invoices WHERE is_deleted = 0 ORDER BY prof_inv_no DESC`).all(),
    pcsos: db
      .prepare(
        `SELECT g.*, p.name AS product_name
         FROM government_orders g
         LEFT JOIN products p ON p.id = g.product_id
         WHERE COALESCE(g.is_deleted, 0) = 0
         ORDER BY g.order_date DESC`
      )
      .all(),
    transporters: (() => {
      const masterRows = db
        .prepare(
          `SELECT id, code, name, gstin, address, contact_person, phone
           FROM transporters
           WHERE company_id = ? AND status = 'Active'
           ORDER BY name ASC`
        )
        .all(COMPANY_ID) as Array<{
          id: string;
          code: string;
          name: string;
          gstin: string | null;
          address: string | null;
          contact_person: string | null;
          phone: string | null;
        }>;
      const byName = new Map<string, { id: string; code: string; name: string; gstin: string; address: string }>();
      for (const r of masterRows) {
        const name = String(r.name || '').trim();
        if (!name) continue;
        byName.set(name.toLowerCase(), {
          id: r.id,
          code: r.code,
          name,
          gstin: String(r.gstin || ''),
          address: String(r.address || ''),
        });
      }
      const invoiceTransporters = db
        .prepare(
          `SELECT transporter_name, transporter_address, transporter_gstin
           FROM sales_invoices
           WHERE COALESCE(is_deleted, 0) = 0 AND NULLIF(TRIM(COALESCE(transporter_name, '')), '') IS NOT NULL
           ORDER BY COALESCE(last_mod_date, created_at) DESC, rowid DESC`
        )
        .all() as Array<{
          transporter_name: string | null;
          transporter_address: string | null;
          transporter_gstin: string | null;
        }>;
      for (const row of invoiceTransporters) {
        const name = String(row.transporter_name || '').trim();
        if (!name) continue;
        const key = name.toLowerCase();
        const existing = byName.get(key);
        const addr = String(row.transporter_address || '').trim();
        const gstin = String(row.transporter_gstin || '').trim();
        if (!existing) {
          byName.set(key, {
            id: `inv-trn-${byName.size + 1}`,
            code: 'SAVED',
            name,
            gstin,
            address: addr,
          });
        } else {
          if (!existing.address && addr) existing.address = addr;
          if (!existing.gstin && gstin) existing.gstin = gstin;
        }
      }
      return Array.from(byName.values()).sort((a, b) => a.name.localeCompare(b.name));
    })(),
    tax_invoices: db
      .prepare(
        `SELECT si.*, COALESCE(NULLIF(si.party_name, ''), cust.name) AS party_name
         FROM sales_invoices si
         LEFT JOIN customers cust ON cust.id = si.customer_id
         WHERE COALESCE(si.is_deleted, 0) = 0
         ORDER BY si.invoice_date DESC`
      )
      .all(),
    iw_entries: db.prepare(`SELECT * FROM iw_entries ORDER BY inv_date DESC`).all(),
    arns: db.prepare(`SELECT * FROM export_arn_entries ORDER BY effective_date DESC`).all(),
    unit_master: db.prepare(`SELECT id, code, name, unit_type, category, base_factor_kg, sort_order, status FROM unit_master ORDER BY sort_order ASC, name ASC`).all(),
    units_of_measure: db.prepare(`SELECT id, code, name, unit_type, category, base_factor_kg, sort_order, status FROM units_of_measure ORDER BY sort_order ASC, name ASC`).all(),
  });
});

veloraRouter.get('/packing-master', requirePermission('VELORA_TAX_INVOICE', 'view'), (_req, res) => {
  const db = getDb();
  const rows = db
    .prepare(`SELECT id, code, uom, packing, qty, sort_order, status FROM Packing_Master WHERE status = 'Active' ORDER BY sort_order ASC, id ASC`)
    .all();
  res.json({ rows });
});

veloraRouter.post('/packing-master', requirePermission('VELORA_TAX_INVOICE', 'add'), (req: VeloraRequest, res) => {
  const db = getDb();
  const b = (req.body || {}) as Record<string, unknown>;
  const uom = String(b.uom || '').trim();
  const packing = String(b.packing || '').trim();
  const qty = Number(b.qty);
  if (!uom || !packing || !Number.isFinite(qty) || qty < 0) {
    res.status(400).json({ error: 'UOM, PACKING, and non-negative QTY are required.' });
    return;
  }
  const existing = db
    .prepare(`SELECT * FROM Packing_Master WHERE LOWER(TRIM(uom)) = LOWER(?) AND LOWER(TRIM(packing)) = LOWER(?) AND qty = ? LIMIT 1`)
    .get(uom, packing, qty);
  if (existing) {
    res.json(existing);
    return;
  }
  const id = `pm-${crypto.randomUUID().slice(0, 8)}`;
  const countRow = db.prepare(`SELECT COALESCE(MAX(sort_order), 0) AS max_sort FROM Packing_Master`).get() as { max_sort: number };
  const nextSort = Number(countRow.max_sort || 0) + 1;
  const code = `PM-${String(nextSort).padStart(2, '0')}`;
  db.prepare(`INSERT INTO Packing_Master (id, code, uom, packing, qty, sort_order, status) VALUES (?, ?, ?, ?, ?, ?, 'Active')`).run(
    id,
    code,
    uom,
    packing,
    qty,
    nextSort
  );
  res.status(201).json(db.prepare(`SELECT * FROM Packing_Master WHERE id = ?`).get(id));
});

// =========================================================================
// 2. SALES ALLOCATION ENTRY (G/26-27/XXXXX)
// =========================================================================
veloraRouter.get('/allocations', requirePermission('VELORA_ALLOCATION', 'view'), (_req, res) => {
  const db = getDb();
  const rows = db.prepare(`SELECT * FROM sales_allocations WHERE is_deleted = 0 ORDER BY allocation_no ASC`).all();
  res.json({ rows, nextNo: nextSeqCode('sales_allocations', 'allocation_no', 'G/26-27/', 5) });
});

veloraRouter.post('/allocations', requirePermission('VELORA_ALLOCATION', 'add'), (req: VeloraRequest, res) => {
  const db = getDb();
  const b = req.body || {};
  const allocationNo = String(b.allocation_no || '').trim() || nextSeqCode('sales_allocations', 'allocation_no', 'G/26-27/', 5);
  const id = `alloc-${crypto.randomUUID().slice(0, 8)}`;

  db.prepare(
    `INSERT INTO sales_allocations (
      id, company_id, mill_id, allocation_no, allocation_date, sale_type, broker_id, broker_name,
      customer_id, buyer_name, product_id, buyer_quality, packing_not_decided, packing_id, packing_code, packing_name,
      buyer_description, mill_advice, mill_packing, quantity, quantity_uom, manual_entry, converted_qty, converted_uom,
      weight_mt, basic_price, basic_price_uom, actual_price, per_100_uom, rate_per_mt,
      remarks, due_date, delete_reason, authorised_by_ho, created_by
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id, COMPANY_ID, MILL_ID, allocationNo, String(b.allocation_date || new Date().toISOString().slice(0, 10)),
    String(b.sale_type || 'Local'), b.broker_id || null, b.broker_name || null,
    b.customer_id || null, String(b.buyer_name || ''), b.product_id || null, String(b.buyer_quality || ''),
    b.packing_not_decided ? 1 : 0, b.packing_id || null, b.packing_code || null, b.packing_name || null,
    b.buyer_description || null, b.mill_advice || null, b.mill_packing || null,
    Number(b.quantity) || 0, String(b.quantity_uom || 'Bales'), b.manual_entry ? 1 : 0,
    Number(b.converted_qty) || 0, String(b.converted_uom || 'M.Ton'), Number(b.weight_mt) || 0,
    Number(b.basic_price) || 0, String(b.basic_price_uom || 'M.Ton'), Number(b.actual_price) || 0,
    String(b.per_100_uom || 'Per 100'), Number(b.rate_per_mt) || 0,
    b.remarks || null, b.due_date || null, b.delete_reason || null, b.authorised_by_ho ? 1 : 0, req.user!.username
  );

  writeAuditLog({ userId: req.user!.id, username: req.user!.username, action: 'CREATE', moduleCode: 'VELORA_ALLOCATION', recordId: id, documentNumber: allocationNo, requestId: req.requestId });
  res.status(201).json(db.prepare(`SELECT * FROM sales_allocations WHERE id = ?`).get(id));
});

veloraRouter.put('/allocations/:id', requirePermission('VELORA_ALLOCATION', 'edit'), (req: VeloraRequest, res) => {
  const db = getDb();
  const b = req.body || {};
  db.prepare(
    `UPDATE sales_allocations SET
      allocation_date = ?, sale_type = ?, broker_id = ?, broker_name = ?, customer_id = ?, buyer_name = ?,
      product_id = ?, buyer_quality = ?, packing_not_decided = ?, packing_code = ?, packing_name = ?,
      buyer_description = ?, mill_advice = ?, mill_packing = ?, quantity = ?, quantity_uom = ?,
      manual_entry = ?, converted_qty = ?, converted_uom = ?, weight_mt = ?, basic_price = ?, basic_price_uom = ?,
      actual_price = ?, per_100_uom = ?, rate_per_mt = ?, remarks = ?, due_date = ?, delete_reason = ?,
      authorised_by_ho = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    String(b.allocation_date || new Date().toISOString().slice(0, 10)),
    String(b.sale_type || 'Local'), b.broker_id || null, b.broker_name || null, b.customer_id || null, String(b.buyer_name || ''),
    b.product_id || null, String(b.buyer_quality || ''), b.packing_not_decided ? 1 : 0, b.packing_code || null, b.packing_name || null,
    b.buyer_description || null, b.mill_advice || null, b.mill_packing || null, Number(b.quantity) || 0, String(b.quantity_uom || 'Bales'),
    b.manual_entry ? 1 : 0, Number(b.converted_qty) || 0, String(b.converted_uom || 'M.Ton'), Number(b.weight_mt) || 0,
    Number(b.basic_price) || 0, String(b.basic_price_uom || 'M.Ton'), Number(b.actual_price) || 0, String(b.per_100_uom || 'Per 100'),
    Number(b.rate_per_mt) || 0, b.remarks || null, b.due_date || null, b.delete_reason || null, b.authorised_by_ho ? 1 : 0, req.params.id
  );
  res.json(db.prepare(`SELECT * FROM sales_allocations WHERE id = ?`).get(req.params.id));
});

veloraRouter.delete('/allocations/:id', requirePermission('VELORA_ALLOCATION', 'delete'), (req: VeloraRequest, res) => {
  const db = getDb();
  const reason = String((req.body && req.body.delete_reason) || 'Deleted via Sales Allocation Entry');
  db.prepare(`UPDATE sales_allocations SET is_deleted = 1, delete_reason = ?, status = 'Deleted', updated_at = datetime('now') WHERE id = ?`).run(reason, req.params.id);
  res.json({ ok: true });
});

// =========================================================================
// 3. SALES CONTRACT ENTRY (C/26-27/XXXXX & SD/26-27/...) + CONTRACT UPLOAD
// =========================================================================
veloraRouter.get('/contracts', requirePermission('VELORA_CONTRACT', 'view'), (_req, res) => {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT c.*, cust.name AS party_name, brk.name AS broker_name, prod.name AS product_name
       FROM sales_contracts c
       LEFT JOIN customers cust ON cust.id = c.customer_id
       LEFT JOIN brokers brk ON brk.id = c.broker_id
       LEFT JOIN products prod ON prod.id = c.product_id
       WHERE COALESCE(c.is_deleted, 0) = 0
       ORDER BY c.contract_date ASC, c.document_number ASC`
    )
    .all();
  res.json({ rows, nextNo: nextSeqCode('sales_contracts', 'document_number', 'C/26-27/', 5) });
});

veloraRouter.post('/contracts', requirePermission('VELORA_CONTRACT', 'add'), (req: VeloraRequest, res) => {
  const db = getDb();
  const b = req.body || {};
  const docNo = String(b.document_number || '').trim() || nextSeqCode('sales_contracts', 'document_number', 'C/26-27/', 5);
  const id = `con-${crypto.randomUUID().slice(0, 8)}`;
  const customerRow = (b.customer_id
    ? db.prepare(`SELECT id FROM customers WHERE id = ?`).get(String(b.customer_id))
    : db.prepare(`SELECT id FROM customers LIMIT 1`).get()) as { id: string } | undefined;
  if (!customerRow) {
    res.status(400).json({ error: 'Please create or select a Customer before saving a Sales Contract.' });
    return;
  }
  const productRow = (b.product_id
    ? db.prepare(`SELECT id FROM products WHERE id = ?`).get(String(b.product_id))
    : db.prepare(`SELECT id FROM products WHERE status = 'Active' ORDER BY CASE WHEN code GLOB '[0-9]*' THEN CAST(code AS INTEGER) ELSE 999999 END ASC LIMIT 1`).get()) as { id: string } | undefined;
  if (!productRow) {
    res.status(400).json({ error: 'Please create or select an active Quality / Product before saving a Sales Contract.' });
    return;
  }
  const customerId = customerRow.id;
  const productId = productRow.id;
  const qtyMt = Number(b.net_contract_qty_mt ?? b.cont_weight_mt ?? b.original_qty_mt) || 0;
  const rateMt = Number(b.rate_per_mt_actual ?? b.rate_per_mt ?? b.cont_rate) || 0;
  const contractDate = String(b.contract_date || new Date().toISOString().slice(0, 10));
  const saleType = String(b.contract_type || 'Local');
  const mappedType = saleType === 'Local' ? 'Domestic' : ['Domestic', 'Export', 'Government'].includes(saleType) ? saleType : 'Domestic';

  db.prepare(
    `INSERT INTO sales_contracts (
      id, company_id, mill_id, financial_year_id, document_number, external_ref, contract_date, valid_from, valid_to,
      customer_id, broker_id, sales_executive, contract_type, product_id, original_qty_mt, net_contract_qty_mt, pending_qty_mt,
      uom, rate_per_mt, total_value_inr, status,
      party_contract_no, party_contract_date, allocation_no, allocation_date, buyer_quality,
      allocation_qty, allocation_uom, meters, basic_price, basic_uom, actual_rate, actual_uom,
      packing_code, packing_name, cont_weight_mt, cont_rate, rate_per_mt_actual, delete_reason, authorised_by_ho, created_by
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'MT', ?, ?, 'Active', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id, COMPANY_ID, MILL_ID, FY_ID, docNo, b.party_contract_no || docNo, contractDate, contractDate, b.valid_to || '2027-03-31',
    customerId, b.broker_id || null, req.user!.full_name, mappedType, productId, qtyMt, qtyMt, qtyMt,
    rateMt, roundDecimal(qtyMt * rateMt, 2),
    b.party_contract_no || null, b.party_contract_date || contractDate, b.allocation_no || null, b.allocation_date || null,
    b.buyer_quality || null, Number(b.allocation_qty) || 0, b.allocation_uom || 'Bales', Number(b.meters) || 0,
    Number(b.basic_price) || 0, b.basic_uom || 'M.Ton', Number(b.actual_rate) || 0, b.actual_uom || 'Per 100',
    b.packing_code || null, b.packing_name || null, Number(b.cont_weight_mt) || qtyMt, Number(b.cont_rate) || rateMt,
    rateMt, b.delete_reason || null, b.authorised_by_ho ? 1 : 0, req.user!.username
  );

  writeAuditLog({ userId: req.user!.id, username: req.user!.username, action: 'CREATE', moduleCode: 'VELORA_CONTRACT', recordId: id, documentNumber: docNo, requestId: req.requestId });
  res.status(201).json(db.prepare(`SELECT * FROM sales_contracts WHERE id = ?`).get(id));
});

veloraRouter.put('/contracts/:id', requirePermission('VELORA_CONTRACT', 'edit'), (req: VeloraRequest, res) => {
  const db = getDb();
  const b = req.body || {};
  const qtyMt = Number(b.net_contract_qty_mt ?? b.cont_weight_mt ?? b.original_qty_mt) || 0;
  const rateMt = Number(b.rate_per_mt_actual ?? b.rate_per_mt ?? b.cont_rate) || 0;
  const saleType = String(b.contract_type || 'Local');
  const mappedType = saleType === 'Local' ? 'Domestic' : ['Domestic', 'Export', 'Government'].includes(saleType) ? saleType : 'Domestic';

  db.prepare(
    `UPDATE sales_contracts SET
      contract_date = ?, customer_id = COALESCE(?, customer_id), broker_id = ?, contract_type = ?,
      product_id = COALESCE(?, product_id), original_qty_mt = ?, net_contract_qty_mt = ?,
      rate_per_mt = ?, total_value_inr = ?,
      party_contract_no = ?, party_contract_date = ?, allocation_no = ?, allocation_date = ?, buyer_quality = ?,
      allocation_qty = ?, allocation_uom = ?, meters = ?, basic_price = ?, basic_uom = ?, actual_rate = ?, actual_uom = ?,
      packing_code = ?, packing_name = ?, cont_weight_mt = ?, cont_rate = ?, rate_per_mt_actual = ?,
      delete_reason = ?, authorised_by_ho = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    String(b.contract_date || new Date().toISOString().slice(0, 10)),
    b.customer_id || null, b.broker_id || null, mappedType, b.product_id || null, qtyMt, qtyMt,
    rateMt, roundDecimal(qtyMt * rateMt, 2),
    b.party_contract_no || null, b.party_contract_date || null, b.allocation_no || null, b.allocation_date || null,
    b.buyer_quality || null, Number(b.allocation_qty) || 0, b.allocation_uom || 'Bales', Number(b.meters) || 0,
    Number(b.basic_price) || 0, b.basic_uom || 'M.Ton', Number(b.actual_rate) || 0, b.actual_uom || 'Per 100',
    b.packing_code || null, b.packing_name || null, Number(b.cont_weight_mt) || qtyMt, Number(b.cont_rate) || rateMt,
    rateMt, b.delete_reason || null, b.authorised_by_ho ? 1 : 0, req.params.id
  );
  res.json(db.prepare(`SELECT * FROM sales_contracts WHERE id = ?`).get(req.params.id));
});

veloraRouter.delete('/contracts/:id', requirePermission('VELORA_CONTRACT', 'delete'), (req: VeloraRequest, res) => {
  const db = getDb();
  const reason = String((req.body && req.body.delete_reason) || 'Deleted via Sales Contract Entry');
  db.prepare(`UPDATE sales_contracts SET is_deleted = 1, delete_reason = ?, status = 'Cancelled', updated_at = datetime('now') WHERE id = ?`).run(reason, req.params.id);
  res.json({ ok: true });
});

veloraRouter.post('/contracts/upload', requirePermission('VELORA_CONTRACT_UPLOAD', 'add'), (req: VeloraRequest, res) => {
  const db = getDb();
  const rows = Array.isArray(req.body?.rows) ? (req.body.rows as Array<Record<string, unknown>>) : [];
  if (rows.length === 0) {
    res.status(400).json({ error: 'Provide at least one contract row to upload.' });
    return;
  }

  const customers = db.prepare(`SELECT id, name, code FROM customers`).all() as Array<{ id: string; name: string; code: string }>;
  const products = db.prepare(`SELECT id, name, code FROM products WHERE status = 'Active' ORDER BY CASE WHEN code GLOB '[0-9]*' THEN CAST(code AS INTEGER) ELSE 999999 END ASC`).all() as Array<{ id: string; name: string; code: string }>;
  const imported: string[] = [];

  runInTransaction(() => {
    for (const row of rows) {
      const docNo = String(row.our_contract_no || '').trim() || nextSeqCode('sales_contracts', 'document_number', 'C/26-27/', 5);
      const custMatch = customers.find(
        (c) =>
          c.id === row.customer_id ||
          c.code.toLowerCase() === String(row.party_name || '').toLowerCase() ||
          c.name.toLowerCase().includes(String(row.party_name || '').toLowerCase())
      ) || customers[0];
      const prodMatch = products.find(
        (p) =>
          p.id === row.product_id ||
          p.code.toLowerCase() === String(row.quality_name || '').toLowerCase() ||
          p.name.toLowerCase().includes(String(row.quality_name || '').toLowerCase())
      ) || products[0];

      const qtyMt = Math.max(0.1, Number(row.quantity_mt ?? row.weight_mt) || 10);
      const rateMt = Math.max(100, Number(row.rate_per_mt ?? row.rate) || 118500);
      const cDate = String(row.contract_date || new Date().toISOString().slice(0, 10));
      const rawType = String(row.sale_type || 'Domestic');
      const cType = rawType === 'Local' ? 'Domestic' : ['Domestic', 'Export', 'Government'].includes(rawType) ? rawType : 'Domestic';
      const id = `con-${crypto.randomUUID().slice(0, 8)}`;

      db.prepare(
        `INSERT INTO sales_contracts (
          id, company_id, mill_id, financial_year_id, document_number, external_ref, party_contract_no, party_contract_date,
          contract_date, valid_from, valid_to, customer_id, sales_executive, contract_type, product_id, buyer_quality,
          original_qty_mt, net_contract_qty_mt, pending_qty_mt, rate_per_mt, rate_per_mt_actual, total_value_inr,
          status, authorised_by_ho, created_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Active', 1, ?)`
      ).run(
        id, COMPANY_ID, MILL_ID, FY_ID, docNo, String(row.party_contract_no || docNo), String(row.party_contract_no || docNo), cDate,
        cDate, cDate, String(row.valid_to || '2027-03-31'), custMatch.id, req.user!.full_name, cType, prodMatch.id,
        String(row.quality_name || prodMatch.name), qtyMt, qtyMt, qtyMt, rateMt, rateMt, roundDecimal(qtyMt * rateMt, 2), req.user!.username
      );
      imported.push(docNo);
    }
  });

  writeAuditLog({ userId: req.user!.id, username: req.user!.username, action: 'IMPORT', moduleCode: 'VELORA_CONTRACT_UPLOAD', documentNumber: `${imported.length} contracts`, requestId: req.requestId });
  res.status(201).json({ importedCount: imported.length, contractNumbers: imported });
});

// =========================================================================
// 4. PROFORMA INVOICE CUM DELIVERY INSTRUCTION (LORRY PASS) (H/26-27/XXXXX)
// =========================================================================
veloraRouter.get('/proformas', requirePermission('VELORA_PROFORMA', 'view'), (_req, res) => {
  const db = getDb();
  const rows = db.prepare(`SELECT * FROM proforma_invoices WHERE is_deleted = 0 ORDER BY prof_inv_no ASC`).all();
  res.json({ rows, nextNo: nextSeqCode('proforma_invoices', 'prof_inv_no', 'H/26-27/', 5) });
});

veloraRouter.post('/proformas', requirePermission('VELORA_PROFORMA', 'add'), (req: VeloraRequest, res) => {
  const db = getDb();
  const b = req.body || {};
  const profNo = String(b.prof_inv_no || '').trim() || nextSeqCode('proforma_invoices', 'prof_inv_no', 'H/26-27/', 5);
  const id = `prof-${crypto.randomUUID().slice(0, 8)}`;
  const custBasisRow = b.customer_id
    ? (db.prepare(`SELECT rate_basis FROM customers WHERE id = ?`).get(String(b.customer_id)) as { rate_basis?: string | null } | undefined)
    : undefined;
  const rateBasis =
    b.rate_basis !== undefined && String(b.rate_basis).trim() !== ''
      ? normalizeRateBasis(b.rate_basis)
      : normalizeRateBasis(custBasisRow?.rate_basis);
  const parsedDetails = readProformaDetails(b.details);
  const unitEntries = loadActiveUnitEntries(db);
  const computedMatVal = computeProformaMaterialValuation({
    rateBasis,
    netWeightMt: Number(b.net_weight_mt) || 0,
    quantity: Number(b.quantity) || 0,
    qtyUom: String(b.qty_uom || 'Bales'),
    unitCount: Number(parsedDetails.unit_count || 0),
    meters: Number(b.meters) || 0,
    packingQty: Number(parsedDetails.packing_quantity || 0),
    packingUom: parsedDetails.packing_uom,
    rate: Number(b.rate) || 0,
    ratePerUom: String(b.rate_per_uom || 'Meters'),
    unitEntries,
  }).materialValue;
  const matVal = b.total_material_value !== undefined ? (Number(b.total_material_value) || 0) : computedMatVal;

  db.prepare(
    `INSERT INTO proforma_invoices (
      id, company_id, mill_id, prof_inv_no, prof_inv_date, sale_type, sdo_no, pdo_no, pdo_date,
      contract_id, our_contract_no, contract_date, allocation_id, allocation_no, allocation_date,
      customer_id, party_name, is_nafed, party_address, city, state, shipping_address,
      broker_id, broker_name, product_id, quality_name, party_quality_name,
      net_weight_mt, gross_weight_mt, packing_code, packing_name, quantity, qty_uom,
      total_material_value, rate, rate_per_uom, rate_basis, meters, basic_amount, cess_amount, special_amount,
      gst_percent, cgst_rate, cgst_amount, sgst_rate, sgst_amount, igst_rate, igst_amount,
      additional_tax, lorry_hire, fob_value, bank_charges, discount, net_amount,
      manual_do, remarks, delete_reason, authorised_by_ho, details, created_by
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id, COMPANY_ID, MILL_ID, profNo, String(b.prof_inv_date || new Date().toISOString().slice(0, 10)),
    String(b.sale_type || 'Local'), b.sdo_no || null, b.pdo_no || null, b.pdo_date || null,
    b.contract_id || null, b.our_contract_no || null, b.contract_date || null,
    b.allocation_id || null, b.allocation_no || null, b.allocation_date || null,
    b.customer_id || null, String(b.party_name || ''), b.is_nafed ? 1 : 0,
    b.party_address || null, b.city || null, b.state || null, b.shipping_address || null,
    b.broker_id || null, b.broker_name || null, b.product_id || null, String(b.quality_name || ''), b.party_quality_name || null,
    Number(b.net_weight_mt) || 0, Number(b.gross_weight_mt) || 0, b.packing_code || null, b.packing_name || null,
    Number(b.quantity) || 0, String(b.qty_uom || 'Bales'), matVal,
    Number(b.rate) || 0, String(b.rate_per_uom || 'Meters'), rateBasis, Number(b.meters) || 0,
    Number(b.basic_amount) || 0, Number(b.cess_amount) || 0, Number(b.special_amount) || 0,
    Number(b.gst_percent ?? 5) || 0, Number(b.cgst_rate) || 0, Number(b.cgst_amount) || 0,
    Number(b.sgst_rate) || 0, Number(b.sgst_amount) || 0, Number(b.igst_rate) || 0, Number(b.igst_amount) || 0,
    Number(b.additional_tax) || 0, Number(b.lorry_hire) || 0, Number(b.fob_value) || 0,
    Number(b.bank_charges) || 0, Number(b.discount) || 0, Number(b.net_amount) || 0,
    String(b.manual_do || 'No'), b.remarks || null, b.delete_reason || null, b.authorised_by_ho ? 1 : 0, JSON.stringify(parsedDetails), req.user!.username
  );

  writeAuditLog({ userId: req.user!.id, username: req.user!.username, action: 'CREATE', moduleCode: 'VELORA_PROFORMA', recordId: id, documentNumber: profNo, requestId: req.requestId });
  res.status(201).json(db.prepare(`SELECT * FROM proforma_invoices WHERE id = ?`).get(id));
});

veloraRouter.put('/proformas/:id', requirePermission('VELORA_PROFORMA', 'edit'), (req: VeloraRequest, res) => {
  const db = getDb();
  const b = req.body || {};
  const existing = db.prepare(`SELECT rate_basis, details FROM proforma_invoices WHERE id = ?`).get(req.params.id) as
    | { rate_basis?: string | null; details?: string | null }
    | undefined;
  const rateBasis =
    b.rate_basis !== undefined && String(b.rate_basis).trim() !== ''
      ? normalizeRateBasis(b.rate_basis)
      : normalizeRateBasis(existing?.rate_basis);
  const parsedDetails = b.details !== undefined ? readProformaDetails(b.details) : readProformaDetails(existing?.details);
  const unitEntries = loadActiveUnitEntries(db);
  const computedMatVal = computeProformaMaterialValuation({
    rateBasis,
    netWeightMt: Number(b.net_weight_mt) || 0,
    quantity: Number(b.quantity) || 0,
    qtyUom: String(b.qty_uom || 'Bales'),
    unitCount: Number(parsedDetails.unit_count || 0),
    meters: Number(b.meters) || 0,
    packingQty: Number(parsedDetails.packing_quantity || 0),
    packingUom: parsedDetails.packing_uom,
    rate: Number(b.rate) || 0,
    ratePerUom: String(b.rate_per_uom || 'Meters'),
    unitEntries,
  }).materialValue;
  const matVal = b.total_material_value !== undefined ? (Number(b.total_material_value) || 0) : computedMatVal;

  db.prepare(
    `UPDATE proforma_invoices SET
      prof_inv_date = ?, sale_type = ?, sdo_no = ?, pdo_no = ?, pdo_date = ?,
      our_contract_no = ?, contract_date = ?, allocation_no = ?, allocation_date = ?,
      customer_id = ?, party_name = ?, is_nafed = ?, party_address = ?, city = ?, state = ?, shipping_address = ?,
      broker_id = ?, broker_name = ?, product_id = ?, quality_name = ?, party_quality_name = ?,
      net_weight_mt = ?, gross_weight_mt = ?, packing_code = ?, packing_name = ?, quantity = ?, qty_uom = ?,
      total_material_value = ?, rate = ?, rate_per_uom = ?, rate_basis = ?, meters = ?, basic_amount = ?, cess_amount = ?, special_amount = ?,
      gst_percent = ?, cgst_rate = ?, cgst_amount = ?, sgst_rate = ?, sgst_amount = ?, igst_rate = ?, igst_amount = ?,
      additional_tax = ?, lorry_hire = ?, fob_value = ?, bank_charges = ?, discount = ?, net_amount = ?,
      manual_do = ?, remarks = ?, delete_reason = ?, authorised_by_ho = ?, details = COALESCE(?, details), updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    String(b.prof_inv_date || new Date().toISOString().slice(0, 10)), String(b.sale_type || 'Local'),
    b.sdo_no || null, b.pdo_no || null, b.pdo_date || null,
    b.our_contract_no || null, b.contract_date || null, b.allocation_no || null, b.allocation_date || null,
    b.customer_id || null, String(b.party_name || ''), b.is_nafed ? 1 : 0,
    b.party_address || null, b.city || null, b.state || null, b.shipping_address || null,
    b.broker_id || null, b.broker_name || null, b.product_id || null, String(b.quality_name || ''), b.party_quality_name || null,
    Number(b.net_weight_mt) || 0, Number(b.gross_weight_mt) || 0, b.packing_code || null, b.packing_name || null,
    Number(b.quantity) || 0, String(b.qty_uom || 'Bales'), matVal,
    Number(b.rate) || 0, String(b.rate_per_uom || 'Meters'), rateBasis, Number(b.meters) || 0,
    Number(b.basic_amount) || 0, Number(b.cess_amount) || 0, Number(b.special_amount) || 0,
    Number(b.gst_percent ?? 5) || 0, Number(b.cgst_rate) || 0, Number(b.cgst_amount) || 0,
    Number(b.sgst_rate) || 0, Number(b.sgst_amount) || 0, Number(b.igst_rate) || 0, Number(b.igst_amount) || 0,
    Number(b.additional_tax) || 0, Number(b.lorry_hire) || 0, Number(b.fob_value) || 0,
    Number(b.bank_charges) || 0, Number(b.discount) || 0, Number(b.net_amount) || 0,
    String(b.manual_do || 'No'), b.remarks || null, b.delete_reason || null, b.authorised_by_ho ? 1 : 0, b.details === undefined ? null : JSON.stringify(parsedDetails), req.params.id
  );
  res.json(db.prepare(`SELECT * FROM proforma_invoices WHERE id = ?`).get(req.params.id));
});

veloraRouter.delete('/proformas/:id', requirePermission('VELORA_PROFORMA', 'delete'), (req: VeloraRequest, res) => {
  const db = getDb();
  const reason = String((req.body && req.body.delete_reason) || 'Deleted via Proforma Invoice');
  db.prepare(`UPDATE proforma_invoices SET is_deleted = 1, delete_reason = ?, status = 'Deleted', updated_at = datetime('now') WHERE id = ?`).run(reason, req.params.id);
  res.json({ ok: true });
});

// =========================================================================
// 5. TAX INVOICE ENTRY, WAYBILL & TAX INVOICE DELETE
// =========================================================================
veloraRouter.get('/tax-invoices', requirePermission('VELORA_TAX_INVOICE', 'view'), (_req, res) => {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT si.*,
              COALESCE(NULLIF(si.quantity_unit, ''), NULLIF(si.packing_unit, ''), 'Meter') AS quantity_unit,
              COALESCE(NULLIF(si.party_name, ''), cust.name) AS party_name,
              COALESCE(NULLIF(si.shipping_party_name, ''), NULLIF(si.party_name, ''), cust.name) AS shipping_party_name,
              cust.is_above_50l, cust.tds_tcs_flag, prod.name AS prod_name
       FROM sales_invoices si
       LEFT JOIN customers cust ON cust.id = si.customer_id
       LEFT JOIN products prod ON prod.id = si.product_id
       WHERE COALESCE(si.is_deleted, 0) = 0
       ORDER BY si.invoice_date ASC, si.document_number ASC`
    )
    .all();
  const lastTransportRow = db
    .prepare(
      `SELECT transporter_name, transporter_address, transporter_gstin, transport_mode, vehicle_no, destination, shipping_pin, distance_km
       FROM sales_invoices
       WHERE COALESCE(is_deleted, 0) = 0
         AND (NULLIF(TRIM(COALESCE(transporter_name, '')), '') IS NOT NULL
              OR NULLIF(TRIM(COALESCE(transporter_address, '')), '') IS NOT NULL)
       ORDER BY COALESCE(last_mod_date, created_at) DESC, rowid DESC
       LIMIT 1`
    )
    .get() as Record<string, string | null> | undefined;

  res.json({
    rows,
    nextLocalNo: nextSeqCode('sales_invoices', 'document_number', 'GH/26-27/', 4),
    nextGovernmentNo: nextSeqCode('sales_invoices', 'document_number', 'JC/26-27/', 4),
    nextExportNo: nextSeqCode('sales_invoices', 'document_number', 'EXP/26-27/', 4),
    lastDispatch: lastTransportRow
      ? {
          transporter_name: lastTransportRow.transporter_name || '',
          transporter_address: lastTransportRow.transporter_address || '',
          transporter_gstin: lastTransportRow.transporter_gstin || '',
          transport_mode: lastTransportRow.transport_mode || '',
          vehicle_no: lastTransportRow.vehicle_no || '',
          destination: lastTransportRow.destination || '',
          shipping_pin: lastTransportRow.shipping_pin || '',
          distance_km: lastTransportRow.distance_km || '',
        }
      : null,
  });
});

function syncSavedPackingMaster(
  db: ReturnType<typeof getDb>,
  rawUom: string | undefined,
  rawPacking: string | undefined,
  qty: number
): void {
  const packing = String(rawPacking || '').trim();
  if (!packing || !Number.isFinite(qty) || qty <= 0) return;
  const u = String(rawUom || '').trim();
  const uomShort = u.toLowerCase().startsWith('met')
    ? 'Mtr'
    : u.toLowerCase().startsWith('pie') || u.toLowerCase() === 'pcs'
    ? 'Pcs'
    : u.toLowerCase().startsWith('yar')
    ? 'Yds'
    : u || 'Mtr';
  const exists = db
    .prepare(`SELECT id FROM Packing_Master WHERE LOWER(TRIM(packing)) = LOWER(?) AND qty = ? LIMIT 1`)
    .get(packing, qty) as { id: string } | undefined;
  if (exists) return;
  const countRow = db.prepare(`SELECT COALESCE(MAX(sort_order), 0) AS max_sort FROM Packing_Master`).get() as { max_sort: number };
  const nextSort = Number(countRow.max_sort || 0) + 1;
  db.prepare(`INSERT INTO Packing_Master (id, code, uom, packing, qty, sort_order, status) VALUES (?, ?, ?, ?, ?, ?, 'Active')`).run(
    `pm-${crypto.randomUUID().slice(0, 8)}`,
    `PM-${String(nextSort).padStart(2, '0')}`,
    uomShort,
    packing,
    qty,
    nextSort
  );
}

function syncSavedTransporter(db: ReturnType<typeof getDb>, dispatch: Record<string, string | undefined>): void {
  const name = String(dispatch.transporter_name || '').trim();
  if (!name) return;
  const address = String(dispatch.transporter_address || '').trim();
  const gstin = String(dispatch.transporter_gstin || '').trim();

  const existing = db
    .prepare(`SELECT id, address, gstin FROM transporters WHERE company_id = ? AND LOWER(TRIM(name)) = LOWER(?) LIMIT 1`)
    .get(COMPANY_ID, name) as { id: string; address: string | null; gstin: string | null } | undefined;

  if (existing) {
    db.prepare(
      `UPDATE transporters
       SET address = COALESCE(NULLIF(?, ''), address),
           gstin = COALESCE(NULLIF(?, ''), gstin),
           status = 'Active'
       WHERE id = ?`
    ).run(address, gstin, existing.id);
    return;
  }

  const codeRows = db.prepare(`SELECT code FROM transporters WHERE code LIKE 'TRN-%'`).all() as Array<{ code: string }>;
  let maxNum = 0;
  for (const r of codeRows) {
    const n = parseInt(r.code.replace(/^TRN-/i, ''), 10);
    if (!Number.isNaN(n) && n > maxNum) maxNum = n;
  }
  const nextCode = `TRN-${String(maxNum + 1).padStart(2, '0')}`;
  const id = `trn-${crypto.randomUUID().slice(0, 8)}`;

  db.prepare(
    `INSERT INTO transporters (id, company_id, code, name, gstin, address, status)
     VALUES (?, ?, ?, ?, ?, ?, 'Active')`
  ).run(id, COMPANY_ID, nextCode, name, gstin || null, address || null);
}

function optStr(v: unknown): string | null {
  if (v === undefined || v === null) return null;
  const s = String(v);
  return s === '' ? null : s;
}

type TaxInvoiceValidationResult =
  | { ok: false; error: string }
  | {
      ok: true;
      packingQty: number;
      packingUnit: string;
      noOfUnit: number;
      unitName: string;
      quantityMyp: number;
      quantityUnit: string;
      netWt: number;
      pShtMt: number;
      grossWt: number;
      handlingType: string | null;
      handlingVal: number;
      brandingCharge: number;
    };

function loadActiveUnitEntries(db: ReturnType<typeof getDb>): UnitLookupEntry[] {
  const umRows = db
    .prepare(`SELECT code, name, unit_type, category, base_factor_kg FROM unit_master WHERE status = 'Active'`)
    .all() as UnitLookupEntry[];
  const uomRows = db
    .prepare(`SELECT code, name, unit_type, category, base_factor_kg FROM units_of_measure WHERE status = 'Active'`)
    .all() as UnitLookupEntry[];
  return [...umRows, ...uomRows];
}

function resolveActiveUnits(db: ReturnType<typeof getDb>) {
  const umRows = db
    .prepare(`SELECT code, name, unit_type, status FROM unit_master WHERE status = 'Active'`)
    .all() as Array<{ code: string; name: string; unit_type: string; status: string }>;
  const uomRows = db
    .prepare(`SELECT code, name, unit_type, status FROM units_of_measure WHERE status = 'Active'`)
    .all() as Array<{ code: string; name: string; unit_type: string; status: string }>;

  const measurementMap = new Map<string, string>();
  const physicalMap = new Map<string, string>();

  for (const r of [...umRows, ...uomRows]) {
    const name = String(r.name || '').trim();
    if (!name) continue;
    if (r.unit_type === 'Physical Packing') {
      if (!physicalMap.has(name.toLowerCase())) physicalMap.set(name.toLowerCase(), name);
    } else {
      if (!measurementMap.has(name.toLowerCase())) measurementMap.set(name.toLowerCase(), name);
    }
  }
  for (const u of PACKING_UNITS) {
    if (!measurementMap.has(u.toLowerCase())) {
      const inactiveMatch = db
        .prepare(`SELECT status FROM unit_master WHERE LOWER(name) = LOWER(?) LIMIT 1`)
        .get(u) as { status: string } | undefined;
      if (!inactiveMatch) measurementMap.set(u.toLowerCase(), u);
    }
  }
  for (const u of TAX_INVOICE_QUANTITY_UNITS) {
    if (!physicalMap.has(u.toLowerCase())) {
      const inactiveMatch = db
        .prepare(`SELECT status FROM unit_master WHERE LOWER(name) = LOWER(?) LIMIT 1`)
        .get(u) as { status: string } | undefined;
      if (!inactiveMatch) physicalMap.set(u.toLowerCase(), u);
    }
  }
  return { measurementMap, physicalMap };
}

function validateTaxInvoiceFields(
  db: ReturnType<typeof getDb>,
  b: Record<string, unknown>,
  dispatch: Record<string, string | undefined>,
  saleChannel: string,
  existing?: { packing_unit?: string | null; unit_name?: string | null; quantity_unit?: string | null }
): TaxInvoiceValidationResult {
  const { measurementMap, physicalMap } = resolveActiveUnits(db);

  const packingQty = b.packing_qty !== undefined && b.packing_qty !== null && b.packing_qty !== '' ? Number(b.packing_qty) : 0;
  if (!Number.isFinite(packingQty) || packingQty < 0) {
    return { ok: false, error: 'Packing must be a valid non-negative number.' };
  }

  const hasPackingUnit = b.packing_unit !== undefined && b.packing_unit !== null && String(b.packing_unit).trim() !== '';
  const hasQuantityUnit = b.quantity_unit !== undefined && b.quantity_unit !== null && String(b.quantity_unit).trim() !== '';

  if (hasPackingUnit && hasQuantityUnit) {
    const pStr = String(b.packing_unit).trim();
    const qStr = String(b.quantity_unit).trim();
    if (pStr.toLowerCase() !== qStr.toLowerCase()) {
      return { ok: false, error: 'Packing Unit and Quantity Unit must always stay synchronized.' };
    }
  }

  const chosenMeasurementRaw = hasPackingUnit
    ? String(b.packing_unit).trim()
    : hasQuantityUnit
    ? String(b.quantity_unit).trim()
    : existing?.packing_unit?.trim() || 'Meter';

  const canonicalMeasurement =
    measurementMap.get(chosenMeasurementRaw.toLowerCase()) ??
    (existing?.packing_unit && chosenMeasurementRaw.toLowerCase() === existing.packing_unit.trim().toLowerCase()
      ? existing.packing_unit.trim()
      : existing?.quantity_unit && chosenMeasurementRaw.toLowerCase() === existing.quantity_unit.trim().toLowerCase()
      ? existing.quantity_unit.trim()
      : undefined);

  if (!canonicalMeasurement) {
    return {
      ok: false,
      error: `Selected Packing/Quantity Unit "${chosenMeasurementRaw}" is not an active Measurement UOM in Unit/UOM Master.`,
    };
  }

  const noOfUnit = b.no_of_unit !== undefined && b.no_of_unit !== null && b.no_of_unit !== '' ? Number(b.no_of_unit) : 0;
  if (!Number.isFinite(noOfUnit) || noOfUnit < 0) {
    return { ok: false, error: 'No. of Unit must be a valid non-negative number.' };
  }

  const rawUnitName = b.unit_name !== undefined && b.unit_name !== null && String(b.unit_name).trim() !== ''
    ? String(b.unit_name).trim()
    : existing?.unit_name?.trim() || 'Bales';
  const canonicalPhysical =
    physicalMap.get(rawUnitName.toLowerCase()) ??
    (existing?.unit_name && rawUnitName.toLowerCase() === existing.unit_name.trim().toLowerCase()
      ? existing.unit_name.trim()
      : undefined);
  if (!canonicalPhysical) {
    return {
      ok: false,
      error: `Selected Unit "${rawUnitName}" is not an active Physical Packing Unit (e.g., Piece, Bales, Truss, Rolls).`,
    };
  }

  const calculatedQty = roundDecimal(packingQty * noOfUnit, 3);
  const rawQuantityMyp = b.quantity_myp !== undefined && b.quantity_myp !== null && b.quantity_myp !== ''
    ? Number(b.quantity_myp)
    : calculatedQty;
  if (!Number.isFinite(rawQuantityMyp) || rawQuantityMyp < 0) {
    return { ok: false, error: 'Quantity must be a valid non-negative number.' };
  }
  const quantityMyp = rawQuantityMyp === 0 && calculatedQty > 0 ? calculatedQty : rawQuantityMyp;

  const netWt = b.net_weight_mt !== undefined || b.billed_qty_mt !== undefined
    ? Number(b.net_weight_mt ?? b.billed_qty_mt ?? 0)
    : 0;
  const pShtMt = b.p_sht_mt !== undefined && b.p_sht_mt !== null && b.p_sht_mt !== '' ? Number(b.p_sht_mt) : 0;
  if (!Number.isFinite(netWt) || netWt < 0 || !Number.isFinite(pShtMt) || pShtMt < 0) {
    return { ok: false, error: 'Net Weight and P/SHT must be valid non-negative weights in M.T.' };
  }
  const grossWt = roundDecimal(netWt + pShtMt, 3);

  const colourCode = dispatch.colour_code ? String(dispatch.colour_code).trim() : '';
  if (colourCode && !(GOVERNMENT_COLOUR_CODES as readonly string[]).includes(colourCode)) {
    return { ok: false, error: 'Colour Code / PCSO must be one of: Red, Black, Blue, Blue Red, Blue Black, Black Red.' };
  }

  const handlingType = b.handling_charge_type ? String(b.handling_charge_type).trim() : '';
  let handlingVal = Number(b.handling_charge_val) || 0;
  if (handlingType && Object.hasOwn(HANDLING_TRANSPORT_RATES, handlingType)) {
    handlingVal = HANDLING_TRANSPORT_RATES[handlingType as keyof typeof HANDLING_TRANSPORT_RATES];
  } else if (!handlingType) {
    handlingVal = 0;
  }

  const brandingCharge = saleChannel === 'Government' ? 50 : Number(b.branding_charge_ps) || 0;

  return {
    ok: true,
    packingQty,
    packingUnit: canonicalMeasurement,
    noOfUnit,
    unitName: canonicalPhysical,
    quantityMyp,
    quantityUnit: canonicalMeasurement,
    netWt,
    pShtMt,
    grossWt,
    handlingType: handlingType || null,
    handlingVal,
    brandingCharge,
  };
}

veloraRouter.post('/tax-invoices', requirePermission('VELORA_TAX_INVOICE', 'add'), (req: VeloraRequest, res) => {
  const db = getDb();
  const b = (req.body || {}) as Record<string, unknown>;
  const dispatch = readInvoiceDispatchDetails(b.dispatch_details);
  const rawSaleType = String(b.sale_channel || 'Local');
  const saleChannel = rawSaleType === 'Local' ? 'Domestic' : ['Domestic', 'Export', 'Government'].includes(rawSaleType) ? rawSaleType : 'Domestic';

  const validated = validateTaxInvoiceFields(db, b, dispatch, saleChannel);
  if (!validated.ok) {
    res.status(400).json({ error: validated.error });
    return;
  }

  const defaultPrefix =
    saleChannel === 'Export' ? 'EXP/26-27/' : saleChannel === 'Government' ? 'JC/26-27/' : 'GH/26-27/';
  const docNo = String(b.document_number || '').trim() || nextSeqCode('sales_invoices', 'document_number', defaultPrefix, 4);
  const id = `inv-${crypto.randomUUID().slice(0, 8)}`;

  const customerId =
    (b.customer_id as string) ||
    (db.prepare(`SELECT id FROM customers LIMIT 1`).get() as { id: string } | undefined)?.id;
  if (!customerId) {
    res.status(400).json({ error: 'Please select a Customer (F11) or add a Customer in Customer Master before creating a Tax Invoice.' });
    return;
  }
  const custRow = db.prepare(`SELECT id, name, gst_state_code, rate_basis FROM customers WHERE id = ?`).get(customerId) as
    | { id: string; name: string; gst_state_code: string | null; rate_basis: string | null }
    | undefined;
  if (!custRow) {
    res.status(400).json({ error: 'Selected Customer was not found in Customer Master.' });
    return;
  }
  const productId =
    (b.product_id as string) ||
    (db.prepare(`SELECT id FROM products WHERE status = 'Active' ORDER BY CASE WHEN code GLOB '[0-9]*' THEN CAST(code AS INTEGER) ELSE 999999 END ASC LIMIT 1`).get() as { id: string } | undefined)?.id;
  if (!productId) {
    res.status(400).json({ error: 'Please select an active Quality / Product (F11) before creating a Tax Invoice.' });
    return;
  }
  const invDate = String(b.invoice_date || new Date().toISOString().slice(0, 10));

  const partyName = b.party_name !== undefined && String(b.party_name) !== '' ? String(b.party_name) : (custRow?.name || null);
  const shippingPartyName = partyName;
  const buyerStateCode = b.party_state_code !== undefined && String(b.party_state_code).trim() !== ''
    ? String(b.party_state_code).trim()
    : (custRow?.gst_state_code || null);
  if (!dispatch.shipping_state_code && buyerStateCode) {
    dispatch.shipping_state_code = buyerStateCode;
  }
  const allocationNo = b.allocation_no !== undefined && b.allocation_no !== null && String(b.allocation_no) !== ''
    ? String(b.allocation_no)
    : null;

  const netWt = validated.netWt;
  const rateVal = Number(b.rate_value) || 0;
  const ratePct = (Number(b.rate_type_pct) || 100) / 100;
  const rateBasis =
    b.rate_basis !== undefined && String(b.rate_basis).trim() !== ''
      ? normalizeRateBasis(b.rate_basis)
      : normalizeRateBasis(custRow?.rate_basis);
  const rateUom = optStr(b.rate_uom);
  const unitEntries = loadActiveUnitEntries(db);
  const valuation = computeTaxInvoiceMaterialValuation({
    rateBasis,
    rateUom,
    packingQty: validated.packingQty,
    packingUnit: validated.packingUnit,
    noOfUnit: validated.noOfUnit,
    unitName: validated.unitName,
    quantityMyp: validated.quantityMyp,
    netWeightMt: netWt,
    pShtMt: validated.pShtMt,
    rateValue: rateVal,
    rateTypePct: ratePct * 100,
    saleChannel,
    totalDollar: Number(b.total_dollar) || 0,
    conversionRate: Number(b.conversion_rate) || 1,
    unitEntries,
  });
  const matVal = b.material_value !== undefined || b.gross_value_inr !== undefined
    ? (Number(b.material_value ?? b.gross_value_inr) || 0)
    : valuation.materialValue;
  const pShtVal = b.p_sht_value !== undefined ? (Number(b.p_sht_value) || 0) : valuation.pShtValue;
  const otherSigned = String(b.other_charges_sign || '+') === '-' ? -(Number(b.other_charges_val) || 0) : (Number(b.other_charges_val) || 0);
  const discountAmt = Number(b.discount_amount) || 0;
  const taxable = b.taxable_value_inr !== undefined
    ? (Number(b.taxable_value_inr) || 0)
    : roundDecimal(Math.max(0, matVal + pShtVal + validated.handlingVal + otherSigned - discountAmt), 2);
  const cgst = Number(b.cgst_inr) || 0;
  const sgst = Number(b.sgst_inr) || 0;
  const igst = Number(b.igst_inr) || 0;
  const tcs = Number(b.tcs_amount) || 0;
  const totalInv = Number(b.total_invoice_inr) || roundDecimal(taxable + cgst + sgst + igst + tcs, 2);

  runInTransaction(() => {
    db.prepare(
      `INSERT INTO sales_invoices (
        id, company_id, mill_id, financial_year_id, document_number, invoice_date, due_date, sale_channel,
        customer_id, product_id, hsn_code, billed_qty_mt, rate_per_mt, currency, exchange_rate,
        gross_value_inr, discount_value_inr, taxable_value_inr, cgst_inr, sgst_inr, igst_inr,
        total_invoice_inr, outstanding_inr, status, created_by,
        is_nafed, lorry_pass_no, lorry_pass_date, proforma_inv_no, proforma_inv_date, our_bill,
        party_contract_no, party_contract_date, our_contract_no, our_contract_date,
        pcso_no, order_qlty, pcso_date, party_name, party_gstin, party_state_code, party_address, party_city, party_state,
        shipping_party_name, shipping_address, broker_name, broker_gstin, broker_state_code,
        quality_name, packing_code, packing_name, packing_qty, packing_unit, allocation_no,
        no_of_unit, unit_name, quantity_myp, quantity_unit,
        net_weight_mt, p_sht_mt, gross_weight_mt, p_sht_value, rate_value, rate_type_pct, rate_basis, rate_uom, material_value,
        handling_charge_type, handling_charge_val, other_charges_sign, other_charges_val,
        total_dollar, conversion_rate, branding_charge_ps, discount_amount, fob_value,
        cgst_pct, sgst_pct, igst_pct, tcs_amount, last_mod_date, is_misc, remarks,
        ${invoiceDispatchFields.map(({ key }) => key).join(', ')}
      ) VALUES (
        ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Posted', ?,
        ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
        ${invoiceDispatchFields.map(() => '?').join(', ')}
      )`
    ).run(
      id, COMPANY_ID, MILL_ID, FY_ID, docNo, invDate, invDate, saleChannel,
      customerId, productId, String(b.hsn_code || '63051040'), netWt, Number(b.rate_value) || 0,
      saleChannel === 'Export' ? 'USD' : 'INR', Number(b.conversion_rate) || 1,
      matVal, discountAmt, taxable, cgst, sgst, igst, totalInv, totalInv, req.user!.username,
      b.is_nafed ? 1 : 0, optStr(b.lorry_pass_no), optStr(b.lorry_pass_date), optStr(b.proforma_inv_no), optStr(b.proforma_inv_date), optStr(b.our_bill),
      optStr(b.party_contract_no), optStr(b.party_contract_date), optStr(b.our_contract_no), optStr(b.our_contract_date),
      optStr(b.pcso_no), optStr(b.order_qlty), optStr(b.pcso_date), partyName, optStr(b.party_gstin), buyerStateCode,
      optStr(b.party_address), optStr(b.party_city), optStr(b.party_state), shippingPartyName, optStr(b.shipping_address),
      optStr(b.broker_name), optStr(b.broker_gstin), optStr(b.broker_state_code), optStr(b.quality_name),
      optStr(b.packing_code), optStr(b.packing_name), validated.packingQty, validated.packingUnit, allocationNo,
      validated.noOfUnit, validated.unitName, validated.quantityMyp, validated.quantityUnit,
      netWt, validated.pShtMt, validated.grossWt, pShtVal,
      rateVal, Number(b.rate_type_pct) || 100, rateBasis, rateUom ?? valuation.effectiveRateUom, matVal,
      validated.handlingType, validated.handlingVal, String(b.other_charges_sign || '+'), Number(b.other_charges_val) || 0,
      Number(b.total_dollar) || 0, Number(b.conversion_rate) || 1, validated.brandingCharge, discountAmt, Number(b.fob_value) || 0,
      Number(b.cgst_pct) || 0, Number(b.sgst_pct) || 0, Number(b.igst_pct) || 0, tcs,
      `${invDate} ${new Date().toTimeString().slice(0, 5)}`, b.is_misc ? 1 : 0, String(b.remarks ?? ''),
      ...invoiceDispatchFields.map(({ key }) => dispatch[key] ?? null)
    );

    db.prepare(
      `UPDATE customers
       SET cumulative_sale_inr = COALESCE(cumulative_sale_inr, 0) + ?,
           is_above_50l = CASE WHEN (COALESCE(cumulative_sale_inr, 0) + ?) >= 5000000 THEN 1 ELSE is_above_50l END
       WHERE id = ?`
    ).run(totalInv, totalInv, customerId);

    syncSavedTransporter(db, dispatch);
    syncSavedPackingMaster(db, validated.packingUnit, optStr(b.packing_name), validated.packingQty);
  });

  writeAuditLog({ userId: req.user!.id, username: req.user!.username, action: 'CREATE', moduleCode: 'VELORA_TAX_INVOICE', recordId: id, documentNumber: docNo, requestId: req.requestId });
  res.status(201).json(db.prepare(`SELECT * FROM sales_invoices WHERE id = ?`).get(id));
});

veloraRouter.put('/tax-invoices/:id', requirePermission('VELORA_TAX_INVOICE', 'edit'), (req: VeloraRequest, res) => {
  const db = getDb();
  const existing = db
    .prepare(`SELECT id, sale_channel, customer_id, party_name, allocation_no, packing_unit, unit_name, quantity_unit, rate_basis, rate_uom FROM sales_invoices WHERE id = ?`)
    .get(req.params.id) as
    | { id: string; sale_channel: string; customer_id: string; party_name: string | null; allocation_no: string | null; packing_unit: string | null; unit_name: string | null; quantity_unit: string | null; rate_basis: string | null; rate_uom: string | null }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Tax Invoice not found.' });
    return;
  }

  const b = (req.body || {}) as Record<string, unknown>;
  const dispatch = readInvoiceDispatchDetails(b.dispatch_details);
  const rawSaleType = b.sale_channel ? String(b.sale_channel) : existing.sale_channel;
  const saleChannel = rawSaleType === 'Local' ? 'Domestic' : ['Domestic', 'Export', 'Government'].includes(rawSaleType) ? rawSaleType : existing.sale_channel;

  const validated = validateTaxInvoiceFields(db, b, dispatch, saleChannel, existing);
  if (!validated.ok) {
    res.status(400).json({ error: validated.error });
    return;
  }

  const targetCustomerId = (b.customer_id as string) || existing.customer_id;
  const custRow = db.prepare(`SELECT name FROM customers WHERE id = ?`).get(targetCustomerId) as { name: string } | undefined;
  const partyName = b.party_name !== undefined && String(b.party_name) !== ''
    ? String(b.party_name)
    : (existing.party_name || custRow?.name || null);
  const shippingPartyName = partyName;
  const allocationNo = b.allocation_no === undefined
    ? existing.allocation_no
    : String(b.allocation_no ?? '') === ''
    ? null
    : String(b.allocation_no);

  const invDate = String(b.invoice_date || new Date().toISOString().slice(0, 10));
  const netWt = validated.netWt;
  const rateVal = Number(b.rate_value) || 0;
  const ratePct = (Number(b.rate_type_pct) || 100) / 100;
  const rateBasis =
    b.rate_basis !== undefined && String(b.rate_basis).trim() !== ''
      ? normalizeRateBasis(b.rate_basis)
      : normalizeRateBasis(existing.rate_basis);
  const rateUom = b.rate_uom === undefined ? existing.rate_uom : optStr(b.rate_uom);
  const unitEntries = loadActiveUnitEntries(db);
  const valuation = computeTaxInvoiceMaterialValuation({
    rateBasis,
    rateUom,
    packingQty: validated.packingQty,
    packingUnit: validated.packingUnit,
    noOfUnit: validated.noOfUnit,
    unitName: validated.unitName,
    quantityMyp: validated.quantityMyp,
    netWeightMt: netWt,
    pShtMt: validated.pShtMt,
    rateValue: rateVal,
    rateTypePct: ratePct * 100,
    saleChannel,
    totalDollar: Number(b.total_dollar) || 0,
    conversionRate: Number(b.conversion_rate) || 1,
    unitEntries,
  });
  const matVal = b.material_value !== undefined || b.gross_value_inr !== undefined
    ? (Number(b.material_value ?? b.gross_value_inr) || 0)
    : valuation.materialValue;
  const pShtVal = b.p_sht_value !== undefined ? (Number(b.p_sht_value) || 0) : valuation.pShtValue;
  const otherSigned = String(b.other_charges_sign || '+') === '-' ? -(Number(b.other_charges_val) || 0) : (Number(b.other_charges_val) || 0);
  const discountAmt = Number(b.discount_amount) || 0;
  const taxable = b.taxable_value_inr !== undefined
    ? (Number(b.taxable_value_inr) || 0)
    : roundDecimal(Math.max(0, matVal + pShtVal + validated.handlingVal + otherSigned - discountAmt), 2);
  const cgst = Number(b.cgst_inr) || 0;
  const sgst = Number(b.sgst_inr) || 0;
  const igst = Number(b.igst_inr) || 0;
  const tcs = Number(b.tcs_amount) || 0;
  const totalInv = Number(b.total_invoice_inr) || roundDecimal(taxable + cgst + sgst + igst + tcs, 2);

  db.prepare(
    `UPDATE sales_invoices SET
      sale_channel = ?, invoice_date = ?, is_nafed = ?, lorry_pass_no = ?, lorry_pass_date = ?, proforma_inv_no = ?, proforma_inv_date = ?,
      our_bill = ?, party_contract_no = ?, party_contract_date = ?, our_contract_no = ?, our_contract_date = ?,
      pcso_no = ?, order_qlty = ?, pcso_date = ?, customer_id = COALESCE(?, customer_id),
      party_name = ?, party_gstin = ?, party_state_code = ?, party_address = ?, party_city = ?, party_state = ?,
      shipping_party_name = ?, shipping_address = ?, broker_name = ?, broker_gstin = ?, broker_state_code = ?,
      product_id = COALESCE(?, product_id), quality_name = ?, hsn_code = ?, packing_code = ?, packing_name = ?,
      packing_qty = ?, packing_unit = ?, allocation_no = ?,
      no_of_unit = ?, unit_name = ?, quantity_myp = ?, quantity_unit = ?, billed_qty_mt = ?, net_weight_mt = ?, p_sht_mt = ?,
      gross_weight_mt = ?, p_sht_value = ?, rate_per_mt = ?, rate_value = ?, rate_type_pct = ?, rate_basis = ?, rate_uom = ?,
      gross_value_inr = ?, material_value = ?, handling_charge_type = ?, handling_charge_val = ?,
      other_charges_sign = ?, other_charges_val = ?, total_dollar = ?, conversion_rate = ?,
      branding_charge_ps = ?, discount_amount = ?, fob_value = ?, taxable_value_inr = ?,
      cgst_pct = ?, cgst_inr = ?, sgst_pct = ?, sgst_inr = ?, igst_pct = ?, igst_inr = ?, tcs_amount = ?,
      total_invoice_inr = ?, last_mod_date = ?, remarks = COALESCE(?, remarks),
      ${invoiceDispatchFields.map(({ key }) => `${key} = CASE WHEN ? THEN ? ELSE ${key} END`).join(', ')}
     WHERE id = ?`
  ).run(
    saleChannel, invDate, b.is_nafed ? 1 : 0, optStr(b.lorry_pass_no), optStr(b.lorry_pass_date), optStr(b.proforma_inv_no), optStr(b.proforma_inv_date),
    optStr(b.our_bill), optStr(b.party_contract_no), optStr(b.party_contract_date), optStr(b.our_contract_no), optStr(b.our_contract_date),
    optStr(b.pcso_no), optStr(b.order_qlty), optStr(b.pcso_date), optStr(b.customer_id),
    partyName, optStr(b.party_gstin), optStr(b.party_state_code), optStr(b.party_address), optStr(b.party_city), optStr(b.party_state),
    shippingPartyName, optStr(b.shipping_address), optStr(b.broker_name), optStr(b.broker_gstin), optStr(b.broker_state_code),
    optStr(b.product_id), optStr(b.quality_name), String(b.hsn_code || '63051040'), optStr(b.packing_code), optStr(b.packing_name),
    validated.packingQty, validated.packingUnit, allocationNo,
    validated.noOfUnit, validated.unitName, validated.quantityMyp, validated.quantityUnit, netWt, netWt, validated.pShtMt,
    validated.grossWt, pShtVal, rateVal, rateVal, Number(b.rate_type_pct) || 100, rateBasis, rateUom ?? valuation.effectiveRateUom,
    matVal, matVal, validated.handlingType, validated.handlingVal,
    String(b.other_charges_sign || '+'), Number(b.other_charges_val) || 0, Number(b.total_dollar) || 0, Number(b.conversion_rate) || 1,
    validated.brandingCharge, discountAmt, Number(b.fob_value) || 0, taxable,
    Number(b.cgst_pct) || 0, cgst, Number(b.sgst_pct) || 0, sgst, Number(b.igst_pct) || 0, igst, tcs,
    totalInv, `${invDate} ${new Date().toTimeString().slice(0, 5)}`, b.remarks === undefined ? null : String(b.remarks ?? ''),
    ...invoiceDispatchFields.flatMap(({ key }) => [b.dispatch_details === undefined ? 0 : 1, dispatch[key] ?? null]),
    req.params.id
  );
  if (b.dispatch_details !== undefined) {
    syncSavedTransporter(db, dispatch);
  }
  syncSavedPackingMaster(db, validated.packingUnit, optStr(b.packing_name), validated.packingQty);
  res.json(db.prepare(`SELECT * FROM sales_invoices WHERE id = ?`).get(req.params.id));
});

veloraRouter.delete('/tax-invoices/:id', requirePermission('VELORA_TAX_INVOICE', 'delete'), (req: VeloraRequest, res) => {
  const db = getDb();
  const inv = db
    .prepare(`SELECT id, document_number FROM sales_invoices WHERE id = ? AND COALESCE(is_deleted, 0) = 0`)
    .get(req.params.id) as { id: string; document_number: string } | undefined;
  if (!inv) {
    res.status(404).json({ error: 'Tax Invoice not found.' });
    return;
  }
  const rawReason = String(req.body?.remarks || req.body?.delete_reason || '').trim();
  const reason = (rawReason || 'Deleted via Tax Invoice Entry').slice(0, 200);
  db.prepare(
    `UPDATE sales_invoices SET is_deleted = 1, delete_reason = ?, status = 'Cancelled', last_mod_date = datetime('now') WHERE id = ?`
  ).run(reason, req.params.id);
  writeAuditLog({
    userId: req.user!.id,
    username: req.user!.username,
    action: 'DELETE',
    moduleCode: 'VELORA_TAX_INVOICE',
    recordId: req.params.id,
    documentNumber: inv.document_number,
    reason,
    requestId: req.requestId,
  });
  res.json({ ok: true });
});

veloraRouter.post('/tax-invoices/:id/delete', requirePermission('VELORA_INV_DELETE', 'delete'), (req: VeloraRequest, res) => {
  const db = getDb();
  const remarks = String(req.body?.remarks || '').trim();
  if (!remarks) {
    res.status(400).json({ error: 'Delete remarks (max 200 characters) are mandatory.' });
    return;
  }
  if (remarks.length > 200) {
    res.status(400).json({ error: 'Remarks must not exceed 200 characters.' });
    return;
  }
  const inv = db.prepare(`SELECT document_number FROM sales_invoices WHERE id = ?`).get(req.params.id) as { document_number: string } | undefined;
  if (!inv) {
    res.status(404).json({ error: 'Tax Invoice not found.' });
    return;
  }
  db.prepare(`UPDATE sales_invoices SET is_deleted = 1, delete_reason = ?, status = 'Cancelled', last_mod_date = datetime('now') WHERE id = ?`).run(
    remarks,
    req.params.id
  );
  writeAuditLog({
    userId: req.user!.id,
    username: req.user!.username,
    action: 'DELETE',
    moduleCode: 'VELORA_INV_DELETE',
    recordId: req.params.id,
    documentNumber: inv.document_number,
    reason: remarks,
    requestId: req.requestId,
  });
  res.json({ ok: true });
});

// WayBill Entry
veloraRouter.get('/waybills', requirePermission('VELORA_WAYBILL', 'view'), (req, res) => {
  const db = getDb();
  const q = String(req.query.q || '').trim().toLowerCase();
  const rows = db
    .prepare(
      `SELECT id, document_number AS taxinvoice_no, invoice_date AS taxinvoice_date, waybill_no
       FROM sales_invoices
       WHERE COALESCE(is_deleted, 0) = 0
       ORDER BY invoice_date DESC, document_number ASC`
    )
    .all() as Array<{ id: string; taxinvoice_no: string; taxinvoice_date: string; waybill_no: string | null }>;

  const filtered = q ? rows.filter((r) => r.taxinvoice_no.toLowerCase().includes(q) || (r.waybill_no || '').toLowerCase().includes(q)) : rows;
  res.json({ rows: filtered });
});

veloraRouter.post('/waybills', requirePermission('VELORA_WAYBILL', 'edit'), (req: VeloraRequest, res) => {
  const db = getDb();
  const taxInvNo = String(req.body?.taxinvoice_no || '').trim();
  const waybillNo = String(req.body?.waybill_no || '').trim();
  if (!taxInvNo || !/^\d{12}$/.test(waybillNo)) {
    res.status(400).json({ error: 'Enter a Tax Invoice No and a 12-digit e-Way Bill number.' });
    return;
  }
  const result = db.prepare(`UPDATE sales_invoices SET waybill_no = ?, eway_bill_status = 'Recorded' WHERE document_number = ? AND COALESCE(is_deleted, 0) = 0`).run(waybillNo, taxInvNo);
  if (result.changes === 0) {
    res.status(404).json({ error: `Tax Invoice "${taxInvNo}" not found.` });
    return;
  }
  writeAuditLog({ userId: req.user!.id, username: req.user!.username, action: 'UPDATE', moduleCode: 'VELORA_WAYBILL', documentNumber: taxInvNo, newValue: waybillNo, requestId: req.requestId });
  res.json({ ok: true, taxinvoice_no: taxInvNo, waybill_no: waybillNo });
});

// =========================================================================
// 6. PCSO ORDER ENTRY
// =========================================================================
veloraRouter.get('/pcso-orders', requirePermission('VELORA_PCSO_ENTRY', 'view'), (_req, res) => {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT g.*, p.name AS quality_name, p.code AS product_code
       FROM government_orders g
       LEFT JOIN products p ON p.id = g.product_id
       WHERE COALESCE(g.is_deleted, 0) = 0
       ORDER BY g.order_date DESC`
    )
    .all();
  res.json({ rows });
});

veloraRouter.post('/pcso-orders', requirePermission('VELORA_PCSO_ENTRY', 'add'), (req: VeloraRequest, res) => {
  const db = getDb();
  const b = req.body || {};
  const pcsoNo = String(b.jco_indent_number || '').trim();
  if (!pcsoNo) {
    res.status(400).json({ error: 'PCSO No is required.' });
    return;
  }
  const prod = db.prepare(`SELECT id FROM products WHERE id = ? OR name = ? LIMIT 1`).get(b.product_id || '', b.quality_name || '') as { id: string } | undefined
    || (db.prepare(`SELECT id FROM products WHERE status = 'Active' ORDER BY CASE WHEN code GLOB '[0-9]*' THEN CAST(code AS INTEGER) ELSE 999999 END ASC LIMIT 1`).get() as { id: string } | undefined);
  if (!prod) {
    res.status(400).json({ error: 'Please select an active Quality / Product before creating a PCSO Order.' });
    return;
  }
  const qtyBales = Number(b.allocated_bales ?? b.quantity) || 0;
  const qtyMt = roundDecimal((qtyBales * 290) / 1000, 2);
  const price = Number(b.rate_per_mt_inr ?? b.price) || 0;
  const id = `gov-${crypto.randomUUID().slice(0, 8)}`;
  const docNo = nextSeqCode('government_orders', 'document_number', 'PCSO/26-27/', 6);

  db.prepare(
    `INSERT INTO government_orders (
      id, company_id, mill_id, document_number, jco_indent_number, allocation_month, agency_name, consignee_name,
      product_id, order_date, delivery_deadline, allocated_bales, bags_per_bale, allocated_bags,
      ordered_qty_mt, pending_qty_mt, rate_per_mt_inr, total_value_inr,
      quality_type, indentor, jute_linkage, delivery_mode, extension_date, mill_name, colour_code, status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 500, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Active')`
  ).run(
    id, COMPANY_ID, MILL_ID, docNo, pcsoNo, String(b.order_date || '2026-12-01').slice(0, 7),
    String(b.agency_name || 'Food Corporation of India'), String(b.agency_name || 'Depot'), prod.id,
    String(b.order_date || new Date().toISOString().slice(0, 10)),
    String(b.delivery_deadline || '2027-01-31'), qtyBales, qtyBales * 500, qtyMt, qtyMt, price, roundDecimal(qtyMt * price, 2),
    String(b.quality_type || 'B'), b.indentor || null, b.jute_linkage || null, String(b.delivery_mode || 'Road'),
    b.extension_date || null, String(b.mill_name || 'BALLY JUTE COMPANY LTD.'), b.colour_code || null
  );
  res.status(201).json(db.prepare(`SELECT * FROM government_orders WHERE id = ?`).get(id));
});

veloraRouter.put('/pcso-orders/:id', requirePermission('VELORA_PCSO_ENTRY', 'edit'), (req: VeloraRequest, res) => {
  const db = getDb();
  const b = req.body || {};
  const qtyBales = Number(b.allocated_bales ?? b.quantity) || 0;
  const qtyMt = roundDecimal((qtyBales * 290) / 1000, 2);
  const price = Number(b.rate_per_mt_inr ?? b.price) || 0;

  db.prepare(
    `UPDATE government_orders SET
      jco_indent_number = ?, order_date = ?, allocated_bales = ?, ordered_qty_mt = ?, pending_qty_mt = ?,
      rate_per_mt_inr = ?, total_value_inr = ?, quality_type = ?, indentor = ?, jute_linkage = ?,
      agency_name = ?, delivery_mode = ?, delivery_deadline = ?, extension_date = ?, mill_name = ?, colour_code = ?
     WHERE id = ?`
  ).run(
    String(b.jco_indent_number || ''), String(b.order_date || ''), qtyBales, qtyMt, qtyMt,
    price, roundDecimal(qtyMt * price, 2), String(b.quality_type || 'B'), b.indentor || null, b.jute_linkage || null,
    String(b.agency_name || ''), String(b.delivery_mode || 'Road'), String(b.delivery_deadline || ''),
    b.extension_date || null, String(b.mill_name || 'BALLY JUTE COMPANY LTD.'), b.colour_code || null, req.params.id
  );
  res.json(db.prepare(`SELECT * FROM government_orders WHERE id = ?`).get(req.params.id));
});

veloraRouter.delete('/pcso-orders/:id', requirePermission('VELORA_PCSO_ENTRY', 'delete'), (req: VeloraRequest, res) => {
  const db = getDb();
  const existing = db
    .prepare(`SELECT id, document_number, jco_indent_number FROM government_orders WHERE id = ? AND COALESCE(is_deleted, 0) = 0`)
    .get(req.params.id) as { id: string; document_number: string; jco_indent_number: string } | undefined;
  if (!existing) {
    res.status(404).json({ error: 'PCSO Order not found.' });
    return;
  }
  const reason = String(req.body?.delete_reason || 'Deleted via PCSO Order Entry').trim().slice(0, 200);
  db.prepare(`UPDATE government_orders SET is_deleted = 1, delete_reason = ?, status = 'Cancelled' WHERE id = ?`).run(
    reason,
    req.params.id
  );
  writeAuditLog({
    userId: req.user!.id,
    username: req.user!.username,
    action: 'DELETE',
    moduleCode: 'VELORA_PCSO_ENTRY',
    recordId: req.params.id,
    documentNumber: existing.jco_indent_number || existing.document_number,
    reason,
    requestId: req.requestId,
  });
  res.json({ ok: true });
});

// =========================================================================
// 7. IW ENTRY & CONTAINER RENT ENTRY
// =========================================================================
veloraRouter.get('/iw-entries', requirePermission('VELORA_IW_ENTRY', 'view'), (req, res) => {
  const db = getDb();
  const fromDate = String(req.query.fromDate || '').trim();
  const toDate = String(req.query.toDate || '').trim();
  const iwNo = String(req.query.iwNo || '').trim().toLowerCase();
  const invNo = String(req.query.invNo || '').trim().toLowerCase();

  const rows = db.prepare(`SELECT * FROM iw_entries ORDER BY inv_date DESC, inv_no ASC`).all() as Array<Record<string, unknown>>;
  const filtered = rows.filter((r) => {
    const d = String(r.inv_date || '');
    if (fromDate && d < fromDate) return false;
    if (toDate && d > toDate) return false;
    if (iwNo && !String(r.iw_no || '').toLowerCase().includes(iwNo)) return false;
    if (invNo && !String(r.inv_no || '').toLowerCase().includes(invNo)) return false;
    return true;
  });
  res.json({ rows: filtered });
});

veloraRouter.post('/iw-entries/batch', requirePermission('VELORA_IW_ENTRY', 'edit'), (req: VeloraRequest, res) => {
  const db = getDb();
  const rows = Array.isArray(req.body?.rows) ? (req.body.rows as Array<Record<string, unknown>>) : [];
  runInTransaction(() => {
    for (const r of rows) {
      db.prepare(
        `UPDATE iw_entries SET
          iw_tax_inv1 = ?, iw_tax_date = ?, iw_value = ?,
          container_inv_no = ?, container_inv_date = ?, container_value = ?, cont_reverse = ?,
          updated_at = datetime('now')
         WHERE id = ?`
      ).run(
        String(r.iw_tax_inv1 || ''), String(r.iw_tax_date || ''), Number(r.iw_value) || 0,
        String(r.container_inv_no || ''), String(r.container_inv_date || ''), Number(r.container_value) || 0, Number(r.cont_reverse) || 0,
        String(r.id)
      );
    }
  });
  res.json({ ok: true, updated: rows.length });
});

// =========================================================================
// 8. FREIGHT ENTRY
// =========================================================================
veloraRouter.get('/freight-entries', requirePermission('VELORA_FREIGHT', 'view'), (_req, res) => {
  const db = getDb();
  const rows = db.prepare(`SELECT * FROM freight_entries ORDER BY created_at DESC`).all() as Array<Record<string, unknown>>;
  res.json({
    rows: rows.map((r) => ({ ...r, lines: JSON.parse(String(r.lines_json || '[]')) })),
  });
});

veloraRouter.post('/freight-entries', requirePermission('VELORA_FREIGHT', 'add'), (req: VeloraRequest, res) => {
  const db = getDb();
  const b = req.body || {};
  const id = b.id || `frt-${crypto.randomUUID().slice(0, 8)}`;
  const lines = Array.isArray(b.lines) ? b.lines : [];

  db.prepare(
    `INSERT OR REPLACE INTO freight_entries (
      id, company_id, iw_no, iw_tax_invoice_no, iw_tax_invoice_date, no_of_cont,
      total_value, total_cgst, total_sgst, total_reverse_value, lines_json, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))`
  ).run(
    id, COMPANY_ID, String(b.iw_no || ''), String(b.iw_tax_invoice_no || ''),
    String(b.iw_tax_invoice_date || new Date().toISOString().slice(0, 10)),
    Number(b.no_of_cont) || 1, Number(b.total_value) || 0, Number(b.total_cgst) || 0,
    Number(b.total_sgst) || 0, Number(b.total_reverse_value) || 0, JSON.stringify(lines)
  );
  res.status(201).json({ ok: true, id });
});

// =========================================================================
// 9. JC TDS (GSTR7) RECEIVED ENTRY
// =========================================================================
veloraRouter.get('/jc-tds', requirePermission('VELORA_JC_TDS', 'view'), (req, res) => {
  const db = getDb();
  const year = req.query.year ? Number(req.query.year) : null;
  const month = req.query.month ? Number(req.query.month) : null;
  const rows = db.prepare(`SELECT * FROM jc_tds_entries ORDER BY tds_year DESC, tds_month DESC`).all() as Array<Record<string, unknown>>;
  const filtered = rows.filter((r) => (!year || Number(r.tds_year) === year) && (!month || Number(r.tds_month) === month));
  res.json({ rows: filtered });
});

veloraRouter.post('/jc-tds', requirePermission('VELORA_JC_TDS', 'add'), (req: VeloraRequest, res) => {
  const db = getDb();
  const b = req.body || {};
  const id = b.id || `jctds-${crypto.randomUUID().slice(0, 8)}`;
  const cgst = Number(b.tds_cgst) || 0;
  const sgst = Number(b.tds_sgst) || 0;
  const igst = Number(b.tds_igst) || 0;
  const total = Number(b.total_amount) || roundDecimal(cgst + sgst + igst, 2);

  db.prepare(
    `INSERT OR REPLACE INTO jc_tds_entries (
      id, company_id, group_name, group_code, gstn_no, tds_year, tds_month, last_date_of_month,
      taxable_value, tds_cgst, tds_sgst, tds_igst, total_amount, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))`
  ).run(
    id, COMPANY_ID, String(b.group_name || ''), String(b.group_code || ''), String(b.gstn_no || ''),
    Number(b.tds_year) || 2026, Number(b.tds_month) || 11, String(b.last_date_of_month || '2026-11-30'),
    Number(b.taxable_value) || 0, cgst, sgst, igst, total
  );
  res.status(201).json(db.prepare(`SELECT * FROM jc_tds_entries WHERE id = ?`).get(id));
});

// =========================================================================
// 10. EXPORT ARN NO ENTRY
// =========================================================================
veloraRouter.get('/export-arns', requirePermission('VELORA_EXPORT_ARN', 'view'), (_req, res) => {
  const db = getDb();
  res.json({ rows: db.prepare(`SELECT * FROM export_arn_entries ORDER BY effective_date DESC`).all() });
});

veloraRouter.post('/export-arns', requirePermission('VELORA_EXPORT_ARN', 'add'), (req: VeloraRequest, res) => {
  const db = getDb();
  const b = req.body || {};
  const arnNo = String(b.arn_no || '').trim().toUpperCase();
  const effDate = String(b.effective_date || '').trim();
  if (!arnNo || !effDate) {
    res.status(400).json({ error: 'ARN No and Effective Date are required.' });
    return;
  }
  const id = b.id || `arn-${crypto.randomUUID().slice(0, 8)}`;
  db.prepare(`INSERT OR REPLACE INTO export_arn_entries (id, company_id, arn_no, effective_date, status, updated_at) VALUES (?, ?, ?, ?, 'Active', datetime('now'))`).run(
    id, COMPANY_ID, arnNo, effDate
  );
  res.status(201).json(db.prepare(`SELECT * FROM export_arn_entries WHERE id = ?`).get(id));
});

// =========================================================================
// 11. PACK STOCK ENTRY
// =========================================================================
veloraRouter.get('/pack-stock', requirePermission('VELORA_PACK_STOCK', 'view'), (_req, res) => {
  const db = getDb();
  res.json({ rows: db.prepare(`SELECT * FROM pack_stock_entries ORDER BY stock_date DESC`).all() });
});

veloraRouter.post('/pack-stock', requirePermission('VELORA_PACK_STOCK', 'add'), (req: VeloraRequest, res) => {
  const db = getDb();
  const b = req.body || {};
  const id = b.id || `pkst-${crypto.randomUUID().slice(0, 8)}`;
  db.prepare(
    `INSERT OR REPLACE INTO pack_stock_entries (
      id, company_id, stock_date, quality_group, product_id, quality_name, packing_code, packing_name,
      unit_qty, unit_uom, gross_weight_mt, pack_sheet_weight_mt, quantity_myp, qty_myp_uom, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))`
  ).run(
    id, COMPANY_ID, String(b.stock_date || new Date().toISOString().slice(0, 10)),
    String(b.quality_group || 'Sacking'), b.product_id || null, String(b.quality_name || ''),
    b.packing_code || null, b.packing_name || null, Number(b.unit_qty) || 0, String(b.unit_uom || 'Bales'),
    Number(b.gross_weight_mt) || 0, Number(b.pack_sheet_weight_mt) || 0, Number(b.quantity_myp) || 0, String(b.qty_myp_uom || 'M.Ton')
  );
  res.status(201).json(db.prepare(`SELECT * FROM pack_stock_entries WHERE id = ?`).get(id));
});

// =========================================================================
// 12. PROCESS IRN (TAX INVOICE / MISC SALES / DEBIT & CREDIT NOTE)
// =========================================================================
const IRN_MODULES = {
  invoice: 'VELORA_PROCESS_IRN',
  misc: 'VELORA_PROCESS_MISC_IRN',
  cdn: 'VELORA_PROCESS_CDN_IRN',
} as const;

veloraRouter.get('/irn', (req, res) => {
  const db = getDb();
  const mode = String(req.query.mode || 'invoice');
  const invDate = String(req.query.date || '').trim();
  const fromDate = String(req.query.fromDate || '').trim();
  const toDate = String(req.query.toDate || '').trim();

  const moduleCode = Object.hasOwn(IRN_MODULES, mode) ? IRN_MODULES[mode as keyof typeof IRN_MODULES] : undefined;
  if (!moduleCode) return res.status(400).json({ error: 'Invalid IRN document type.' });
  return requirePermission(moduleCode, 'view')(req, res, () => {
    if (mode === 'cdn') {
      const notes = db
        .prepare(
          `SELECT n.id, n.document_number AS invoice_no, n.note_date AS inv_date, n.reason AS description,
                  1 AS qty, 'NOS' AS uom, n.taxable_amount_inr AS taxable_value,
                  ROUND(n.gst_amount_inr / 2.0, 2) AS cgst, ROUND(n.gst_amount_inr / 2.0, 2) AS sgst, 0 AS igst,
                  0 AS tcs, n.total_amount_inr AS net_value, n.irn_no,
                  CASE WHEN n.irn_no IS NOT NULL THEN 'Recorded' WHEN n.status = 'IRN Processed' THEN 'Legacy reference — verify on portal' ELSE 'Pending' END AS irn_status
           FROM credit_debit_notes n
           ORDER BY n.note_date DESC`
        )
        .all() as Array<Record<string, unknown>>;
      const filtered = notes.filter((n) => (!fromDate || String(n.inv_date) >= fromDate) && (!toDate || String(n.inv_date) <= toDate));
      res.json({ rows: filtered });
      return;
    }

    const invoices = db
      .prepare(
        `SELECT si.id, si.document_number AS invoice_no, si.invoice_date AS inv_date,
                COALESCE(si.quality_name, p.name) AS description, si.billed_qty_mt AS qty, 'M.Ton' AS uom,
                si.taxable_value_inr AS taxable_value, si.cgst_inr AS cgst, si.sgst_inr AS sgst, si.igst_inr AS igst,
                COALESCE(si.tcs_amount, 0) AS tcs, si.total_invoice_inr AS net_value,
                CASE WHEN si.irn_status <> 'Processed' THEN si.irn_no END AS irn_no,
                CASE WHEN si.irn_status = 'Processed' THEN 'Legacy reference — verify on portal' ELSE COALESCE(si.irn_status, 'Pending') END AS irn_status,
                COALESCE(si.is_misc, 0) AS is_misc, c.name AS party_name
         FROM sales_invoices si
         LEFT JOIN products p ON p.id = si.product_id
         LEFT JOIN customers c ON c.id = si.customer_id
         WHERE COALESCE(si.is_deleted, 0) = 0
         ORDER BY si.invoice_date DESC`
      )
      .all() as Array<Record<string, unknown>>;

    const filtered = invoices.filter((r) => {
      if (Boolean(Number(r.is_misc)) !== (mode === 'misc')) return false;
      const d = String(r.inv_date || '');
      if (mode === 'invoice' && invDate && d !== invDate) return false;
      if (mode === 'misc') {
        if (fromDate && d < fromDate) return false;
        if (toDate && d > toDate) return false;
      }
      return true;
    });
    res.json({ rows: filtered });
  });
});

veloraRouter.post('/irn/process', (req: VeloraRequest, res) => {
  const mode = String(req.body?.mode || 'invoice');
  const moduleCode = Object.hasOwn(IRN_MODULES, mode) ? IRN_MODULES[mode as keyof typeof IRN_MODULES] : undefined;
  if (!moduleCode) return res.status(400).json({ error: 'Invalid IRN document type.' });

  return requirePermission(moduleCode, 'edit')(req, res, () => {
    const id = String(req.body?.id || '');
    const irn = String(req.body?.irn_no || '').trim().toLowerCase();
    if (!id || !/^[a-f0-9]{64}$/.test(irn)) {
      return res.status(400).json({ error: 'Select a document and enter the 64-character IRN issued by the portal.' });
    }
    const db = getDb();
    const result = mode === 'cdn'
      ? db.prepare(`UPDATE credit_debit_notes SET irn_no = ? WHERE id = ?`).run(irn, id)
      : db.prepare(`UPDATE sales_invoices SET irn_no = ?, irn_status = 'Recorded', einvoice_status = 'Recorded'
          WHERE id = ? AND COALESCE(is_deleted, 0) = 0 AND COALESCE(is_misc, 0) = ?`).run(irn, id, mode === 'misc' ? 1 : 0);
    if (!result.changes) return res.status(404).json({ error: 'Document not found in this IRN register.' });
    writeAuditLog({ userId: req.user!.id, username: req.user!.username, action: 'UPDATE', moduleCode,
      recordId: id, newValue: irn, requestId: req.requestId });
    res.json({ ok: true });
  });
});

// =========================================================================
// 13. APPLY TDS / TCS (BUYER LIST)
// =========================================================================
veloraRouter.get('/tds-tcs-buyers', requirePermission('VELORA_APPLY_TDS_TCS', 'view'), (req, res) => {
  const db = getDb();
  const q = String(req.query.q || '').trim().toLowerCase();
  const filterFlag = String(req.query.flag || '').trim();

  const rows = db
    .prepare(
      `SELECT c.id, c.code AS buyer_code, c.name AS buyer_name,
              COALESCE(NULLIF(c.cumulative_sale_inr, 0), (SELECT COALESCE(SUM(total_invoice_inr), 0) FROM sales_invoices si WHERE si.customer_id = c.id AND COALESCE(si.is_deleted, 0) = 0)) AS sale,
              COALESCE(c.tds_tcs_flag, 'None') AS tds_tcs_flag,
              c.gstin, c.state
       FROM customers c
       WHERE c.company_id = ?
       ORDER BY c.name ASC`
    )
    .all(COMPANY_ID) as Array<Record<string, unknown>>;

  const filtered = rows.filter((r) => {
    if (q && !String(r.buyer_name).toLowerCase().includes(q) && !String(r.buyer_code).toLowerCase().includes(q)) return false;
    if (filterFlag && filterFlag !== 'Select' && String(r.tds_tcs_flag) !== filterFlag) return false;
    return true;
  });
  res.json({ rows: filtered });
});

veloraRouter.post('/tds-tcs-buyers', requirePermission('VELORA_APPLY_TDS_TCS', 'edit'), (req: VeloraRequest, res) => {
  const db = getDb();
  const customerId = String(req.body?.customer_id || '');
  const flag = String(req.body?.tds_tcs_flag || 'None');
  if (!customerId || !['TCS', 'TDS', 'None'].includes(flag)) {
    res.status(400).json({ error: 'Valid buyer and TCS / TDS / None selection required.' });
    return;
  }
  db.prepare(`UPDATE customers SET tds_tcs_flag = ?, updated_at = datetime('now') WHERE id = ?`).run(flag, customerId);
  writeAuditLog({ userId: req.user!.id, username: req.user!.username, action: 'UPDATE', moduleCode: 'VELORA_APPLY_TDS_TCS', recordId: customerId, newValue: flag, requestId: req.requestId });
  res.json({ ok: true, customer_id: customerId, tds_tcs_flag: flag });
});

// =========================================================================
// 14. TAX INVOICE PRINT (.TXT & WINDOWS MULTI-COPY)
// =========================================================================
veloraRouter.get('/print/tax-invoices', (req, res) => {
  const db = getDb();
  const rawType = String(req.query.saleType || 'Local');
  const rangeExpr = String(req.query.range || '').trim();
  const channel = rawType === 'Local' ? 'Domestic' : ['Domestic', 'Export', 'Government'].includes(rawType) ? rawType : 'Domestic';

  const allInvoices = db
    .prepare(
      `SELECT si.*,
              COALESCE(NULLIF(si.quantity_unit, ''), NULLIF(si.packing_unit, ''), 'Meter') AS quantity_unit,
              COALESCE(NULLIF(si.party_name, ''), c.name) AS party_name,
              COALESCE(NULLIF(si.shipping_party_name, ''), NULLIF(si.party_name, ''), c.name) AS shipping_party_name,
              c.gstin AS cust_gstin, c.address AS cust_address, c.city AS cust_city, c.state AS cust_state,
              p.name AS prod_name, p.hsn_code AS prod_hsn
       FROM sales_invoices si
       LEFT JOIN customers c ON c.id = si.customer_id
       LEFT JOIN products p ON p.id = si.product_id
       WHERE COALESCE(si.is_deleted, 0) = 0 AND si.sale_channel = ?
       ORDER BY si.invoice_date ASC, si.document_number ASC`
    )
    .all(channel) as Array<Record<string, unknown>>;

  const selected = parseInvoiceRangeExpression(rangeExpr, allInvoices);
  const txtLines = selected.map((inv) => {
    const div = '='.repeat(86);
    const packingUnit = String(inv.packing_unit || 'Meter');
    const quantityUnit = String(inv.quantity_unit || packingUnit || 'Meter');
    const quantityVal = Number(inv.quantity_myp || 0) > 0
      ? Number(inv.quantity_myp)
      : roundDecimal(Number(inv.packing_qty || 0) * Number(inv.no_of_unit || 0), 3);
    const packingDisplay = Number(inv.packing_qty || 0) > 0
      ? `${Number(inv.packing_qty)} ${packingUnit}${inv.packing_name ? ` (${String(inv.packing_name)})` : ''}`
      : String(inv.packing_name || '—');
    return [
      div,
      '                        BALLY JUTE COMPANY LIMITED',
      '        5, G. T. Road (North), Bally, Howrah - 711201, West Bengal',
      '               GSTIN: 19AABCB1948E1Z6  |  STATE CODE: 19',
      div,
      `TAX INVOICE NO : ${String(inv.document_number).padEnd(28)} DATE : ${String(inv.invoice_date)}`,
      `SALE TYPE      : ${rawType.toUpperCase().padEnd(28)} LORRY PASS : ${String(inv.lorry_pass_no || '—')}`,
      `CONTRACT NO    : ${String(inv.our_contract_no || '—').padEnd(28)} PROFORMA   : ${String(inv.proforma_inv_no || '—')}`,
      `ALLOCATION NO  : ${String(inv.allocation_no || '—').padEnd(28)} COLOUR/PCSO: ${String(inv.colour_code || '—')}`,
      `BUYER / PARTY  : ${String(inv.party_name || '').padEnd(28)} STATE CODE : ${String(inv.party_state_code || '—')}`,
      `SHIPPING PARTY : ${String(inv.shipping_party_name || inv.party_name || '').padEnd(28)} SHIP STATE : ${String(inv.shipping_state_code || inv.party_state_code || '—')}`,
      `PARTY ADDRESS  : ${String(inv.party_address || inv.cust_address || '—')}`,
      `PARTY GSTIN    : ${String(inv.party_gstin || inv.cust_gstin || 'UNREGISTERED').padEnd(28)} STATE : ${String(inv.party_state || inv.cust_state || '')}`,
      `C.N. NO / DATE : ${String(inv.consignment_no || '—')} (${String(inv.consignment_date || '—')})  |  AR3/AR4 : ${String(inv.ar_no || '—')} (${String(inv.ar_date || '—')})`,
      `QUALITY / HSN  : ${String(inv.quality_name || inv.prod_name || '')} (HSN ${String(inv.hsn_code || inv.prod_hsn || '63051040')})`,
      `PACKING        : ${packingDisplay.padEnd(28)} NO. OF UNIT : ${Number(inv.no_of_unit || 0)} ${String(inv.unit_name || 'Bales')}`,
      `QUANTITY (MYP) : ${`${quantityVal} ${quantityUnit}`.padEnd(28)} RATE BASIS  : ${String(inv.rate_basis || 'Auto')}${inv.rate_uom ? ` (${String(inv.rate_uom)})` : ''}`,
      '-'.repeat(86),
      `NET WT (MT)    : ${Number(inv.net_weight_mt || inv.billed_qty_mt || 0).toFixed(3)}   P/SHT (MT) : ${Number(inv.p_sht_mt || 0).toFixed(3)}   GROSS WT (MT) : ${Number(inv.gross_weight_mt || 0).toFixed(3)}`,
      `RATE           : INR ${Number(inv.rate_value || inv.rate_per_mt || 0).toFixed(2).padEnd(20)} MATERIAL VAL : INR ${Number(inv.material_value || inv.gross_value_inr || 0).toFixed(2)}`,
      `TRANSPORT TYPE : ${String(inv.handling_charge_type || '—').padEnd(18)} HANDLING CHG : INR ${Number(inv.handling_charge_val || 0).toFixed(2)}   BRANDING PRICE : INR ${Number(inv.branding_charge_ps || 0).toFixed(2)}`,
      `TAXABLE VALUE  : INR ${Number(inv.taxable_value_inr || 0).toFixed(2)}`,
      `CGST           : INR ${Number(inv.cgst_inr || 0).toFixed(2)}   SGST : INR ${Number(inv.sgst_inr || 0).toFixed(2)}   IGST : INR ${Number(inv.igst_inr || 0).toFixed(2)}`,
      `TOTAL AMOUNT   : INR ${Number(inv.total_invoice_inr || 0).toFixed(2)}`,
      `WAYBILL NO     : ${String(inv.waybill_no || 'PENDING').padEnd(28)} IRN : ${String((inv.irn_status !== 'Processed' && inv.irn_no) || 'PENDING')}`,
      div,
      '',
    ].join('\n');
  });

  res.json({
    saleType: rawType,
    count: selected.length,
    invoices: selected,
    txtContent: txtLines.join('\n'),
  });
});
