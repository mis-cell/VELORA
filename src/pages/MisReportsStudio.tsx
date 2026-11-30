import React, { useEffect, useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { BarChart3, Bookmark, CalendarClock, Play, Search, Table2, Grid2x2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiGet, apiPost } from '../lib/api';
import { EnterpriseTable, type TableColumnDef } from '../components/EnterpriseTable';
import { formatDateIN, formatINR, formatQuantity, roundDecimal } from '../shared/formatters';

interface MisReportMeta {
  id: number;
  code: string;
  name: string;
  category: string;
  description: string;
}

interface MisColumn {
  key: string;
  label: string;
  type: 'text' | 'currency' | 'number' | 'percent' | 'date' | 'status';
  summable?: boolean;
}

interface MisResult {
  meta: MisReportMeta;
  refreshedAt: string;
  columns: MisColumn[];
  rows: Array<Record<string, unknown>>;
  totals: Record<string, number>;
}

interface SavedReport {
  id: string;
  report_code: string;
  name: string;
  schedule_cron?: string | null;
  recipients?: string | null;
  created_at: string;
}

export function MisReportsStudio() {
  const { selectedCompanyId, selectedMillId, numberMode, notify, theme } = useAuth();
  const [catalog, setCatalog] = useState<MisReportMeta[]>([]);
  const [savedReports, setSavedReports] = useState<SavedReport[]>([]);
  const [selectedCode, setSelectedCode] = useState<string>('R171');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [reportSearch, setReportSearch] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [result, setResult] = useState<MisResult | null>(null);
  const [loading, setLoading] = useState(false);

  // View modes: table | pivot | chart
  const [viewMode, setViewMode] = useState<'table' | 'pivot' | 'chart'>('table');
  const [pivotRowKey, setPivotRowKey] = useState<string>('');
  const [pivotValKey, setPivotValKey] = useState<string>('');

  // Save report config modal
  const [saveOpen, setSaveOpen] = useState(false);
  const [saveName, setSaveName] = useState('');
  const [scheduleCron, setScheduleCron] = useState('');
  const [recipients, setRecipients] = useState('');

  useEffect(() => {
    apiGet<{ reports: MisReportMeta[]; saved: SavedReport[] }>('/reports/catalog')
      .then((res) => {
        setCatalog(res.reports || []);
        setSavedReports(res.saved || []);
      })
      .catch(() => {});
  }, []);

  const runReport = async (code = selectedCode) => {
    setLoading(true);
    try {
      const res = await apiGet<MisResult>(`/reports/run/${code}`, {
        companyId: selectedCompanyId !== 'ALL' ? selectedCompanyId : undefined,
        millId: selectedMillId !== 'ALL' ? selectedMillId : undefined,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
      });
      setResult(res);
      const firstText = res.columns.find((c) => c.type === 'text' || c.type === 'status')?.key || res.columns[0]?.key || '';
      const firstNum = res.columns.find((c) => c.type === 'currency' || c.type === 'number')?.key || '';
      setPivotRowKey(firstText);
      setPivotValKey(firstNum);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to execute MIS report.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void runReport(selectedCode);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedCode, selectedCompanyId, selectedMillId]);

  const categories = useMemo(() => ['ALL', ...Array.from(new Set(catalog.map((c) => c.category)))], [catalog]);

  const filteredCatalog = useMemo(() => {
    const q = reportSearch.trim().toLowerCase();
    return catalog.filter((r) => {
      if (categoryFilter !== 'ALL' && r.category !== categoryFilter) return false;
      if (!q) return true;
      return r.name.toLowerCase().includes(q) || r.code.toLowerCase().includes(q) || r.description.toLowerCase().includes(q);
    });
  }, [catalog, categoryFilter, reportSearch]);

  const tableColumns: TableColumnDef[] = useMemo(() => {
    if (!result) return [];
    return result.columns.map((c) => ({
      key: c.key,
      label: c.label,
      type: c.type === 'percent' ? 'number' : c.type,
      summable: c.summable,
      render:
        c.type === 'percent'
          ? (row) => {
              const v = row[c.key];
              return <span className="font-mono tabular-nums">{v === null || v === undefined ? 'N/A' : `${Number(v).toFixed(2)}%`}</span>;
            }
          : undefined,
    }));
  }, [result]);

  const pivotRows = useMemo(() => {
    if (!result || !pivotRowKey || !pivotValKey) return [];
    const map = new Map<string, { group: string; count: number; total: number }>();
    for (const r of result.rows) {
      const k = String(r[pivotRowKey] ?? 'Unassigned');
      const prev = map.get(k) || { group: k, count: 0, total: 0 };
      prev.count += 1;
      prev.total = roundDecimal(prev.total + (Number(r[pivotValKey]) || 0), 2);
      map.set(k, prev);
    }
    return Array.from(map.values()).sort((a, b) => b.total - a.total);
  }, [result, pivotRowKey, pivotValKey]);

  const pivotValCol = result?.columns.find((c) => c.key === pivotValKey);

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!saveName.trim()) return;
    try {
      await apiPost('/reports/saved', {
        report_code: selectedCode,
        name: saveName.trim(),
        filters: { startDate, endDate, selectedCompanyId, selectedMillId },
        schedule_cron: scheduleCron.trim() || null,
        recipients: recipients.trim() || null,
      });
      notify('success', 'Report configuration saved.');
      setSaveOpen(false);
      setSaveName('');
      setScheduleCron('');
      setRecipients('');
      const refreshed = await apiGet<{ reports: MisReportMeta[]; saved: SavedReport[] }>('/reports/catalog');
      setSavedReports(refreshed.saved || []);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to save report configuration.');
    }
  };

  const axisColor = theme === 'dark' ? '#A8A29E' : '#57534E';
  const gridColor = theme === 'dark' ? '#2D293E' : '#EBDCE2';
  const tooltipBg = theme === 'dark' ? '#1F1926' : '#FFFFFF';

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#1F1926] dark:text-[#F6F3F8] tracking-tight">
            Enterprise MIS Reports Studio (All 50 Reports · #171–#220)
          </h1>
          <p className="text-xs text-[#6E5F73] dark:text-[#8E7E94] mt-0.5">
            Bally Jute Company Limited · Live database reports with dynamic grouping, pivot analysis, visual charts, and Excel/PDF/CSV export
          </p>
        </div>
        <button
          type="button"
          onClick={() => setSaveOpen(true)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E5D5DC] dark:border-[#2D293E] bg-white dark:bg-[#1A1824] text-xs font-medium text-[#3B3042] dark:text-[#E7D7DF] hover:bg-[#FDF6F7] dark:hover:bg-[#252134] whitespace-nowrap"
        >
          <Bookmark className="w-3.5 h-3.5 text-[#E6324B] dark:text-[#38BDF8]" />
          <span>Save / Schedule View</span>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left Catalog Sidebar */}
        <div className="lg:col-span-3 bg-white dark:bg-[#1A1824] border border-[#EBDCE2] dark:border-[#2D293E] rounded-xl p-3.5 flex flex-col max-h-[760px] no-print">
          <div className="space-y-2 pb-3 border-b border-[#EBDCE2] dark:border-[#2D293E]">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#8E7E94] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search 50 MIS reports..."
                value={reportSearch}
                onChange={(e) => setReportSearch(e.target.value)}
                className="w-full pl-8 pr-2.5 py-1.5 rounded-lg border border-[#E5D5DC] dark:border-[#2D293E] bg-white dark:bg-[#1F1926] text-xs"
              />
            </div>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-lg border border-[#E5D5DC] dark:border-[#2D293E] bg-white dark:bg-[#1F1926] text-xs"
            >
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c === 'ALL' ? `All Categories (${catalog.length})` : c}
                </option>
              ))}
            </select>
          </div>

          <div className="flex-1 overflow-y-auto mt-2 space-y-1 pr-1">
            {filteredCatalog.map((r) => (
              <button
                key={r.code}
                type="button"
                onClick={() => setSelectedCode(r.code)}
                className={`w-full text-left px-2.5 py-2 rounded-lg text-xs transition-colors ${
                  selectedCode === r.code
                    ? 'bg-[#E6324B] text-white'
                    : 'hover:bg-[#FAF0F3] dark:hover:bg-[#252134] text-[#3B3042] dark:text-[#E7D7DF]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold truncate">{r.name}</span>
                  <span className={`font-mono text-[10px] shrink-0 ${selectedCode === r.code ? 'text-emerald-200' : 'text-[#8E7E94]'}`}>
                    {r.code}
                  </span>
                </div>
                <div className={`text-[10px] mt-0.5 truncate ${selectedCode === r.code ? 'text-emerald-200' : 'text-[#8E7E94]'}`}>
                  {r.category}
                </div>
              </button>
            ))}
          </div>

          {savedReports.length > 0 && (
            <div className="mt-3 pt-3 border-t border-[#EBDCE2] dark:border-[#2D293E]">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[#8E7E94] mb-1.5">Saved Configurations</div>
              <div className="space-y-1 max-h-28 overflow-y-auto">
                {savedReports.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setSelectedCode(s.report_code)}
                    className="w-full text-left px-2 py-1 rounded text-[11px] hover:bg-[#FAF0F3] dark:hover:bg-[#252134] flex items-center justify-between gap-1"
                  >
                    <span className="truncate font-medium">{s.name}</span>
                    <span className="font-mono text-[10px] text-[#8E7E94]">{s.report_code}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right Report Workspace */}
        <div className="lg:col-span-9 space-y-4">
          {/* Active Report Header + Filters + Mode Switch */}
          <div className="p-4 rounded-xl bg-white dark:bg-[#1A1824] border border-[#EBDCE2] dark:border-[#2D293E] space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="text-[11px] font-mono text-[#E6324B] dark:text-[#38BDF8] font-semibold">
                  {result?.meta.code || selectedCode} · {result?.meta.category}
                </div>
                <h2 className="text-base font-bold text-[#1F1926] dark:text-[#F6F3F8] mt-0.5">{result?.meta.name || 'Loading Report...'}</h2>
                <p className="text-xs text-[#6E5F73] dark:text-[#8E7E94]">{result?.meta.description}</p>
              </div>
              <div className="flex items-center gap-1 p-1 rounded-lg bg-[#FDF6F7] dark:bg-[#1F1926] no-print">
                <button
                  type="button"
                  onClick={() => setViewMode('table')}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold ${
                    viewMode === 'table' ? 'bg-white dark:bg-[#252134] text-[#1F1926] dark:text-[#F6F3F8] shadow-xs' : 'text-[#6E5F73]'
                  }`}
                >
                  <Table2 className="w-3.5 h-3.5" />
                  <span>Table</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('pivot')}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold ${
                    viewMode === 'pivot' ? 'bg-white dark:bg-[#252134] text-[#1F1926] dark:text-[#F6F3F8] shadow-xs' : 'text-[#6E5F73]'
                  }`}
                >
                  <Grid2x2 className="w-3.5 h-3.5" />
                  <span>Pivot</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('chart')}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold ${
                    viewMode === 'chart' ? 'bg-white dark:bg-[#252134] text-[#1F1926] dark:text-[#F6F3F8] shadow-xs' : 'text-[#6E5F73]'
                  }`}
                >
                  <BarChart3 className="w-3.5 h-3.5" />
                  <span>Chart</span>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-end gap-3 pt-2 border-t border-stone-100 dark:border-[#2D293E] no-print">
              <div>
                <label className="block text-[10px] font-semibold uppercase text-[#6E5F73] mb-1">From Date</label>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg border border-[#E5D5DC] dark:border-[#2D293E] bg-white dark:bg-[#1F1926] text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-[10px] font-semibold uppercase text-[#6E5F73] mb-1">To Date</label>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg border border-[#E5D5DC] dark:border-[#2D293E] bg-white dark:bg-[#1F1926] text-xs font-mono"
                />
              </div>
              <button
                type="button"
                onClick={() => void runReport(selectedCode)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#E6324B] hover:bg-[#C81E45] text-white text-xs font-semibold"
              >
                <Play className="w-3.5 h-3.5" />
                <span>Run Report</span>
              </button>
              {result && (
                <span className="ml-auto text-[11px] font-mono text-[#8E7E94]">
                  {result.rows.length} row(s) · {formatDateIN(result.refreshedAt, true)}
                </span>
              )}
            </div>
          </div>

          {/* Mode: Tabular */}
          {viewMode === 'table' && result && (
            <EnterpriseTable
              title={`${result.meta.code} - ${result.meta.name}`}
              subtitle={result.meta.description}
              moduleCode="BI_MIS_REPORTS"
              columns={tableColumns}
              rows={result.rows}
              loading={loading}
            />
          )}

          {/* Mode: Interactive Pivot Table Analysis */}
          {viewMode === 'pivot' && result && (
            <div className="p-5 rounded-xl bg-white dark:bg-[#1A1824] border border-[#EBDCE2] dark:border-[#2D293E] space-y-4">
              <div className="flex flex-wrap items-center gap-4 text-xs">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-[#5A4C60] dark:text-[#C5B9CE]">Row Dimension:</span>
                  <select
                    value={pivotRowKey}
                    onChange={(e) => setPivotRowKey(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg border border-[#E5D5DC] dark:border-[#2D293E] bg-white dark:bg-[#1F1926]"
                  >
                    {result.columns.map((c) => (
                      <option key={c.key} value={c.key}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-[#5A4C60] dark:text-[#C5B9CE]">Value Metric (SUM):</span>
                  <select
                    value={pivotValKey}
                    onChange={(e) => setPivotValKey(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg border border-[#E5D5DC] dark:border-[#2D293E] bg-white dark:bg-[#1F1926]"
                  >
                    {result.columns
                      .filter((c) => c.type === 'currency' || c.type === 'number' || c.type === 'percent')
                      .map((c) => (
                        <option key={c.key} value={c.key}>
                          {c.label}
                        </option>
                      ))}
                  </select>
                </div>
              </div>

              {pivotRows.length === 0 ? (
                <p className="text-xs text-[#6E5F73] py-8 text-center">Select a numeric value column to compute pivot aggregation.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-[#EBDCE2] dark:border-[#2D293E] text-[11px] uppercase text-[#6E5F73]">
                        <th className="py-2 text-left">Dimension Group</th>
                        <th className="py-2 text-right">Records</th>
                        <th className="py-2 text-right">Sum ({pivotValCol?.label})</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F3E7EC] dark:divide-[#2D293E]">
                      {pivotRows.map((p) => (
                        <tr key={p.group}>
                          <td className="py-2.5 font-medium text-[#1F1926] dark:text-[#F6F3F8]">{p.group}</td>
                          <td className="py-2.5 text-right font-mono">{p.count}</td>
                          <td className="py-2.5 text-right font-mono font-semibold">
                            {pivotValCol?.type === 'currency' ? formatINR(p.total, numberMode) : formatQuantity(p.total)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* Mode: Visual Chart */}
          {viewMode === 'chart' && result && (
            <div className="p-5 rounded-xl bg-white dark:bg-[#1A1824] border border-[#EBDCE2] dark:border-[#2D293E] space-y-4">
              <div className="flex flex-wrap items-center gap-4 text-xs">
                <div className="flex items-center gap-2">
                  <span className="font-semibold">X-Axis:</span>
                  <select
                    value={pivotRowKey}
                    onChange={(e) => setPivotRowKey(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg border border-[#E5D5DC] dark:border-[#2D293E] bg-white dark:bg-[#1F1926]"
                  >
                    {result.columns.map((c) => (
                      <option key={c.key} value={c.key}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-semibold">Y-Axis Metric:</span>
                  <select
                    value={pivotValKey}
                    onChange={(e) => setPivotValKey(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg border border-[#E5D5DC] dark:border-[#2D293E] bg-white dark:bg-[#1F1926]"
                  >
                    {result.columns
                      .filter((c) => c.type === 'currency' || c.type === 'number' || c.type === 'percent')
                      .map((c) => (
                        <option key={c.key} value={c.key}>
                          {c.label}
                        </option>
                      ))}
                  </select>
                </div>
              </div>
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={pivotRows.slice(0, 15)}>
                    <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
                    <XAxis dataKey="group" tick={{ fill: axisColor, fontSize: 10 }} />
                    <YAxis tick={{ fill: axisColor, fontSize: 11 }} />
                    <Tooltip
                      contentStyle={{ backgroundColor: tooltipBg, borderColor: gridColor, fontSize: 12 }}
                      formatter={(v: unknown) =>
                        pivotValCol?.type === 'currency' ? formatINR(Number(v), numberMode) : formatQuantity(Number(v))
                      }
                    />
                    <Bar dataKey="total" fill="#C81E45" radius={[4, 4, 0, 0]} name={pivotValCol?.label || 'Total'} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Save / Schedule Report Modal */}
      {saveOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4 no-print">
          <div className="w-full max-w-md bg-white dark:bg-[#1A1824] border border-[#EBDCE2] dark:border-[#2D293E] rounded-xl p-6 shadow-xl">
            <h3 className="text-base font-bold text-[#1F1926] dark:text-[#F6F3F8] flex items-center gap-2">
              <CalendarClock className="w-4 h-4 text-[#E6324B] dark:text-[#38BDF8]" />
              <span>Save Report &amp; Distribution Schedule</span>
            </h3>
            <p className="mt-1 text-xs text-[#6E5F73]">
              Saves current report ({selectedCode}) filters. Automated email dispatch requires SMTP configuration in environment variables.
            </p>
            <form onSubmit={handleSaveConfig} className="mt-4 space-y-3 text-xs">
              <div>
                <label className="block font-semibold mb-1">Saved View Name *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Weekly Bally Jute Mill Receivable Ageing"
                  value={saveName}
                  onChange={(e) => setSaveName(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-[#E5D5DC] dark:border-[#2D293E] bg-white dark:bg-[#1F1926]"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Cron Schedule (Optional)</label>
                <input
                  type="text"
                  placeholder="e.g. 0 9 * * 1 (Mondays 9 AM IST)"
                  value={scheduleCron}
                  onChange={(e) => setScheduleCron(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-[#E5D5DC] dark:border-[#2D293E] bg-white dark:bg-[#1F1926] font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Recipient Emails (Optional)</label>
                <input
                  type="text"
                  placeholder="cfo@ballyjute.co.in, sales@ballyjute.co.in"
                  value={recipients}
                  onChange={(e) => setRecipients(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-[#E5D5DC] dark:border-[#2D293E] bg-white dark:bg-[#1F1926]"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSaveOpen(false)}
                  className="px-3.5 py-2 rounded-lg border border-[#E5D5DC] dark:border-[#2D293E] font-medium"
                >
                  Cancel
                </button>
                <button type="submit" className="px-4 py-2 rounded-lg bg-[#E6324B] hover:bg-[#C81E45] text-white font-semibold">
                  Save Configuration
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
