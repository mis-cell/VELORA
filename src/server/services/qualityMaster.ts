import {
  getTableColumns,
  query,
  quoteIdentifier,
  refreshSchemaMetadata,
  resolveActualTableName,
} from '../db/connection.ts';

export interface QualityMasterItem {
  id: string;
  code: string;
  buyerqualityid: number | string;
  name: string;
  buyerqualityname: string;
  category: string;
  hsn_code: string;
  gst_rate_pct: number;
  standard_rate_inr: number;
  primary_uom: string;
  secondary_uom: string;
  kg_per_secondary_unit: number;
  source: 'qulity_master' | 'products';
}

interface QualityMetaDefaults {
  category: string;
  hsn_code: string;
  gst_rate_pct: number;
  secondary_uom: string;
  kg_per_secondary_unit: number;
}

function inferQualityDefaults(name: string): QualityMetaDefaults {
  const upper = name.toUpperCase();
  if (upper.includes('BAG') || upper.includes('TWILL') || upper.includes('B-TWILL')) {
    return {
      category: 'Sacking',
      hsn_code: '63051040',
      gst_rate_pct: 5,
      secondary_uom: 'BALE',
      kg_per_secondary_unit: 290,
    };
  }
  if (upper.includes('YARN') || upper.includes('PLY') || upper.includes('LBS')) {
    return {
      category: 'Jute Yarn',
      hsn_code: '53071010',
      gst_rate_pct: 5,
      secondary_uom: 'BALE',
      kg_per_secondary_unit: 350,
    };
  }
  if (upper.includes('CUTTING')) {
    return {
      category: 'Raw Jute',
      hsn_code: '53031010',
      gst_rate_pct: 0,
      secondary_uom: 'BALE',
      kg_per_secondary_unit: 180,
    };
  }
  if (upper.includes('DAMAGE')) {
    return {
      category: 'Jute Waste & By-Product',
      hsn_code: '53039090',
      gst_rate_pct: 5,
      secondary_uom: 'ROLL',
      kg_per_secondary_unit: 400,
    };
  }
  if (upper.includes('NON WOVEN') || upper.includes('FELT')) {
    return {
      category: 'Diversified Jute',
      hsn_code: '56021000',
      gst_rate_pct: 5,
      secondary_uom: 'ROLL',
      kg_per_secondary_unit: 200,
    };
  }
  return {
    category: 'Hessian',
    hsn_code: '53101013',
    gst_rate_pct: 5,
    secondary_uom: 'ROLL',
    kg_per_secondary_unit: 500,
  };
}

interface QulityTableMeta {
  quotedTable: string;
  idCol: string;
  nameCol: string;
  colsLower: Map<string, string>;
}

async function inspectQulityMaster(allowRefresh = true): Promise<QulityTableMeta | null> {
  let actualTable = resolveActualTableName('qulity_master') || resolveActualTableName('quality_master');
  if (!actualTable && allowRefresh) {
    try {
      await refreshSchemaMetadata();
      actualTable = resolveActualTableName('qulity_master') || resolveActualTableName('quality_master');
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
  for (const c of cols) {
    colsLower.set(c.name.toLowerCase(), c.name);
  }

  const idCol =
    colsLower.get('buyerqualityid') ||
    colsLower.get('quality_id') ||
    colsLower.get('qualityid') ||
    colsLower.get('code') ||
    colsLower.get('id');
  const nameCol =
    colsLower.get('buyerqualityname') ||
    colsLower.get('quality_name') ||
    colsLower.get('qualityname') ||
    colsLower.get('description') ||
    colsLower.get('name');

  if (!idCol || !nameCol) return null;

  return {
    quotedTable: quoteIdentifier(actualTable),
    idCol,
    nameCol,
    colsLower,
  };
}

function mapQulityRow(row: Record<string, unknown>, meta: QulityTableMeta): QualityMasterItem {
  const rawId = row[meta.idCol];
  const idStr = String(rawId ?? '').trim();
  const rawName = String(row[meta.nameCol] ?? '').trim();
  const defaults = inferQualityDefaults(rawName);

  const catCol = meta.colsLower.get('category');
  const hsnCol = meta.colsLower.get('hsn_code') || meta.colsLower.get('hsn');
  const gstCol = meta.colsLower.get('gst_rate_pct') || meta.colsLower.get('gst_rate');
  const rateCol = meta.colsLower.get('standard_rate_inr') || meta.colsLower.get('rate');
  const primUomCol = meta.colsLower.get('primary_uom');
  const secUomCol = meta.colsLower.get('secondary_uom');
  const kgCol = meta.colsLower.get('kg_per_secondary_unit');

  const numericId = /^\d+$/.test(idStr) ? Number(idStr) : idStr;

  return {
    id: idStr,
    code: idStr,
    buyerqualityid: numericId,
    name: rawName,
    buyerqualityname: rawName,
    category: catCol && row[catCol] ? String(row[catCol]) : defaults.category,
    hsn_code: hsnCol && row[hsnCol] ? String(row[hsnCol]) : defaults.hsn_code,
    gst_rate_pct: gstCol && row[gstCol] !== null && row[gstCol] !== undefined ? Number(row[gstCol]) : defaults.gst_rate_pct,
    standard_rate_inr: rateCol && row[rateCol] !== null && row[rateCol] !== undefined ? Number(row[rateCol]) : 0,
    primary_uom: primUomCol && row[primUomCol] ? String(row[primUomCol]) : 'MT',
    secondary_uom: secUomCol && row[secUomCol] ? String(row[secUomCol]) : defaults.secondary_uom,
    kg_per_secondary_unit:
      kgCol && row[kgCol] !== null && row[kgCol] !== undefined && Number(row[kgCol]) > 0
        ? Number(row[kgCol])
        : defaults.kg_per_secondary_unit,
    source: 'qulity_master',
  };
}

/**
 * Lists all active Jute Qualities primarily from PostgreSQL table `qulity_master`
 * (and includes any distinct active records from `products` if present).
 */
export async function listActiveQualities(companyId?: string): Promise<QualityMasterItem[]> {
  const result: QualityMasterItem[] = [];
  const seenIds = new Set<string>();
  const seenCodes = new Set<string>();

  const meta = await inspectQulityMaster();
  if (meta) {
    const qId = quoteIdentifier(meta.idCol);
    const qName = quoteIdentifier(meta.nameCol);
    const statusCol = meta.colsLower.get('status') || meta.colsLower.get('is_active') || meta.colsLower.get('active');
    let whereSql = `NULLIF(TRIM(COALESCE(${qName}::text, '')), '') IS NOT NULL`;
    if (statusCol) {
      const qStatus = quoteIdentifier(statusCol);
      whereSql += ` AND (${qStatus} IS NULL OR TRIM(${qStatus}::text) = '' OR LOWER(TRIM(${qStatus}::text)) IN ('active', 'a', '1', 'true', 't', 'y', 'yes', 'open', 'enabled'))`;
    }

    const res = await query<Record<string, unknown>>(
      `SELECT * FROM ${meta.quotedTable}
       WHERE ${whereSql}
       ORDER BY CASE WHEN ${qId}::text ~ '^[0-9]+$' THEN CAST(${qId}::text AS BIGINT) ELSE 999999999 END ASC, ${qName} ASC`
    );

    for (const row of res.rows) {
      const mapped = mapQulityRow(row, meta);
      if (!mapped.id || !mapped.name) continue;
      seenIds.add(mapped.id);
      seenCodes.add(mapped.code.toLowerCase());
      result.push(mapped);
    }
  }

  // Also include any distinct active rows from `products` if present in DB
  if (resolveActualTableName('products')) {
    const prodSql = companyId
      ? `SELECT id, code, name, category, hsn_code, gst_rate_pct, standard_rate_inr, primary_uom, secondary_uom, kg_per_secondary_unit
         FROM products
         WHERE company_id = $1 AND status = 'Active'
         ORDER BY CASE WHEN code ~ '^[0-9]+$' THEN CAST(code AS INTEGER) ELSE 999999 END ASC, name ASC`
      : `SELECT id, code, name, category, hsn_code, gst_rate_pct, standard_rate_inr, primary_uom, secondary_uom, kg_per_secondary_unit
         FROM products
         WHERE status = 'Active'
         ORDER BY CASE WHEN code ~ '^[0-9]+$' THEN CAST(code AS INTEGER) ELSE 999999 END ASC, name ASC`;
    const prodRes = await query<Record<string, unknown>>(prodSql, companyId ? [companyId] : []);
    for (const r of prodRes.rows) {
      const id = String(r.id || '').trim();
      const code = String(r.code || id).trim();
      const name = String(r.name || '').trim();
      if (!id || !name) continue;
      if (seenIds.has(id) || seenCodes.has(code.toLowerCase())) continue;
      seenIds.add(id);
      seenCodes.add(code.toLowerCase());
      result.push({
        id,
        code,
        buyerqualityid: /^\d+$/.test(code) ? Number(code) : code,
        name,
        buyerqualityname: name,
        category: String(r.category || inferQualityDefaults(name).category),
        hsn_code: String(r.hsn_code || '63051040'),
        gst_rate_pct: Number(r.gst_rate_pct ?? 5),
        standard_rate_inr: Number(r.standard_rate_inr ?? 0),
        primary_uom: String(r.primary_uom || 'MT'),
        secondary_uom: String(r.secondary_uom || 'BALE'),
        kg_per_secondary_unit: Number(r.kg_per_secondary_unit ?? 290),
        source: 'products',
      });
    }
  }

  return result;
}

/**
 * Resolves a single Jute Quality record by `product_id`, `BUYERQUALITYID`, or `quality_name`
 * across `qulity_master` first, then `products`.
 */
export async function resolveQualityRecord(
  productIdOrCode?: string | null,
  qualityName?: string | null
): Promise<QualityMasterItem | null> {
  const idInput = String(productIdOrCode || '').trim();
  const strippedBq = idInput.toLowerCase().startsWith('bq-') ? idInput.slice(3) : idInput;
  const nameInput = String(qualityName || '').trim();

  const meta = await inspectQulityMaster();
  if (meta) {
    const qId = quoteIdentifier(meta.idCol);
    const qName = quoteIdentifier(meta.nameCol);

    if (idInput) {
      const byId = await query<Record<string, unknown>>(
        `SELECT * FROM ${meta.quotedTable}
         WHERE ${qId}::text = $1 OR ${qId}::text = $2
         LIMIT 1`,
        [idInput, strippedBq]
      );
      if (byId.rows[0]) {
        return mapQulityRow(byId.rows[0], meta);
      }
    }

    if (nameInput) {
      const byName = await query<Record<string, unknown>>(
        `SELECT * FROM ${meta.quotedTable}
         WHERE LOWER(TRIM(${qName}::text)) = LOWER(TRIM($1))
         LIMIT 1`,
        [nameInput]
      );
      if (byName.rows[0]) {
        return mapQulityRow(byName.rows[0], meta);
      }
    }
  }

  if (resolveActualTableName('products')) {
    const prodRes = await query<Record<string, unknown>>(
      `SELECT id, code, name, category, hsn_code, gst_rate_pct, standard_rate_inr, primary_uom, secondary_uom, kg_per_secondary_unit
       FROM products
       WHERE ($1 <> '' AND (id = $1 OR code = $1 OR code = $2))
          OR ($3 <> '' AND LOWER(TRIM(name)) = LOWER(TRIM($3)))
       LIMIT 1`,
      [idInput, strippedBq, nameInput]
    );
    const r = prodRes.rows[0];
    if (r) {
      const name = String(r.name || '');
      const code = String(r.code || r.id || '');
      return {
        id: String(r.id),
        code,
        buyerqualityid: /^\d+$/.test(code) ? Number(code) : code,
        name,
        buyerqualityname: name,
        category: String(r.category || inferQualityDefaults(name).category),
        hsn_code: String(r.hsn_code || '63051040'),
        gst_rate_pct: Number(r.gst_rate_pct ?? 5),
        standard_rate_inr: Number(r.standard_rate_inr ?? 0),
        primary_uom: String(r.primary_uom || 'MT'),
        secondary_uom: String(r.secondary_uom || 'BALE'),
        kg_per_secondary_unit: Number(r.kg_per_secondary_unit ?? 290),
        source: 'products',
      };
    }
  }

  return null;
}

/**
 * Returns the first available quality (ordered by numeric BUYERQUALITYID) if a caller omits product_id.
 */
export async function getDefaultQualityRecord(): Promise<QualityMasterItem | null> {
  const all = await listActiveQualities();
  return all[0] || null;
}

/**
 * Builds a lookup map keyed by id, code, and "bq-<code>" for enriching transaction rows.
 */
export async function buildQualityLookupMap(): Promise<Map<string, QualityMasterItem>> {
  const all = await listActiveQualities();
  const map = new Map<string, QualityMasterItem>();
  for (const item of all) {
    map.set(item.id, item);
    map.set(item.code, item);
    map.set(`bq-${item.code}`, item);
  }
  return map;
}

/**
 * Searches `qulity_master` (and `products`) by code or quality name.
 */
export async function searchQualities(queryText: string, limit = 10): Promise<QualityMasterItem[]> {
  const q = queryText.trim().toLowerCase();
  if (!q) return [];
  const all = await listActiveQualities();
  return all
    .filter((item) => item.code.toLowerCase().includes(q) || item.name.toLowerCase().includes(q))
    .slice(0, limit);
}
