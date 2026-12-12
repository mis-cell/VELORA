import {
  getTableColumns,
  query,
  quoteIdentifier,
  refreshSchemaMetadata,
  resolveActualTableName,
} from '../db/connection.ts';
import { computeQualityWeightPerBaleMt } from '../../shared/uomCalculations.ts';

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
  unit_per_bale: number;
  unit: string;
  gsm: number;
  width: number;
  weight_ton_per_bale: number;
  source: 'qulity_master' | 'products';
}

interface QualitySpecDefaults {
  unit_per_bale: number;
  unit: string;
  gsm: number;
  width: number;
  weight_ton_per_bale: number;
}

const AUTHORITATIVE_QULITY_SPECS: Record<string, QualitySpecDefaults> = {
  '123': { unit_per_bale: 500, unit: 'Piece', gsm: 580, width: 0, weight_ton_per_bale: 0.29 },
  '124': { unit_per_bale: 500, unit: 'Piece', gsm: 580, width: 0, weight_ton_per_bale: 0.29 },
  '152': { unit_per_bale: 0, unit: 'Actual', gsm: 0, width: 0, weight_ton_per_bale: 0 },
  '178': { unit_per_bale: 500, unit: 'Piece', gsm: 580, width: 0, weight_ton_per_bale: 0.29 },
  '223': { unit_per_bale: 0, unit: 'Actual', gsm: 0, width: 0, weight_ton_per_bale: 0 },
  '248': { unit_per_bale: 1000, unit: 'Meter', gsm: 442.9, width: 96.52, weight_ton_per_bale: 0.428 },
  '322': { unit_per_bale: 0, unit: 'Actual', gsm: 0, width: 0, weight_ton_per_bale: 0 },
  '385': { unit_per_bale: 0, unit: 'Actual', gsm: 0, width: 0, weight_ton_per_bale: 0 },
  '455': { unit_per_bale: 0, unit: 'Actual', gsm: 0, width: 0, weight_ton_per_bale: 0 },
  '493': { unit_per_bale: 1000, unit: 'Meter', gsm: 442.9, width: 76.2, weight_ton_per_bale: 0.338 },
  '495': { unit_per_bale: 1000, unit: 'Meter', gsm: 442.9, width: 86.36, weight_ton_per_bale: 0.383 },
  '505': { unit_per_bale: 400, unit: 'Piece', gsm: 1134, width: 111.76, weight_ton_per_bale: 0.454 },
  '580': { unit_per_bale: 0, unit: 'Actual', gsm: 0, width: 0, weight_ton_per_bale: 0 },
  '1259': { unit_per_bale: 0, unit: 'Actual', gsm: 0, width: 0, weight_ton_per_bale: 0 },
  '1274': { unit_per_bale: 0, unit: 'Actual', gsm: 0, width: 0, weight_ton_per_bale: 0 },
  '1561': { unit_per_bale: 0, unit: 'Actual', gsm: 0, width: 0, weight_ton_per_bale: 0 },
  '1619': { unit_per_bale: 0, unit: 'Actual', gsm: 0, width: 0, weight_ton_per_bale: 0 },
  '1646': { unit_per_bale: 0, unit: 'Actual', gsm: 0, width: 0, weight_ton_per_bale: 0 },
  '1714': { unit_per_bale: 0, unit: 'Actual', gsm: 0, width: 0, weight_ton_per_bale: 0 },
  '2658': { unit_per_bale: 500, unit: 'Piece', gsm: 530, width: 0, weight_ton_per_bale: 0.265 },
  '2946': { unit_per_bale: 0, unit: 'Actual', gsm: 0, width: 0, weight_ton_per_bale: 0 },
  '2983': { unit_per_bale: 1000, unit: 'Meter', gsm: 259, width: 101.6, weight_ton_per_bale: 0.264 },
};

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
  const unitPerBaleCol =
    meta.colsLower.get('unit_per_bale') ||
    meta.colsLower.get('unit / bale') ||
    meta.colsLower.get('unit_bale') ||
    meta.colsLower.get('unitperbale');
  const unitCol = meta.colsLower.get('unit') || meta.colsLower.get('uom');
  const gsmCol = meta.colsLower.get('gsm');
  const widthCol = meta.colsLower.get('width');
  const weightTonPerBaleCol =
    meta.colsLower.get('weight_ton_per_bale') ||
    meta.colsLower.get('weight(ton) / bales') ||
    meta.colsLower.get('weight_per_bale') ||
    meta.colsLower.get('weighttonperbale');

  const specFallback = AUTHORITATIVE_QULITY_SPECS[idStr];
  const unitPerBale =
    unitPerBaleCol && row[unitPerBaleCol] !== null && row[unitPerBaleCol] !== undefined
      ? Number(row[unitPerBaleCol]) || 0
      : specFallback?.unit_per_bale ?? 0;
  const unit =
    unitCol && row[unitCol] !== null && row[unitCol] !== undefined && String(row[unitCol]).trim() !== ''
      ? String(row[unitCol]).trim()
      : specFallback?.unit ?? 'Actual';
  const gsm =
    gsmCol && row[gsmCol] !== null && row[gsmCol] !== undefined
      ? Number(row[gsmCol]) || 0
      : specFallback?.gsm ?? 0;
  const width =
    widthCol && row[widthCol] !== null && row[widthCol] !== undefined
      ? Number(row[widthCol]) || 0
      : specFallback?.width ?? 0;

  const computedWeightTonPerBale = computeQualityWeightPerBaleMt({
    unit,
    unitPerBale,
    gsm,
    width,
  });
  const weightTonPerBale =
    weightTonPerBaleCol && row[weightTonPerBaleCol] !== null && row[weightTonPerBaleCol] !== undefined
      ? Number(row[weightTonPerBaleCol]) || computedWeightTonPerBale
      : computedWeightTonPerBale > 0
      ? computedWeightTonPerBale
      : specFallback?.weight_ton_per_bale ?? 0;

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
        : weightTonPerBale > 0
        ? Math.round(weightTonPerBale * 1000)
        : defaults.kg_per_secondary_unit,
    unit_per_bale: unitPerBale,
    unit,
    gsm,
    width,
    weight_ton_per_bale: weightTonPerBale,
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
      const spec = AUTHORITATIVE_QULITY_SPECS[code];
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
        unit_per_bale: spec?.unit_per_bale ?? 0,
        unit: spec?.unit ?? 'Actual',
        gsm: spec?.gsm ?? 0,
        width: spec?.width ?? 0,
        weight_ton_per_bale: spec?.weight_ton_per_bale ?? 0,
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
      const spec = AUTHORITATIVE_QULITY_SPECS[code];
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
        unit_per_bale: spec?.unit_per_bale ?? 0,
        unit: spec?.unit ?? 'Actual',
        gsm: spec?.gsm ?? 0,
        width: spec?.width ?? 0,
        weight_ton_per_bale: spec?.weight_ton_per_bale ?? 0,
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
