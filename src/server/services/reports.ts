import type { ScopeFilter } from './analytics.ts';
import {
  ALL_50_MIS_REPORTS,
  ALL_MIS_REPORTS,
  type MisColumn,
  type MisReportCategory,
  type MisReportMeta,
  type MisReportResult,
} from './reportCatalog.ts';
import { computeTotals } from './reportHelpers.ts';
import { runReportGroupA } from './reportHandlersA.ts';
import { runReportGroupB } from './reportHandlersB.ts';
import { runReportGroupC } from './reportHandlersC.ts';

export { ALL_50_MIS_REPORTS, ALL_MIS_REPORTS };
export type { MisColumn, MisReportCategory, MisReportMeta, MisReportResult };

export async function generateMisReport(reportCode: string, filter: ScopeFilter): Promise<MisReportResult> {
  const meta = ALL_MIS_REPORTS.find((r) => r.code === reportCode) || ALL_MIS_REPORTS[0];
  const output =
    (await runReportGroupA(meta.code, filter)) ||
    (await runReportGroupB(meta.code, filter)) ||
    (await runReportGroupC(meta.code, filter)) ||
    (await runReportGroupC('R220', filter));

  const columns = output?.columns || [];
  const rows = output?.rows || [];

  return {
    meta,
    refreshedAt: new Date().toISOString(),
    columns,
    rows,
    totals: computeTotals(columns, rows),
  };
}
