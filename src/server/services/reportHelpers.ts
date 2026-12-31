import type { SqlParam } from '../db/connection.ts';
import type { ScopeFilter } from './analytics.ts';
import { roundDecimal } from '../../shared/formatters.ts';
import type { MisColumn } from './reportCatalog.ts';

export function inAny(vals: string[], col: string, startIdx = 1): { sql: string; params: SqlParam[]; nextIdx: number } {
  if (!vals.length) return { sql: '1 = 0', params: [], nextIdx: startIdx };
  return { sql: `${col} = ANY($${startIdx}::text[])`, params: [vals], nextIdx: startIdx + 1 };
}

export function dateCond(col: string, filter: ScopeFilter, params: SqlParam[], startIdx: number): { sql: string; nextIdx: number } {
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
  return { sql, nextIdx: idx };
}

export function computeTotals(columns: MisColumn[], rows: Array<Record<string, unknown>>): Record<string, number> {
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

export interface ReportOutput {
  columns: MisColumn[];
  rows: Array<Record<string, unknown>>;
}

export const SAFE_DATE_REGEX = `^\\d{4}-\\d{2}-\\d{2}`;

export function qualityNameFallback(
  row: Record<string, unknown>,
  qualityMap: Map<string, { name: string; category?: string }>
): string {
  return String(
    row.product_name ||
      row.quality_name ||
      row.buyer_quality ||
      qualityMap.get(String(row.product_id || ''))?.name ||
      ''
  );
}
