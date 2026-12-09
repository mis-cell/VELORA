import crypto from 'node:crypto';
import type pg from 'pg';
import {
  getTableColumns,
  query,
  quoteIdentifier,
  refreshSchemaMetadata,
  resolveActualTableName,
} from '../db/connection.ts';

export interface PackingMasterItem {
  id: string;
  code: string;
  uom: string;
  packing: string;
  qty: number;
  standard_bale_weight_kg: number;
  strapping_spec: string;
  moisture_allowance_pct: number;
  sort_order: number;
  status: 'Active' | 'Inactive' | string;
  created_at?: string | null;
  source: 'Packing_Master' | 'packaging_types';
  _pg_ctid?: string;
}

interface PackingTableMeta {
  actualTable: string;
  quotedTable: string;
  uomCol: string | null;
  packingCol: string;
  qtyCol: string | null;
  idCol: string | null;
  codeCol: string | null;
  sortCol: string | null;
  statusCol: string | null;
  statusType: string | null;
  deletedCol: string | null;
  baleWeightCol: string | null;
  strappingCol: string | null;
  moistureCol: string | null;
  createdAtCol: string | null;
  colsLower: Map<string, string>;
}

const ACTIVE_STATUS_TOKENS = new Set(['active', 'a', '1', 'true', 't', 'y', 'yes', 'open', 'enabled', 'live', 'current']);
const INACTIVE_STATUS_TOKENS = new Set(['inactive', 'i', '0', 'false', 'f', 'n', 'no', 'disabled', 'closed', 'archived']);

function resolvePackingTableName(): string | null {
  return (
    resolveActualTableName('Packing_Master') ||
    resolveActualTableName('packing_master') ||
    resolveActualTableName('packing_masters') ||
    resolveActualTableName('packingmaster') ||
    resolveActualTableName('pack_master')
  );
}

async function inspectPackingMaster(allowRefresh = true): Promise<PackingTableMeta | null> {
  let actualTable = resolvePackingTableName();
  if (!actualTable && allowRefresh) {
    try {
      await refreshSchemaMetadata();
      actualTable = resolvePackingTableName();
    } catch {
      return null;
    }
  }
  if (!actualTable) return null;

  let cols = await getTableColumns(actualTable);
  if (!cols.length && allowRefresh) {
    try {
      await refreshSchemaMetadata();
      cols = await getTableColumns(actualTable);
    } catch {
      return null;
    }
  }

  const colsLower = new Map<string, string>();
  const colTypeLower = new Map<string, string>();
  for (const c of cols) {
    const key = c.name.toLowerCase();
    colsLower.set(key, c.name);
    colTypeLower.set(key, String(c.type || '').toLowerCase());
  }

  const idCol =
    colsLower.get('id') ||
    colsLower.get('packing_id') ||
    colsLower.get('packingid') ||
    colsLower.get('packing_master_id') ||
    colsLower.get('sl_no') ||
    colsLower.get('sno') ||
    colsLower.get('sr_no') ||
    null;

  const codeCol =
    colsLower.get('code') ||
    colsLower.get('packing_code') ||
    colsLower.get('packingcode') ||
    colsLower.get('pack_code') ||
    null;

  const uomCol =
    colsLower.get('uom') ||
    colsLower.get('unit') ||
    colsLower.get('unit_name') ||
    colsLower.get('packing_unit') ||
    colsLower.get('packing_uom') ||
    colsLower.get('uom_name') ||
    null;

  const qtyCol =
    colsLower.get('qty') ||
    colsLower.get('quantity') ||
    colsLower.get('packing_qty') ||
    colsLower.get('packing_quantity') ||
    colsLower.get('pieces_per_bale') ||
    colsLower.get('qty_per_bale') ||
    colsLower.get('pcs_per_bale') ||
    colsLower.get('pcs') ||
    colsLower.get('bag_qty') ||
    null;

  const sortCol = colsLower.get('sort_order') || colsLower.get('display_order') || colsLower.get('seq_no') || null;
  const statusCol =
    colsLower.get('status') ||
    colsLower.get('record_status') ||
    colsLower.get('is_active') ||
    colsLower.get('active') ||
    colsLower.get('enabled') ||
    null;
  const deletedCol = colsLower.get('is_deleted') || colsLower.get('deleted') || colsLower.get('isdeleted') || null;
  const baleWeightCol = colsLower.get('standard_bale_weight_kg') || colsLower.get('bale_weight_kg') || null;
  const strappingCol = colsLower.get('strapping_spec') || null;
  const moistureCol = colsLower.get('moisture_allowance_pct') || null;
  const createdAtCol = colsLower.get('created_at') || null;

  let packingCol =
    colsLower.get('packing') ||
    colsLower.get('packing_name') ||
    colsLower.get('packingname') ||
    colsLower.get('pack_name') ||
    colsLower.get('packing_desc') ||
    colsLower.get('packing_description') ||
    colsLower.get('packing_type') ||
    colsLower.get('packing_title') ||
    colsLower.get('name') ||
    colsLower.get('description') ||
    colsLower.get('standard') ||
    null;

  if (!packingCol) {
    const excluded = new Set(
      [idCol, codeCol, uomCol, statusCol, deletedCol, strappingCol, createdAtCol].filter(Boolean).map((x) => x!.toLowerCase())
    );
    const fallbackText = cols.find((c) => {
      if (excluded.has(c.name.toLowerCase())) return false;
      const t = String(c.type || '').toLowerCase();
      return t.includes('text') || t.includes('char');
    });
    packingCol = fallbackText?.name || null;
  }

  if (!packingCol) return null;

  return {
    actualTable,
    quotedTable: quoteIdentifier(actualTable),
    uomCol,
    packingCol,
    qtyCol,
    idCol,
    codeCol,
    sortCol,
    statusCol,
    statusType: statusCol ? colTypeLower.get(statusCol.toLowerCase()) || 'text' : null,
    deletedCol,
    baleWeightCol,
    strappingCol,
    moistureCol,
    createdAtCol,
    colsLower,
  };
}

function normalizeUomShort(rawUom: string): string {
  const u = rawUom.trim();
  const lower = u.toLowerCase();
  if (!u) return 'Mtr';
  if (lower === 'mtr' || lower === 'm' || lower.startsWith('met')) return 'Mtr';
  if (lower === 'pcs' || lower === 'pc' || lower.startsWith('pie')) return 'Pcs';
  if (lower === 'yds' || lower === 'yd' || lower.startsWith('yar')) return 'Yds';
  if (lower === 'kg' || lower.startsWith('kilo')) return 'Kg';
  if (lower === 'bale' || lower === 'bales') return 'Bales';
  return u;
}

function normalizeStatusValue(raw: unknown): 'Active' | 'Inactive' {
  if (raw === null || raw === undefined) return 'Active';
  if (typeof raw === 'boolean') return raw ? 'Active' : 'Inactive';
  if (typeof raw === 'number') return raw === 0 ? 'Inactive' : 'Active';
  const s = String(raw).trim().toLowerCase();
  if (!s || ACTIVE_STATUS_TOKENS.has(s)) return 'Active';
  if (INACTIVE_STATUS_TOKENS.has(s)) return 'Inactive';
  return 'Active';
}

function formatStatusForColumn(status: string, colType: string | null): string | number | boolean {
  const isInactive = INACTIVE_STATUS_TOKENS.has(status.trim().toLowerCase());
  const t = (colType || 'text').toLowerCase();
  if (t.includes('bool')) return !isInactive;
  if (t.includes('int') || t.includes('numeric') || t.includes('smallint') || t.includes('bigint')) {
    return isInactive ? 0 : 1;
  }
  return isInactive ? 'Inactive' : 'Active';
}

function mapPackingRow(row: Record<string, unknown>, meta: PackingTableMeta, idx: number): PackingMasterItem | null {
  const packing = String(row[meta.packingCol] ?? '').trim();
  if (!packing) return null;

  const uomRaw = meta.uomCol ? String(row[meta.uomCol] ?? '').trim() : '';
  const uom = uomRaw || 'Mtr';
  const qtyRaw = meta.qtyCol ? Number(row[meta.qtyCol] ?? 0) : 0;
  const qty = Number.isFinite(qtyRaw) ? qtyRaw : 0;

  const sortRaw = meta.sortCol ? Number(row[meta.sortCol] ?? idx + 1) : idx + 1;
  const sortOrder = Number.isFinite(sortRaw) ? sortRaw : idx + 1;

  const pgCtid = row._pg_ctid ? String(row._pg_ctid).trim() : '';
  const id =
    meta.idCol && row[meta.idCol] !== null && row[meta.idCol] !== undefined && String(row[meta.idCol]).trim() !== ''
      ? String(row[meta.idCol]).trim()
      : pgCtid
      ? `pm-ctid-${pgCtid}`
      : `pm-${sortOrder}-${packing.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24) || idx + 1}`;

  const code =
    meta.codeCol && row[meta.codeCol] !== null && row[meta.codeCol] !== undefined && String(row[meta.codeCol]).trim() !== ''
      ? String(row[meta.codeCol]).trim()
      : `PM-${String(sortOrder).padStart(2, '0')}`;

  const status = meta.statusCol ? normalizeStatusValue(row[meta.statusCol]) : 'Active';
  const baleWeightRaw = meta.baleWeightCol ? Number(row[meta.baleWeightCol] ?? 0) : 0;
  const moistureRaw = meta.moistureCol ? Number(row[meta.moistureCol] ?? 14) : 14;

  return {
    id,
    code,
    uom,
    packing,
    qty,
    standard_bale_weight_kg: Number.isFinite(baleWeightRaw) ? baleWeightRaw : 0,
    strapping_spec: meta.strappingCol ? String(row[meta.strappingCol] ?? '').trim() : '',
    moisture_allowance_pct: Number.isFinite(moistureRaw) ? moistureRaw : 14,
    sort_order: sortOrder,
    status,
    created_at: meta.createdAtCol && row[meta.createdAtCol] ? String(row[meta.createdAtCol]) : null,
    source: 'Packing_Master',
    _pg_ctid: pgCtid || undefined,
  };
}

export interface ListPackingMasterOptions {
  includeInactive?: boolean;
  includePackagingTypesFallback?: boolean;
  search?: string;
  status?: string;
  uom?: string;
  sortBy?: string;
  sortDir?: 'asc' | 'desc';
  page?: number;
  limit?: number;
}

export interface ListPackingMasterResult {
  rows: PackingMasterItem[];
  total: number;
  sourceTable: string | null;
}

/**
 * Queries Packing_Master (and optionally packaging_types) with resilient column mapping,
 * status normalization, search/uom filtering, sorting and optional pagination.
 */
export async function listPackingMaster(options: ListPackingMasterOptions = {}): Promise<ListPackingMasterResult> {
  const includeInactive = options.includeInactive ?? false;
  const includePackagingTypesFallback = options.includePackagingTypesFallback ?? true;
  const result: PackingMasterItem[] = [];
  const seenKeys = new Set<string>();
  let sourceTable: string | null = null;

  const meta = await inspectPackingMaster();
  if (meta) {
    sourceTable = meta.actualTable;
    const qPacking = quoteIdentifier(meta.packingCol);
    const whereParts: string[] = [`NULLIF(TRIM(COALESCE(${qPacking}::text, '')), '') IS NOT NULL`];
    if (meta.deletedCol) {
      whereParts.push(`COALESCE(${quoteIdentifier(meta.deletedCol)}::text, '0') IN ('0', 'false', 'f', '')`);
    }

    const orderParts: string[] = [];
    if (meta.sortCol) orderParts.push(`${quoteIdentifier(meta.sortCol)} ASC NULLS LAST`);
    if (meta.idCol) orderParts.push(`${quoteIdentifier(meta.idCol)} ASC`);
    if (meta.uomCol) orderParts.push(`${quoteIdentifier(meta.uomCol)} ASC`);
    orderParts.push(`${qPacking} ASC`);

    const res = await query<Record<string, unknown>>(
      `SELECT ctid::text AS _pg_ctid, * FROM ${meta.quotedTable} WHERE ${whereParts.join(' AND ')} ORDER BY ${orderParts.join(', ')}`
    );

    res.rows.forEach((row, idx) => {
      const mapped = mapPackingRow(row, meta, idx);
      if (!mapped) return;
      if (!includeInactive && mapped.status === 'Inactive') return;
      const dedupeKey = `${mapped.uom.toLowerCase()}::${mapped.packing.toLowerCase()}::${mapped.qty}`;
      if (seenKeys.has(dedupeKey)) return;
      seenKeys.add(dedupeKey);
      result.push(mapped);
    });
  }

  const ptTable = resolveActualTableName('packaging_types');
  if (includePackagingTypesFallback && ptTable) {
    if (!sourceTable) sourceTable = ptTable;
    const ptCols = await getTableColumns(ptTable);
    const ptColSet = new Set(ptCols.map((c) => c.name.toLowerCase()));
    const selectCols = [
      'id',
      'code',
      'name',
      ptColSet.has('uom') ? 'uom' : `NULL::text AS uom`,
      'standard_bale_weight_kg',
      'pieces_per_bale',
      'strapping_spec',
      'moisture_allowance_pct',
      'status',
    ].join(', ');
    const ptWhere = ptColSet.has('is_deleted') ? `WHERE COALESCE(is_deleted, 0) = 0` : '';
    const ptRes = await query<Record<string, unknown>>(
      `SELECT ${selectCols} FROM ${quoteIdentifier(ptTable)} ${ptWhere} ORDER BY name ASC`
    );
    ptRes.rows.forEach((r, idx) => {
      const packing = String(r.name || '').trim();
      if (!packing) return;
      const status = normalizeStatusValue(r.status);
      if (!includeInactive && status === 'Inactive') return;
      const uom = r.uom ? normalizeUomShort(String(r.uom)) : 'Pcs';
      const qty = Number(r.pieces_per_bale || 0);
      const dedupeKey = `${uom.toLowerCase()}::${packing.toLowerCase()}::${qty}`;
      const samePackingNoUomConflict = result.some(
        (item) => item.packing.toLowerCase() === packing.toLowerCase() && Number(item.qty) === qty
      );
      if (seenKeys.has(dedupeKey) || samePackingNoUomConflict) return;
      seenKeys.add(dedupeKey);
      result.push({
        id: String(r.id || `pt-${idx + 1}`),
        code: String(r.code || `PT-${String(idx + 1).padStart(2, '0')}`),
        uom,
        packing,
        qty,
        standard_bale_weight_kg: Number(r.standard_bale_weight_kg || 0),
        strapping_spec: String(r.strapping_spec || ''),
        moisture_allowance_pct: Number(r.moisture_allowance_pct ?? 14),
        sort_order: result.length + 1,
        status,
        source: 'packaging_types',
      });
    });
  }

  let filtered = result;

  if (options.status && options.status !== 'ALL') {
    const targetStatus = options.status.trim().toLowerCase();
    filtered = filtered.filter((r) => String(r.status).toLowerCase() === targetStatus);
  }

  if (options.uom && options.uom !== 'ALL') {
    const targetUom = options.uom.trim().toLowerCase();
    filtered = filtered.filter((r) => r.uom.toLowerCase() === targetUom);
  }

  if (options.search && options.search.trim()) {
    const q = options.search.trim().toLowerCase();
    filtered = filtered.filter(
      (r) =>
        r.code.toLowerCase().includes(q) ||
        r.packing.toLowerCase().includes(q) ||
        r.uom.toLowerCase().includes(q) ||
        String(r.qty).includes(q) ||
        r.strapping_spec.toLowerCase().includes(q) ||
        String(r.status).toLowerCase().includes(q)
    );
  }

  if (options.sortBy) {
    const dir = options.sortDir === 'desc' ? -1 : 1;
    const key = options.sortBy as keyof PackingMasterItem;
    filtered = [...filtered].sort((a, b) => {
      const av = a[key];
      const bv = b[key];
      if (typeof av === 'number' && typeof bv === 'number') return (av - bv) * dir;
      return String(av ?? '').localeCompare(String(bv ?? '')) * dir;
    });
  }

  const total = filtered.length;

  if (options.page && options.limit && options.limit > 0) {
    const start = (Math.max(1, options.page) - 1) * options.limit;
    filtered = filtered.slice(start, start + options.limit);
  }

  return {
    rows: filtered,
    total,
    sourceTable,
  };
}

/**
 * Lists all active Packing Master records from PostgreSQL `Packing_Master` / `packing_master`,
 * tolerating uppercase/mixed-case columns (UOM, PACKING, QTY) and nullable/missing optional columns.
 * Optionally falls back to `packaging_types` if `Packing_Master` has additional records.
 */
export async function listActivePackingMaster(includePackagingTypesFallback = true): Promise<PackingMasterItem[]> {
  const res = await listPackingMaster({
    includeInactive: false,
    includePackagingTypesFallback,
  });
  return res.rows;
}

/**
 * Formats Packing_Master records into `packaging_types`-compatible shape so screens
 * expecting { id, code, name, uom, packing, qty, standard_bale_weight_kg, pieces_per_bale }
 * always display live database records seamlessly.
 */
export function mapPackingMasterToPackagingTypes(items: PackingMasterItem[]): Array<Record<string, unknown>> {
  return items.map((item) => ({
    id: item.id,
    code: item.code,
    name: item.packing,
    uom: item.uom,
    packing: item.packing,
    qty: item.qty,
    standard_bale_weight_kg: item.standard_bale_weight_kg ?? 0,
    pieces_per_bale: item.qty,
    strapping_spec: item.strapping_spec || '',
    moisture_allowance_pct: item.moisture_allowance_pct ?? 14,
    sort_order: item.sort_order,
    status: item.status,
    source: item.source,
  }));
}

export interface CreatePackingMasterInput {
  code?: string;
  uom: string;
  packing: string;
  qty: number;
  standard_bale_weight_kg?: number;
  strapping_spec?: string;
  moisture_allowance_pct?: number;
  status?: string;
  sort_order?: number;
}

export async function createPackingMasterEntry(
  input: CreatePackingMasterInput,
  client?: pg.PoolClient
): Promise<PackingMasterItem> {
  const exec = <R extends pg.QueryResultRow = pg.QueryResultRow>(sql: string, params?: unknown[]) =>
    client ? client.query<R>(sql, params) : query<R>(sql, params as never);

  const uom = input.uom.trim() || 'Mtr';
  const packing = input.packing.trim();
  const qty = Number(input.qty);
  if (!packing) {
    throw new Error('Packing description is required.');
  }
  if (!Number.isFinite(qty) || qty < 0) {
    throw new Error('Quantity must be a valid non-negative number.');
  }

  const meta = await inspectPackingMaster();
  if (!meta) {
    throw new Error('Packing_Master table is not available in the database schema.');
  }

  const qPacking = quoteIdentifier(meta.packingCol);
  const existingWhere =
    meta.uomCol && meta.qtyCol
      ? `LOWER(TRIM(${quoteIdentifier(meta.uomCol)}::text)) = LOWER($1) AND LOWER(TRIM(${qPacking}::text)) = LOWER($2) AND COALESCE(${quoteIdentifier(meta.qtyCol)}, 0) = $3`
      : `LOWER(TRIM(${qPacking}::text)) = LOWER($1)`;
  const existingParams = meta.uomCol && meta.qtyCol ? [uom, packing, qty] : [packing];
  const existingRes = await exec<Record<string, unknown>>(
    `SELECT ctid::text AS _pg_ctid, * FROM ${meta.quotedTable} WHERE ${existingWhere} LIMIT 1`,
    existingParams
  );
  if (existingRes.rows[0]) {
    const mapped = mapPackingRow(existingRes.rows[0], meta, 0);
    if (mapped) return mapped;
  }

  let nextSort = Number.isFinite(Number(input.sort_order)) && Number(input.sort_order) > 0 ? Number(input.sort_order) : 1;
  if (!input.sort_order) {
    if (meta.sortCol) {
      const countRes = await exec<{ max_sort: number }>(
        `SELECT COALESCE(MAX(${quoteIdentifier(meta.sortCol)}), 0)::int AS max_sort FROM ${meta.quotedTable}`
      );
      nextSort = Number(countRes.rows[0]?.max_sort || 0) + 1;
    } else {
      const countRes = await exec<{ cnt: number }>(`SELECT COUNT(*)::int AS cnt FROM ${meta.quotedTable}`);
      nextSort = Number(countRes.rows[0]?.cnt || 0) + 1;
    }
  }

  const id = `pm-${crypto.randomUUID().slice(0, 8)}`;
  const code = String(input.code || '').trim() || `PM-${String(nextSort).padStart(2, '0')}`;
  const normalizedStatus = normalizeStatusValue(input.status || 'Active');

  const colsToInsert: string[] = [];
  const vals: unknown[] = [];

  if (meta.idCol) {
    colsToInsert.push(quoteIdentifier(meta.idCol));
    vals.push(id);
  }
  if (meta.codeCol) {
    colsToInsert.push(quoteIdentifier(meta.codeCol));
    vals.push(code);
  }
  if (meta.uomCol) {
    colsToInsert.push(quoteIdentifier(meta.uomCol));
    vals.push(uom);
  }
  colsToInsert.push(qPacking);
  vals.push(packing);
  if (meta.qtyCol) {
    colsToInsert.push(quoteIdentifier(meta.qtyCol));
    vals.push(qty);
  }
  if (meta.baleWeightCol && input.standard_bale_weight_kg !== undefined) {
    colsToInsert.push(quoteIdentifier(meta.baleWeightCol));
    vals.push(Number(input.standard_bale_weight_kg) || 0);
  }
  if (meta.strappingCol && input.strapping_spec !== undefined) {
    colsToInsert.push(quoteIdentifier(meta.strappingCol));
    vals.push(String(input.strapping_spec || '').trim());
  }
  if (meta.moistureCol && input.moisture_allowance_pct !== undefined) {
    colsToInsert.push(quoteIdentifier(meta.moistureCol));
    vals.push(Number(input.moisture_allowance_pct) || 14);
  }
  if (meta.sortCol) {
    colsToInsert.push(quoteIdentifier(meta.sortCol));
    vals.push(nextSort);
  }
  if (meta.statusCol) {
    colsToInsert.push(quoteIdentifier(meta.statusCol));
    vals.push(formatStatusForColumn(normalizedStatus, meta.statusType));
  }
  if (meta.createdAtCol) {
    colsToInsert.push(quoteIdentifier(meta.createdAtCol));
    vals.push(new Date().toISOString());
  }

  const placeholders = vals.map((_, i) => `$${i + 1}`).join(', ');
  const insRes = await exec<Record<string, unknown>>(
    `INSERT INTO ${meta.quotedTable} (${colsToInsert.join(', ')}) VALUES (${placeholders}) RETURNING ctid::text AS _pg_ctid, *`,
    vals
  );
  return (
    mapPackingRow(insRes.rows[0], meta, nextSort - 1) ?? {
      id,
      code,
      uom,
      packing,
      qty,
      standard_bale_weight_kg: Number(input.standard_bale_weight_kg || 0),
      strapping_spec: String(input.strapping_spec || ''),
      moisture_allowance_pct: Number(input.moisture_allowance_pct ?? 14),
      sort_order: nextSort,
      status: normalizedStatus,
      source: 'Packing_Master',
    }
  );
}

async function resolvePackingRowLocator(
  meta: PackingTableMeta,
  id: string
): Promise<{ whereSql: string; params: unknown[]; existing: PackingMasterItem } | null> {
  if (id.startsWith('pm-ctid-')) {
    const rawCtid = id.slice('pm-ctid-'.length);
    const res = await query<Record<string, unknown>>(
      `SELECT ctid::text AS _pg_ctid, * FROM ${meta.quotedTable} WHERE ctid::text = $1 LIMIT 1`,
      [rawCtid]
    );
    if (res.rows[0]) {
      const mapped = mapPackingRow(res.rows[0], meta, 0);
      if (mapped) return { whereSql: 'ctid::text = $1', params: [rawCtid], existing: mapped };
    }
  }

  if (meta.idCol) {
    const qId = quoteIdentifier(meta.idCol);
    const res = await query<Record<string, unknown>>(
      `SELECT ctid::text AS _pg_ctid, * FROM ${meta.quotedTable} WHERE ${qId}::text = $1 LIMIT 1`,
      [id]
    );
    if (res.rows[0]) {
      const mapped = mapPackingRow(res.rows[0], meta, 0);
      if (mapped) return { whereSql: `${qId}::text = $1`, params: [id], existing: mapped };
    }
  }

  const allRes = await query<Record<string, unknown>>(`SELECT ctid::text AS _pg_ctid, * FROM ${meta.quotedTable}`);
  for (let i = 0; i < allRes.rows.length; i++) {
    const row = allRes.rows[i];
    const mapped = mapPackingRow(row, meta, i);
    if (mapped && (mapped.id === id || mapped.code === id) && mapped._pg_ctid) {
      return { whereSql: 'ctid::text = $1', params: [mapped._pg_ctid], existing: mapped };
    }
  }

  return null;
}

export async function getPackingMasterById(id: string): Promise<PackingMasterItem | null> {
  const meta = await inspectPackingMaster();
  if (meta) {
    const loc = await resolvePackingRowLocator(meta, id);
    if (loc) return loc.existing;
  }

  const ptTable = resolveActualTableName('packaging_types');
  if (ptTable) {
    const res = await query<Record<string, unknown>>(`SELECT * FROM ${quoteIdentifier(ptTable)} WHERE id = $1 LIMIT 1`, [id]);
    const r = res.rows[0];
    if (r) {
      return {
        id: String(r.id),
        code: String(r.code || ''),
        uom: r.uom ? String(r.uom) : 'Pcs',
        packing: String(r.name || ''),
        qty: Number(r.pieces_per_bale || 0),
        standard_bale_weight_kg: Number(r.standard_bale_weight_kg || 0),
        strapping_spec: String(r.strapping_spec || ''),
        moisture_allowance_pct: Number(r.moisture_allowance_pct ?? 14),
        sort_order: 1,
        status: normalizeStatusValue(r.status),
        source: 'packaging_types',
      };
    }
  }
  return null;
}

export interface UpdatePackingMasterInput {
  code?: string;
  uom?: string;
  packing?: string;
  qty?: number;
  standard_bale_weight_kg?: number;
  strapping_spec?: string;
  moisture_allowance_pct?: number;
  sort_order?: number;
  status?: string;
}

export async function updatePackingMasterEntry(
  id: string,
  patch: UpdatePackingMasterInput
): Promise<{ previous: PackingMasterItem; updated: PackingMasterItem } | null> {
  const meta = await inspectPackingMaster();
  if (meta) {
    const loc = await resolvePackingRowLocator(meta, id);
    if (loc) {
      const sets: string[] = [];
      const vals: unknown[] = [];
      let pIdx = 1;

      if (patch.code !== undefined && meta.codeCol) {
        sets.push(`${quoteIdentifier(meta.codeCol)} = $${pIdx++}`);
        vals.push(String(patch.code).trim());
      }
      if (patch.uom !== undefined && meta.uomCol) {
        sets.push(`${quoteIdentifier(meta.uomCol)} = $${pIdx++}`);
        vals.push(String(patch.uom).trim() || 'Mtr');
      }
      if (patch.packing !== undefined) {
        const nextPacking = String(patch.packing).trim();
        if (!nextPacking) throw new Error('Packing name cannot be empty.');
        sets.push(`${quoteIdentifier(meta.packingCol)} = $${pIdx++}`);
        vals.push(nextPacking);
      }
      if (patch.qty !== undefined && meta.qtyCol) {
        const nextQty = Number(patch.qty);
        if (!Number.isFinite(nextQty) || nextQty < 0) throw new Error('Quantity must be a non-negative number.');
        sets.push(`${quoteIdentifier(meta.qtyCol)} = $${pIdx++}`);
        vals.push(nextQty);
      }
      if (patch.standard_bale_weight_kg !== undefined && meta.baleWeightCol) {
        sets.push(`${quoteIdentifier(meta.baleWeightCol)} = $${pIdx++}`);
        vals.push(Number(patch.standard_bale_weight_kg) || 0);
      }
      if (patch.strapping_spec !== undefined && meta.strappingCol) {
        sets.push(`${quoteIdentifier(meta.strappingCol)} = $${pIdx++}`);
        vals.push(String(patch.strapping_spec || '').trim());
      }
      if (patch.moisture_allowance_pct !== undefined && meta.moistureCol) {
        sets.push(`${quoteIdentifier(meta.moistureCol)} = $${pIdx++}`);
        vals.push(Number(patch.moisture_allowance_pct) || 14);
      }
      if (patch.sort_order !== undefined && meta.sortCol) {
        sets.push(`${quoteIdentifier(meta.sortCol)} = $${pIdx++}`);
        vals.push(Number(patch.sort_order) || 100);
      }
      if (patch.status !== undefined && meta.statusCol) {
        sets.push(`${quoteIdentifier(meta.statusCol)} = $${pIdx++}`);
        vals.push(formatStatusForColumn(String(patch.status), meta.statusType));
      }

      if (!sets.length) {
        throw new Error('No updatable fields provided.');
      }

      const locSql = loc.whereSql.replace('$1', `$${pIdx}`);
      vals.push(...loc.params);
      const updRes = await query<Record<string, unknown>>(
        `UPDATE ${meta.quotedTable} SET ${sets.join(', ')} WHERE ${locSql} RETURNING ctid::text AS _pg_ctid, *`,
        vals as never
      );
      const mapped = updRes.rows[0] ? mapPackingRow(updRes.rows[0], meta, 0) : null;
      if (!mapped) {
        throw new Error('Unable to read updated Packing Master record.');
      }
      return { previous: loc.existing, updated: mapped };
    }
  }

  const ptTable = resolveActualTableName('packaging_types');
  if (ptTable) {
    const qPt = quoteIdentifier(ptTable);
    const prevRes = await query<Record<string, unknown>>(`SELECT * FROM ${qPt} WHERE id = $1 LIMIT 1`, [id]);
    const prev = prevRes.rows[0];
    if (prev) {
      const ptCols = await getTableColumns(ptTable);
      const colSet = new Set(ptCols.map((c) => c.name));
      const sets: string[] = [];
      const vals: unknown[] = [];
      let pIdx = 1;
      const pushSet = (col: string, val: unknown) => {
        if (!colSet.has(col)) return;
        sets.push(`${quoteIdentifier(col)} = $${pIdx++}`);
        vals.push(val);
      };
      if (patch.code !== undefined) pushSet('code', String(patch.code).trim());
      if (patch.packing !== undefined) pushSet('name', String(patch.packing).trim());
      if (patch.uom !== undefined) pushSet('uom', String(patch.uom).trim());
      if (patch.qty !== undefined) pushSet('pieces_per_bale', Number(patch.qty) || 0);
      if (patch.standard_bale_weight_kg !== undefined) pushSet('standard_bale_weight_kg', Number(patch.standard_bale_weight_kg) || 0);
      if (patch.strapping_spec !== undefined) pushSet('strapping_spec', String(patch.strapping_spec || '').trim());
      if (patch.moisture_allowance_pct !== undefined) pushSet('moisture_allowance_pct', Number(patch.moisture_allowance_pct) || 14);
      if (patch.status !== undefined) pushSet('status', normalizeStatusValue(patch.status));

      if (!sets.length) throw new Error('No updatable fields provided.');
      vals.push(id);
      const updRes = await query<Record<string, unknown>>(
        `UPDATE ${qPt} SET ${sets.join(', ')} WHERE id = $${pIdx} RETURNING *`,
        vals as never
      );
      const r = updRes.rows[0];
      return {
        previous: {
          id: String(prev.id),
          code: String(prev.code || ''),
          uom: prev.uom ? String(prev.uom) : 'Pcs',
          packing: String(prev.name || ''),
          qty: Number(prev.pieces_per_bale || 0),
          standard_bale_weight_kg: Number(prev.standard_bale_weight_kg || 0),
          strapping_spec: String(prev.strapping_spec || ''),
          moisture_allowance_pct: Number(prev.moisture_allowance_pct ?? 14),
          sort_order: 1,
          status: normalizeStatusValue(prev.status),
          source: 'packaging_types',
        },
        updated: {
          id: String(r.id),
          code: String(r.code || ''),
          uom: r.uom ? String(r.uom) : 'Pcs',
          packing: String(r.name || ''),
          qty: Number(r.pieces_per_bale || 0),
          standard_bale_weight_kg: Number(r.standard_bale_weight_kg || 0),
          strapping_spec: String(r.strapping_spec || ''),
          moisture_allowance_pct: Number(r.moisture_allowance_pct ?? 14),
          sort_order: 1,
          status: normalizeStatusValue(r.status),
          source: 'packaging_types',
        },
      };
    }
  }

  return null;
}

export async function setPackingMasterStatus(
  id: string,
  status: 'Active' | 'Inactive'
): Promise<{ previous: PackingMasterItem; updated: PackingMasterItem } | null> {
  return updatePackingMasterEntry(id, { status });
}

export async function deletePackingMasterEntry(id: string): Promise<PackingMasterItem | null> {
  const meta = await inspectPackingMaster();
  if (meta) {
    const loc = await resolvePackingRowLocator(meta, id);
    if (loc) {
      if (meta.deletedCol) {
        await query(
          `UPDATE ${meta.quotedTable} SET ${quoteIdentifier(meta.deletedCol)} = 1 WHERE ${loc.whereSql}`,
          loc.params as never
        );
      } else {
        await query(`DELETE FROM ${meta.quotedTable} WHERE ${loc.whereSql}`, loc.params as never);
      }
      return loc.existing;
    }
  }

  const ptTable = resolveActualTableName('packaging_types');
  if (ptTable) {
    const qPt = quoteIdentifier(ptTable);
    const prevRes = await query<Record<string, unknown>>(`SELECT * FROM ${qPt} WHERE id = $1 LIMIT 1`, [id]);
    const prev = prevRes.rows[0];
    if (prev) {
      await query(`DELETE FROM ${qPt} WHERE id = $1`, [id]);
      return {
        id: String(prev.id),
        code: String(prev.code || ''),
        uom: prev.uom ? String(prev.uom) : 'Pcs',
        packing: String(prev.name || ''),
        qty: Number(prev.pieces_per_bale || 0),
        standard_bale_weight_kg: Number(prev.standard_bale_weight_kg || 0),
        strapping_spec: String(prev.strapping_spec || ''),
        moisture_allowance_pct: Number(prev.moisture_allowance_pct ?? 14),
        sort_order: 1,
        status: normalizeStatusValue(prev.status),
        source: 'packaging_types',
      };
    }
  }

  return null;
}

export async function importPackingMasterEntries(
  items: Array<CreatePackingMasterInput>
): Promise<{ inserted: number; skipped: number; errors: string[]; rows: PackingMasterItem[] }> {
  const existing = await listPackingMaster({ includeInactive: true, includePackagingTypesFallback: false });
  const existingKeys = new Set(
    existing.rows.map((r) => `${r.uom.toLowerCase()}::${r.packing.toLowerCase()}::${r.qty}`)
  );

  let inserted = 0;
  let skipped = 0;
  const errors: string[] = [];
  const createdRows: PackingMasterItem[] = [];

  for (let i = 0; i < items.length; i++) {
    const raw = items[i];
    const uom = String(raw.uom || 'Mtr').trim() || 'Mtr';
    const packing = String(raw.packing || '').trim();
    const qty = Number(raw.qty);
    if (!packing || !Number.isFinite(qty) || qty < 0) {
      errors.push(`Row ${i + 1}: Packing description and non-negative Qty are required.`);
      continue;
    }
    const key = `${uom.toLowerCase()}::${packing.toLowerCase()}::${qty}`;
    if (existingKeys.has(key)) {
      skipped++;
      continue;
    }
    existingKeys.add(key);
    const created = await createPackingMasterEntry({ ...raw, uom, packing, qty });
    createdRows.push(created);
    inserted++;
  }

  return { inserted, skipped, errors, rows: createdRows };
}

export async function syncSavedPackingMaster(
  client: pg.PoolClient,
  rawUom: string | undefined,
  rawPacking: string | undefined,
  qty: number
): Promise<void> {
  const packing = String(rawPacking || '').trim();
  if (!packing || !Number.isFinite(qty) || qty <= 0) return;

  const meta = await inspectPackingMaster();
  if (!meta) return;

  const uomShort = normalizeUomShort(String(rawUom || ''));
  const qPacking = quoteIdentifier(meta.packingCol);
  const existsRes = meta.qtyCol
    ? await client.query(
        `SELECT 1 FROM ${meta.quotedTable} WHERE LOWER(TRIM(${qPacking}::text)) = LOWER($1) AND COALESCE(${quoteIdentifier(meta.qtyCol)}, 0) = $2 LIMIT 1`,
        [packing, qty]
      )
    : await client.query(
        `SELECT 1 FROM ${meta.quotedTable} WHERE LOWER(TRIM(${qPacking}::text)) = LOWER($1) LIMIT 1`,
        [packing]
      );
  if (existsRes.rows[0]) return;

  await createPackingMasterEntry({ uom: uomShort, packing, qty }, client);
}
