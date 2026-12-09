import crypto from 'node:crypto';
import type pg from 'pg';
import {
  getTableColumns,
  query,
  quoteIdentifier,
  resolveActualTableName,
} from '../db/connection.ts';

export interface PackingMasterItem {
  id: string;
  code: string;
  uom: string;
  packing: string;
  qty: number;
  sort_order: number;
  status: string;
  source: 'Packing_Master' | 'packaging_types';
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
  colsLower: Map<string, string>;
}

async function inspectPackingMaster(): Promise<PackingTableMeta | null> {
  const actualTable = resolveActualTableName('Packing_Master') || resolveActualTableName('packing_master');
  if (!actualTable) return null;

  const cols = await getTableColumns(actualTable);
  const colsLower = new Map<string, string>();
  for (const c of cols) {
    colsLower.set(c.name.toLowerCase(), c.name);
  }

  const packingCol =
    colsLower.get('packing') ||
    colsLower.get('packing_name') ||
    colsLower.get('name') ||
    colsLower.get('description') ||
    colsLower.get('standard');

  if (!packingCol) return null;

  const uomCol =
    colsLower.get('uom') ||
    colsLower.get('unit') ||
    colsLower.get('packing_unit') ||
    null;

  const qtyCol =
    colsLower.get('qty') ||
    colsLower.get('quantity') ||
    colsLower.get('pieces_per_bale') ||
    null;

  const idCol = colsLower.get('id') || colsLower.get('packing_id') || null;
  const codeCol = colsLower.get('code') || colsLower.get('packing_code') || null;
  const sortCol = colsLower.get('sort_order') || null;
  const statusCol = colsLower.get('status') || colsLower.get('is_active') || colsLower.get('active') || null;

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
    colsLower,
  };
}

function normalizeUomShort(rawUom: string): string {
  const u = rawUom.trim();
  const lower = u.toLowerCase();
  if (!u) return 'Mtr';
  if (lower.startsWith('met') || lower === 'mtr') return 'Mtr';
  if (lower.startsWith('pie') || lower === 'pcs') return 'Pcs';
  if (lower.startsWith('yar') || lower === 'yds') return 'Yds';
  return u;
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

  const id =
    meta.idCol && row[meta.idCol] !== null && row[meta.idCol] !== undefined && String(row[meta.idCol]).trim() !== ''
      ? String(row[meta.idCol]).trim()
      : `pm-${sortOrder}-${packing.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24) || idx + 1}`;

  const code =
    meta.codeCol && row[meta.codeCol] !== null && row[meta.codeCol] !== undefined && String(row[meta.codeCol]).trim() !== ''
      ? String(row[meta.codeCol]).trim()
      : `PM-${String(sortOrder).padStart(2, '0')}`;

  const status =
    meta.statusCol && row[meta.statusCol] !== null && row[meta.statusCol] !== undefined && String(row[meta.statusCol]).trim() !== ''
      ? String(row[meta.statusCol]).trim()
      : 'Active';

  return {
    id,
    code,
    uom,
    packing,
    qty,
    sort_order: sortOrder,
    status,
    source: 'Packing_Master',
  };
}

/**
 * Lists all active Packing Master records from PostgreSQL `Packing_Master` / `packing_master`,
 * tolerating uppercase/mixed-case columns (UOM, PACKING, QTY) and nullable/missing optional columns.
 * Optionally falls back to `packaging_types` if `Packing_Master` is empty.
 */
export async function listActivePackingMaster(includePackagingTypesFallback = true): Promise<PackingMasterItem[]> {
  const result: PackingMasterItem[] = [];
  const seenKeys = new Set<string>();

  const meta = await inspectPackingMaster();
  if (meta) {
    const qPacking = quoteIdentifier(meta.packingCol);
    let whereSql = `NULLIF(TRIM(COALESCE(${qPacking}::text, '')), '') IS NOT NULL`;
    if (meta.statusCol) {
      const qStatus = quoteIdentifier(meta.statusCol);
      whereSql += ` AND (${qStatus} IS NULL OR TRIM(${qStatus}::text) = '' OR LOWER(TRIM(${qStatus}::text)) IN ('active', '1', 'true', 'y', 'yes'))`;
    }

    const orderParts: string[] = [];
    if (meta.sortCol) orderParts.push(`${quoteIdentifier(meta.sortCol)} ASC NULLS LAST`);
    if (meta.idCol) orderParts.push(`${quoteIdentifier(meta.idCol)} ASC`);
    if (meta.uomCol) orderParts.push(`${quoteIdentifier(meta.uomCol)} ASC`);
    orderParts.push(`${qPacking} ASC`);

    const res = await query<Record<string, unknown>>(
      `SELECT * FROM ${meta.quotedTable} WHERE ${whereSql} ORDER BY ${orderParts.join(', ')}`
    );

    res.rows.forEach((row, idx) => {
      const mapped = mapPackingRow(row, meta, idx);
      if (!mapped) return;
      const dedupeKey = `${mapped.uom.toLowerCase()}::${mapped.packing.toLowerCase()}::${mapped.qty}`;
      if (seenKeys.has(dedupeKey)) return;
      seenKeys.add(dedupeKey);
      result.push(mapped);
    });
  }

  if (includePackagingTypesFallback && resolveActualTableName('packaging_types')) {
    const ptRes = await query<Record<string, unknown>>(
      `SELECT id, code, name, standard_bale_weight_kg, pieces_per_bale, status
       FROM packaging_types
       WHERE status IS NULL OR TRIM(status) = '' OR LOWER(TRIM(status)) IN ('active', '1', 'true', 'y', 'yes')
       ORDER BY name ASC`
    );
    ptRes.rows.forEach((r, idx) => {
      const packing = String(r.name || '').trim();
      if (!packing) return;
      const qty = Number(r.pieces_per_bale || 0);
      const dedupeKey = `mtr::${packing.toLowerCase()}::${qty}`;
      const existingByName = result.some((item) => item.packing.toLowerCase() === packing.toLowerCase());
      if (seenKeys.has(dedupeKey) || existingByName) return;
      seenKeys.add(dedupeKey);
      result.push({
        id: String(r.id || `pt-${idx + 1}`),
        code: String(r.code || `PT-${String(idx + 1).padStart(2, '0')}`),
        uom: 'Pcs',
        packing,
        qty,
        sort_order: result.length + 1,
        status: String(r.status || 'Active'),
        source: 'packaging_types',
      });
    });
  }

  return result;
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
    standard_bale_weight_kg: 0,
    pieces_per_bale: item.qty,
    status: item.status,
  }));
}

export async function createPackingMasterEntry(
  input: { uom: string; packing: string; qty: number },
  client?: pg.PoolClient
): Promise<PackingMasterItem> {
  const exec = <R extends pg.QueryResultRow = pg.QueryResultRow>(sql: string, params?: unknown[]) =>
    client ? client.query<R>(sql, params) : query<R>(sql, params as never);

  const uom = input.uom.trim();
  const packing = input.packing.trim();
  const qty = Number(input.qty);

  const meta = await inspectPackingMaster();
  if (!meta) {
    throw new Error('Packing_Master table is not available in the database schema.');
  }

  const qPacking = quoteIdentifier(meta.packingCol);
  const existingWhere = meta.uomCol && meta.qtyCol
    ? `LOWER(TRIM(${quoteIdentifier(meta.uomCol)}::text)) = LOWER($1) AND LOWER(TRIM(${qPacking}::text)) = LOWER($2) AND COALESCE(${quoteIdentifier(meta.qtyCol)}, 0) = $3`
    : `LOWER(TRIM(${qPacking}::text)) = LOWER($1)`;
  const existingParams = meta.uomCol && meta.qtyCol ? [uom, packing, qty] : [packing];
  const existingRes = await exec<Record<string, unknown>>(
    `SELECT * FROM ${meta.quotedTable} WHERE ${existingWhere} LIMIT 1`,
    existingParams
  );
  if (existingRes.rows[0]) {
    const mapped = mapPackingRow(existingRes.rows[0], meta, 0);
    if (mapped) return mapped;
  }

  let nextSort = 1;
  if (meta.sortCol) {
    const countRes = await exec<{ max_sort: number }>(
      `SELECT COALESCE(MAX(${quoteIdentifier(meta.sortCol)}), 0)::int AS max_sort FROM ${meta.quotedTable}`
    );
    nextSort = Number(countRes.rows[0]?.max_sort || 0) + 1;
  } else {
    const countRes = await exec<{ cnt: number }>(`SELECT COUNT(*)::int AS cnt FROM ${meta.quotedTable}`);
    nextSort = Number(countRes.rows[0]?.cnt || 0) + 1;
  }

  const id = `pm-${crypto.randomUUID().slice(0, 8)}`;
  const code = `PM-${String(nextSort).padStart(2, '0')}`;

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
  if (meta.sortCol) {
    colsToInsert.push(quoteIdentifier(meta.sortCol));
    vals.push(nextSort);
  }
  if (meta.statusCol) {
    colsToInsert.push(quoteIdentifier(meta.statusCol));
    vals.push('Active');
  }

  const placeholders = vals.map((_, i) => `$${i + 1}`).join(', ');
  const insRes = await exec<Record<string, unknown>>(
    `INSERT INTO ${meta.quotedTable} (${colsToInsert.join(', ')}) VALUES (${placeholders}) RETURNING *`,
    vals
  );
  return mapPackingRow(insRes.rows[0], meta, nextSort - 1) ?? {
    id,
    code,
    uom,
    packing,
    qty,
    sort_order: nextSort,
    status: 'Active',
    source: 'Packing_Master',
  };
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
