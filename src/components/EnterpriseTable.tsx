import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Columns3,
  Download,
  FileSpreadsheet,
  FileText,
  Layers,
  Printer,
  Search,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { exportToCsv, exportToExcel, exportToPdf, triggerPrint } from '../lib/exports';
import { formatDateIN, formatINR, formatQuantity, roundDecimal } from '../shared/formatters';

export interface TableColumnDef {
  key: string;
  label: string;
  type?: 'text' | 'number' | 'currency' | 'date' | 'status' | 'boolean';
  summable?: boolean;
  align?: 'left' | 'right';
  render?: (row: Record<string, unknown>) => React.ReactNode;
  exportValue?: (row: Record<string, unknown>) => unknown;
}

export interface EnterpriseTableActionItem<T = any> {
  label: string;
  icon?: React.ReactNode;
  onClick: (row: T) => void;
  danger?: boolean;
  disabled?: boolean;
}

export interface EnterpriseTableProps {
  title?: string;
  subtitle?: string;
  moduleCode?: string;
  columns: TableColumnDef[];
  rows?: Array<Record<string, unknown>>;
  data?: Array<Record<string, unknown>>;
  loading?: boolean;
  searchable?: boolean;
  exportable?: boolean;
  exportFilename?: string;
  statusFilterOptions?: string[];
  onRowClick?: (row: Record<string, unknown>) => void;
  rowActions?: ((row: Record<string, unknown>) => React.ReactNode) | Array<EnterpriseTableActionItem<any>>;
  headerActions?: React.ReactNode;
  emptyMessage?: string;
  pageSizeDefault?: number;
}

export function statusColorClass(status: string): string {
  const s = status.toLowerCase();
  if (['active', 'approved', 'completed', 'posted', 'paid', 'verified', 'passed', 'delivered', 'converted', 'awarded', 'agreed', 'settled', 'won', 'closed', 'packed', 'dispatched', 'released'].some((k) => s.includes(k))) {
    return 'text-emerald-700 dark:text-[#38BDF8]';
  }
  if (['pending', 'draft', 'submitted', 'in progress', 'in production', 'partially', 'negotiating', 'under', 'sent', 'open', 'reserved', 'allocated', 'awaiting', 'in godown', 'inward', 'weighing'].some((k) => s.includes(k))) {
    return 'text-amber-700 dark:text-amber-400';
  }
  if (['rejected', 'cancelled', 'blocked', 'overdue', 'locked', 'expired', 'failed', 'alert', 'lost', 'shortage', 'hold', 'damaged', 'quarantine'].some((k) => s.includes(k))) {
    return 'text-red-700 dark:text-red-400';
  }
  return 'text-[#3B3042] dark:text-[#C5B9CE]';
}

export function EnterpriseTable({
  title,
  subtitle,
  moduleCode = 'REPORT',
  columns,
  rows,
  data,
  loading = false,
  searchable = true,
  exportable = true,
  exportFilename,
  statusFilterOptions,
  onRowClick,
  rowActions,
  headerActions,
  emptyMessage = 'No records match the selected filters.',
  pageSizeDefault = 25,
}: EnterpriseTableProps) {
  const actualRows = useMemo(() => data ?? rows ?? [], [data, rows]);
  const { can, numberMode, user } = useAuth();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [sortKey, setSortKey] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [groupBy, setGroupBy] = useState<string>('');
  const [hiddenCols, setHiddenCols] = useState<Record<string, boolean>>({});
  const [colMenuOpen, setColMenuOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(pageSizeDefault);

  // Single-mill architecture: automatically exclude company_id and mill_id columns
  const effectiveColumns = useMemo(
    () => columns.filter((c) => c.key !== 'company_id' && c.key !== 'mill_id'),
    [columns]
  );

  const visibleCols = useMemo(
    () => effectiveColumns.filter((c) => !hiddenCols[c.key]),
    [effectiveColumns, hiddenCols]
  );

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return actualRows.filter((r) => {
      if (statusFilter !== 'ALL' && String(r.status ?? '') !== statusFilter) return false;
      if (!q) return true;
      return effectiveColumns.some((c) => {
        const raw = c.exportValue ? c.exportValue(r) : r[c.key];
        return String(raw ?? '').toLowerCase().includes(q);
      });
    });
  }, [actualRows, search, statusFilter, effectiveColumns]);

  const sortedRows = useMemo(() => {
    if (!sortKey) return filteredRows;
    const col = effectiveColumns.find((c) => c.key === sortKey);
    return [...filteredRows].sort((a, b) => {
      const av = col?.exportValue ? col.exportValue(a) : a[sortKey];
      const bv = col?.exportValue ? col.exportValue(b) : b[sortKey];
      if (typeof av === 'number' && typeof bv === 'number') {
        return sortDir === 'asc' ? av - bv : bv - av;
      }
      return sortDir === 'asc'
        ? String(av ?? '').localeCompare(String(bv ?? ''))
        : String(bv ?? '').localeCompare(String(av ?? ''));
    });
  }, [filteredRows, sortKey, sortDir, effectiveColumns]);

  const grandTotals = useMemo(() => {
    const t: Record<string, number> = {};
    for (const c of visibleCols) {
      if (c.summable) {
        let sum = 0;
        for (const r of sortedRows) {
          const val = Number(r[c.key]);
          if (Number.isFinite(val)) sum += val;
        }
        t[c.key] = roundDecimal(sum, 2);
      }
    }
    return t;
  }, [visibleCols, sortedRows]);

  const groupedData = useMemo(() => {
    if (!groupBy) return null;
    const col = effectiveColumns.find((c) => c.key === groupBy);
    const map = new Map<string, Array<Record<string, unknown>>>();
    for (const r of sortedRows) {
      const k = String((col?.exportValue ? col.exportValue(r) : r[groupBy]) ?? 'Unassigned');
      const list = map.get(k) || [];
      list.push(r);
      map.set(k, list);
    }
    return Array.from(map.entries());
  }, [groupBy, sortedRows, effectiveColumns]);

  const totalPages = Math.max(1, Math.ceil(sortedRows.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedRows = useMemo(
    () => sortedRows.slice((safePage - 1) * pageSize, safePage * pageSize),
    [sortedRows, safePage, pageSize]
  );

  const toggleSort = (key: string) => {
    if (sortKey === key) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setSortKey(key);
      setSortDir('asc');
    }
  };

  const buildExportPayload = () => {
    const expCols = visibleCols.map((c) => ({ key: c.key, label: c.label, align: c.align }));
    const expRows = sortedRows.map((r) => {
      const obj: Record<string, unknown> = {};
      for (const c of visibleCols) {
        obj[c.key] = c.exportValue ? c.exportValue(r) : r[c.key];
      }
      return obj;
    });
    const tableTitle = title || exportFilename || 'Report';
    return {
      title: tableTitle,
      subtitle: subtitle || '',
      generatedBy: user?.full_name,
      fileName: exportFilename || `Velora_${tableTitle.replace(/[^a-zA-Z0-9]+/g, '_')}`,
      columns: expCols,
      rows: expRows,
      totals: grandTotals,
    };
  };

  const renderRowActionsCell = (row: Record<string, unknown>) => {
    if (!rowActions) return null;
    if (typeof rowActions === 'function') {
      return rowActions(row);
    }
    if (Array.isArray(rowActions)) {
      return (
        <div className="flex items-center justify-end gap-1.5">
          {rowActions.map((act, i) => (
            <button
              key={i}
              type="button"
              disabled={act.disabled}
              onClick={() => act.onClick(row)}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-semibold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                act.danger
                  ? 'text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40'
                  : 'text-[#6E5F73] hover:text-[#1F1926] dark:hover:text-white hover:bg-[#FAF0F3] dark:hover:bg-[#252134]'
              }`}
            >
              {act.icon}
              <span>{act.label}</span>
            </button>
          ))}
        </div>
      );
    }
    return null;
  };

  const renderCell = (col: TableColumnDef, row: Record<string, unknown>) => {
    if (col.render) return col.render(row);
    const val = row[col.key];
    if (val === null || val === undefined || val === '') return <span className="text-[#8E7E94]">—</span>;
    if (col.type === 'currency') {
      return <span className="font-mono tabular-nums">{formatINR(Number(val), numberMode)}</span>;
    }
    if (col.type === 'number') {
      return <span className="font-mono tabular-nums">{formatQuantity(Number(val))}</span>;
    }
    if (col.type === 'date') {
      return <span className="font-mono tabular-nums">{formatDateIN(String(val))}</span>;
    }
    if (col.type === 'boolean') {
      return <span>{Number(val) === 1 || val === true ? 'Yes' : 'No'}</span>;
    }
    if (col.type === 'status' || col.key === 'status') {
      const s = String(val);
      return <span className={`font-semibold ${statusColorClass(s)}`}>{s}</span>;
    }
    return <span className="truncate block max-w-[260px]" title={String(val)}>{String(val)}</span>;
  };

  const canExcel = can(moduleCode, 'export_excel');
  const canPdf = can(moduleCode, 'export_pdf');
  const canCsv = can(moduleCode, 'export_csv');
  const canPrint = can(moduleCode, 'print');

  return (
    <div className="bg-white dark:bg-[#1A1824] border border-[#EBDCE2] dark:border-[#2D293E] rounded-xl shadow-xs overflow-hidden">
      {/* Toolbar */}
      <div className="p-4 border-b border-[#EBDCE2] dark:border-[#2D293E] flex flex-wrap items-center justify-between gap-3 no-print">
        <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[240px]">
          <div className="relative flex-1 max-w-xs min-w-[180px]">
            <Search className="w-4 h-4 text-[#8E7E94] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search table..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              className="w-full pl-9 pr-3 py-1.5 rounded-lg border border-[#E5D5DC] dark:border-stone-700 bg-white dark:bg-[#13111B] text-xs text-[#1F1926] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#C81E45]"
            />
          </div>

          {statusFilterOptions && statusFilterOptions.length > 0 && (
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="px-2.5 py-1.5 rounded-lg border border-[#E5D5DC] dark:border-stone-700 bg-white dark:bg-[#13111B] text-xs text-[#3B3042] dark:text-[#E7D7DF]"
            >
              <option value="ALL">All Statuses</option>
              {statusFilterOptions.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          )}

          {/* Group By */}
          <div className="flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5 text-[#8E7E94]" />
            <select
              aria-label="Group rows by"
              value={groupBy}
              onChange={(e) => setGroupBy(e.target.value)}
              className="px-2 py-1.5 rounded-lg border border-[#E5D5DC] dark:border-stone-700 bg-white dark:bg-[#13111B] text-xs text-[#3B3042] dark:text-[#E7D7DF]"
            >
              <option value="">No Grouping</option>
              {effectiveColumns
                .filter((c) => c.type !== 'number' && c.type !== 'currency')
                .map((c) => (
                  <option key={c.key} value={c.key}>
                    Group by {c.label}
                  </option>
                ))}
            </select>
          </div>

          {/* Column Visibility */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setColMenuOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#E5D5DC] dark:border-stone-700 text-xs font-medium text-[#3B3042] dark:text-[#E7D7DF] hover:bg-[#FDF6F7] dark:hover:bg-[#252134] whitespace-nowrap"
            >
              <Columns3 className="w-3.5 h-3.5" />
              <span>Columns</span>
            </button>
            {colMenuOpen && (
              <div className="absolute left-0 mt-1.5 w-52 max-h-64 overflow-y-auto bg-white dark:bg-[#1A1824] border border-[#EBDCE2] dark:border-[#352F47] rounded-lg shadow-xl p-2 z-30">
                {effectiveColumns.map((c) => (
                  <label
                    key={c.key}
                    className="flex items-center gap-2 px-2 py-1 text-xs text-[#3B3042] dark:text-[#E7D7DF] hover:bg-[#FDF6F7] dark:hover:bg-[#252134] rounded cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={!hiddenCols[c.key]}
                      onChange={() => setHiddenCols((prev) => ({ ...prev, [c.key]: !prev[c.key] }))}
                      className="rounded border-[#E5D5DC] accent-[#E6324B]"
                    />
                    <span className="truncate">{c.label}</span>
                  </label>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {canExcel && (
            <button
              type="button"
              onClick={() => exportToExcel(buildExportPayload())}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#E5D5DC] dark:border-stone-700 text-xs font-medium text-emerald-700 dark:text-[#38BDF8] hover:bg-emerald-50 dark:hover:bg-emerald-950/30 whitespace-nowrap"
              title="Export to Excel (.xlsx)"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Excel</span>
            </button>
          )}
          {canPdf && (
            <button
              type="button"
              onClick={() => exportToPdf(buildExportPayload())}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#E5D5DC] dark:border-stone-700 text-xs font-medium text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 whitespace-nowrap"
              title="Export branded PDF"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>PDF</span>
            </button>
          )}
          {canCsv && (
            <button
              type="button"
              onClick={() => exportToCsv(buildExportPayload())}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#E5D5DC] dark:border-stone-700 text-xs font-medium text-[#3B3042] dark:text-[#C5B9CE] hover:bg-[#FDF6F7] dark:hover:bg-[#252134] whitespace-nowrap"
              title="Export formula-safe CSV"
            >
              <Download className="w-3.5 h-3.5" />
              <span>CSV</span>
            </button>
          )}
          {canPrint && (
            <button
              type="button"
              onClick={() => triggerPrint()}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#E5D5DC] dark:border-stone-700 text-xs font-medium text-[#3B3042] dark:text-[#C5B9CE] hover:bg-[#FDF6F7] dark:hover:bg-[#252134] whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print</span>
            </button>
          )}
          {headerActions}
        </div>
      </div>

      {/* Responsive Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-[#FDF6F7] dark:bg-[#131715] border-b border-[#EBDCE2] dark:border-[#2D293E]">
              {visibleCols.map((col) => (
                <th
                  key={col.key}
                  onClick={() => toggleSort(col.key)}
                  className={`px-3.5 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-[#5A4C60] dark:text-[#8E7E94] cursor-pointer select-none whitespace-nowrap ${
                    col.type === 'number' || col.type === 'currency' || col.align === 'right' ? 'text-right' : 'text-left'
                  }`}
                >
                  <span className="inline-flex items-center gap-1">
                    {col.label}
                    {sortKey === col.key && (sortDir === 'asc' ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />)}
                  </span>
                </th>
              ))}
              {rowActions && (
                <th className="px-3.5 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-[#5A4C60] dark:text-[#8E7E94] text-right whitespace-nowrap no-print">
                  Actions
                </th>
              )}
            </tr>
          </thead>

          <tbody className="divide-y divide-[#F3E7EC] dark:divide-[#232825] text-xs">
            {loading ? (
              <tr>
                <td colSpan={visibleCols.length + (rowActions ? 1 : 0)} className="px-4 py-10 text-center text-[#6E5F73]">
                  Loading records...
                </td>
              </tr>
            ) : sortedRows.length === 0 ? (
              <tr>
                <td colSpan={visibleCols.length + (rowActions ? 1 : 0)} className="px-4 py-10 text-center text-[#6E5F73]">
                  {emptyMessage}
                </td>
              </tr>
            ) : groupedData ? (
              groupedData.map(([groupVal, groupRows]) => (
                <React.Fragment key={groupVal}>
                  <tr className="bg-[#FAF0F3]/80 dark:bg-[#1D221F] font-semibold">
                    <td colSpan={visibleCols.length + (rowActions ? 1 : 0)} className="px-3.5 py-2 text-xs text-[#1F1926] dark:text-white">
                      {groupVal} · <span className="font-mono text-[#6E5F73] dark:text-[#8E7E94]">{groupRows.length} record(s)</span>
                    </td>
                  </tr>
                  {groupRows.map((row, idx) => (
                    <tr
                      key={String(row.id || idx)}
                      onClick={() => onRowClick?.(row)}
                      className={`hover:bg-[#FDF6F7] dark:hover:bg-[#1D221F]/60 ${onRowClick ? 'cursor-pointer' : ''}`}
                    >
                      {visibleCols.map((col) => (
                        <td
                          key={col.key}
                          className={`px-3.5 py-2.5 text-[#3B3042] dark:text-[#E7D7DF] whitespace-nowrap ${
                            col.type === 'number' || col.type === 'currency' || col.align === 'right' ? 'text-right' : 'text-left'
                          }`}
                        >
                          {renderCell(col, row)}
                        </td>
                      ))}
                      {rowActions && (
                        <td
                          className="px-3.5 py-2.5 text-right whitespace-nowrap no-print"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {renderRowActionsCell(row)}
                        </td>
                      )}
                    </tr>
                  ))}
                </React.Fragment>
              ))
            ) : (
              pagedRows.map((row, idx) => (
                <tr
                  key={String(row.id || idx)}
                  onClick={() => onRowClick?.(row)}
                  className={`hover:bg-[#FDF6F7] dark:hover:bg-[#1D221F]/60 ${onRowClick ? 'cursor-pointer' : ''}`}
                >
                  {visibleCols.map((col) => (
                    <td
                      key={col.key}
                      className={`px-3.5 py-2.5 text-[#3B3042] dark:text-[#E7D7DF] whitespace-nowrap ${
                        col.type === 'number' || col.type === 'currency' || col.align === 'right' ? 'text-right' : 'text-left'
                      }`}
                    >
                      {renderCell(col, row)}
                    </td>
                  ))}
                  {rowActions && (
                    <td
                      className="px-3.5 py-2.5 text-right whitespace-nowrap no-print"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {renderRowActionsCell(row)}
                    </td>
                  )}
                </tr>
              ))
            )}
          </tbody>

          {/* Grand Totals Footer */}
          {Object.keys(grandTotals).length > 0 && sortedRows.length > 0 && (
            <tfoot>
              <tr className="bg-[#FDF6F7] dark:bg-[#131715] border-t-2 border-[#EBDCE2] dark:border-[#352F47] font-semibold text-xs">
                {visibleCols.map((col, idx) => (
                  <td
                    key={col.key}
                    className={`px-3.5 py-2.5 whitespace-nowrap ${
                      col.type === 'number' || col.type === 'currency' || col.align === 'right' ? 'text-right' : 'text-left'
                    }`}
                  >
                    {idx === 0 ? (
                      <span className="text-[#1F1926] dark:text-white uppercase tracking-wide">Total ({sortedRows.length})</span>
                    ) : col.summable ? (
                      <span className="font-mono tabular-nums text-[#1F1926] dark:text-white">
                        {col.type === 'currency'
                          ? formatINR(grandTotals[col.key], numberMode)
                          : formatQuantity(grandTotals[col.key])}
                      </span>
                    ) : null}
                  </td>
                ))}
                {rowActions && <td className="no-print" />}
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      {/* Pagination Bar */}
      {!groupBy && sortedRows.length > 0 && (
        <div className="px-4 py-2.5 border-t border-[#EBDCE2] dark:border-[#2D293E] flex flex-wrap items-center justify-between gap-2 text-xs text-[#6E5F73] dark:text-[#8E7E94] no-print">
          <div className="flex items-center gap-2">
            <span>
              Showing <span className="font-mono font-semibold text-[#3B3042] dark:text-[#E7D7DF]">{(safePage - 1) * pageSize + 1}</span>–
              <span className="font-mono font-semibold text-[#3B3042] dark:text-[#E7D7DF]">
                {Math.min(safePage * pageSize, sortedRows.length)}
              </span>{' '}
              of <span className="font-mono font-semibold text-[#3B3042] dark:text-[#E7D7DF]">{sortedRows.length}</span>
            </span>
            <select
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setPage(1);
              }}
              className="px-2 py-1 rounded border border-[#E5D5DC] dark:border-stone-700 bg-white dark:bg-[#13111B] text-xs"
            >
              {[15, 25, 50, 100].map((n) => (
                <option key={n} value={n}>
                  {n} / page
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="px-2.5 py-1 rounded border border-[#E5D5DC] dark:border-stone-700 disabled:opacity-40 hover:bg-[#FDF6F7] dark:hover:bg-[#252134]"
            >
              Prev
            </button>
            <span className="px-2 font-mono">
              {safePage} / {totalPages}
            </span>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="px-2.5 py-1 rounded border border-[#E5D5DC] dark:border-stone-700 disabled:opacity-40 hover:bg-[#FDF6F7] dark:hover:bg-[#252134]"
            >
              Next
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
