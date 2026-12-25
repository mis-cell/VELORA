import React, { useEffect, useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { BarChart3, Bookmark, CalendarClock, Play, Search, Table2, Grid2x2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiGet, apiPost } from '../lib/api';
import { EnterpriseTable, type TableColumnDef } from '../components/EnterpriseTable';
import { ERPFormSection, ErpBadge } from '../components/ErpFormPrimitives';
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

interface CustomerPerfRow {
  id: string;
  code: string;
  name: string;
  segment: string;
  qty_mt: number;
  sales_inr: number;
  outstanding_inr: number;
  credit_limit_inr: number;
}

interface BrokerPerfRow {
  id: string;
  code: string;
  name: string;
  contracted_qty_mt: number;
  delivered_qty_mt: number;
  contract_value_inr: number;
}

export function MisReportsStudio({ onNavigate }: { onNavigate?: (route: string) => void } = {}) {
  const { selectedCompanyId, selectedMillId, numberMode, notify, theme } = useAuth();
  const [catalog, setCatalog] = useState<MisReportMeta[]>([]);
  const [savedReports, setSavedReports] = useState<SavedReport[]>([]);
  const [customerPerformance, setCustomerPerformance] = useState<CustomerPerfRow[]>([]);
  const [brokerPerformance, setBrokerPerformance] = useState<BrokerPerfRow[]>([]);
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

  useEffect(() => {
    apiGet<{ customerPerformance?: CustomerPerfRow[]; brokerPerformance?: BrokerPerfRow[] }>('/dashboard/executive', {
      companyId: selectedCompanyId !== 'ALL' ? selectedCompanyId : undefined,
      millId: selectedMillId !== 'ALL' ? selectedMillId : undefined,
    })
      .then((res) => {
        setCustomerPerformance(res.customerPerformance || []);
        setBrokerPerformance(res.brokerPerformance || []);
      })
      .catch(() => {});
  }, [selectedCompanyId, selectedMillId]);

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

  const axisColor = theme === 'dark' ? '#CBD5E1' : '#334155';
  const gridColor = theme === 'dark' ? '#334155' : '#CBD5E1';
  const tooltipBg = theme === 'dark' ? '#1E293B' : '#FFFFFF';
  const tooltipText = theme === 'dark' ? '#F8FAFC' : '#0F172A';

  return (
    <div className="space-y-4">
      <div className="register-heading flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[var(--velora-ink)] tracking-tight">
            Enterprise MIS Reports Studio (All 50 Reports · #171–#220)
          </h1>
          <p className="text-xs text-[var(--velora-ink-muted)] mt-0.5">
            Bally Jute Company Limited · Live database reports with dynamic grouping, pivot analysis, visual charts, and Excel/PDF/CSV export
          </p>
        </div>
        <button
          type="button"
          onClick={() => setSaveOpen(true)}
          className="velora-btn-outline"
        >
          <Bookmark className="w-3.5 h-3.5 text-[var(--velora-coral)]" />
          <span>Save / Schedule View</span>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left Catalog Sidebar */}
        <div className="lg:col-span-3 no-print">
          <ERPFormSection
            stepNumber={filteredCatalog.length}
            title="MIS Catalog"
            tone="ocean"
            bodyClassName="flex flex-col max-h-[730px]"
          >
            <div className="space-y-2 pb-2.5 border-b border-[var(--velora-border)]">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[var(--velora-ink-secondary)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  placeholder="Search 50 MIS reports..."
                  value={reportSearch}
                  onChange={(e) => setReportSearch(e.target.value)}
                  className="velora-input pl-9"
                />
              </div>
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="velora-input"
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
                  className={`w-full text-left px-2.5 py-2 rounded-md text-xs transition-colors ${
                    selectedCode === r.code
                      ? 'bg-[#E6324B] text-white'
                      : 'hover:bg-[var(--velora-rose-tint)] text-[var(--velora-ink)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold truncate">{r.name}</span>
                    <span
                      className={`font-mono text-[10px] shrink-0 ${
                        selectedCode === r.code ? 'text-white/90' : 'text-[var(--velora-ink-muted)]'
                      }`}
                    >
                      {r.code}
                    </span>
                  </div>
                  <div
                    className={`text-[10px] mt-0.5 truncate ${
                      selectedCode === r.code ? 'text-white/80' : 'text-[var(--velora-ink-muted)]'
                    }`}
                  >
                    {r.category}
                  </div>
                </button>
              ))}
            </div>

            {savedReports.length > 0 && (
              <div className="mt-2.5 pt-2.5 border-t border-[var(--velora-border)]">
                <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--velora-ink-muted)] mb-1.5">
                  Saved Configurations
                </div>
                <div className="space-y-1 max-h-28 overflow-y-auto">
                  {savedReports.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setSelectedCode(s.report_code)}
                      className="w-full text-left px-2 py-1 rounded text-[11px] hover:bg-[var(--velora-cyan-tint)] flex items-center justify-between gap-1 text-[var(--velora-ink)]"
                    >
                      <span className="truncate font-medium">{s.name}</span>
                      <span className="font-mono text-[10px] text-[var(--velora-ink-muted)]">{s.report_code}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </ERPFormSection>
        </div>

        {/* Right Report Workspace */}
        <div className="lg:col-span-9 space-y-4">
          {/* Active Report Header + Filters + Mode Switch */}
          <ERPFormSection
            stepNumber={1}
            title={result?.meta.name || 'Loading Report...'}
            subtitle={result?.meta.description}
            tone="coral"
            badge={<ErpBadge tone="ocean">{result?.meta.code || selectedCode} · {result?.meta.category || 'MIS'}</ErpBadge>}
            rightSlot={
              <div className="flex items-center gap-1 p-0.5 rounded-md bg-[var(--velora-surface-tint)] border border-[var(--velora-border)] no-print">
                <button
                  type="button"
                  onClick={() => setViewMode('table')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-semibold transition-colors ${
                    viewMode === 'table'
                      ? 'bg-[var(--velora-surface)] text-[var(--velora-coral)] shadow-2xs'
                      : 'text-[var(--velora-ink-muted)] hover:text-[var(--velora-ink)]'
                  }`}
                >
                  <Table2 className="w-3.5 h-3.5" />
                  <span>Table</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('pivot')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-semibold transition-colors ${
                    viewMode === 'pivot'
                      ? 'bg-[var(--velora-surface)] text-[var(--velora-coral)] shadow-2xs'
                      : 'text-[var(--velora-ink-muted)] hover:text-[var(--velora-ink)]'
                  }`}
                >
                  <Grid2x2 className="w-3.5 h-3.5" />
                  <span>Pivot</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('chart')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-semibold transition-colors ${
                    viewMode === 'chart'
                      ? 'bg-[var(--velora-surface)] text-[var(--velora-coral)] shadow-2xs'
                      : 'text-[var(--velora-ink-muted)] hover:text-[var(--velora-ink)]'
                  }`}
                >
                  <BarChart3 className="w-3.5 h-3.5" />
                  <span>Chart</span>
                </button>
              </div>
            }
          >
            <div className="flex flex-wrap items-end gap-3 no-print">
              <div className="w-40">
                <label className="velora-label">From Date</label>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="velora-mono-input"
                />
              </div>
              <div className="w-40">
                <label className="velora-label">To Date</label>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="velora-mono-input"
                />
              </div>
              <button
                type="button"
                onClick={() => void runReport(selectedCode)}
                className="velora-btn-primary h-[32px]"
              >
                <Play className="w-3.5 h-3.5" />
                <span>Run Report</span>
              </button>
              {result && (
                <span className="ml-auto text-[11px] font-mono tabular-nums text-[var(--velora-ink-muted)]">
                  {result.rows.length} row(s) · {formatDateIN(result.refreshedAt, true)}
                </span>
              )}
            </div>
          </ERPFormSection>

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
            <ERPFormSection
              stepNumber={2}
              title="Interactive Pivot Table Analysis"
              subtitle="Dynamic row dimension grouping & sum aggregation"
              tone="lavender"
            >
              <div className="flex flex-wrap items-end gap-3 mb-3">
                <div className="min-w-[200px]">
                  <label className="velora-label">Row Dimension</label>
                  <select
                    value={pivotRowKey}
                    onChange={(e) => setPivotRowKey(e.target.value)}
                    className="velora-input"
                  >
                    {result.columns.map((c) => (
                      <option key={c.key} value={c.key}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="min-w-[200px]">
                  <label className="velora-label">Value Metric (SUM)</label>
                  <select
                    value={pivotValKey}
                    onChange={(e) => setPivotValKey(e.target.value)}
                    className="velora-input"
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
                <p className="text-xs text-[var(--velora-ink-muted)] py-8 text-center">
                  Select a numeric value column to compute pivot aggregation.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="workspace-data w-full text-xs">
                    <thead>
                      <tr className="border-b border-[var(--velora-border)] text-[11px] uppercase text-[var(--velora-ink-muted)]">
                        <th className="py-2 text-left">Dimension Group</th>
                        <th className="py-2 text-right">Records</th>
                        <th className="py-2 text-right">Sum ({pivotValCol?.label})</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--velora-border)]/60">
                      {pivotRows.map((p) => (
                        <tr key={p.group}>
                          <td className="py-2 font-medium text-[var(--velora-ink)]">{p.group}</td>
                          <td className="py-2 text-right font-mono tabular-nums text-[var(--velora-ink-secondary)]">{p.count}</td>
                          <td className="py-2 text-right font-mono tabular-nums font-semibold text-[var(--velora-ink)]">
                            {pivotValCol?.type === 'currency' ? formatINR(p.total, numberMode) : formatQuantity(p.total)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </ERPFormSection>
          )}

          {/* Mode: Visual Chart */}
          {viewMode === 'chart' && result && (
            <ERPFormSection
              stepNumber={2}
              title="MIS Visual Chart Breakdown"
              subtitle="Top 15 grouped dimensions"
              tone="ocean"
            >
              <div className="flex flex-wrap items-end gap-3 mb-4">
                <div className="min-w-[200px]">
                  <label className="velora-label">X-Axis Dimension</label>
                  <select
                    value={pivotRowKey}
                    onChange={(e) => setPivotRowKey(e.target.value)}
                    className="velora-input"
                  >
                    {result.columns.map((c) => (
                      <option key={c.key} value={c.key}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="min-w-[200px]">
                  <label className="velora-label">Y-Axis Metric</label>
                  <select
                    value={pivotValKey}
                    onChange={(e) => setPivotValKey(e.target.value)}
                    className="velora-input"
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
                      contentStyle={{ backgroundColor: tooltipBg, borderColor: gridColor, color: tooltipText, fontSize: 12, fontWeight: 600 }}
                      formatter={(v: unknown) =>
                        pivotValCol?.type === 'currency' ? formatINR(Number(v), numberMode) : formatQuantity(Number(v))
                      }
                    />
                    <Bar dataKey="total" fill="#1D4ED8" radius={[4, 4, 0, 0]} name={pivotValCol?.label || 'Total'} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </ERPFormSection>
          )}
        </div>
      </div>

      {/* Customer & Broker Performance Rankings */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        <ERPFormSection
          stepNumber={1}
          title="Top Customer Accounts"
          tone="coral"
          rightSlot={
            onNavigate ? (
              <button
                type="button"
                onClick={() => onNavigate('/master/customers')}
                className="text-xs font-semibold text-[var(--velora-coral)] hover:underline"
              >
                All Customers
              </button>
            ) : undefined
          }
        >
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-[var(--velora-border-strong)] text-[11px] uppercase text-[var(--velora-ink-secondary)]">
                  <th className="py-1.5 text-left font-bold">Customer</th>
                  <th className="py-1.5 text-left font-bold">Channel</th>
                  <th className="py-1.5 text-right font-bold">Billed</th>
                  <th className="py-1.5 text-right font-bold">Outstanding</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--velora-border)]/60">
                {customerPerformance.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-4 text-center text-[var(--velora-ink-muted)]">
                      No customer account records found.
                    </td>
                  </tr>
                ) : (
                  customerPerformance.map((c) => (
                    <tr key={c.id}>
                      <td className="py-1.5 pr-2 font-medium text-[var(--velora-ink)]">{c.name}</td>
                      <td className="py-1.5 pr-2 text-[var(--velora-ink-muted)]">{c.segment}</td>
                      <td className="py-1.5 text-right font-mono tabular-nums font-semibold text-[var(--velora-ink)]">
                        {formatINR(c.sales_inr, numberMode)}
                      </td>
                      <td
                        className={`py-1.5 text-right font-mono tabular-nums ${
                          c.outstanding_inr > 0 ? 'text-[var(--velora-ocean)] font-semibold' : 'text-[var(--velora-ink-muted)]'
                        }`}
                      >
                        {formatINR(c.outstanding_inr, numberMode)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </ERPFormSection>

        <ERPFormSection
          stepNumber={2}
          title="Broker Contract Performance"
          tone="ocean"
          rightSlot={
            onNavigate ? (
              <button
                type="button"
                onClick={() => onNavigate('/brokerage/settlements')}
                className="text-xs font-semibold text-[var(--velora-ocean)] hover:underline"
              >
                Brokerage Ledger
              </button>
            ) : undefined
          }
        >
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-[var(--velora-border-strong)] text-[11px] uppercase text-[var(--velora-ink-secondary)]">
                  <th className="py-1.5 text-left font-bold">Broker Firm</th>
                  <th className="py-1.5 text-right font-bold">Booked MT</th>
                  <th className="py-1.5 text-right font-bold">Delivered MT</th>
                  <th className="py-1.5 text-right font-bold">Contract Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--velora-border)]/60">
                {brokerPerformance.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-4 text-center text-[var(--velora-ink-muted)]">
                      No broker contract records found.
                    </td>
                  </tr>
                ) : (
                  brokerPerformance.map((b) => (
                    <tr key={b.id}>
                      <td className="py-1.5 pr-2 font-medium text-[var(--velora-ink)]">{b.name}</td>
                      <td className="py-1.5 text-right font-mono tabular-nums">{formatQuantity(b.contracted_qty_mt)}</td>
                      <td className="py-1.5 text-right font-mono tabular-nums text-[var(--velora-coral)]">{formatQuantity(b.delivered_qty_mt)}</td>
                      <td className="py-1.5 text-right font-mono tabular-nums font-semibold text-[var(--velora-ink)]">
                        {formatINR(b.contract_value_inr, numberMode)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </ERPFormSection>
      </div>

      {/* Save / Schedule Report Modal */}
      {saveOpen && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 velora-modal-backdrop flex items-center justify-center p-4 no-print">
          <div className="w-full max-w-md bg-[var(--velora-surface)] border border-[var(--velora-border)] rounded-xl overflow-hidden shadow-xl">
            <div className="h-1.5 feather-accent-bar" />
            <div className="p-5">
              <h3 className="text-base font-bold text-[var(--velora-ink)] flex items-center gap-2">
                <CalendarClock className="w-4 h-4 text-[var(--velora-coral)]" />
                <span>Save Report &amp; Distribution Schedule</span>
              </h3>
              <p className="mt-1 text-xs text-[var(--velora-ink-muted)]">
                Saves current report ({selectedCode}) filters. Automated email dispatch requires SMTP configuration in environment variables.
              </p>
              <form onSubmit={handleSaveConfig} className="mt-4 space-y-3 text-xs">
                <div>
                  <label className="velora-label">Saved View Name *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Weekly Bally Jute Mill Receivable Ageing"
                    value={saveName}
                    onChange={(e) => setSaveName(e.target.value)}
                    className="velora-input"
                  />
                </div>
                <div>
                  <label className="velora-label">Cron Schedule (Optional)</label>
                  <input
                    type="text"
                    placeholder="e.g. 0 9 * * 1 (Mondays 9 AM IST)"
                    value={scheduleCron}
                    onChange={(e) => setScheduleCron(e.target.value)}
                    className="velora-mono-input"
                  />
                </div>
                <div>
                  <label className="velora-label">Recipient Emails (Optional)</label>
                  <input
                    type="text"
                    placeholder="cfo@ballyjute.co.in, sales@ballyjute.co.in"
                    value={recipients}
                    onChange={(e) => setRecipients(e.target.value)}
                    className="velora-input"
                  />
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setSaveOpen(false)}
                    className="velora-btn-outline"
                  >
                    Cancel
                  </button>
                  <button type="submit" className="velora-btn-primary">
                    Save Configuration
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
