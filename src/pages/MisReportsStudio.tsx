import React, { useEffect, useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import {
  AlertCircle,
  BarChart3,
  Bookmark,
  CalendarClock,
  Clock,
  Grid2x2,
  Play,
  RefreshCw,
  Search,
  Star,
  Table2,
} from 'lucide-react';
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

const FAV_KEY = 'velora_report_favorites_v1';
const RECENT_KEY = 'velora_report_recent_v1';

function readStringList(key: string): string[] {
  try {
    const raw = localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function getDatePreset(preset: 'all' | 'today' | 'month' | 'quarter' | 'fy'): { start: string; end: string } {
  const now = new Date();
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  if (preset === 'all') return { start: '', end: '' };
  if (preset === 'today') return { start: iso(now), end: iso(now) };
  if (preset === 'month') {
    const first = new Date(now.getFullYear(), now.getMonth(), 1);
    const last = new Date(now.getFullYear(), now.getMonth() + 1, 0);
    return { start: iso(first), end: iso(last) };
  }
  if (preset === 'quarter') {
    const qStartMonth = Math.floor(now.getMonth() / 3) * 3;
    const first = new Date(now.getFullYear(), qStartMonth, 1);
    const last = new Date(now.getFullYear(), qStartMonth + 3, 0);
    return { start: iso(first), end: iso(last) };
  }
  // Indian FY (Apr 1 - Mar 31)
  const fyStartYear = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
  return { start: `${fyStartYear}-04-01`, end: `${fyStartYear + 1}-03-31` };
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
  const [reportError, setReportError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const [favorites, setFavorites] = useState<string[]>(() => readStringList(FAV_KEY));
  const [recents, setRecents] = useState<string[]>(() => readStringList(RECENT_KEY));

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

  const toggleFavorite = (code: string) => {
    setFavorites((prev) => {
      const next = prev.includes(code) ? prev.filter((c) => c !== code) : [code, ...prev].slice(0, 20);
      try {
        localStorage.setItem(FAV_KEY, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const recordRecent = (code: string) => {
    setRecents((prev) => {
      const next = [code, ...prev.filter((c) => c !== code)].slice(0, 8);
      try {
        localStorage.setItem(RECENT_KEY, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const runReport = async (code = selectedCode, overrideStart?: string, overrideEnd?: string) => {
    setLoading(true);
    setReportError(null);
    const sDate = overrideStart !== undefined ? overrideStart : startDate;
    const eDate = overrideEnd !== undefined ? overrideEnd : endDate;
    try {
      const res = await apiGet<MisResult>(`/reports/run/${code}`, {
        companyId: selectedCompanyId !== 'ALL' ? selectedCompanyId : undefined,
        millId: selectedMillId !== 'ALL' ? selectedMillId : undefined,
        startDate: sDate || undefined,
        endDate: eDate || undefined,
      });
      setResult(res);
      recordRecent(code);
      const firstText = res.columns.find((c) => c.type === 'text' || c.type === 'status')?.key || res.columns[0]?.key || '';
      const firstNum = res.columns.find((c) => c.type === 'currency' || c.type === 'number')?.key || '';
      setPivotRowKey(firstText);
      setPivotValKey(firstNum);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to execute report.';
      setReportError(msg);
      notify('error', msg);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void runReport(selectedCode);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedCode, selectedCompanyId, selectedMillId]);

  const categoryCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of catalog) map.set(r.category, (map.get(r.category) || 0) + 1);
    return map;
  }, [catalog]);

  const categories = useMemo(
    () => ['ALL', 'FAVORITES', ...Array.from(categoryCounts.keys())],
    [categoryCounts]
  );

  const filteredCatalog = useMemo(() => {
    const q = reportSearch.trim().toLowerCase();
    return catalog.filter((r) => {
      if (categoryFilter === 'FAVORITES' && !favorites.includes(r.code)) return false;
      if (categoryFilter !== 'ALL' && categoryFilter !== 'FAVORITES' && r.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        r.name.toLowerCase().includes(q) ||
        r.code.toLowerCase().includes(q) ||
        r.category.toLowerCase().includes(q) ||
        r.description.toLowerCase().includes(q)
      );
    });
  }, [catalog, categoryFilter, favorites, reportSearch]);

  const recentMetas = useMemo(
    () => recents.map((code) => catalog.find((c) => c.code === code)).filter((x): x is MisReportMeta => Boolean(x)),
    [recents, catalog]
  );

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

  const summaryMetrics = useMemo(() => {
    if (!result) return [];
    return result.columns
      .filter((c) => c.summable && result.totals[c.key] !== undefined)
      .slice(0, 6)
      .map((c) => ({
        key: c.key,
        label: c.label,
        value:
          c.type === 'currency'
            ? formatINR(result.totals[c.key], numberMode)
            : formatQuantity(result.totals[c.key]),
        type: c.type,
      }));
  }, [result, numberMode]);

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

  const applyPreset = (preset: 'all' | 'today' | 'month' | 'quarter' | 'fy') => {
    const { start, end } = getDatePreset(preset);
    setStartDate(start);
    setEndDate(end);
    void runReport(selectedCode, start, end);
  };

  const activeMeta = catalog.find((c) => c.code === selectedCode) || result?.meta;
  const isFav = favorites.includes(selectedCode);

  const axisColor = theme === 'dark' ? '#CBD5E1' : '#334155';
  const gridColor = theme === 'dark' ? '#334155' : '#CBD5E1';
  const tooltipBg = theme === 'dark' ? '#1E293B' : '#FFFFFF';
  const tooltipText = theme === 'dark' ? '#F8FAFC' : '#0F172A';

  return (
    <div className="space-y-3">
      {/* Compact Header */}
      <div className="register-heading flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-lg font-bold text-[var(--velora-ink)] tracking-tight">
              Report Studio
            </h1>
            <ErpBadge tone="ocean">{catalog.length} Reports · {categoryCounts.size} Domains</ErpBadge>
          </div>
          <p className="text-xs text-[var(--velora-ink-muted)] mt-0.5">
            Bally Jute Company Limited · Live database reports across sales, allocations, contracts, PCSO/PDLSC, stock, dispatch, GST, AR, CRM &amp; audit
          </p>
        </div>
        <div className="flex items-center gap-2 no-print">
          <button
            type="button"
            onClick={() => void runReport(selectedCode)}
            className="velora-btn-outline"
            disabled={loading}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={() => setSaveOpen(true)}
            className="velora-btn-outline"
          >
            <Bookmark className="w-3.5 h-3.5 text-[var(--velora-coral)]" />
            <span>Save / Schedule</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-start">
        {/* Left Catalog Sidebar */}
        <div className="lg:col-span-3 no-print">
          <ERPFormSection
            stepNumber={filteredCatalog.length}
            title="Report Catalog"
            tone="ocean"
            bodyClassName="flex flex-col max-h-[760px]"
          >
            <div className="space-y-2 pb-2.5 border-b border-[var(--velora-border)]">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[var(--velora-ink-secondary)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  placeholder={`Search ${catalog.length} reports...`}
                  value={reportSearch}
                  onChange={(e) => setReportSearch(e.target.value)}
                  className="velora-input pl-8 h-8 text-xs"
                />
              </div>
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="velora-input h-8 text-xs"
              >
                {categories.map((c) => (
                  <option key={c} value={c}>
                    {c === 'ALL'
                      ? `All Domains (${catalog.length})`
                      : c === 'FAVORITES'
                      ? `★ Favorites (${favorites.length})`
                      : `${c} (${categoryCounts.get(c) || 0})`}
                  </option>
                ))}
              </select>
            </div>

            {recentMetas.length > 0 && categoryFilter === 'ALL' && !reportSearch.trim() && (
              <div className="py-2 border-b border-[var(--velora-border)]">
                <div className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-[var(--velora-ink-muted)] mb-1">
                  <Clock className="w-3 h-3" />
                  <span>Recent</span>
                </div>
                <div className="flex flex-wrap gap-1">
                  {recentMetas.slice(0, 6).map((rm) => (
                    <button
                      key={rm.code}
                      type="button"
                      onClick={() => setSelectedCode(rm.code)}
                      title={rm.name}
                      className={`px-1.5 py-0.5 rounded text-[10px] font-mono border transition-colors ${
                        selectedCode === rm.code
                          ? 'bg-[#E6324B] text-white border-[#E6324B]'
                          : 'bg-[var(--velora-surface-tint)] text-[var(--velora-ink-secondary)] border-[var(--velora-border)] hover:border-[var(--velora-coral)]'
                      }`}
                    >
                      {rm.code}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="flex-1 overflow-y-auto mt-2 space-y-1 pr-1">
              {filteredCatalog.length === 0 ? (
                <p className="text-[11px] text-[var(--velora-ink-muted)] py-6 text-center">
                  No reports match your filter.
                </p>
              ) : (
                filteredCatalog.map((r) => {
                  const active = selectedCode === r.code;
                  const starred = favorites.includes(r.code);
                  return (
                    <div
                      key={r.code}
                      className={`flex items-start gap-1 px-2 py-1.5 rounded-md text-xs transition-colors ${
                        active
                          ? 'bg-[#E6324B] text-white'
                          : 'hover:bg-[var(--velora-rose-tint)] text-[var(--velora-ink)]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedCode(r.code)}
                        className="flex-1 min-w-0 text-left"
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="font-semibold truncate leading-tight">{r.name}</span>
                          <span
                            className={`font-mono text-[10px] shrink-0 ${
                              active ? 'text-white/90' : 'text-[var(--velora-ink-muted)]'
                            }`}
                          >
                            {r.code}
                          </span>
                        </div>
                        <div
                          className={`text-[10px] mt-0.5 truncate ${
                            active ? 'text-white/80' : 'text-[var(--velora-ink-muted)]'
                          }`}
                        >
                          {r.category}
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleFavorite(r.code);
                        }}
                        title={starred ? 'Remove from favorites' : 'Add to favorites'}
                        className={`p-0.5 shrink-0 ${
                          starred
                            ? active
                              ? 'text-yellow-200'
                              : 'text-amber-500'
                            : active
                            ? 'text-white/60 hover:text-white'
                            : 'text-[var(--velora-ink-muted)]/60 hover:text-amber-500'
                        }`}
                      >
                        <Star className={`w-3 h-3 ${starred ? 'fill-current' : ''}`} />
                      </button>
                    </div>
                  );
                })
              )}
            </div>

            {savedReports.length > 0 && (
              <div className="mt-2 pt-2 border-t border-[var(--velora-border)]">
                <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--velora-ink-muted)] mb-1">
                  Saved Configurations ({savedReports.length})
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
        <div className="lg:col-span-9 space-y-3 min-w-0">
          {/* Active Report Header + Filters + Mode Switch */}
          <ERPFormSection
            stepNumber={1}
            title={activeMeta?.name || 'Loading Report...'}
            subtitle={activeMeta?.description}
            tone="coral"
            badge={
              <div className="flex items-center gap-1.5">
                <ErpBadge tone="ocean">
                  {activeMeta?.code || selectedCode} · {activeMeta?.category || 'Report'}
                </ErpBadge>
                <button
                  type="button"
                  onClick={() => toggleFavorite(selectedCode)}
                  title={isFav ? 'Remove from favorites' : 'Pin report to favorites'}
                  className="p-1 rounded hover:bg-[var(--velora-surface-tint)] no-print"
                >
                  <Star className={`w-3.5 h-3.5 ${isFav ? 'fill-amber-500 text-amber-500' : 'text-[var(--velora-ink-muted)]'}`} />
                </button>
              </div>
            }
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
            <div className="flex flex-wrap items-end gap-2.5 no-print">
              <div className="w-36">
                <label className="velora-label">From Date</label>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="velora-mono-input h-8 text-xs"
                />
              </div>
              <div className="w-36">
                <label className="velora-label">To Date</label>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="velora-mono-input h-8 text-xs"
                />
              </div>
              <button
                type="button"
                onClick={() => void runReport(selectedCode)}
                className="velora-btn-primary h-8"
                disabled={loading}
              >
                <Play className="w-3.5 h-3.5" />
                <span>Run Report</span>
              </button>
              <div className="flex flex-wrap items-center gap-1 pb-0.5">
                {(
                  [
                    ['all', 'All'],
                    ['today', 'Today'],
                    ['month', 'This Month'],
                    ['quarter', 'Quarter'],
                    ['fy', 'FY 26-27'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => applyPreset(key)}
                    className="px-2 py-1 rounded text-[11px] font-medium border border-[var(--velora-border)] bg-[var(--velora-surface)] text-[var(--velora-ink-secondary)] hover:border-[var(--velora-coral)] hover:text-[var(--velora-coral)] transition-colors"
                  >
                    {label}
                  </button>
                ))}
              </div>
              {result && (
                <span className="ml-auto text-[11px] font-mono tabular-nums text-[var(--velora-ink-muted)]">
                  {result.rows.length} row(s) · {formatDateIN(result.refreshedAt, true)}
                </span>
              )}
            </div>
          </ERPFormSection>

          {/* Error Banner (non-blocking) */}
          {reportError && (
            <div className="flex items-start gap-2 rounded-lg border border-red-300 bg-red-50 dark:bg-red-950/30 dark:border-red-800 px-3 py-2 text-xs text-red-700 dark:text-red-300">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="min-w-0">
                <div className="font-semibold">Report execution failed for {selectedCode}</div>
                <div className="mt-0.5 opacity-90">{reportError}</div>
              </div>
            </div>
          )}

          {/* Live Headline Totals Strip */}
          {result && summaryMetrics.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
              {summaryMetrics.map((m) => (
                <div
                  key={m.key}
                  className="rounded-lg border border-[var(--velora-border)] bg-[var(--velora-surface)] px-3 py-2 min-w-0"
                >
                  <div className="text-[10px] font-semibold uppercase tracking-wide text-[var(--velora-ink-muted)] truncate">
                    {m.label}
                  </div>
                  <div className="mt-0.5 text-sm font-bold font-mono tabular-nums text-[var(--velora-ink)] truncate">
                    {m.value}
                  </div>
                </div>
              ))}
            </div>
          )}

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
                    className="velora-input h-8 text-xs"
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
                    className="velora-input h-8 text-xs"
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
              title="Visual Chart Breakdown"
              subtitle="Top 15 grouped dimensions"
              tone="ocean"
            >
              <div className="flex flex-wrap items-end gap-3 mb-4">
                <div className="min-w-[200px]">
                  <label className="velora-label">X-Axis Dimension</label>
                  <select
                    value={pivotRowKey}
                    onChange={(e) => setPivotRowKey(e.target.value)}
                    className="velora-input h-8 text-xs"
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
                    className="velora-input h-8 text-xs"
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
                    placeholder="e.g. Weekly Bally Jute Receivable Ageing"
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
