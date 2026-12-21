import { buildInvoice } from '../irpInvoice.ts';
import {
  GOVERNMENT_COLOUR_CODES,
  PACKING_UNITS,
  TAX_INVOICE_QUANTITY_UNITS,
  invoiceDispatchFields,
  readInvoiceDispatchDetails,
  readProformaDetails,
} from '../../shared/proformaDetails.ts';
import crypto from 'node:crypto';
import { Router } from 'express';
import type pg from 'pg';
import {
  buildClassifiedUnitSets,
  computeDefaultPShtMt,
  computeTaxInvoiceBrandingPrice,
  computeTaxInvoiceFobValue,
  computeTaxInvoiceGstSplit,
  computeTaxInvoiceHandlingCharge,
  computeTaxInvoiceMaterialValuation,
  computeTaxInvoiceTaxableAmount,
  isBaleUnit,
  isKgQuantityUnit,
  isUnitRowActive,
  normalizeBuyerStateCode,
  normalizeRateBasis,
  resolveTaxInvoiceQualityType,
  type UnitLookupEntry,
  type UnitMasterRecord,
} from '../../shared/uomCalculations.ts';
import {
  getTableColumnNames,
  query,
  quoteIdentifier,
  resolveActualTableName,
  runInTransaction,
  type SqlParam,
} from '../db/connection.ts';
import { roundDecimal } from '../../shared/formatters.ts';
import {
  asyncHandler,
  hasPermission,
  requireAuth,
  requirePermission,
  writeAuditLog,
  type VeloraRequest,
} from '../security/auth.ts';
import {
  buildQualityLookupMap,
  getDefaultQualityRecord,
  listActiveQualities,
  resolveQualityRecord,
} from '../services/qualityMaster.ts';
import {
  createPackingMasterEntry,
  deletePackingMasterEntry,
  importPackingMasterEntries,
  listActivePackingMaster,
  listPackingMaster,
  mapPackingMasterToPackagingTypes,
  setPackingMasterStatus,
  syncSavedPackingMaster,
  updatePackingMasterEntry,
} from '../services/packingMaster.ts';

export const veloraRouter = Router();
veloraRouter.use(requireAuth);

const COMPANY_ID = 'comp-bjcl';
const MILL_ID = 'mill-bally';
const FY_ID = 'fy-2627';

function getAllowedCompanyIds(req: VeloraRequest): string[] {
  const cIds = req.user?.allowedCompanyIds?.filter(Boolean) || [];
  return cIds.length > 0 ? cIds : [COMPANY_ID];
}

function getWriteCompanyId(req: VeloraRequest): string {
  const allowed = getAllowedCompanyIds(req);
  if (req.user?.default_company_id && allowed.includes(req.user.default_company_id)) {
    return req.user.default_company_id;
  }
  return allowed[0] || COMPANY_ID;
}

function getWriteMillId(req: VeloraRequest): string {
  const allowed = req.user?.allowedMillIds?.filter(Boolean) || [];
  if (req.user?.default_mill_id && allowed.includes(req.user.default_mill_id)) {
    return req.user.default_mill_id;
  }
  return allowed[0] || MILL_ID;
}

async function nextSeqCode(
  table: string,
  col: string,
  prefix: string,
  digits = 5,
  client?: pg.PoolClient
): Promise<string> {
  const qTable = quoteIdentifier(table);
  const qCol = quoteIdentifier(col);
  const sql = `SELECT ${qCol} AS code FROM ${qTable} WHERE ${qCol} LIKE $1 ORDER BY ${qCol} DESC LIMIT 50`;
  const res = client
    ? await client.query<{ code: string }>(sql, [`${prefix}%`])
    : await query<{ code: string }>(sql, [`${prefix}%`]);
  let maxNum = 0;
  for (const r of res.rows) {
    const tail = String(r.code || '').split('/').pop() || '';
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
veloraRouter.get(
  '/lookups',
  asyncHandler(async (req: VeloraRequest, res) => {
    const cIds = getAllowedCompanyIds(req);
    const primaryCompanyId = getWriteCompanyId(req);
    const lookupErrors: Record<string, string> = {};

    const safeLookup = async <T>(key: string, fn: () => Promise<T>, fallback: T): Promise<T> => {
      try {
        return await fn();
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        lookupErrors[key] = msg;
        console.error(`[Velora /lookups] Failed loading "${key}":`, msg);
        return fallback;
      }
    };

    const emptyRows = { rows: [] as Array<Record<string, unknown>> };

    const [
      customersRes,
      brokersRes,
      qualitiesList,
      qualityMap,
      packagingTypesRes,
      packingMasterRows,
      allocationsRes,
      contractsRes,
      proformasRes,
      pcsosRes,
      masterTransportersRes,
      invoiceTransportersRes,
      taxInvoicesRes,
      iwEntriesRes,
      arnsRes,
      unitMasterRes,
      uomsRes,
    ] = await Promise.all([
      safeLookup(
        'customers',
        async () => {
          try {
            return await query(
              `SELECT id, code, name, segment, gstin, gst_state_code, city, state,
                      address1, address2,
                      NULLIF(TRIM(CONCAT_WS(', ', NULLIF(address1, ''), CASE WHEN LOWER(COALESCE(address2, '')) = LOWER(COALESCE(address1, '')) THEN NULL ELSE NULLIF(address2, '') END)), '') AS address,
                      tds_tcs_flag, is_above_50l, cumulative_sale_inr,
                      COALESCE(NULLIF(rate_basis, ''), 'Auto') AS rate_basis
               FROM customers WHERE company_id = ANY($1::text[]) ORDER BY name`,
              [cIds]
            );
          } catch {
            try {
              return await query(
                `SELECT id, code, name, segment, gstin, gst_state_code, city, state,
                        address1, address2,
                        NULLIF(TRIM(CONCAT_WS(', ', NULLIF(address1, ''), CASE WHEN LOWER(COALESCE(address2, '')) = LOWER(COALESCE(address1, '')) THEN NULL ELSE NULLIF(address2, '') END)), '') AS address,
                        tds_tcs_flag, is_above_50l, cumulative_sale_inr,
                        'Auto'::text AS rate_basis
                 FROM customers WHERE company_id = ANY($1::text[]) ORDER BY name`,
                [cIds]
              );
            } catch {
              return await query(
                `SELECT id, code, name, segment, gstin, gst_state_code, city, state, address, tds_tcs_flag, is_above_50l, cumulative_sale_inr,
                        'Auto'::text AS rate_basis
                 FROM customers WHERE company_id = ANY($1::text[]) ORDER BY name`,
                [cIds]
              );
            }
          }
        },
        emptyRows
      ),
      safeLookup(
        'brokers',
        () =>
          query(
            `SELECT id, code, name, gstin, substr(COALESCE(gstin, '19'), 1, 2) AS state_code, commission_basis, commission_rate
             FROM brokers WHERE company_id = ANY($1::text[]) ORDER BY name`,
            [cIds]
          ),
        emptyRows
      ),
      safeLookup('qualities', () => listActiveQualities(primaryCompanyId), []),
      safeLookup('quality_map', () => buildQualityLookupMap(), new Map()),
      safeLookup(
        'packaging_types',
        () =>
          resolveActualTableName('packaging_types')
            ? query(`SELECT id, code, name, standard_bale_weight_kg, pieces_per_bale FROM packaging_types ORDER BY name`)
            : Promise.resolve(emptyRows),
        emptyRows
      ),
      safeLookup('packing_master', () => listActivePackingMaster(true), []),
      safeLookup(
        'allocations',
        () =>
          query(
            `SELECT * FROM sales_allocations WHERE company_id = ANY($1::text[]) AND COALESCE(is_deleted, 0) = 0 ORDER BY allocation_no DESC`,
            [cIds]
          ),
        emptyRows
      ),
      safeLookup(
        'contracts',
        () =>
          query(
            `SELECT c.*, cust.name AS customer_name, brk.name AS broker_name, prod.name AS product_name
             FROM sales_contracts c
             LEFT JOIN customers cust ON cust.id = c.customer_id
             LEFT JOIN brokers brk ON brk.id = c.broker_id
             LEFT JOIN products prod ON prod.id = c.product_id
             WHERE c.company_id = ANY($1::text[]) AND COALESCE(c.is_deleted, 0) = 0 ORDER BY c.contract_date DESC`,
            [cIds]
          ),
        emptyRows
      ),
      safeLookup(
        'proformas',
        () =>
          query(
            `SELECT * FROM proforma_invoices WHERE company_id = ANY($1::text[]) AND COALESCE(is_deleted, 0) = 0 ORDER BY prof_inv_no DESC`,
            [cIds]
          ),
        emptyRows
      ),
      safeLookup(
        'pcsos',
        () =>
          query(
            `SELECT g.*, p.name AS product_name
             FROM government_orders g
             LEFT JOIN products p ON p.id = g.product_id
             WHERE g.company_id = ANY($1::text[]) AND COALESCE(g.is_deleted, 0) = 0
             ORDER BY g.order_date DESC`,
            [cIds]
          ),
        emptyRows
      ),
      safeLookup(
        'transporters',
        () =>
          query<{
            id: string;
            code: string;
            name: string;
            gstin: string | null;
            address: string | null;
            contact_person: string | null;
            phone: string | null;
          }>(
            `SELECT id, code, name, gstin, address, contact_person, phone
             FROM transporters
             WHERE company_id = ANY($1::text[]) AND status = 'Active'
             ORDER BY name ASC`,
            [cIds]
          ).then((r) => r.rows),
        []
      ),
      safeLookup(
        'invoice_transporters',
        () =>
          query<{
            transporter_name: string | null;
            transporter_address: string | null;
            transporter_gstin: string | null;
          }>(
            `SELECT transporter_name, transporter_address, transporter_gstin
             FROM sales_invoices
             WHERE company_id = ANY($1::text[]) AND COALESCE(is_deleted, 0) = 0 AND NULLIF(TRIM(COALESCE(transporter_name, '')), '') IS NOT NULL
             ORDER BY COALESCE(last_mod_date, created_at) DESC, id DESC`,
            [cIds]
          ).then((r) => r.rows),
        []
      ),
      safeLookup(
        'tax_invoices',
        () =>
          query(
            `SELECT si.*, COALESCE(NULLIF(si.party_name, ''), cust.name) AS party_name
             FROM sales_invoices si
             LEFT JOIN customers cust ON cust.id = si.customer_id
             WHERE si.company_id = ANY($1::text[]) AND COALESCE(si.is_deleted, 0) = 0
             ORDER BY si.invoice_date DESC`,
            [cIds]
          ),
        emptyRows
      ),
      safeLookup(
        'iw_entries',
        () => query(`SELECT * FROM iw_entries WHERE company_id = ANY($1::text[]) ORDER BY inv_date DESC`, [cIds]),
        emptyRows
      ),
      safeLookup(
        'arns',
        () => query(`SELECT * FROM export_arn_entries WHERE company_id = ANY($1::text[]) ORDER BY effective_date DESC`, [cIds]),
        emptyRows
      ),
      safeLookup(
        'unit_master',
        () =>
          resolveActualTableName('unit_master')
            ? query(`SELECT id, code, name, unit_type, category, base_factor_kg, sort_order, status FROM unit_master ORDER BY sort_order ASC, name ASC`)
            : Promise.resolve(emptyRows),
        emptyRows
      ),
      safeLookup(
        'units_of_measure',
        () =>
          resolveActualTableName('units_of_measure')
            ? query(`SELECT id, code, name, unit_type, category, base_factor_kg, sort_order, status FROM units_of_measure ORDER BY sort_order ASC, name ASC`)
            : Promise.resolve(emptyRows),
        emptyRows
      ),
    ]);

    const byName = new Map<string, { id: string; code: string; name: string; gstin: string; address: string }>();
    for (const r of masterTransportersRes) {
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
    for (const row of invoiceTransportersRes) {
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

    const enrichedContracts = (contractsRes.rows as Array<Record<string, unknown>>).map((row) => {
      const q = qualityMap.get(String(row.product_id || ''));
      return {
        ...row,
        product_name: row.product_name || row.buyer_quality || q?.name || null,
      };
    });

    const enrichedPcsos = (pcsosRes.rows as Array<Record<string, unknown>>).map((row) => {
      const q = qualityMap.get(String(row.product_id || ''));
      return {
        ...row,
        product_name: row.product_name || q?.name || null,
      };
    });

    const mergedPackagingTypes: Array<Record<string, unknown>> = mapPackingMasterToPackagingTypes(packingMasterRows);
    const seenPackagingKeys = new Set(
      mergedPackagingTypes.map(
        (r) => `${String(r.uom || '').trim().toLowerCase()}::${String(r.name || '').trim().toLowerCase()}::${Number(r.qty ?? r.pieces_per_bale ?? 0)}`
      )
    );
    for (const ptRow of packagingTypesRes.rows as Array<Record<string, unknown>>) {
      const n = String(ptRow.name || '').trim().toLowerCase();
      const q = Number(ptRow.pieces_per_bale || 0);
      const key = `pcs::${n}::${q}`;
      if (!n || seenPackagingKeys.has(key)) continue;
      seenPackagingKeys.add(key);
      mergedPackagingTypes.push(ptRow);
    }

    res.json({
      customers: customersRes.rows,
      brokers: brokersRes.rows,
      products: qualitiesList,
      qualities: qualitiesList,
      packaging_types: mergedPackagingTypes,
      packing_master: packingMasterRows,
      allocations: allocationsRes.rows,
      contracts: enrichedContracts,
      proformas: proformasRes.rows,
      pcsos: enrichedPcsos,
      transporters: Array.from(byName.values()).sort((a, b) => a.name.localeCompare(b.name)),
      tax_invoices: taxInvoicesRes.rows,
      iw_entries: iwEntriesRes.rows,
      arns: arnsRes.rows,
      unit_master: unitMasterRes.rows,
      units_of_measure: uomsRes.rows,
      errors: Object.keys(lookupErrors).length ? lookupErrors : undefined,
    });
  })
);

function requireAnyPackingPermission(action: 'view' | 'add' | 'edit' | 'delete' | 'import') {
  return (req: VeloraRequest, res: import('express').Response, next: import('express').NextFunction) => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const ok =
      hasPermission(req.user, 'MASTER_PACKAGING', action) ||
      hasPermission(req.user, 'VELORA_TAX_INVOICE', action === 'import' ? 'add' : action);
    if (!ok) {
      res.status(403).json({ error: `Permission denied: ${action} access required for Packing Master.` });
      return;
    }
    next();
  };
}

veloraRouter.get(
  '/packing-master',
  requireAnyPackingPermission('view'),
  asyncHandler(async (req: VeloraRequest, res) => {
    const includeInactive =
      req.query.includeInactive === 'true' ||
      req.query.status === 'ALL' ||
      req.query.status === 'Inactive' ||
      hasPermission(req.user, 'MASTER_PACKAGING', 'view');
    const result = await listPackingMaster({
      includeInactive,
      includePackagingTypesFallback: true,
      status: req.query.status ? String(req.query.status) : undefined,
      uom: req.query.uom ? String(req.query.uom) : undefined,
      search: req.query.search ? String(req.query.search) : undefined,
      sortBy: req.query.sortBy ? String(req.query.sortBy) : undefined,
      sortDir: req.query.sortDir === 'desc' ? 'desc' : 'asc',
      page: req.query.page ? Number(req.query.page) : undefined,
      limit: req.query.limit ? Number(req.query.limit) : undefined,
    });
    res.json({ rows: result.rows, total: result.total, sourceTable: result.sourceTable });
  })
);

veloraRouter.post(
  '/packing-master',
  requireAnyPackingPermission('add'),
  asyncHandler(async (req: VeloraRequest, res) => {
    const b = (req.body || {}) as Record<string, unknown>;
    const uom = String(b.uom || 'Mtr').trim();
    const packing = String(b.packing || b.name || '').trim();
    const qty = Number(b.qty ?? b.pieces_per_bale ?? 0);
    if (!uom || !packing || !Number.isFinite(qty) || qty < 0) {
      res.status(400).json({ error: 'UOM, PACKING, and non-negative QTY are required.' });
      return;
    }
    const saved = await createPackingMasterEntry({
      code: b.code ? String(b.code) : undefined,
      uom,
      packing,
      qty,
      standard_bale_weight_kg: b.standard_bale_weight_kg !== undefined ? Number(b.standard_bale_weight_kg) : undefined,
      strapping_spec: b.strapping_spec !== undefined ? String(b.strapping_spec) : undefined,
      moisture_allowance_pct: b.moisture_allowance_pct !== undefined ? Number(b.moisture_allowance_pct) : undefined,
      status: b.status ? String(b.status) : 'Active',
      sort_order: b.sort_order !== undefined ? Number(b.sort_order) : undefined,
    });
    await writeAuditLog({
      userId: req.user!.id,
      username: req.user!.username,
      action: 'CREATE',
      moduleCode: 'MASTER_PACKAGING',
      recordId: saved.id,
      documentNumber: saved.code,
      newValue: saved,
      ipAddress: req.ip,
      requestId: req.requestId,
    });
    res.status(201).json(saved);
  })
);

veloraRouter.put(
  '/packing-master/:id',
  requireAnyPackingPermission('edit'),
  asyncHandler(async (req: VeloraRequest, res) => {
    const b = (req.body || {}) as Record<string, unknown>;
    const result = await updatePackingMasterEntry(req.params.id, {
      code: b.code !== undefined ? String(b.code) : undefined,
      uom: b.uom !== undefined ? String(b.uom) : undefined,
      packing: b.packing !== undefined ? String(b.packing) : b.name !== undefined ? String(b.name) : undefined,
      qty: b.qty !== undefined ? Number(b.qty) : b.pieces_per_bale !== undefined ? Number(b.pieces_per_bale) : undefined,
      standard_bale_weight_kg: b.standard_bale_weight_kg !== undefined ? Number(b.standard_bale_weight_kg) : undefined,
      strapping_spec: b.strapping_spec !== undefined ? String(b.strapping_spec) : undefined,
      moisture_allowance_pct: b.moisture_allowance_pct !== undefined ? Number(b.moisture_allowance_pct) : undefined,
      sort_order: b.sort_order !== undefined ? Number(b.sort_order) : undefined,
      status: b.status !== undefined ? String(b.status) : undefined,
    });
    if (!result) {
      res.status(404).json({ error: 'Packing Master record not found.' });
      return;
    }
    await writeAuditLog({
      userId: req.user!.id,
      username: req.user!.username,
      action: 'UPDATE',
      moduleCode: 'MASTER_PACKAGING',
      recordId: result.updated.id,
      documentNumber: result.updated.code,
      previousValue: result.previous,
      newValue: result.updated,
      ipAddress: req.ip,
      requestId: req.requestId,
    });
    res.json(result.updated);
  })
);

veloraRouter.patch(
  '/packing-master/:id/status',
  requireAnyPackingPermission('edit'),
  asyncHandler(async (req: VeloraRequest, res) => {
    const nextStatus = String(req.body?.status || '').trim() === 'Inactive' ? 'Inactive' : 'Active';
    const result = await setPackingMasterStatus(req.params.id, nextStatus);
    if (!result) {
      res.status(404).json({ error: 'Packing Master record not found.' });
      return;
    }
    await writeAuditLog({
      userId: req.user!.id,
      username: req.user!.username,
      action: 'STATUS_CHANGE',
      moduleCode: 'MASTER_PACKAGING',
      recordId: result.updated.id,
      documentNumber: result.updated.code,
      previousValue: { status: result.previous.status },
      newValue: { status: result.updated.status },
      ipAddress: req.ip,
      requestId: req.requestId,
    });
    res.json(result.updated);
  })
);

veloraRouter.delete(
  '/packing-master/:id',
  requireAnyPackingPermission('delete'),
  asyncHandler(async (req: VeloraRequest, res) => {
    const deleted = await deletePackingMasterEntry(req.params.id);
    if (!deleted) {
      res.status(404).json({ error: 'Packing Master record not found.' });
      return;
    }
    await writeAuditLog({
      userId: req.user!.id,
      username: req.user!.username,
      action: 'DELETE',
      moduleCode: 'MASTER_PACKAGING',
      recordId: deleted.id,
      documentNumber: deleted.code,
      previousValue: deleted,
      ipAddress: req.ip,
      requestId: req.requestId,
    });
    res.json({ deleted: true, id: deleted.id });
  })
);

veloraRouter.post(
  '/packing-master/import',
  requireAnyPackingPermission('import'),
  asyncHandler(async (req: VeloraRequest, res) => {
    const items = Array.isArray(req.body?.rows) ? req.body.rows : [];
    if (!items.length) {
      res.status(400).json({ error: 'No rows provided for import.' });
      return;
    }
    const summary = await importPackingMasterEntries(items);
    await writeAuditLog({
      userId: req.user!.id,
      username: req.user!.username,
      action: 'IMPORT',
      moduleCode: 'MASTER_PACKAGING',
      newValue: { inserted: summary.inserted, skipped: summary.skipped, errors: summary.errors.length },
      ipAddress: req.ip,
      requestId: req.requestId,
    });
    res.status(201).json(summary);
  })
);

// =========================================================================
// 2. SALES ALLOCATION ENTRY (G/26-27/XXXXX)
// =========================================================================
veloraRouter.get(
  '/allocations',
  requirePermission('VELORA_ALLOCATION', 'view'),
  asyncHandler(async (req: VeloraRequest, res) => {
    const cIds = getAllowedCompanyIds(req);
    const [rowsRes, nextNo] = await Promise.all([
      query(`SELECT * FROM sales_allocations WHERE company_id = ANY($1::text[]) AND COALESCE(is_deleted, 0) = 0 ORDER BY allocation_no ASC`, [cIds]),
      nextSeqCode('sales_allocations', 'allocation_no', 'G/26-27/', 5),
    ]);
    res.json({ rows: rowsRes.rows, nextNo });
  })
);

veloraRouter.post(
  '/allocations',
  requirePermission('VELORA_ALLOCATION', 'add'),
  asyncHandler(async (req: VeloraRequest, res) => {
    const b = req.body || {};
    const companyId = getWriteCompanyId(req);
    const millId = getWriteMillId(req);
    const allocationNo = String(b.allocation_no || '').trim() || (await nextSeqCode('sales_allocations', 'allocation_no', 'G/26-27/', 5));
    const id = `alloc-${crypto.randomUUID().slice(0, 8)}`;

    const insRes = await query(
      `INSERT INTO sales_allocations (
        id, company_id, mill_id, allocation_no, allocation_date, sale_type, broker_id, broker_name,
        customer_id, buyer_name, product_id, buyer_quality, packing_not_decided, packing_id, packing_code, packing_name,
        buyer_description, mill_advice, mill_packing, quantity, quantity_uom, manual_entry, converted_qty, converted_uom,
        weight_mt, basic_price, basic_price_uom, actual_price, per_100_uom, rate_per_mt,
        remarks, due_date, delete_reason, authorised_by_ho, created_by, created_at, updated_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24, $25, $26, $27, $28, $29, $30, $31, $32, $33, $34, $35, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
      RETURNING *`,
      [
        id,
        companyId,
        millId,
        allocationNo,
        String(b.allocation_date || new Date().toISOString().slice(0, 10)),
        String(b.sale_type || 'Local'),
        b.broker_id || null,
        b.broker_name || null,
        b.customer_id || null,
        String(b.buyer_name || ''),
        b.product_id || null,
        String(b.buyer_quality || ''),
        b.packing_not_decided ? 1 : 0,
        b.packing_id || null,
        b.packing_code || null,
        b.packing_name || null,
        b.buyer_description || null,
        b.mill_advice || null,
        b.mill_packing || null,
        Number(b.quantity) || 0,
        String(b.quantity_uom || 'Bales'),
        b.manual_entry ? 1 : 0,
        Number(b.converted_qty) || 0,
        String(b.converted_uom || 'M.Ton'),
        Number(b.weight_mt) || 0,
        Number(b.basic_price) || 0,
        String(b.basic_price_uom || 'M.Ton'),
        Number(b.actual_price) || 0,
        String(b.per_100_uom || 'Per 100'),
        Number(b.rate_per_mt) || 0,
        b.remarks || null,
        b.due_date || null,
        b.delete_reason || null,
        b.authorised_by_ho ? 1 : 0,
        req.user!.username,
      ]
    );

    await writeAuditLog({
      userId: req.user!.id,
      username: req.user!.username,
      action: 'CREATE',
      moduleCode: 'VELORA_ALLOCATION',
      recordId: id,
      documentNumber: allocationNo,
      companyId,
      requestId: req.requestId,
    });
    res.status(201).json(insRes.rows[0]);
  })
);

veloraRouter.put(
  '/allocations/:id',
  requirePermission('VELORA_ALLOCATION', 'edit'),
  asyncHandler(async (req: VeloraRequest, res) => {
    const cIds = getAllowedCompanyIds(req);
    const b = req.body || {};
    const updRes = await query<Record<string, unknown>>(
      `UPDATE sales_allocations SET
        allocation_date = $1, sale_type = $2, broker_id = $3, broker_name = $4, customer_id = $5, buyer_name = $6,
        product_id = $7, buyer_quality = $8, packing_not_decided = $9, packing_code = $10, packing_name = $11,
        buyer_description = $12, mill_advice = $13, mill_packing = $14, quantity = $15, quantity_uom = $16,
        manual_entry = $17, converted_qty = $18, converted_uom = $19, weight_mt = $20, basic_price = $21, basic_price_uom = $22,
        actual_price = $23, per_100_uom = $24, rate_per_mt = $25, remarks = $26, due_date = $27, delete_reason = $28,
        authorised_by_ho = $29, updated_at = CURRENT_TIMESTAMP
       WHERE id = $30 AND company_id = ANY($31::text[]) AND COALESCE(is_deleted, 0) = 0
       RETURNING *`,
      [
        String(b.allocation_date || new Date().toISOString().slice(0, 10)),
        String(b.sale_type || 'Local'),
        b.broker_id || null,
        b.broker_name || null,
        b.customer_id || null,
        String(b.buyer_name || ''),
        b.product_id || null,
        String(b.buyer_quality || ''),
        b.packing_not_decided ? 1 : 0,
        b.packing_code || null,
        b.packing_name || null,
        b.buyer_description || null,
        b.mill_advice || null,
        b.mill_packing || null,
        Number(b.quantity) || 0,
        String(b.quantity_uom || 'Bales'),
        b.manual_entry ? 1 : 0,
        Number(b.converted_qty) || 0,
        String(b.converted_uom || 'M.Ton'),
        Number(b.weight_mt) || 0,
        Number(b.basic_price) || 0,
        String(b.basic_price_uom || 'M.Ton'),
        Number(b.actual_price) || 0,
        String(b.per_100_uom || 'Per 100'),
        Number(b.rate_per_mt) || 0,
        b.remarks || null,
        b.due_date || null,
        b.delete_reason || null,
        b.authorised_by_ho ? 1 : 0,
        req.params.id,
        cIds,
      ]
    );
    if (!updRes.rowCount) {
      res.status(404).json({ error: 'Sales Allocation not found in your authorised scope.' });
      return;
    }
    const updated = updRes.rows[0];
    await writeAuditLog({
      userId: req.user!.id,
      username: req.user!.username,
      action: 'UPDATE',
      moduleCode: 'VELORA_ALLOCATION',
      recordId: req.params.id,
      documentNumber: updated?.allocation_no ? String(updated.allocation_no) : undefined,
      companyId: updated?.company_id ? String(updated.company_id) : undefined,
      ipAddress: req.ip,
      requestId: req.requestId,
    });
    res.json(updated);
  })
);

veloraRouter.delete(
  '/allocations/:id',
  requirePermission('VELORA_ALLOCATION', 'delete'),
  asyncHandler(async (req: VeloraRequest, res) => {
    const cIds = getAllowedCompanyIds(req);
    const reason = String((req.body && req.body.delete_reason) || 'Deleted via Sales Allocation Entry').slice(0, 200);
    const delRes = await query<{ id: string; allocation_no: string; company_id: string }>(
      `UPDATE sales_allocations SET is_deleted = 1, delete_reason = $1, status = 'Deleted', updated_at = CURRENT_TIMESTAMP
       WHERE id = $2 AND company_id = ANY($3::text[]) AND COALESCE(is_deleted, 0) = 0
       RETURNING id, allocation_no, company_id`,
      [reason, req.params.id, cIds]
    );
    if (!delRes.rowCount) {
      res.status(404).json({ error: 'Sales Allocation not found in your authorised scope.' });
      return;
    }
    await writeAuditLog({
      userId: req.user!.id,
      username: req.user!.username,
      action: 'DELETE',
      moduleCode: 'VELORA_ALLOCATION',
      recordId: req.params.id,
      documentNumber: delRes.rows[0]?.allocation_no,
      companyId: delRes.rows[0]?.company_id,
      reason,
      ipAddress: req.ip,
      requestId: req.requestId,
    });
    res.json({ ok: true });
  })
);

// =========================================================================
// 3. SALES CONTRACT ENTRY (C/26-27/XXXXX & SD/26-27/...) + CONTRACT UPLOAD
// =========================================================================
veloraRouter.get(
  '/contracts',
  requirePermission('VELORA_CONTRACT', 'view'),
  asyncHandler(async (req: VeloraRequest, res) => {
    const cIds = getAllowedCompanyIds(req);
    const [rowsRes, qualityMap, nextNo] = await Promise.all([
      query<Record<string, unknown>>(
        `SELECT c.*, cust.name AS party_name, brk.name AS broker_name, prod.name AS product_name
         FROM sales_contracts c
         LEFT JOIN customers cust ON cust.id = c.customer_id
         LEFT JOIN brokers brk ON brk.id = c.broker_id
         LEFT JOIN products prod ON prod.id = c.product_id
         WHERE c.company_id = ANY($1::text[]) AND COALESCE(c.is_deleted, 0) = 0
         ORDER BY c.contract_date ASC, c.document_number ASC`,
        [cIds]
      ),
      buildQualityLookupMap(),
      nextSeqCode('sales_contracts', 'document_number', 'C/26-27/', 5),
    ]);
    const rows = rowsRes.rows.map((r) => {
      const q = qualityMap.get(String(r.product_id || ''));
      return {
        ...r,
        product_name: r.product_name || r.buyer_quality || q?.name || null,
      };
    });
    res.json({ rows, nextNo });
  })
);

veloraRouter.post(
  '/contracts',
  requirePermission('VELORA_CONTRACT', 'add'),
  asyncHandler(async (req: VeloraRequest, res) => {
    const b = req.body || {};
    const cIds = getAllowedCompanyIds(req);
    const companyId = getWriteCompanyId(req);
    const millId = getWriteMillId(req);
    const docNo = String(b.document_number || '').trim() || (await nextSeqCode('sales_contracts', 'document_number', 'C/26-27/', 5));
    const id = `con-${crypto.randomUUID().slice(0, 8)}`;

    const custRes = b.customer_id
      ? await query<{ id: string }>(`SELECT id FROM customers WHERE id = $1 AND company_id = ANY($2::text[])`, [String(b.customer_id), cIds])
      : await query<{ id: string }>(`SELECT id FROM customers WHERE company_id = ANY($1::text[]) LIMIT 1`, [cIds]);
    const customerRow = custRes.rows[0];
    if (!customerRow) {
      res.status(400).json({ error: 'Please create or select an authorised Customer before saving a Sales Contract.' });
      return;
    }

    const resolvedQuality =
      (await resolveQualityRecord(b.product_id ? String(b.product_id) : null, b.buyer_quality ? String(b.buyer_quality) : null)) ||
      (await getDefaultQualityRecord());
    if (!resolvedQuality) {
      res.status(400).json({ error: 'Please select an active Quality from qulity_master before saving a Sales Contract.' });
      return;
    }

    const customerId = customerRow.id;
    const productId = resolvedQuality.id;
    const qtyMt = Number(b.net_contract_qty_mt ?? b.cont_weight_mt ?? b.original_qty_mt) || 0;
    const rateMt = Number(b.rate_per_mt_actual ?? b.rate_per_mt ?? b.cont_rate) || 0;
    const contractDate = String(b.contract_date || new Date().toISOString().slice(0, 10));
    const saleType = String(b.contract_type || 'Local');
    const mappedType = saleType === 'Local' ? 'Domestic' : ['Domestic', 'Export', 'Government'].includes(saleType) ? saleType : 'Domestic';

    const insRes = await query(
      `INSERT INTO sales_contracts (
        id, company_id, mill_id, financial_year_id, document_number, external_ref, contract_date, valid_from, valid_to,
        customer_id, broker_id, sales_executive, contract_type, product_id, original_qty_mt, net_contract_qty_mt, pending_qty_mt,
        uom, rate_per_mt, total_value_inr, status,
        party_contract_no, party_contract_date, allocation_no, allocation_date, buyer_quality,
        allocation_qty, allocation_uom, meters, basic_price, basic_uom, actual_rate, actual_uom,
        packing_code, packing_name, cont_weight_mt, cont_rate, rate_per_mt_actual, delete_reason, authorised_by_ho, created_by,
        created_at, updated_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, 'MT', $18, $19, 'Active', $20, $21, $22, $23, $24, $25, $26, $27, $28, $29, $30, $31, $32, $33, $34, $35, $36, $37, $38, $39, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
      RETURNING *`,
      [
        id,
        companyId,
        millId,
        FY_ID,
        docNo,
        b.party_contract_no || docNo,
        contractDate,
        contractDate,
        b.valid_to || '2027-03-31',
        customerId,
        b.broker_id || null,
        req.user!.full_name,
        mappedType,
        productId,
        qtyMt,
        qtyMt,
        qtyMt,
        rateMt,
        roundDecimal(qtyMt * rateMt, 2),
        b.party_contract_no || null,
        b.party_contract_date || contractDate,
        b.allocation_no || null,
        b.allocation_date || null,
        b.buyer_quality || null,
        Number(b.allocation_qty) || 0,
        b.allocation_uom || 'Bales',
        Number(b.meters) || 0,
        Number(b.basic_price) || 0,
        b.basic_uom || 'M.Ton',
        Number(b.actual_rate) || 0,
        b.actual_uom || 'Per 100',
        b.packing_code || null,
        b.packing_name || null,
        Number(b.cont_weight_mt) || qtyMt,
        Number(b.cont_rate) || rateMt,
        rateMt,
        b.delete_reason || null,
        b.authorised_by_ho ? 1 : 0,
        req.user!.username,
      ]
    );

    await writeAuditLog({
      userId: req.user!.id,
      username: req.user!.username,
      action: 'CREATE',
      moduleCode: 'VELORA_CONTRACT',
      recordId: id,
      documentNumber: docNo,
      companyId,
      requestId: req.requestId,
    });
    res.status(201).json(insRes.rows[0]);
  })
);

veloraRouter.put(
  '/contracts/:id',
  requirePermission('VELORA_CONTRACT', 'edit'),
  asyncHandler(async (req: VeloraRequest, res) => {
    const cIds = getAllowedCompanyIds(req);
    const b = req.body || {};
    const qtyMt = Number(b.net_contract_qty_mt ?? b.cont_weight_mt ?? b.original_qty_mt) || 0;
    const rateMt = Number(b.rate_per_mt_actual ?? b.rate_per_mt ?? b.cont_rate) || 0;
    const saleType = String(b.contract_type || 'Local');
    const mappedType = saleType === 'Local' ? 'Domestic' : ['Domestic', 'Export', 'Government'].includes(saleType) ? saleType : 'Domestic';

    const updRes = await query<Record<string, unknown>>(
      `UPDATE sales_contracts SET
        contract_date = $1, customer_id = COALESCE($2, customer_id), broker_id = $3, contract_type = $4,
        product_id = COALESCE($5, product_id), original_qty_mt = $6, net_contract_qty_mt = $7,
        rate_per_mt = $8, total_value_inr = $9,
        party_contract_no = $10, party_contract_date = $11, allocation_no = $12, allocation_date = $13, buyer_quality = $14,
        allocation_qty = $15, allocation_uom = $16, meters = $17, basic_price = $18, basic_uom = $19, actual_rate = $20, actual_uom = $21,
        packing_code = $22, packing_name = $23, cont_weight_mt = $24, cont_rate = $25, rate_per_mt_actual = $26,
        delete_reason = $27, authorised_by_ho = $28, updated_at = CURRENT_TIMESTAMP
       WHERE id = $29 AND company_id = ANY($30::text[]) AND COALESCE(is_deleted, 0) = 0
       RETURNING *`,
      [
        String(b.contract_date || new Date().toISOString().slice(0, 10)),
        b.customer_id || null,
        b.broker_id || null,
        mappedType,
        b.product_id || null,
        qtyMt,
        qtyMt,
        rateMt,
        roundDecimal(qtyMt * rateMt, 2),
        b.party_contract_no || null,
        b.party_contract_date || null,
        b.allocation_no || null,
        b.allocation_date || null,
        b.buyer_quality || null,
        Number(b.allocation_qty) || 0,
        b.allocation_uom || 'Bales',
        Number(b.meters) || 0,
        Number(b.basic_price) || 0,
        b.basic_uom || 'M.Ton',
        Number(b.actual_rate) || 0,
        b.actual_uom || 'Per 100',
        b.packing_code || null,
        b.packing_name || null,
        Number(b.cont_weight_mt) || qtyMt,
        Number(b.cont_rate) || rateMt,
        rateMt,
        b.delete_reason || null,
        b.authorised_by_ho ? 1 : 0,
        req.params.id,
        cIds,
      ]
    );
    if (!updRes.rowCount) {
      res.status(404).json({ error: 'Sales Contract not found in your authorised scope.' });
      return;
    }
    const updated = updRes.rows[0];
    await writeAuditLog({
      userId: req.user!.id,
      username: req.user!.username,
      action: 'UPDATE',
      moduleCode: 'VELORA_CONTRACT',
      recordId: req.params.id,
      documentNumber: updated?.document_number ? String(updated.document_number) : undefined,
      companyId: updated?.company_id ? String(updated.company_id) : undefined,
      ipAddress: req.ip,
      requestId: req.requestId,
    });
    res.json(updated);
  })
);

veloraRouter.delete(
  '/contracts/:id',
  requirePermission('VELORA_CONTRACT', 'delete'),
  asyncHandler(async (req: VeloraRequest, res) => {
    const cIds = getAllowedCompanyIds(req);
    const reason = String((req.body && req.body.delete_reason) || 'Deleted via Sales Contract Entry').slice(0, 200);
    const delRes = await query<{ id: string; document_number: string; company_id: string }>(
      `UPDATE sales_contracts SET is_deleted = 1, delete_reason = $1, status = 'Cancelled', updated_at = CURRENT_TIMESTAMP
       WHERE id = $2 AND company_id = ANY($3::text[]) AND COALESCE(is_deleted, 0) = 0
       RETURNING id, document_number, company_id`,
      [reason, req.params.id, cIds]
    );
    if (!delRes.rowCount) {
      res.status(404).json({ error: 'Sales Contract not found in your authorised scope.' });
      return;
    }
    await writeAuditLog({
      userId: req.user!.id,
      username: req.user!.username,
      action: 'DELETE',
      moduleCode: 'VELORA_CONTRACT',
      recordId: req.params.id,
      documentNumber: delRes.rows[0]?.document_number,
      companyId: delRes.rows[0]?.company_id,
      reason,
      ipAddress: req.ip,
      requestId: req.requestId,
    });
    res.json({ ok: true });
  })
);

veloraRouter.post(
  '/contracts/upload',
  requirePermission('VELORA_CONTRACT_UPLOAD', 'add'),
  asyncHandler(async (req: VeloraRequest, res) => {
    const rows = Array.isArray(req.body?.rows) ? (req.body.rows as Array<Record<string, unknown>>) : [];
    if (rows.length === 0) {
      res.status(400).json({ error: 'Provide at least one contract row to upload.' });
      return;
    }

    const [custRes, products] = await Promise.all([
      query<{ id: string; name: string; code: string }>(`SELECT id, name, code FROM customers`),
      listActiveQualities(COMPANY_ID),
    ]);

    const customers = custRes.rows;
    if (!customers.length || !products.length) {
      res.status(400).json({ error: 'Customers and active Qualities (qulity_master) must exist before uploading contracts.' });
      return;
    }

    const imported: string[] = [];

    await runInTransaction(async (tx) => {
      for (const row of rows) {
        const docNo =
          String(row.our_contract_no || '').trim() ||
          (await nextSeqCode('sales_contracts', 'document_number', 'C/26-27/', 5, tx));
        const custMatch =
          customers.find(
            (c) =>
              c.id === row.customer_id ||
              c.code.toLowerCase() === String(row.party_name || '').toLowerCase() ||
              c.name.toLowerCase().includes(String(row.party_name || '').toLowerCase())
          ) || customers[0];
        const prodMatch =
          products.find(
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

        await tx.query(
          `INSERT INTO sales_contracts (
            id, company_id, mill_id, financial_year_id, document_number, external_ref, party_contract_no, party_contract_date,
            contract_date, valid_from, valid_to, customer_id, sales_executive, contract_type, product_id, buyer_quality,
            original_qty_mt, net_contract_qty_mt, pending_qty_mt, rate_per_mt, rate_per_mt_actual, total_value_inr,
            status, authorised_by_ho, created_by, created_at, updated_at
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, 'Active', 1, $23, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
          [
            id,
            COMPANY_ID,
            MILL_ID,
            FY_ID,
            docNo,
            String(row.party_contract_no || docNo),
            String(row.party_contract_no || docNo),
            cDate,
            cDate,
            cDate,
            String(row.valid_to || '2027-03-31'),
            custMatch.id,
            req.user!.full_name,
            cType,
            prodMatch.id,
            String(row.quality_name || prodMatch.name),
            qtyMt,
            qtyMt,
            qtyMt,
            rateMt,
            rateMt,
            roundDecimal(qtyMt * rateMt, 2),
            req.user!.username,
          ]
        );
        imported.push(docNo);
      }
    });

    await writeAuditLog({
      userId: req.user!.id,
      username: req.user!.username,
      action: 'IMPORT',
      moduleCode: 'VELORA_CONTRACT_UPLOAD',
      documentNumber: `${imported.length} contracts`,
      requestId: req.requestId,
    });
    res.status(201).json({ importedCount: imported.length, contractNumbers: imported });
  })
);

// =========================================================================
// 4. PROFORMA INVOICE CUM DELIVERY INSTRUCTION (LORRY PASS) (H/26-27/XXXXX)
// =========================================================================
veloraRouter.get(
  '/proformas',
  requirePermission('VELORA_PROFORMA', 'view'),
  asyncHandler(async (req: VeloraRequest, res) => {
    const cIds = getAllowedCompanyIds(req);
    const [rowsRes, nextNo] = await Promise.all([
      query(`SELECT * FROM proforma_invoices WHERE company_id = ANY($1::text[]) AND COALESCE(is_deleted, 0) = 0 ORDER BY prof_inv_no ASC`, [cIds]),
      nextSeqCode('proforma_invoices', 'prof_inv_no', 'H/26-27/', 5),
    ]);
    res.json({ rows: rowsRes.rows, nextNo });
  })
);

veloraRouter.post(
  '/proformas',
  requirePermission('VELORA_PROFORMA', 'add'),
  asyncHandler(async (req: VeloraRequest, res) => {
    const b = req.body || {};
    const companyId = getWriteCompanyId(req);
    const millId = getWriteMillId(req);
    const profNo = String(b.prof_inv_no || '').trim() || (await nextSeqCode('proforma_invoices', 'prof_inv_no', 'H/26-27/', 5));
    const id = `prof-${crypto.randomUUID().slice(0, 8)}`;

    const insRes = await query(
      `INSERT INTO proforma_invoices (
        id, company_id, mill_id, prof_inv_no, prof_inv_date, sale_type, sdo_no, pdo_no, pdo_date,
        contract_id, our_contract_no, contract_date, allocation_id, allocation_no, allocation_date,
        customer_id, party_name, is_nafed, party_address, city, state, shipping_address,
        broker_id, broker_name, product_id, quality_name, party_quality_name,
        net_weight_mt, gross_weight_mt, packing_code, packing_name, quantity, qty_uom,
        total_material_value, rate, rate_per_uom, meters, basic_amount, cess_amount, special_amount,
        gst_percent, cgst_rate, cgst_amount, sgst_rate, sgst_amount, igst_rate, igst_amount,
        additional_tax, lorry_hire, fob_value, bank_charges, discount, net_amount,
        manual_do, remarks, delete_reason, authorised_by_ho, details, created_by, created_at, updated_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24, $25, $26, $27, $28, $29, $30, $31, $32, $33, $34, $35, $36, $37, $38, $39, $40, $41, $42, $43, $44, $45, $46, $47, $48, $49, $50, $51, $52, $53, $54, $55, $56, $57, $58, $59, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
      RETURNING *`,
      [
        id,
        companyId,
        millId,
        profNo,
        String(b.prof_inv_date || new Date().toISOString().slice(0, 10)),
        String(b.sale_type || 'Local'),
        b.sdo_no || null,
        b.pdo_no || null,
        b.pdo_date || null,
        b.contract_id || null,
        b.our_contract_no || null,
        b.contract_date || null,
        b.allocation_id || null,
        b.allocation_no || null,
        b.allocation_date || null,
        b.customer_id || null,
        String(b.party_name || ''),
        b.is_nafed ? 1 : 0,
        b.party_address || null,
        b.city || null,
        b.state || null,
        b.shipping_address || null,
        b.broker_id || null,
        b.broker_name || null,
        b.product_id || null,
        String(b.quality_name || ''),
        b.party_quality_name || null,
        Number(b.net_weight_mt) || 0,
        Number(b.gross_weight_mt) || 0,
        b.packing_code || null,
        b.packing_name || null,
        Number(b.quantity) || 0,
        String(b.qty_uom || 'Bales'),
        Number(b.total_material_value) || 0,
        Number(b.rate) || 0,
        String(b.rate_per_uom || 'Meters'),
        Number(b.meters) || 0,
        Number(b.basic_amount) || 0,
        Number(b.cess_amount) || 0,
        Number(b.special_amount) || 0,
        Number(b.gst_percent ?? 5) || 0,
        Number(b.cgst_rate) || 0,
        Number(b.cgst_amount) || 0,
        Number(b.sgst_rate) || 0,
        Number(b.sgst_amount) || 0,
        Number(b.igst_rate) || 0,
        Number(b.igst_amount) || 0,
        Number(b.additional_tax) || 0,
        Number(b.lorry_hire) || 0,
        Number(b.fob_value) || 0,
        Number(b.bank_charges) || 0,
        Number(b.discount) || 0,
        Number(b.net_amount) || 0,
        String(b.manual_do || 'No'),
        b.remarks || null,
        b.delete_reason || null,
        b.authorised_by_ho ? 1 : 0,
        JSON.stringify(readProformaDetails(b.details)),
        req.user!.username,
      ]
    );

    await writeAuditLog({
      userId: req.user!.id,
      username: req.user!.username,
      action: 'CREATE',
      moduleCode: 'VELORA_PROFORMA',
      recordId: id,
      documentNumber: profNo,
      companyId,
      requestId: req.requestId,
    });
    res.status(201).json(insRes.rows[0]);
  })
);

veloraRouter.put(
  '/proformas/:id',
  requirePermission('VELORA_PROFORMA', 'edit'),
  asyncHandler(async (req: VeloraRequest, res) => {
    const cIds = getAllowedCompanyIds(req);
    const b = req.body || {};
    const updRes = await query<Record<string, unknown>>(
      `UPDATE proforma_invoices SET
        prof_inv_date = $1, sale_type = $2, sdo_no = $3, pdo_no = $4, pdo_date = $5,
        our_contract_no = $6, contract_date = $7, allocation_no = $8, allocation_date = $9,
        customer_id = $10, party_name = $11, is_nafed = $12, party_address = $13, city = $14, state = $15, shipping_address = $16,
        broker_id = $17, broker_name = $18, product_id = $19, quality_name = $20, party_quality_name = $21,
        net_weight_mt = $22, gross_weight_mt = $23, packing_code = $24, packing_name = $25, quantity = $26, qty_uom = $27,
        total_material_value = $28, rate = $29, rate_per_uom = $30, meters = $31, basic_amount = $32, cess_amount = $33, special_amount = $34,
        gst_percent = $35, cgst_rate = $36, cgst_amount = $37, sgst_rate = $38, sgst_amount = $39, igst_rate = $40, igst_amount = $41,
        additional_tax = $42, lorry_hire = $43, fob_value = $44, bank_charges = $45, discount = $46, net_amount = $47,
        manual_do = $48, remarks = $49, delete_reason = $50, authorised_by_ho = $51, details = COALESCE($52, details), updated_at = CURRENT_TIMESTAMP
       WHERE id = $53 AND company_id = ANY($54::text[]) AND COALESCE(is_deleted, 0) = 0
       RETURNING *`,
      [
        String(b.prof_inv_date || new Date().toISOString().slice(0, 10)),
        String(b.sale_type || 'Local'),
        b.sdo_no || null,
        b.pdo_no || null,
        b.pdo_date || null,
        b.our_contract_no || null,
        b.contract_date || null,
        b.allocation_no || null,
        b.allocation_date || null,
        b.customer_id || null,
        String(b.party_name || ''),
        b.is_nafed ? 1 : 0,
        b.party_address || null,
        b.city || null,
        b.state || null,
        b.shipping_address || null,
        b.broker_id || null,
        b.broker_name || null,
        b.product_id || null,
        String(b.quality_name || ''),
        b.party_quality_name || null,
        Number(b.net_weight_mt) || 0,
        Number(b.gross_weight_mt) || 0,
        b.packing_code || null,
        b.packing_name || null,
        Number(b.quantity) || 0,
        String(b.qty_uom || 'Bales'),
        Number(b.total_material_value) || 0,
        Number(b.rate) || 0,
        String(b.rate_per_uom || 'Meters'),
        Number(b.meters) || 0,
        Number(b.basic_amount) || 0,
        Number(b.cess_amount) || 0,
        Number(b.special_amount) || 0,
        Number(b.gst_percent ?? 5) || 0,
        Number(b.cgst_rate) || 0,
        Number(b.cgst_amount) || 0,
        Number(b.sgst_rate) || 0,
        Number(b.sgst_amount) || 0,
        Number(b.igst_rate) || 0,
        Number(b.igst_amount) || 0,
        Number(b.additional_tax) || 0,
        Number(b.lorry_hire) || 0,
        Number(b.fob_value) || 0,
        Number(b.bank_charges) || 0,
        Number(b.discount) || 0,
        Number(b.net_amount) || 0,
        String(b.manual_do || 'No'),
        b.remarks || null,
        b.delete_reason || null,
        b.authorised_by_ho ? 1 : 0,
        b.details === undefined ? null : JSON.stringify(readProformaDetails(b.details)),
        req.params.id,
        cIds,
      ]
    );
    if (!updRes.rowCount) {
      res.status(404).json({ error: 'Proforma Invoice not found in your authorised scope.' });
      return;
    }
    const updated = updRes.rows[0];
    await writeAuditLog({
      userId: req.user!.id,
      username: req.user!.username,
      action: 'UPDATE',
      moduleCode: 'VELORA_PROFORMA',
      recordId: req.params.id,
      documentNumber: updated?.prof_inv_no ? String(updated.prof_inv_no) : undefined,
      companyId: updated?.company_id ? String(updated.company_id) : undefined,
      ipAddress: req.ip,
      requestId: req.requestId,
    });
    res.json(updated);
  })
);

veloraRouter.delete(
  '/proformas/:id',
  requirePermission('VELORA_PROFORMA', 'delete'),
  asyncHandler(async (req: VeloraRequest, res) => {
    const cIds = getAllowedCompanyIds(req);
    const reason = String((req.body && req.body.delete_reason) || 'Deleted via Proforma Invoice').slice(0, 200);
    const delRes = await query<{ id: string; prof_inv_no: string; company_id: string }>(
      `UPDATE proforma_invoices SET is_deleted = 1, delete_reason = $1, status = 'Deleted', updated_at = CURRENT_TIMESTAMP
       WHERE id = $2 AND company_id = ANY($3::text[]) AND COALESCE(is_deleted, 0) = 0
       RETURNING id, prof_inv_no, company_id`,
      [reason, req.params.id, cIds]
    );
    if (!delRes.rowCount) {
      res.status(404).json({ error: 'Proforma Invoice not found in your authorised scope.' });
      return;
    }
    await writeAuditLog({
      userId: req.user!.id,
      username: req.user!.username,
      action: 'DELETE',
      moduleCode: 'VELORA_PROFORMA',
      recordId: req.params.id,
      documentNumber: delRes.rows[0]?.prof_inv_no,
      companyId: delRes.rows[0]?.company_id,
      reason,
      ipAddress: req.ip,
      requestId: req.requestId,
    });
    res.json({ ok: true });
  })
);

// =========================================================================
// 5. TAX INVOICE ENTRY, WAYBILL & TAX INVOICE DELETE
// =========================================================================
veloraRouter.get(
  '/tax-invoices',
  requirePermission('VELORA_TAX_INVOICE', 'view'),
  asyncHandler(async (req: VeloraRequest, res) => {
    const cIds = getAllowedCompanyIds(req);
    const [rowsRes, qualityMap, lastTransportRes, nextLocalNo, nextGovernmentNo, nextExportNo] = await Promise.all([
      query<Record<string, unknown>>(
        `SELECT si.*,
                COALESCE(NULLIF(si.quantity_unit, ''), NULLIF(si.packing_unit, ''), 'Meter') AS quantity_unit,
                COALESCE(NULLIF(si.party_name, ''), cust.name) AS party_name,
                COALESCE(NULLIF(si.shipping_party_name, ''), NULLIF(si.party_name, ''), cust.name) AS shipping_party_name,
                cust.is_above_50l, cust.tds_tcs_flag, prod.name AS prod_name
         FROM sales_invoices si
         LEFT JOIN customers cust ON cust.id = si.customer_id
         LEFT JOIN products prod ON prod.id = si.product_id
         WHERE si.company_id = ANY($1::text[]) AND COALESCE(si.is_deleted, 0) = 0
         ORDER BY si.invoice_date ASC, si.document_number ASC`,
        [cIds]
      ),
      buildQualityLookupMap(),
      query<Record<string, string | null>>(
        `SELECT transporter_name, transporter_address, transporter_gstin, transport_mode, vehicle_no, destination, shipping_pin, distance_km
         FROM sales_invoices
         WHERE company_id = ANY($1::text[])
           AND COALESCE(is_deleted, 0) = 0
           AND (NULLIF(TRIM(COALESCE(transporter_name, '')), '') IS NOT NULL
                OR NULLIF(TRIM(COALESCE(transporter_address, '')), '') IS NOT NULL)
         ORDER BY COALESCE(last_mod_date, created_at) DESC, id DESC
         LIMIT 1`,
        [cIds]
      ),
      nextSeqCode('sales_invoices', 'document_number', 'GH/26-27/', 4),
      nextSeqCode('sales_invoices', 'document_number', 'JC/26-27/', 4),
      nextSeqCode('sales_invoices', 'document_number', 'EXP/26-27/', 4),
    ]);

    const enrichedRows = rowsRes.rows.map((r) => {
      const q = qualityMap.get(String(r.product_id || ''));
      return {
        ...r,
        quality_type: resolveTaxInvoiceQualityType(r.quality_type, r.packing_code, r.packing_name),
        prod_name: r.prod_name || q?.name || r.quality_name || null,
        quality_name: r.quality_name || q?.name || r.prod_name || null,
      };
    });

    const lastTransportRow = lastTransportRes.rows[0];
    res.json({
      rows: enrichedRows,
      nextLocalNo,
      nextGovernmentNo,
      nextExportNo,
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
  })
);

async function syncSavedTransporter(
  client: pg.PoolClient,
  companyId: string,
  dispatch: Record<string, string | undefined>
): Promise<void> {
  const name = String(dispatch.transporter_name || '').trim();
  if (!name) return;
  const address = String(dispatch.transporter_address || '').trim();
  const gstin = String(dispatch.transporter_gstin || '').trim();

  const existingRes = await client.query<{ id: string; address: string | null; gstin: string | null }>(
    `SELECT id, address, gstin FROM transporters WHERE company_id = $1 AND LOWER(TRIM(name)) = LOWER($2) LIMIT 1`,
    [companyId, name]
  );
  const existing = existingRes.rows[0];

  if (existing) {
    await client.query(
      `UPDATE transporters
       SET address = COALESCE(NULLIF($1, ''), address),
           gstin = COALESCE(NULLIF($2, ''), gstin),
           status = 'Active'
       WHERE id = $3`,
      [address, gstin, existing.id]
    );
    return;
  }

  const codeRes = await client.query<{ code: string }>(`SELECT code FROM transporters WHERE code LIKE 'TRN-%'`);
  let maxNum = 0;
  for (const r of codeRes.rows) {
    const n = parseInt(String(r.code || '').replace(/^TRN-/i, ''), 10);
    if (!Number.isNaN(n) && n > maxNum) maxNum = n;
  }
  const nextCode = `TRN-${String(maxNum + 1).padStart(2, '0')}`;
  const id = `trn-${crypto.randomUUID().slice(0, 8)}`;

  await client.query(
    `INSERT INTO transporters (id, company_id, code, name, gstin, address, status, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, 'Active', CURRENT_TIMESTAMP)`,
    [id, companyId, nextCode, name, gstin || null, address || null]
  );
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

async function loadActiveUnitEntries(): Promise<UnitLookupEntry[]> {
  const [umRes, uomRes] = await Promise.all([
    query<UnitMasterRecord>(`SELECT code, name, unit_type, category, base_factor_kg, status FROM unit_master`),
    query<UnitMasterRecord>(`SELECT code, name, unit_type, category, base_factor_kg, status FROM units_of_measure`),
  ]);
  return [...umRes.rows, ...uomRes.rows].filter((r) => isUnitRowActive(r.status));
}

async function resolveActiveUnits() {
  const [umRes, uomRes] = await Promise.all([
    query<UnitMasterRecord>(
      `SELECT code, name, unit_type, category, base_factor_kg, sort_order, status FROM unit_master ORDER BY sort_order ASC, name ASC`
    ),
    query<UnitMasterRecord>(
      `SELECT code, name, unit_type, category, base_factor_kg, sort_order, status FROM units_of_measure ORDER BY sort_order ASC, name ASC`
    ),
  ]);
  return buildClassifiedUnitSets(
    [...umRes.rows, ...uomRes.rows],
    PACKING_UNITS,
    TAX_INVOICE_QUANTITY_UNITS
  );
}

async function validateTaxInvoiceFields(
  b: Record<string, unknown>,
  dispatch: Record<string, string | undefined>,
  saleChannel: string,
  existing?: { packing_unit?: string | null; unit_name?: string | null; quantity_unit?: string | null; p_sht_mt?: number | null }
): Promise<TaxInvoiceValidationResult> {
  const { measurementMap, physicalMap } = await resolveActiveUnits();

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

  const rawUnitName =
    b.unit_name !== undefined && b.unit_name !== null && String(b.unit_name).trim() !== ''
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
  const rawQuantityMyp =
    b.quantity_myp !== undefined && b.quantity_myp !== null && b.quantity_myp !== '' ? Number(b.quantity_myp) : calculatedQty;
  if (!Number.isFinite(rawQuantityMyp) || rawQuantityMyp < 0) {
    return { ok: false, error: 'Quantity must be a valid non-negative number.' };
  }
  const quantityMyp = rawQuantityMyp === 0 && calculatedQty > 0 ? calculatedQty : rawQuantityMyp;

  const netWt =
    b.net_weight_mt !== undefined || b.billed_qty_mt !== undefined ? Number(b.net_weight_mt ?? b.billed_qty_mt ?? 0) : 0;
  const rawPSht =
    b.p_sht_mt !== undefined && b.p_sht_mt !== null && b.p_sht_mt !== ''
      ? Number(b.p_sht_mt)
      : b.p_sht_mt === undefined && existing?.p_sht_mt !== undefined && existing?.p_sht_mt !== null
      ? Number(existing.p_sht_mt)
      : computeDefaultPShtMt(netWt);
  if (!Number.isFinite(netWt) || netWt < 0 || !Number.isFinite(rawPSht) || rawPSht < 0) {
    return { ok: false, error: 'Net Weight and P/SHT must be valid non-negative weights in M.T.' };
  }
  const pShtMt = roundDecimal(rawPSht, 4);
  const hasExplicitGross = b.gross_weight_mt !== undefined && b.gross_weight_mt !== null && b.gross_weight_mt !== '';
  const rawGross = hasExplicitGross ? Number(b.gross_weight_mt) : roundDecimal(netWt + pShtMt, 3);
  if (!Number.isFinite(rawGross) || rawGross < 0) {
    return { ok: false, error: 'Gross Weight must be a valid non-negative weight in M.T.' };
  }
  const grossWt = roundDecimal(rawGross, 3);

  const colourCode = dispatch.colour_code ? String(dispatch.colour_code).trim() : '';
  if (colourCode && !(GOVERNMENT_COLOUR_CODES as readonly string[]).includes(colourCode)) {
    return { ok: false, error: 'Colour Code / PCSO must be one of: Red, Black, Blue, Blue Red, Blue Black, Black Red.' };
  }

  const handlingType = b.handling_charge_type ? String(b.handling_charge_type).trim() : '';
  const handlingVal = computeTaxInvoiceHandlingCharge(handlingType, quantityMyp, b.handling_charge_val);

  const brandingCharge = computeTaxInvoiceBrandingPrice(saleChannel, quantityMyp);

  const nonNegFields: Array<[string, unknown]> = [
    ['Rate', b.rate_value],
    ['Material Value', b.material_value ?? b.gross_value_inr],
    ['P/Sht Value', b.p_sht_value],
    ['Other Charges', b.other_charges_val],
    ['Discount', b.discount_amount],
    ['Taxable Amount', b.taxable_value_inr],
    ['GST Percent', b.gst_percent],
    ['TCS Amount', b.tcs_amount],
  ];
  for (const [label, raw] of nonNegFields) {
    if (raw === undefined || raw === null || raw === '') continue;
    const num = Number(raw);
    if (!Number.isFinite(num) || num < 0) {
      return { ok: false, error: `${label} must be a valid non-negative number.` };
    }
  }
  if (b.gst_percent !== undefined && b.gst_percent !== null && b.gst_percent !== '' && Number(b.gst_percent) > 100) {
    return { ok: false, error: 'GST Percent cannot exceed 100%.' };
  }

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

veloraRouter.post(
  '/tax-invoices',
  requirePermission('VELORA_TAX_INVOICE', 'add'),
  asyncHandler(async (req: VeloraRequest, res) => {
    const b = (req.body || {}) as Record<string, unknown>;
    const cIds = getAllowedCompanyIds(req);
    const companyId = getWriteCompanyId(req);
    const millId = getWriteMillId(req);
    const dispatch = readInvoiceDispatchDetails(b.dispatch_details);
    const rawSaleType = String(b.sale_channel || 'Local');
    const saleChannel = rawSaleType === 'Local' ? 'Domestic' : ['Domestic', 'Export', 'Government'].includes(rawSaleType) ? rawSaleType : 'Domestic';

    const validated = await validateTaxInvoiceFields(b, dispatch, saleChannel);
    if (!validated.ok) {
      res.status(400).json({ error: validated.error });
      return;
    }

    const defaultPrefix = saleChannel === 'Export' ? 'EXP/26-27/' : saleChannel === 'Government' ? 'JC/26-27/' : 'GH/26-27/';
    const docNo = String(b.document_number || '').trim() || (await nextSeqCode('sales_invoices', 'document_number', defaultPrefix, 4));
    const id = `inv-${crypto.randomUUID().slice(0, 8)}`;

    const customerId =
      (b.customer_id as string) ||
      (await query<{ id: string }>(`SELECT id FROM customers WHERE company_id = ANY($1::text[]) LIMIT 1`, [cIds])).rows[0]?.id;
    if (!customerId) {
      res.status(400).json({ error: 'Please select a Customer (F11) or add a Customer in Customer Master before creating a Tax Invoice.' });
      return;
    }

    const custRes = await query<{
      id: string;
      name: string;
      gst_state_code: string | null;
      rate_basis: string | null;
      is_above_50l: number | boolean | null;
    }>(
      `SELECT id, name, gst_state_code, rate_basis, is_above_50l FROM customers WHERE id = $1 AND company_id = ANY($2::text[])`,
      [customerId, cIds]
    );
    const custRow = custRes.rows[0];
    if (!custRow) {
      res.status(400).json({ error: 'Selected Customer was not found in your authorised Customer Master.' });
      return;
    }

    const resolvedQuality =
      (await resolveQualityRecord(b.product_id ? String(b.product_id) : null, b.quality_name ? String(b.quality_name) : null)) ||
      (await getDefaultQualityRecord());
    if (!resolvedQuality) {
      res.status(400).json({ error: 'Please select an active Quality (F11) from qulity_master before creating a Tax Invoice.' });
      return;
    }
    const productId = resolvedQuality.id;

    const invDate = String(b.invoice_date || new Date().toISOString().slice(0, 10));
    const partyName = b.party_name !== undefined && String(b.party_name) !== '' ? String(b.party_name) : custRow?.name || null;
    const shippingPartyName = partyName;
    const rawBuyerState =
      b.party_state_code !== undefined ? b.party_state_code : custRow?.gst_state_code ?? null;
    const normalizedBuyerState = normalizeBuyerStateCode(rawBuyerState);
    const buyerStateCode = normalizedBuyerState || null;
    if (!dispatch.shipping_state_code && buyerStateCode) {
      dispatch.shipping_state_code = buyerStateCode;
    }
    const allocationNo = b.allocation_no !== undefined && b.allocation_no !== null && String(b.allocation_no) !== '' ? String(b.allocation_no) : null;

    const netWt = validated.netWt;
    const rateVal = Number(b.rate_value) || 0;
    const ratePct = (Number(b.rate_type_pct) || 100) / 100;
    const requestedBasis = b.rate_basis !== undefined && String(b.rate_basis).trim() !== '' ? normalizeRateBasis(b.rate_basis) : 'Auto';
    const rateUom = optStr(b.rate_uom);
    const unitEntries = await loadActiveUnitEntries();
    const valuation = computeTaxInvoiceMaterialValuation({
      rateBasis: requestedBasis,
      customerRateBasis: custRow?.rate_basis,
      rateUom,
      qualityType: b.quality_type,
      packingCode: b.packing_code,
      packingName: b.packing_name,
      packingQty: validated.packingQty,
      packingUnit: validated.packingUnit,
      noOfUnit: validated.noOfUnit,
      unitName: validated.unitName,
      quantityMyp: validated.quantityMyp,
      quantityUnit: validated.quantityUnit,
      netWeightMt: netWt,
      pShtMt: validated.pShtMt,
      rateValue: rateVal,
      rateTypePct: ratePct * 100,
      saleChannel,
      totalDollar: Number(b.total_dollar) || 0,
      conversionRate: Number(b.conversion_rate) || 1,
      unitEntries,
    });
    const rateBasis = valuation.rateBasis;
    const matVal =
      b.material_value !== undefined || b.gross_value_inr !== undefined
        ? roundDecimal(Math.max(0, Number(b.material_value ?? b.gross_value_inr) || 0), 2)
        : valuation.materialValue;
    const pShtVal = b.p_sht_value !== undefined ? roundDecimal(Math.max(0, Number(b.p_sht_value) || 0), 2) : valuation.pShtValue;
    const otherSigned = String(b.other_charges_sign || '+') === '-' ? -(Number(b.other_charges_val) || 0) : Number(b.other_charges_val) || 0;
    const discountAmt = roundDecimal(Math.max(0, Number(b.discount_amount) || 0), 2);
    const taxable =
      b.taxable_value_inr !== undefined && b.taxable_value_inr !== null && b.taxable_value_inr !== ''
        ? roundDecimal(Math.max(0, Number(b.taxable_value_inr) || 0), 2)
        : computeTaxInvoiceTaxableAmount({
            materialValue: matVal,
            handlingCharge: validated.handlingVal,
            brandingCharge: validated.brandingCharge,
            otherChargesSigned: otherSigned,
            discountAmount: discountAmt,
          });
    const rawGstPct =
      b.gst_percent !== undefined && b.gst_percent !== null && b.gst_percent !== ''
        ? Number(b.gst_percent)
        : (Number(b.cgst_pct) || 0) + (Number(b.sgst_pct) || 0) + (Number(b.igst_pct) || 0);
    const fobVal =
      b.fob_value !== undefined && b.fob_value !== null && b.fob_value !== ''
        ? roundDecimal(Math.max(0, Number(b.fob_value) || 0), 2)
        : computeTaxInvoiceFobValue(b.total_dollar, b.conversion_rate);
    const hasExplicitTcs = b.tcs_amount !== undefined && b.tcs_amount !== null && b.tcs_amount !== '';
    const gstSplit = computeTaxInvoiceGstSplit({
      saleChannel,
      buyerStateCode,
      gstPercent: rawGstPct,
      taxableAmount: taxable,
      tcsAmount: hasExplicitTcs ? Number(b.tcs_amount) : 0,
      above50L: false,
    });
    const cgst = gstSplit.cgstAmt;
    const sgst = gstSplit.sgstAmt;
    const igst = gstSplit.igstAmt;
    const tcs = gstSplit.tcsAmt;
    const totalInv = gstSplit.totalInvoiceAmt;

    const staticCols = [
      'id', 'company_id', 'mill_id', 'financial_year_id', 'document_number', 'invoice_date', 'due_date', 'sale_channel',
      'customer_id', 'product_id', 'hsn_code', 'billed_qty_mt', 'rate_per_mt', 'currency', 'exchange_rate',
      'gross_value_inr', 'discount_value_inr', 'taxable_value_inr', 'cgst_inr', 'sgst_inr', 'igst_inr',
      'total_invoice_inr', 'outstanding_inr', 'status', 'created_by',
      'is_nafed', 'lorry_pass_no', 'lorry_pass_date', 'proforma_inv_no', 'proforma_inv_date', 'our_bill',
      'party_contract_no', 'party_contract_date', 'our_contract_no', 'our_contract_date',
      'pcso_no', 'order_qlty', 'pcso_date', 'party_name', 'party_gstin', 'party_state_code', 'party_address', 'party_city', 'party_state',
      'shipping_party_name', 'shipping_address', 'broker_name', 'broker_gstin', 'broker_state_code',
      'quality_name', 'packing_code', 'packing_name', 'packing_qty', 'packing_unit', 'allocation_no',
      'no_of_unit', 'unit_name', 'quantity_myp', 'quantity_unit',
      'net_weight_mt', 'p_sht_mt', 'gross_weight_mt', 'p_sht_value', 'rate_value', 'rate_type_pct', 'rate_basis', 'rate_uom', 'material_value',
      'handling_charge_type', 'handling_charge_val', 'other_charges_sign', 'other_charges_val',
      'total_dollar', 'conversion_rate', 'branding_charge_ps', 'discount_amount', 'fob_value',
      'cgst_pct', 'sgst_pct', 'igst_pct', 'tcs_amount', 'last_mod_date', 'is_misc', 'remarks', 'created_at',
      ...invoiceDispatchFields.map(({ key }) => key),
    ];

    const staticVals: SqlParam[] = [
      id, companyId, millId, FY_ID, docNo, invDate, invDate, saleChannel,
      customerId, productId, String(b.hsn_code || resolvedQuality.hsn_code || '63051040'), netWt, Number(b.rate_value) || 0,
      saleChannel === 'Export' ? 'USD' : 'INR', Number(b.conversion_rate) || 1,
      matVal, discountAmt, taxable, cgst, sgst, igst, totalInv, totalInv, 'Posted', req.user!.username,
      b.is_nafed ? 1 : 0, optStr(b.lorry_pass_no), optStr(b.lorry_pass_date), optStr(b.proforma_inv_no), optStr(b.proforma_inv_date), optStr(b.our_bill),
      optStr(b.party_contract_no), optStr(b.party_contract_date), optStr(b.our_contract_no), optStr(b.our_contract_date),
      optStr(b.pcso_no), optStr(b.order_qlty), optStr(b.pcso_date), partyName, optStr(b.party_gstin), buyerStateCode,
      optStr(b.party_address), optStr(b.party_city), optStr(b.party_state), shippingPartyName, optStr(b.shipping_address),
      optStr(b.broker_name), optStr(b.broker_gstin), optStr(b.broker_state_code), optStr(b.quality_name) ?? resolvedQuality.name,
      optStr(b.packing_code), optStr(b.packing_name), validated.packingQty, validated.packingUnit, allocationNo,
      validated.noOfUnit, validated.unitName, validated.quantityMyp, validated.quantityUnit,
      netWt, validated.pShtMt, validated.grossWt, pShtVal,
      rateVal, Number(b.rate_type_pct) || 100, rateBasis, rateUom ?? valuation.effectiveRateUom, matVal,
      validated.handlingType, validated.handlingVal, String(b.other_charges_sign || '+'), Number(b.other_charges_val) || 0,
      Number(b.total_dollar) || 0, Number(b.conversion_rate) || 1, validated.brandingCharge, discountAmt, fobVal,
      gstSplit.cgstPct, gstSplit.sgstPct, gstSplit.igstPct, tcs,
      `${invDate} ${new Date().toTimeString().slice(0, 5)}`, b.is_misc ? 1 : 0, String(b.remarks ?? ''),
      new Date().toISOString(),
      ...invoiceDispatchFields.map(({ key }) => dispatch[key] ?? null),
    ];

    const salesInvoiceCols = new Set(await getTableColumnNames('sales_invoices'));
    if (salesInvoiceCols.has('quality_type')) {
      staticCols.push('quality_type');
      staticVals.push(valuation.qualityType);
    }

    const placeholders = staticCols.map((_, i) => `$${i + 1}`).join(', ');
    const created = await runInTransaction(async (tx) => {
      const insRes = await tx.query(
        `INSERT INTO sales_invoices (${staticCols.join(', ')}) VALUES (${placeholders}) RETURNING *`,
        staticVals
      );

      await tx.query(
        `UPDATE customers
         SET cumulative_sale_inr = COALESCE(cumulative_sale_inr, 0) + $1,
             is_above_50l = CASE WHEN (COALESCE(cumulative_sale_inr, 0) + $2) >= 5000000 THEN 1 ELSE is_above_50l END
         WHERE id = $3`,
        [totalInv, totalInv, customerId]
      );

      await syncSavedTransporter(tx, companyId, dispatch);
      await syncSavedPackingMaster(tx, validated.packingUnit, optStr(b.packing_name) ?? undefined, validated.packingQty);
      return insRes.rows[0];
    });

    await writeAuditLog({
      userId: req.user!.id,
      username: req.user!.username,
      action: 'CREATE',
      moduleCode: 'VELORA_TAX_INVOICE',
      recordId: id,
      documentNumber: docNo,
      companyId,
      requestId: req.requestId,
    });
    res.status(201).json({
      ...created,
      quality_type: created.quality_type || valuation.qualityType,
    });
  })
);

veloraRouter.put(
  '/tax-invoices/:id',
  requirePermission('VELORA_TAX_INVOICE', 'edit'),
  asyncHandler(async (req: VeloraRequest, res) => {
    const cIds = getAllowedCompanyIds(req);
    const existingRes = await query<{
      id: string;
      company_id: string;
      document_number: string;
      sale_channel: string;
      customer_id: string;
      party_name: string | null;
      party_state_code: string | null;
      allocation_no: string | null;
      packing_code: string | null;
      packing_name: string | null;
      packing_unit: string | null;
      unit_name: string | null;
      quantity_unit: string | null;
      p_sht_mt: number | null;
      rate_basis: string | null;
      rate_uom: string | null;
      cgst_pct: number | null;
      sgst_pct: number | null;
      igst_pct: number | null;
      tcs_amount: number | null;
      total_invoice_inr: number | null;
      paid_amount_inr: number | null;
      status: string | null;
    }>(
      `SELECT id, company_id, document_number, sale_channel, customer_id, party_name, party_state_code, allocation_no, packing_code, packing_name, packing_unit, unit_name, quantity_unit, p_sht_mt, rate_basis, rate_uom, cgst_pct, sgst_pct, igst_pct, tcs_amount, total_invoice_inr, paid_amount_inr, status
       FROM sales_invoices
       WHERE id = $1 AND company_id = ANY($2::text[]) AND COALESCE(is_deleted, 0) = 0`,
      [req.params.id, cIds]
    );
    const existing = existingRes.rows[0];
    if (!existing) {
      res.status(404).json({ error: 'Tax Invoice not found in your authorised scope.' });
      return;
    }
    if (existing.status === 'Cancelled' || existing.status === 'Paid') {
      res.status(400).json({ error: `Invoices with status "${existing.status}" cannot be modified.` });
      return;
    }

    const b = (req.body || {}) as Record<string, unknown>;
    const dispatch = readInvoiceDispatchDetails(b.dispatch_details);
    const rawSaleType = b.sale_channel ? String(b.sale_channel) : existing.sale_channel;
    const saleChannel = rawSaleType === 'Local' ? 'Domestic' : ['Domestic', 'Export', 'Government'].includes(rawSaleType) ? rawSaleType : existing.sale_channel;

    const validated = await validateTaxInvoiceFields(b, dispatch, saleChannel, existing);
    if (!validated.ok) {
      res.status(400).json({ error: validated.error });
      return;
    }

    const targetCustomerId = (b.customer_id as string) || existing.customer_id;
    const custRes = await query<{
      id: string;
      name: string;
      gst_state_code: string | null;
      rate_basis: string | null;
      is_above_50l: number | boolean | null;
    }>(
      `SELECT id, name, gst_state_code, rate_basis, is_above_50l FROM customers WHERE id = $1 AND company_id = ANY($2::text[])`,
      [targetCustomerId, cIds]
    );
    const custRow = custRes.rows[0];
    if (!custRow) {
      res.status(400).json({ error: 'Selected Customer was not found in your authorised Customer Master.' });
      return;
    }

    const partyName =
      b.party_name !== undefined && String(b.party_name) !== ''
        ? String(b.party_name)
        : existing.party_name || custRow?.name || null;
    const shippingPartyName = partyName;
    const rawBuyerState =
      b.party_state_code !== undefined
        ? b.party_state_code
        : existing.party_state_code ?? custRow?.gst_state_code ?? null;
    const normalizedBuyerState = normalizeBuyerStateCode(rawBuyerState);
    const buyerStateCode = normalizedBuyerState || null;
    const allocationNo =
      b.allocation_no === undefined
        ? existing.allocation_no
        : String(b.allocation_no ?? '') === ''
        ? null
        : String(b.allocation_no);

    const invDate = String(b.invoice_date || new Date().toISOString().slice(0, 10));
    const netWt = validated.netWt;
    const rateVal = Number(b.rate_value) || 0;
    const ratePct = (Number(b.rate_type_pct) || 100) / 100;
    const unitChanged =
      b.unit_name !== undefined && String(b.unit_name).trim() !== '' && isBaleUnit(b.unit_name) !== isBaleUnit(existing.unit_name);
    const customerChanged = b.customer_id !== undefined && String(b.customer_id) !== String(existing.customer_id);
    const requestedBasis =
      b.rate_basis !== undefined && String(b.rate_basis).trim() !== ''
        ? normalizeRateBasis(b.rate_basis)
        : unitChanged || customerChanged
        ? 'Auto'
        : normalizeRateBasis(existing.rate_basis);
    const rateUom = b.rate_uom === undefined ? existing.rate_uom : optStr(b.rate_uom);
    const unitEntries = await loadActiveUnitEntries();
    const valuation = computeTaxInvoiceMaterialValuation({
      rateBasis: requestedBasis,
      customerRateBasis: custRow?.rate_basis,
      rateUom,
      qualityType: b.quality_type,
      packingCode: b.packing_code !== undefined ? b.packing_code : existing.packing_code,
      packingName: b.packing_name !== undefined ? b.packing_name : existing.packing_name,
      packingQty: validated.packingQty,
      packingUnit: validated.packingUnit,
      noOfUnit: validated.noOfUnit,
      unitName: validated.unitName,
      quantityMyp: validated.quantityMyp,
      quantityUnit: validated.quantityUnit,
      netWeightMt: netWt,
      pShtMt: validated.pShtMt,
      rateValue: rateVal,
      rateTypePct: ratePct * 100,
      saleChannel,
      totalDollar: Number(b.total_dollar) || 0,
      conversionRate: Number(b.conversion_rate) || 1,
      unitEntries,
    });
    const rateBasis = valuation.rateBasis;
    const matVal =
      b.material_value !== undefined || b.gross_value_inr !== undefined
        ? roundDecimal(Math.max(0, Number(b.material_value ?? b.gross_value_inr) || 0), 2)
        : valuation.materialValue;
    const pShtVal = b.p_sht_value !== undefined ? roundDecimal(Math.max(0, Number(b.p_sht_value) || 0), 2) : valuation.pShtValue;
    const otherSigned = String(b.other_charges_sign || '+') === '-' ? -(Number(b.other_charges_val) || 0) : Number(b.other_charges_val) || 0;
    const discountAmt = roundDecimal(Math.max(0, Number(b.discount_amount) || 0), 2);
    const taxable =
      b.taxable_value_inr !== undefined && b.taxable_value_inr !== null && b.taxable_value_inr !== ''
        ? roundDecimal(Math.max(0, Number(b.taxable_value_inr) || 0), 2)
        : computeTaxInvoiceTaxableAmount({
            materialValue: matVal,
            handlingCharge: validated.handlingVal,
            brandingCharge: validated.brandingCharge,
            otherChargesSigned: otherSigned,
            discountAmount: discountAmt,
          });
    const rawGstPct =
      b.gst_percent !== undefined && b.gst_percent !== null && b.gst_percent !== ''
        ? Number(b.gst_percent)
        : b.cgst_pct !== undefined || b.sgst_pct !== undefined || b.igst_pct !== undefined
        ? (Number(b.cgst_pct) || 0) + (Number(b.sgst_pct) || 0) + (Number(b.igst_pct) || 0)
        : (Number(existing.cgst_pct) || 0) + (Number(existing.sgst_pct) || 0) + (Number(existing.igst_pct) || 0);
    const fobVal =
      b.fob_value !== undefined && b.fob_value !== null && b.fob_value !== ''
        ? roundDecimal(Math.max(0, Number(b.fob_value) || 0), 2)
        : computeTaxInvoiceFobValue(b.total_dollar, b.conversion_rate);
    const hasExplicitTcs = b.tcs_amount !== undefined && b.tcs_amount !== null && b.tcs_amount !== '';
    const tcsSeed = hasExplicitTcs ? Number(b.tcs_amount) : Number(existing.tcs_amount ?? 0);
    const gstSplit = computeTaxInvoiceGstSplit({
      saleChannel,
      buyerStateCode,
      gstPercent: rawGstPct,
      taxableAmount: taxable,
      tcsAmount: tcsSeed,
      above50L: false,
    });
    const cgst = gstSplit.cgstAmt;
    const sgst = gstSplit.sgstAmt;
    const igst = gstSplit.igstAmt;
    const tcs = gstSplit.tcsAmt;
    const totalInv = gstSplit.totalInvoiceAmt;
    const prevTotalInv = Number(existing.total_invoice_inr || 0);
    const nextOutstanding = roundDecimal(Math.max(0, totalInv - Number(existing.paid_amount_inr || 0)), 2);

    const assignments: Array<[string, SqlParam]> = [
      ['sale_channel', saleChannel],
      ['invoice_date', invDate],
      ['is_nafed', b.is_nafed ? 1 : 0],
      ['lorry_pass_no', optStr(b.lorry_pass_no)],
      ['lorry_pass_date', optStr(b.lorry_pass_date)],
      ['proforma_inv_no', optStr(b.proforma_inv_no)],
      ['proforma_inv_date', optStr(b.proforma_inv_date)],
      ['our_bill', optStr(b.our_bill)],
      ['party_contract_no', optStr(b.party_contract_no)],
      ['party_contract_date', optStr(b.party_contract_date)],
      ['our_contract_no', optStr(b.our_contract_no)],
      ['our_contract_date', optStr(b.our_contract_date)],
      ['pcso_no', optStr(b.pcso_no)],
      ['order_qlty', optStr(b.order_qlty)],
      ['pcso_date', optStr(b.pcso_date)],
      ['party_name', partyName],
      ['party_gstin', optStr(b.party_gstin)],
      ['party_state_code', buyerStateCode],
      ['party_address', optStr(b.party_address)],
      ['party_city', optStr(b.party_city)],
      ['party_state', optStr(b.party_state)],
      ['shipping_party_name', shippingPartyName],
      ['shipping_address', optStr(b.shipping_address)],
      ['broker_name', optStr(b.broker_name)],
      ['broker_gstin', optStr(b.broker_gstin)],
      ['broker_state_code', optStr(b.broker_state_code)],
      ['quality_name', optStr(b.quality_name)],
      ['hsn_code', String(b.hsn_code || '63051040')],
      ['packing_code', optStr(b.packing_code)],
      ['packing_name', optStr(b.packing_name)],
      ['packing_qty', validated.packingQty],
      ['packing_unit', validated.packingUnit],
      ['allocation_no', allocationNo],
      ['no_of_unit', validated.noOfUnit],
      ['unit_name', validated.unitName],
      ['quantity_myp', validated.quantityMyp],
      ['quantity_unit', validated.quantityUnit],
      ['billed_qty_mt', netWt],
      ['net_weight_mt', netWt],
      ['p_sht_mt', validated.pShtMt],
      ['gross_weight_mt', validated.grossWt],
      ['p_sht_value', pShtVal],
      ['rate_per_mt', rateVal],
      ['rate_value', rateVal],
      ['rate_type_pct', Number(b.rate_type_pct) || 100],
      ['rate_basis', rateBasis],
      ['rate_uom', rateUom ?? valuation.effectiveRateUom ?? null],
      ['gross_value_inr', matVal],
      ['material_value', matVal],
      ['handling_charge_type', validated.handlingType],
      ['handling_charge_val', validated.handlingVal],
      ['other_charges_sign', String(b.other_charges_sign || '+')],
      ['other_charges_val', Number(b.other_charges_val) || 0],
      ['total_dollar', Number(b.total_dollar) || 0],
      ['conversion_rate', Number(b.conversion_rate) || 1],
      ['branding_charge_ps', validated.brandingCharge],
      ['discount_amount', discountAmt],
      ['fob_value', fobVal],
      ['taxable_value_inr', taxable],
      ['cgst_pct', gstSplit.cgstPct],
      ['cgst_inr', cgst],
      ['sgst_pct', gstSplit.sgstPct],
      ['sgst_inr', sgst],
      ['igst_pct', gstSplit.igstPct],
      ['igst_inr', igst],
      ['tcs_amount', tcs],
      ['total_invoice_inr', totalInv],
      ['outstanding_inr', nextOutstanding],
      ['last_mod_date', `${invDate} ${new Date().toTimeString().slice(0, 5)}`],
    ];

    const salesInvoiceCols = new Set(await getTableColumnNames('sales_invoices'));
    if (salesInvoiceCols.has('quality_type')) {
      assignments.push(['quality_type', valuation.qualityType]);
    }
    if (b.customer_id) assignments.push(['customer_id', String(b.customer_id)]);
    if (b.product_id) assignments.push(['product_id', String(b.product_id)]);
    if (b.remarks !== undefined) assignments.push(['remarks', String(b.remarks ?? '')]);
    if (b.dispatch_details !== undefined) {
      for (const { key } of invoiceDispatchFields) {
        assignments.push([key, dispatch[key] ?? null]);
      }
    }

    const setClause = assignments.map(([col], i) => `${col} = $${i + 1}`).join(', ');
    const vals: SqlParam[] = [...assignments.map(([, v]) => v), req.params.id, cIds];

    const updated = await runInTransaction(async (tx) => {
      const updRes = await tx.query(
        `UPDATE sales_invoices SET ${setClause} WHERE id = $${vals.length - 1} AND company_id = ANY($${vals.length}::text[]) RETURNING *`,
        vals
      );
      if (targetCustomerId !== existing.customer_id) {
        if (prevTotalInv > 0) {
          await tx.query(
            `UPDATE customers
             SET cumulative_sale_inr = GREATEST(0, COALESCE(cumulative_sale_inr, 0) - $1),
                 is_above_50l = CASE WHEN GREATEST(0, COALESCE(cumulative_sale_inr, 0) - $1) >= 5000000 THEN 1 ELSE 0 END
             WHERE id = $2`,
            [prevTotalInv, existing.customer_id]
          );
        }
        await tx.query(
          `UPDATE customers
           SET cumulative_sale_inr = COALESCE(cumulative_sale_inr, 0) + $1,
               is_above_50l = CASE WHEN (COALESCE(cumulative_sale_inr, 0) + $1) >= 5000000 THEN 1 ELSE is_above_50l END
           WHERE id = $2`,
          [totalInv, targetCustomerId]
        );
      } else {
        const delta = roundDecimal(totalInv - prevTotalInv, 2);
        if (delta !== 0) {
          await tx.query(
            `UPDATE customers
             SET cumulative_sale_inr = GREATEST(0, COALESCE(cumulative_sale_inr, 0) + $1),
                 is_above_50l = CASE WHEN GREATEST(0, COALESCE(cumulative_sale_inr, 0) + $1) >= 5000000 THEN 1 ELSE 0 END
             WHERE id = $2`,
            [delta, targetCustomerId]
          );
        }
      }
      if (b.dispatch_details !== undefined) {
        await syncSavedTransporter(tx, existing.company_id || COMPANY_ID, dispatch);
      }
      await syncSavedPackingMaster(tx, validated.packingUnit, optStr(b.packing_name) ?? undefined, validated.packingQty);
      return updRes.rows[0];
    });

    await writeAuditLog({
      userId: req.user!.id,
      username: req.user!.username,
      action: 'UPDATE',
      moduleCode: 'VELORA_TAX_INVOICE',
      recordId: req.params.id,
      documentNumber: existing.document_number,
      companyId: existing.company_id,
      previousValue: { total_invoice_inr: prevTotalInv, customer_id: existing.customer_id },
      newValue: { total_invoice_inr: totalInv, customer_id: targetCustomerId },
      ipAddress: req.ip,
      requestId: req.requestId,
    });

    res.json({
      ...updated,
      quality_type: updated.quality_type || valuation.qualityType,
    });
  })
);

veloraRouter.delete(
  '/tax-invoices/:id',
  requirePermission('VELORA_TAX_INVOICE', 'delete'),
  asyncHandler(async (req: VeloraRequest, res) => {
    const cIds = getAllowedCompanyIds(req);
    const invRes = await query<{ id: string; company_id: string; document_number: string; customer_id: string; total_invoice_inr: number | null }>(
      `SELECT id, company_id, document_number, customer_id, total_invoice_inr
       FROM sales_invoices
       WHERE id = $1 AND company_id = ANY($2::text[]) AND COALESCE(is_deleted, 0) = 0`,
      [req.params.id, cIds]
    );
    const inv = invRes.rows[0];
    if (!inv) {
      res.status(404).json({ error: 'Tax Invoice not found in your authorised scope.' });
      return;
    }
    const rawReason = String(req.body?.remarks || req.body?.delete_reason || '').trim();
    const reason = (rawReason || 'Deleted via Tax Invoice Entry').slice(0, 200);
    await runInTransaction(async (tx) => {
      await tx.query(
        `UPDATE sales_invoices SET is_deleted = 1, delete_reason = $1, status = 'Cancelled', last_mod_date = CURRENT_TIMESTAMP WHERE id = $2`,
        [reason, req.params.id]
      );
      if (inv.customer_id && Number(inv.total_invoice_inr || 0) > 0) {
        await tx.query(
          `UPDATE customers
           SET cumulative_sale_inr = GREATEST(0, COALESCE(cumulative_sale_inr, 0) - $1),
               is_above_50l = CASE WHEN GREATEST(0, COALESCE(cumulative_sale_inr, 0) - $1) >= 5000000 THEN 1 ELSE 0 END
           WHERE id = $2`,
          [Number(inv.total_invoice_inr), inv.customer_id]
        );
      }
    });
    await writeAuditLog({
      userId: req.user!.id,
      username: req.user!.username,
      action: 'DELETE',
      moduleCode: 'VELORA_TAX_INVOICE',
      recordId: req.params.id,
      documentNumber: inv.document_number,
      companyId: inv.company_id,
      reason,
      ipAddress: req.ip,
      requestId: req.requestId,
    });
    res.json({ ok: true });
  })
);

veloraRouter.post(
  '/tax-invoices/:id/delete',
  requirePermission('VELORA_INV_DELETE', 'delete'),
  asyncHandler(async (req: VeloraRequest, res) => {
    const cIds = getAllowedCompanyIds(req);
    const remarks = String(req.body?.remarks || '').trim();
    if (!remarks) {
      res.status(400).json({ error: 'Delete remarks (max 200 characters) are mandatory.' });
      return;
    }
    if (remarks.length > 200) {
      res.status(400).json({ error: 'Remarks must not exceed 200 characters.' });
      return;
    }
    const invRes = await query<{ id: string; company_id: string; document_number: string; customer_id: string; total_invoice_inr: number | null }>(
      `SELECT id, company_id, document_number, customer_id, total_invoice_inr
       FROM sales_invoices
       WHERE id = $1 AND company_id = ANY($2::text[]) AND COALESCE(is_deleted, 0) = 0`,
      [req.params.id, cIds]
    );
    const inv = invRes.rows[0];
    if (!inv) {
      res.status(404).json({ error: 'Tax Invoice not found in your authorised scope.' });
      return;
    }
    await runInTransaction(async (tx) => {
      await tx.query(
        `UPDATE sales_invoices SET is_deleted = 1, delete_reason = $1, status = 'Cancelled', last_mod_date = CURRENT_TIMESTAMP WHERE id = $2`,
        [remarks, req.params.id]
      );
      if (inv.customer_id && Number(inv.total_invoice_inr || 0) > 0) {
        await tx.query(
          `UPDATE customers
           SET cumulative_sale_inr = GREATEST(0, COALESCE(cumulative_sale_inr, 0) - $1),
               is_above_50l = CASE WHEN GREATEST(0, COALESCE(cumulative_sale_inr, 0) - $1) >= 5000000 THEN 1 ELSE 0 END
           WHERE id = $2`,
          [Number(inv.total_invoice_inr), inv.customer_id]
        );
      }
    });
    await writeAuditLog({
      userId: req.user!.id,
      username: req.user!.username,
      action: 'DELETE',
      moduleCode: 'VELORA_INV_DELETE',
      recordId: req.params.id,
      documentNumber: inv.document_number,
      companyId: inv.company_id,
      reason: remarks,
      ipAddress: req.ip,
      requestId: req.requestId,
    });
    res.json({ ok: true });
  })
);

// WayBill Entry
veloraRouter.get(
  '/waybills',
  requirePermission('VELORA_WAYBILL', 'view'),
  asyncHandler(async (req: VeloraRequest, res) => {
    const cIds = getAllowedCompanyIds(req);
    const q = String(req.query.q || '').trim().toLowerCase();
    const rowsRes = await query<{ id: string; taxinvoice_no: string; taxinvoice_date: string; waybill_no: string | null }>(
      `SELECT id, document_number AS taxinvoice_no, invoice_date AS taxinvoice_date, waybill_no
       FROM sales_invoices
       WHERE company_id = ANY($1::text[]) AND COALESCE(is_deleted, 0) = 0
       ORDER BY invoice_date DESC, document_number ASC`,
      [cIds]
    );

    const filtered = q
      ? rowsRes.rows.filter((r) => r.taxinvoice_no.toLowerCase().includes(q) || (r.waybill_no || '').toLowerCase().includes(q))
      : rowsRes.rows;
    res.json({ rows: filtered });
  })
);

veloraRouter.post(
  '/waybills',
  requirePermission('VELORA_WAYBILL', 'edit'),
  asyncHandler(async (req: VeloraRequest, res) => {
    const cIds = getAllowedCompanyIds(req);
    const taxInvNo = String(req.body?.taxinvoice_no || '').trim();
    const waybillNo = String(req.body?.waybill_no || '').trim();
    if (!taxInvNo || !/^\d{12}$/.test(waybillNo)) {
      res.status(400).json({ error: 'Enter a Tax Invoice No and a 12-digit e-Way Bill number.' });
      return;
    }
    const result = await query<{ id: string; company_id: string }>(
      `UPDATE sales_invoices SET waybill_no = $1, eway_bill_status = 'Recorded'
       WHERE document_number = $2 AND company_id = ANY($3::text[]) AND COALESCE(is_deleted, 0) = 0
       RETURNING id, company_id`,
      [waybillNo, taxInvNo, cIds]
    );
    if (!result.rowCount) {
      res.status(404).json({ error: `Tax Invoice "${taxInvNo}" not found in your authorised scope.` });
      return;
    }
    await writeAuditLog({
      userId: req.user!.id,
      username: req.user!.username,
      action: 'UPDATE',
      moduleCode: 'VELORA_WAYBILL',
      recordId: result.rows[0]?.id,
      documentNumber: taxInvNo,
      companyId: result.rows[0]?.company_id,
      newValue: waybillNo,
      ipAddress: req.ip,
      requestId: req.requestId,
    });
    res.json({ ok: true, taxinvoice_no: taxInvNo, waybill_no: waybillNo });
  })
);

// =========================================================================
// 6. PCSO ORDER ENTRY
// =========================================================================
veloraRouter.get(
  '/pcso-orders',
  requirePermission('VELORA_PCSO_ENTRY', 'view'),
  asyncHandler(async (req: VeloraRequest, res) => {
    const cIds = getAllowedCompanyIds(req);
    const [rowsRes, qualityMap] = await Promise.all([
      query<Record<string, unknown>>(
        `SELECT g.*, p.name AS quality_name, p.code AS product_code
         FROM government_orders g
         LEFT JOIN products p ON p.id = g.product_id
         WHERE g.company_id = ANY($1::text[]) AND COALESCE(g.is_deleted, 0) = 0
         ORDER BY g.order_date DESC`,
        [cIds]
      ),
      buildQualityLookupMap(),
    ]);
    const rows = rowsRes.rows.map((r) => {
      const q = qualityMap.get(String(r.product_id || ''));
      return {
        ...r,
        quality_name: r.quality_name || q?.name || null,
        product_code: r.product_code || q?.code || null,
      };
    });
    res.json({ rows });
  })
);

veloraRouter.post(
  '/pcso-orders',
  requirePermission('VELORA_PCSO_ENTRY', 'add'),
  asyncHandler(async (req: VeloraRequest, res) => {
    const b = req.body || {};
    const companyId = getWriteCompanyId(req);
    const millId = getWriteMillId(req);
    const pcsoNo = String(b.jco_indent_number || '').trim();
    if (!pcsoNo) {
      res.status(400).json({ error: 'PCSO No is required.' });
      return;
    }

    const prod =
      (await resolveQualityRecord(b.product_id ? String(b.product_id) : null, b.quality_name ? String(b.quality_name) : null)) ||
      (await getDefaultQualityRecord());
    if (!prod) {
      res.status(400).json({ error: 'Please select an active Quality from qulity_master before creating a PCSO Order.' });
      return;
    }

    const qtyBales = Number(b.allocated_bales ?? b.quantity) || 0;
    const qtyMt = roundDecimal((qtyBales * 290) / 1000, 2);
    const price = Number(b.rate_per_mt_inr ?? b.price) || 0;
    const id = `gov-${crypto.randomUUID().slice(0, 8)}`;
    const docNo = await nextSeqCode('government_orders', 'document_number', 'PCSO/26-27/', 6);

    const insRes = await query(
      `INSERT INTO government_orders (
        id, company_id, mill_id, document_number, jco_indent_number, allocation_month, agency_name, consignee_name,
        product_id, order_date, delivery_deadline, allocated_bales, bags_per_bale, allocated_bags,
        ordered_qty_mt, pending_qty_mt, rate_per_mt_inr, total_value_inr,
        quality_type, indentor, jute_linkage, delivery_mode, extension_date, mill_name, colour_code, status, created_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 500, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24, 'Active', CURRENT_TIMESTAMP)
      RETURNING *`,
      [
        id,
        companyId,
        millId,
        docNo,
        pcsoNo,
        String(b.order_date || '2026-12-01').slice(0, 7),
        String(b.agency_name || 'Food Corporation of India'),
        String(b.agency_name || 'Depot'),
        prod.id,
        String(b.order_date || new Date().toISOString().slice(0, 10)),
        String(b.delivery_deadline || '2027-01-31'),
        qtyBales,
        qtyBales * 500,
        qtyMt,
        qtyMt,
        price,
        roundDecimal(qtyMt * price, 2),
        String(b.quality_type || 'B'),
        b.indentor || null,
        b.jute_linkage || null,
        String(b.delivery_mode || 'Road'),
        b.extension_date || null,
        String(b.mill_name || 'BALLY JUTE COMPANY LTD.'),
        b.colour_code || null,
      ]
    );
    await writeAuditLog({
      userId: req.user!.id,
      username: req.user!.username,
      action: 'CREATE',
      moduleCode: 'VELORA_PCSO_ENTRY',
      recordId: id,
      documentNumber: pcsoNo || docNo,
      companyId,
      ipAddress: req.ip,
      requestId: req.requestId,
    });
    res.status(201).json(insRes.rows[0]);
  })
);

veloraRouter.put(
  '/pcso-orders/:id',
  requirePermission('VELORA_PCSO_ENTRY', 'edit'),
  asyncHandler(async (req: VeloraRequest, res) => {
    const cIds = getAllowedCompanyIds(req);
    const b = req.body || {};
    const qtyBales = Number(b.allocated_bales ?? b.quantity) || 0;
    const qtyMt = roundDecimal((qtyBales * 290) / 1000, 2);
    const price = Number(b.rate_per_mt_inr ?? b.price) || 0;

    const updRes = await query<Record<string, unknown>>(
      `UPDATE government_orders SET
        jco_indent_number = $1, order_date = $2, allocated_bales = $3, ordered_qty_mt = $4, pending_qty_mt = $5,
        rate_per_mt_inr = $6, total_value_inr = $7, quality_type = $8, indentor = $9, jute_linkage = $10,
        agency_name = $11, delivery_mode = $12, delivery_deadline = $13, extension_date = $14, mill_name = $15, colour_code = $16
       WHERE id = $17 AND company_id = ANY($18::text[]) AND COALESCE(is_deleted, 0) = 0
       RETURNING *`,
      [
        String(b.jco_indent_number || ''),
        String(b.order_date || ''),
        qtyBales,
        qtyMt,
        qtyMt,
        price,
        roundDecimal(qtyMt * price, 2),
        String(b.quality_type || 'B'),
        b.indentor || null,
        b.jute_linkage || null,
        String(b.agency_name || ''),
        String(b.delivery_mode || 'Road'),
        String(b.delivery_deadline || ''),
        b.extension_date || null,
        String(b.mill_name || 'BALLY JUTE COMPANY LTD.'),
        b.colour_code || null,
        req.params.id,
        cIds,
      ]
    );
    if (!updRes.rowCount) {
      res.status(404).json({ error: 'PCSO Order not found in your authorised scope.' });
      return;
    }
    const updated = updRes.rows[0];
    await writeAuditLog({
      userId: req.user!.id,
      username: req.user!.username,
      action: 'UPDATE',
      moduleCode: 'VELORA_PCSO_ENTRY',
      recordId: req.params.id,
      documentNumber: String(updated?.jco_indent_number || updated?.document_number || ''),
      companyId: updated?.company_id ? String(updated.company_id) : undefined,
      ipAddress: req.ip,
      requestId: req.requestId,
    });
    res.json(updated);
  })
);

veloraRouter.delete(
  '/pcso-orders/:id',
  requirePermission('VELORA_PCSO_ENTRY', 'delete'),
  asyncHandler(async (req: VeloraRequest, res) => {
    const cIds = getAllowedCompanyIds(req);
    const existingRes = await query<{ id: string; company_id: string; document_number: string; jco_indent_number: string }>(
      `SELECT id, company_id, document_number, jco_indent_number
       FROM government_orders
       WHERE id = $1 AND company_id = ANY($2::text[]) AND COALESCE(is_deleted, 0) = 0`,
      [req.params.id, cIds]
    );
    const existing = existingRes.rows[0];
    if (!existing) {
      res.status(404).json({ error: 'PCSO Order not found in your authorised scope.' });
      return;
    }
    const reason = String(req.body?.delete_reason || 'Deleted via PCSO Order Entry').trim().slice(0, 200);
    await query(`UPDATE government_orders SET is_deleted = 1, delete_reason = $1, status = 'Cancelled' WHERE id = $2`, [
      reason,
      req.params.id,
    ]);
    await writeAuditLog({
      userId: req.user!.id,
      username: req.user!.username,
      action: 'DELETE',
      moduleCode: 'VELORA_PCSO_ENTRY',
      recordId: req.params.id,
      documentNumber: existing.jco_indent_number || existing.document_number,
      companyId: existing.company_id,
      reason,
      ipAddress: req.ip,
      requestId: req.requestId,
    });
    res.json({ ok: true });
  })
);

// =========================================================================
// 7. IW ENTRY & CONTAINER RENT ENTRY
// =========================================================================
veloraRouter.get(
  '/iw-entries',
  requirePermission('VELORA_IW_ENTRY', 'view'),
  asyncHandler(async (req: VeloraRequest, res) => {
    const cIds = getAllowedCompanyIds(req);
    const fromDate = String(req.query.fromDate || '').trim();
    const toDate = String(req.query.toDate || '').trim();
    const iwNo = String(req.query.iwNo || '').trim().toLowerCase();
    const invNo = String(req.query.invNo || '').trim().toLowerCase();

    const rowsRes = await query<Record<string, unknown>>(
      `SELECT * FROM iw_entries WHERE company_id = ANY($1::text[]) ORDER BY inv_date DESC, inv_no ASC`,
      [cIds]
    );
    const filtered = rowsRes.rows.filter((r) => {
      const d = String(r.inv_date || '');
      if (fromDate && d < fromDate) return false;
      if (toDate && d > toDate) return false;
      if (iwNo && !String(r.iw_no || '').toLowerCase().includes(iwNo)) return false;
      if (invNo && !String(r.inv_no || '').toLowerCase().includes(invNo)) return false;
      return true;
    });
    res.json({ rows: filtered });
  })
);

veloraRouter.post(
  '/iw-entries/batch',
  requirePermission('VELORA_IW_ENTRY', 'edit'),
  asyncHandler(async (req: VeloraRequest, res) => {
    const cIds = getAllowedCompanyIds(req);
    const rows = Array.isArray(req.body?.rows) ? (req.body.rows as Array<Record<string, unknown>>) : [];
    let updatedCount = 0;
    await runInTransaction(async (tx) => {
      for (const r of rows) {
        const upd = await tx.query(
          `UPDATE iw_entries SET
            iw_tax_inv1 = $1, iw_tax_date = $2, iw_value = $3,
            container_inv_no = $4, container_inv_date = $5, container_value = $6, cont_reverse = $7,
            updated_at = CURRENT_TIMESTAMP
           WHERE id = $8 AND company_id = ANY($9::text[])`,
          [
            String(r.iw_tax_inv1 || ''),
            String(r.iw_tax_date || ''),
            Number(r.iw_value) || 0,
            String(r.container_inv_no || ''),
            String(r.container_inv_date || ''),
            Number(r.container_value) || 0,
            Number(r.cont_reverse) || 0,
            String(r.id),
            cIds,
          ]
        );
        updatedCount += upd.rowCount || 0;
      }
    });
    await writeAuditLog({
      userId: req.user!.id,
      username: req.user!.username,
      action: 'BATCH_UPDATE',
      moduleCode: 'VELORA_IW_ENTRY',
      newValue: { updatedCount },
      companyId: getWriteCompanyId(req),
      ipAddress: req.ip,
      requestId: req.requestId,
    });
    res.json({ ok: true, updated: updatedCount });
  })
);

// =========================================================================
// 8. FREIGHT ENTRY
// =========================================================================
veloraRouter.get(
  '/freight-entries',
  requirePermission('VELORA_FREIGHT', 'view'),
  asyncHandler(async (req: VeloraRequest, res) => {
    const cIds = getAllowedCompanyIds(req);
    const rowsRes = await query<Record<string, unknown>>(
      `SELECT * FROM freight_entries WHERE company_id = ANY($1::text[]) ORDER BY created_at DESC`,
      [cIds]
    );
    res.json({
      rows: rowsRes.rows.map((r) => ({ ...r, lines: JSON.parse(String(r.lines_json || '[]')) })),
    });
  })
);

veloraRouter.post(
  '/freight-entries',
  requirePermission('VELORA_FREIGHT', 'add'),
  asyncHandler(async (req: VeloraRequest, res) => {
    const b = req.body || {};
    const cIds = getAllowedCompanyIds(req);
    const companyId = getWriteCompanyId(req);
    const requestedId = b.id ? String(b.id) : '';
    const id = requestedId || `frt-${crypto.randomUUID().slice(0, 8)}`;
    const lines = Array.isArray(b.lines) ? b.lines : [];

    if (requestedId) {
      const existing = await query<{ company_id: string }>(`SELECT company_id FROM freight_entries WHERE id = $1`, [requestedId]);
      if (existing.rows[0] && !cIds.includes(String(existing.rows[0].company_id))) {
        res.status(403).json({ error: 'Unauthorised company scope for Freight entry.' });
        return;
      }
    }

    await query(
      `INSERT INTO freight_entries (
        id, company_id, iw_no, iw_tax_invoice_no, iw_tax_invoice_date, no_of_cont,
        total_value, total_cgst, total_sgst, total_reverse_value, lines_json, created_at, updated_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
      ON CONFLICT (id) DO UPDATE SET
        iw_no = EXCLUDED.iw_no,
        iw_tax_invoice_no = EXCLUDED.iw_tax_invoice_no,
        iw_tax_invoice_date = EXCLUDED.iw_tax_invoice_date,
        no_of_cont = EXCLUDED.no_of_cont,
        total_value = EXCLUDED.total_value,
        total_cgst = EXCLUDED.total_cgst,
        total_sgst = EXCLUDED.total_sgst,
        total_reverse_value = EXCLUDED.total_reverse_value,
        lines_json = EXCLUDED.lines_json,
        updated_at = CURRENT_TIMESTAMP`,
      [
        id,
        companyId,
        String(b.iw_no || ''),
        String(b.iw_tax_invoice_no || ''),
        String(b.iw_tax_invoice_date || new Date().toISOString().slice(0, 10)),
        Number(b.no_of_cont) || 1,
        Number(b.total_value) || 0,
        Number(b.total_cgst) || 0,
        Number(b.total_sgst) || 0,
        Number(b.total_reverse_value) || 0,
        JSON.stringify(lines),
      ]
    );
    await writeAuditLog({
      userId: req.user!.id,
      username: req.user!.username,
      action: requestedId ? 'UPDATE' : 'CREATE',
      moduleCode: 'VELORA_FREIGHT',
      recordId: id,
      documentNumber: String(b.iw_tax_invoice_no || b.iw_no || ''),
      companyId,
      ipAddress: req.ip,
      requestId: req.requestId,
    });
    res.status(201).json({ ok: true, id });
  })
);

// =========================================================================
// 9. JC TDS (GSTR7) RECEIVED ENTRY
// =========================================================================
veloraRouter.get(
  '/jc-tds',
  requirePermission('VELORA_JC_TDS', 'view'),
  asyncHandler(async (req: VeloraRequest, res) => {
    const cIds = getAllowedCompanyIds(req);
    const year = req.query.year ? Number(req.query.year) : null;
    const month = req.query.month ? Number(req.query.month) : null;
    const rowsRes = await query<Record<string, unknown>>(
      `SELECT * FROM jc_tds_entries WHERE company_id = ANY($1::text[]) ORDER BY tds_year DESC, tds_month DESC`,
      [cIds]
    );
    const filtered = rowsRes.rows.filter((r) => (!year || Number(r.tds_year) === year) && (!month || Number(r.tds_month) === month));
    res.json({ rows: filtered });
  })
);

veloraRouter.post(
  '/jc-tds',
  requirePermission('VELORA_JC_TDS', 'add'),
  asyncHandler(async (req: VeloraRequest, res) => {
    const b = req.body || {};
    const cIds = getAllowedCompanyIds(req);
    const companyId = getWriteCompanyId(req);
    const requestedId = b.id ? String(b.id) : '';
    const id = requestedId || `jctds-${crypto.randomUUID().slice(0, 8)}`;
    const cgst = Number(b.tds_cgst) || 0;
    const sgst = Number(b.tds_sgst) || 0;
    const igst = Number(b.tds_igst) || 0;
    const total = Number(b.total_amount) || roundDecimal(cgst + sgst + igst, 2);

    if (requestedId) {
      const existing = await query<{ company_id: string }>(`SELECT company_id FROM jc_tds_entries WHERE id = $1`, [requestedId]);
      if (existing.rows[0] && !cIds.includes(String(existing.rows[0].company_id))) {
        res.status(403).json({ error: 'Unauthorised company scope for JC TDS entry.' });
        return;
      }
    }

    const insRes = await query(
      `INSERT INTO jc_tds_entries (
        id, company_id, group_name, group_code, gstn_no, tds_year, tds_month, last_date_of_month,
        taxable_value, tds_cgst, tds_sgst, tds_igst, total_amount, created_at, updated_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
      ON CONFLICT (id) DO UPDATE SET
        group_name = EXCLUDED.group_name,
        group_code = EXCLUDED.group_code,
        gstn_no = EXCLUDED.gstn_no,
        tds_year = EXCLUDED.tds_year,
        tds_month = EXCLUDED.tds_month,
        last_date_of_month = EXCLUDED.last_date_of_month,
        taxable_value = EXCLUDED.taxable_value,
        tds_cgst = EXCLUDED.tds_cgst,
        tds_sgst = EXCLUDED.tds_sgst,
        tds_igst = EXCLUDED.tds_igst,
        total_amount = EXCLUDED.total_amount,
        updated_at = CURRENT_TIMESTAMP
      RETURNING *`,
      [
        id,
        companyId,
        String(b.group_name || ''),
        String(b.group_code || ''),
        String(b.gstn_no || ''),
        Number(b.tds_year) || 2026,
        Number(b.tds_month) || 11,
        String(b.last_date_of_month || '2026-11-30'),
        Number(b.taxable_value) || 0,
        cgst,
        sgst,
        igst,
        total,
      ]
    );
    await writeAuditLog({
      userId: req.user!.id,
      username: req.user!.username,
      action: requestedId ? 'UPDATE' : 'CREATE',
      moduleCode: 'VELORA_JC_TDS',
      recordId: id,
      companyId,
      ipAddress: req.ip,
      requestId: req.requestId,
    });
    res.status(201).json(insRes.rows[0]);
  })
);

// =========================================================================
// 10. EXPORT ARN NO ENTRY
// =========================================================================
veloraRouter.get(
  '/export-arns',
  requirePermission('VELORA_EXPORT_ARN', 'view'),
  asyncHandler(async (req: VeloraRequest, res) => {
    const cIds = getAllowedCompanyIds(req);
    const rowsRes = await query(`SELECT * FROM export_arn_entries WHERE company_id = ANY($1::text[]) ORDER BY effective_date DESC`, [cIds]);
    res.json({ rows: rowsRes.rows });
  })
);

veloraRouter.post(
  '/export-arns',
  requirePermission('VELORA_EXPORT_ARN', 'add'),
  asyncHandler(async (req: VeloraRequest, res) => {
    const b = req.body || {};
    const cIds = getAllowedCompanyIds(req);
    const companyId = getWriteCompanyId(req);
    const arnNo = String(b.arn_no || '').trim().toUpperCase();
    const effDate = String(b.effective_date || '').trim();
    if (!arnNo || !effDate) {
      res.status(400).json({ error: 'ARN No and Effective Date are required.' });
      return;
    }
    const requestedId = b.id ? String(b.id) : '';
    const id = requestedId || `arn-${crypto.randomUUID().slice(0, 8)}`;
    if (requestedId) {
      const existing = await query<{ company_id: string }>(`SELECT company_id FROM export_arn_entries WHERE id = $1`, [requestedId]);
      if (existing.rows[0] && !cIds.includes(String(existing.rows[0].company_id))) {
        res.status(403).json({ error: 'Unauthorised company scope for ARN entry.' });
        return;
      }
    }
    const insRes = await query(
      `INSERT INTO export_arn_entries (id, company_id, arn_no, effective_date, status, created_at, updated_at)
       VALUES ($1, $2, $3, $4, 'Active', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
       ON CONFLICT (id) DO UPDATE SET
         arn_no = EXCLUDED.arn_no,
         effective_date = EXCLUDED.effective_date,
         status = 'Active',
         updated_at = CURRENT_TIMESTAMP
       RETURNING *`,
      [id, companyId, arnNo, effDate]
    );
    await writeAuditLog({
      userId: req.user!.id,
      username: req.user!.username,
      action: requestedId ? 'UPDATE' : 'CREATE',
      moduleCode: 'VELORA_EXPORT_ARN',
      recordId: id,
      documentNumber: arnNo,
      companyId,
      ipAddress: req.ip,
      requestId: req.requestId,
    });
    res.status(201).json(insRes.rows[0]);
  })
);

// =========================================================================
// 11. PACK STOCK ENTRY
// =========================================================================
veloraRouter.get(
  '/pack-stock',
  requirePermission('VELORA_PACK_STOCK', 'view'),
  asyncHandler(async (req: VeloraRequest, res) => {
    const cIds = getAllowedCompanyIds(req);
    const rowsRes = await query(`SELECT * FROM pack_stock_entries WHERE company_id = ANY($1::text[]) ORDER BY stock_date DESC`, [cIds]);
    res.json({ rows: rowsRes.rows });
  })
);

veloraRouter.post(
  '/pack-stock',
  requirePermission('VELORA_PACK_STOCK', 'add'),
  asyncHandler(async (req: VeloraRequest, res) => {
    const b = req.body || {};
    const cIds = getAllowedCompanyIds(req);
    const companyId = getWriteCompanyId(req);
    const requestedId = b.id ? String(b.id) : '';
    const id = requestedId || `pkst-${crypto.randomUUID().slice(0, 8)}`;
    if (requestedId) {
      const existing = await query<{ company_id: string }>(`SELECT company_id FROM pack_stock_entries WHERE id = $1`, [requestedId]);
      if (existing.rows[0] && !cIds.includes(String(existing.rows[0].company_id))) {
        res.status(403).json({ error: 'Unauthorised company scope for Pack Stock entry.' });
        return;
      }
    }
    const insRes = await query(
      `INSERT INTO pack_stock_entries (
        id, company_id, stock_date, quality_group, product_id, quality_name, packing_code, packing_name,
        unit_qty, unit_uom, gross_weight_mt, pack_sheet_weight_mt, quantity_myp, qty_myp_uom, created_at, updated_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
      ON CONFLICT (id) DO UPDATE SET
        stock_date = EXCLUDED.stock_date,
        quality_group = EXCLUDED.quality_group,
        product_id = EXCLUDED.product_id,
        quality_name = EXCLUDED.quality_name,
        packing_code = EXCLUDED.packing_code,
        packing_name = EXCLUDED.packing_name,
        unit_qty = EXCLUDED.unit_qty,
        unit_uom = EXCLUDED.unit_uom,
        gross_weight_mt = EXCLUDED.gross_weight_mt,
        pack_sheet_weight_mt = EXCLUDED.pack_sheet_weight_mt,
        quantity_myp = EXCLUDED.quantity_myp,
        qty_myp_uom = EXCLUDED.qty_myp_uom,
        updated_at = CURRENT_TIMESTAMP
      RETURNING *`,
      [
        id,
        companyId,
        String(b.stock_date || new Date().toISOString().slice(0, 10)),
        String(b.quality_group || 'Sacking'),
        b.product_id || null,
        String(b.quality_name || ''),
        b.packing_code || null,
        b.packing_name || null,
        Number(b.unit_qty) || 0,
        String(b.unit_uom || 'Bales'),
        Number(b.gross_weight_mt) || 0,
        Number(b.pack_sheet_weight_mt) || 0,
        Number(b.quantity_myp) || 0,
        String(b.qty_myp_uom || 'M.Ton'),
      ]
    );
    await writeAuditLog({
      userId: req.user!.id,
      username: req.user!.username,
      action: requestedId ? 'UPDATE' : 'CREATE',
      moduleCode: 'VELORA_PACK_STOCK',
      recordId: id,
      companyId,
      ipAddress: req.ip,
      requestId: req.requestId,
    });
    res.status(201).json(insRes.rows[0]);
  })
);

// =========================================================================
// 12. PROCESS IRN (TAX INVOICE / MISC SALES / DEBIT & CREDIT NOTE)
// =========================================================================
const IRN_MODULES = {
  invoice: 'VELORA_PROCESS_IRN',
  misc: 'VELORA_PROCESS_MISC_IRN',
  cdn: 'VELORA_PROCESS_CDN_IRN',
} as const;

veloraRouter.get(
  '/irn',
  asyncHandler(async (req: VeloraRequest, res) => {
    const cIds = getAllowedCompanyIds(req);
    const mode = String(req.query.mode || 'invoice');
    const invDate = String(req.query.date || '').trim();
    const fromDate = String(req.query.fromDate || '').trim();
    const toDate = String(req.query.toDate || '').trim();

    const moduleCode = Object.hasOwn(IRN_MODULES, mode) ? IRN_MODULES[mode as keyof typeof IRN_MODULES] : undefined;
    if (!moduleCode) {
      res.status(400).json({ error: 'Invalid IRN document type.' });
      return;
    }
    if (!hasPermission(req.user, moduleCode, 'view')) {
      res.status(403).json({ error: `Access denied. Missing 'view' permission for module ${moduleCode}.` });
      return;
    }

    if (mode === 'cdn') {
      const notesRes = await query<Record<string, unknown>>(
        `SELECT n.id, n.document_number AS invoice_no, n.note_date AS inv_date, n.reason AS description,
                1 AS qty, 'NOS' AS uom, n.taxable_amount_inr AS taxable_value,
                ROUND((COALESCE(n.gst_amount_inr, 0) / 2.0)::numeric, 2)::double precision AS cgst,
                ROUND((COALESCE(n.gst_amount_inr, 0) / 2.0)::numeric, 2)::double precision AS sgst,
                0::double precision AS igst,
                0::double precision AS tcs, n.total_amount_inr AS net_value, n.irn_no,
                CASE WHEN n.irn_no IS NOT NULL THEN 'Recorded' WHEN n.status = 'IRN Processed' THEN 'Legacy reference — verify on portal' ELSE 'Pending' END AS irn_status
         FROM credit_debit_notes n
         WHERE n.company_id = ANY($1::text[])
         ORDER BY n.note_date DESC`,
        [cIds]
      );
      const filtered = notesRes.rows.filter(
        (n) => (!fromDate || String(n.inv_date) >= fromDate) && (!toDate || String(n.inv_date) <= toDate)
      );
      res.json({ rows: filtered });
      return;
    }

    const [invRes, qualityMap] = await Promise.all([
      query<Record<string, unknown>>(
        `SELECT si.id, si.document_number AS invoice_no, si.invoice_date AS inv_date,
                COALESCE(si.quality_name, p.name) AS description, si.product_id, si.billed_qty_mt AS qty, 'M.Ton' AS uom,
                si.taxable_value_inr AS taxable_value, si.cgst_inr AS cgst, si.sgst_inr AS sgst, si.igst_inr AS igst,
                COALESCE(si.tcs_amount, 0) AS tcs, si.total_invoice_inr AS net_value,
                CASE WHEN si.irn_status <> 'Processed' THEN si.irn_no END AS irn_no,
                CASE WHEN si.irn_status = 'Processed' THEN 'Legacy reference — verify on portal' ELSE COALESCE(si.irn_status, 'Pending') END AS irn_status,
                COALESCE(si.is_misc, 0) AS is_misc, c.name AS party_name
         FROM sales_invoices si
         LEFT JOIN products p ON p.id = si.product_id
         LEFT JOIN customers c ON c.id = si.customer_id
         WHERE si.company_id = ANY($1::text[]) AND COALESCE(si.is_deleted, 0) = 0
         ORDER BY si.invoice_date DESC`,
        [cIds]
      ),
      buildQualityLookupMap(),
    ]);

    const filtered = invRes.rows
      .filter((r) => {
        if (Boolean(Number(r.is_misc)) !== (mode === 'misc')) return false;
        const d = String(r.inv_date || '');
        if (mode === 'invoice' && invDate && d !== invDate) return false;
        if (mode === 'misc') {
          if (fromDate && d < fromDate) return false;
          if (toDate && d > toDate) return false;
        }
        return true;
      })
      .map((r) => {
        const q = qualityMap.get(String(r.product_id || ''));
        return {
          ...r,
          description: r.description || q?.name || '',
        };
      });
    res.json({ rows: filtered });
  })
);

veloraRouter.post(
  '/irn/review',
  asyncHandler(async (req: VeloraRequest, res) => {
    const mode = req.body?.mode;
    if (mode !== 'invoice' && mode !== 'misc') {
      res.status(400).json({ error: 'Select an invoice register.' });
      return;
    }
    const moduleCode = IRN_MODULES[mode as 'invoice' | 'misc'];
    if (!hasPermission(req.user, moduleCode, 'view') || !hasPermission(req.user, moduleCode, 'export_excel')) {
      res.status(403).json({ error: 'Invoice review requires view and Excel export access.' });
      return;
    }
    const id = String(req.body.id || '');
    const result = await query<Record<string, unknown>>(
      `SELECT si.*, co.gstin AS seller_gstin, co.legal_name AS seller_name,
              co.address AS seller_address, co.city AS seller_city
       FROM sales_invoices si JOIN companies co ON co.id = si.company_id
       WHERE si.id = $1 AND si.company_id = ANY($2::text[])
         AND COALESCE(si.is_deleted,0) = 0 AND COALESCE(si.is_misc,0) = $3`,
      [id, getAllowedCompanyIds(req), mode === 'misc' ? 1 : 0]
    );
    if (!result.rows.length) {
      res.status(404).json({ error: 'Invoice unavailable in your authorised register.' });
      return;
    }
    const review = buildInvoice(result.rows[0], {
      seller: String(req.body.sellerPin || ''), buyer: String(req.body.buyerPin || ''),
    });
    res.set('Cache-Control', 'no-store');
    res.json(review);
  })
);

veloraRouter.post(
  '/irn/process',
  asyncHandler(async (req: VeloraRequest, res) => {
    const cIds = getAllowedCompanyIds(req);
    const mode = String(req.body?.mode || 'invoice');
    const moduleCode = Object.hasOwn(IRN_MODULES, mode) ? IRN_MODULES[mode as keyof typeof IRN_MODULES] : undefined;
    if (!moduleCode) {
      res.status(400).json({ error: 'Invalid IRN document type.' });
      return;
    }
    if (!hasPermission(req.user, moduleCode, 'edit')) {
      res.status(403).json({ error: `Access denied. Missing 'edit' permission for module ${moduleCode}.` });
      return;
    }

    const id = String(req.body?.id || '');
    const irn = String(req.body?.irn_no || '').trim().toLowerCase();
    if (!id || !/^[a-f0-9]{64}$/.test(irn)) {
      res.status(400).json({ error: 'Select a document and enter the 64-character IRN issued by the portal.' });
      return;
    }

    const result =
      mode === 'cdn'
        ? await query(`UPDATE credit_debit_notes SET irn_no = $1 WHERE id = $2 AND company_id = ANY($3::text[])`, [irn, id, cIds])
        : await query(
            `UPDATE sales_invoices SET irn_no = $1, irn_status = 'Recorded', einvoice_status = 'Recorded'
             WHERE id = $2 AND company_id = ANY($3::text[]) AND COALESCE(is_deleted, 0) = 0 AND COALESCE(is_misc, 0) = $4`,
            [irn, id, cIds, mode === 'misc' ? 1 : 0]
          );

    if (!result.rowCount) {
      res.status(404).json({ error: 'Document not found in your authorised IRN register.' });
      return;
    }

    await writeAuditLog({
      userId: req.user!.id,
      username: req.user!.username,
      action: 'UPDATE',
      moduleCode,
      recordId: id,
      newValue: irn,
      ipAddress: req.ip,
      requestId: req.requestId,
    });
    res.json({ ok: true });
  })
);

// =========================================================================
// 13. APPLY TDS / TCS (BUYER LIST)
// =========================================================================
veloraRouter.get(
  '/tds-tcs-buyers',
  requirePermission('VELORA_APPLY_TDS_TCS', 'view'),
  asyncHandler(async (req: VeloraRequest, res) => {
    const cIds = getAllowedCompanyIds(req);
    const q = String(req.query.q || '').trim().toLowerCase();
    const filterFlag = String(req.query.flag || '').trim();

    const rowsRes = await query<Record<string, unknown>>(
      `SELECT c.id, c.code AS buyer_code, c.name AS buyer_name,
              COALESCE(NULLIF(c.cumulative_sale_inr, 0), (SELECT COALESCE(SUM(total_invoice_inr), 0) FROM sales_invoices si WHERE si.customer_id = c.id AND COALESCE(si.is_deleted, 0) = 0))::double precision AS sale,
              COALESCE(c.tds_tcs_flag, 'None') AS tds_tcs_flag,
              c.gstin, c.state
       FROM customers c
       WHERE c.company_id = ANY($1::text[])
       ORDER BY c.name ASC`,
      [cIds]
    );

    const filtered = rowsRes.rows.filter((r) => {
      if (q && !String(r.buyer_name).toLowerCase().includes(q) && !String(r.buyer_code).toLowerCase().includes(q)) return false;
      if (filterFlag && filterFlag !== 'Select' && String(r.tds_tcs_flag) !== filterFlag) return false;
      return true;
    });
    res.json({ rows: filtered });
  })
);

veloraRouter.post(
  '/tds-tcs-buyers',
  requirePermission('VELORA_APPLY_TDS_TCS', 'edit'),
  asyncHandler(async (req: VeloraRequest, res) => {
    const cIds = getAllowedCompanyIds(req);
    const customerId = String(req.body?.customer_id || '');
    const flag = String(req.body?.tds_tcs_flag || 'None');
    if (!customerId || !['TCS', 'TDS', 'None'].includes(flag)) {
      res.status(400).json({ error: 'Valid buyer and TCS / TDS / None selection required.' });
      return;
    }
    const upd = await query<{ id: string; company_id: string }>(
      `UPDATE customers SET tds_tcs_flag = $1, updated_at = CURRENT_TIMESTAMP
       WHERE id = $2 AND company_id = ANY($3::text[])
       RETURNING id, company_id`,
      [flag, customerId, cIds]
    );
    if (!upd.rowCount) {
      res.status(404).json({ error: 'Customer not found in your authorised scope.' });
      return;
    }
    await writeAuditLog({
      userId: req.user!.id,
      username: req.user!.username,
      action: 'UPDATE',
      moduleCode: 'VELORA_APPLY_TDS_TCS',
      recordId: customerId,
      companyId: upd.rows[0]?.company_id,
      newValue: flag,
      ipAddress: req.ip,
      requestId: req.requestId,
    });
    res.json({ ok: true, customer_id: customerId, tds_tcs_flag: flag });
  })
);

// =========================================================================
// 14. TAX INVOICE PRINT (.TXT & WINDOWS MULTI-COPY)
// =========================================================================
veloraRouter.get(
  '/print/tax-invoices',
  asyncHandler(async (req: VeloraRequest, res) => {
    const canPrint =
      hasPermission(req.user, 'VELORA_TAX_PRINT_WIN', 'view') ||
      hasPermission(req.user, 'VELORA_TAX_PRINT_TXT', 'view') ||
      hasPermission(req.user, 'VELORA_TAX_INVOICE', 'view');
    if (!canPrint) {
      res.status(403).json({ error: 'Access denied. Missing view permission for Tax Invoice printing.' });
      return;
    }
    const cIds = getAllowedCompanyIds(req);
    const rawType = String(req.query.saleType || 'Local');
    const rangeExpr = String(req.query.range || '').trim();
    const channel = rawType === 'Local' ? 'Domestic' : ['Domestic', 'Export', 'Government'].includes(rawType) ? rawType : 'Domestic';

    const [invRes, qualityMap] = await Promise.all([
      query<Record<string, unknown>>(
        `SELECT si.*,
                COALESCE(NULLIF(si.quantity_unit, ''), NULLIF(si.packing_unit, ''), 'Meter') AS quantity_unit,
                COALESCE(NULLIF(si.party_name, ''), c.name) AS party_name,
                COALESCE(NULLIF(si.shipping_party_name, ''), NULLIF(si.party_name, ''), c.name) AS shipping_party_name,
                c.gstin AS cust_gstin,
                NULLIF(TRIM(CONCAT_WS(', ', NULLIF(c.address1, ''), CASE WHEN LOWER(COALESCE(c.address2, '')) = LOWER(COALESCE(c.address1, '')) THEN NULL ELSE NULLIF(c.address2, '') END)), '') AS cust_address,
                c.city AS cust_city, c.state AS cust_state,
                p.name AS prod_name, p.hsn_code AS prod_hsn
         FROM sales_invoices si
         LEFT JOIN customers c ON c.id = si.customer_id
         LEFT JOIN products p ON p.id = si.product_id
         WHERE si.company_id = ANY($1::text[]) AND COALESCE(si.is_deleted, 0) = 0 AND si.sale_channel = $2
         ORDER BY si.invoice_date ASC, si.document_number ASC`,
        [cIds, channel]
      ).catch(() =>
        query<Record<string, unknown>>(
          `SELECT si.*,
                  COALESCE(NULLIF(si.quantity_unit, ''), NULLIF(si.packing_unit, ''), 'Meter') AS quantity_unit,
                  COALESCE(NULLIF(si.party_name, ''), c.name) AS party_name,
                  COALESCE(NULLIF(si.shipping_party_name, ''), NULLIF(si.party_name, ''), c.name) AS shipping_party_name,
                  c.gstin AS cust_gstin, c.address AS cust_address, c.city AS cust_city, c.state AS cust_state,
                  p.name AS prod_name, p.hsn_code AS prod_hsn
           FROM sales_invoices si
           LEFT JOIN customers c ON c.id = si.customer_id
           LEFT JOIN products p ON p.id = si.product_id
           WHERE si.company_id = ANY($1::text[]) AND COALESCE(si.is_deleted, 0) = 0 AND si.sale_channel = $2
           ORDER BY si.invoice_date ASC, si.document_number ASC`,
          [cIds, channel]
        )
      ),
      buildQualityLookupMap(),
    ]);

    const enrichedPrintRows = invRes.rows.map((inv) => {
      const q = qualityMap.get(String(inv.product_id || ''));
      return {
        ...inv,
        prod_name: inv.prod_name || q?.name || inv.quality_name || null,
        prod_hsn: inv.prod_hsn || q?.hsn_code || inv.hsn_code || '63051040',
      };
    });

    const selected = parseInvoiceRangeExpression(rangeExpr, enrichedPrintRows);
    const txtLines = selected.map((inv) => {
      const div = '='.repeat(86);
      const packingUnit = String(inv.packing_unit || 'Meter');
      const quantityUnit = String(inv.quantity_unit || packingUnit || 'Meter');
      const quantityVal =
        Number(inv.quantity_myp || 0) > 0
          ? Number(inv.quantity_myp)
          : roundDecimal(Number(inv.packing_qty || 0) * Number(inv.no_of_unit || 0), 3);
      const packingDisplay =
        Number(inv.packing_qty || 0) > 0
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
        `QUANTITY (MYP) : ${`${quantityVal} ${quantityUnit}`.padEnd(28)} QUALITY TYPE: ${resolveTaxInvoiceQualityType(inv.quality_type, inv.packing_code, inv.packing_name)} (${isKgQuantityUnit(quantityUnit) ? 'Yarn Qty/1000' : 'Std Rate/100'})`,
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
  })
);
