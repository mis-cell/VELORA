import React, { useEffect, useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import {
  AlertCircle,
  ArrowLeft,
  BarChart3,
  Bookmark,
  BookOpen,
  Building2,
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  FileText,
  FolderOpen,
  Globe2,
  Handshake,
  HelpCircle,
  Layers,
  LayoutGrid,
  List,
  Package,
  Receipt,
  RefreshCw,
  Search,
  ShieldCheck,
  Star,
  Table2,
  Target,
  TrendingUp,
  Truck,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiGet, apiPost } from '../lib/api';
import { EnterpriseTable, type TableColumnDef } from '../components/EnterpriseTable';
import { ReportManualModal } from '../components/ReportManualModal';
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

interface FriendlyCategoryMeta {
  title: string;
  hint: string;
  fullGuide: string;
  icon: React.ComponentType<{ className?: string }>;
  accent: string;
  bgTint: string;
}

const FRIENDLY_CATEGORIES: Record<string, FriendlyCategoryMeta> = {
  'Sales Periodicals & Channel': {
    title: 'Sales Reports',
    hint: 'Daily, monthly, local, export & government sales',
    fullGuide: 'Daily, monthly, quarterly & yearly sales; Local, Export & Govt sales; state-wise sales; Rolls vs Bales breakdown; daily CEO summary',
    icon: TrendingUp,
    accent: 'text-rose-600 dark:text-rose-400',
    bgTint: 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-900',
  },
  'Allocations, Contracts & Orders': {
    title: 'Orders & Contracts',
    hint: 'Allocations, contracts, proforma & lorry pass',
    fullGuide: 'Allocations, pending HO auth, Sales Contracts, pending/overdue/expiring contracts, amendments, Proforma/Lorry Pass, full Allocation → Contract → Proforma → Invoice link, rate differences & cost sheets',
    icon: ClipboardList,
    accent: 'text-blue-600 dark:text-blue-400',
    bgTint: 'bg-blue-50 dark:bg-blue-950/40 border-blue-200 dark:border-blue-900',
  },
  'Govt PCSO, PDLSC & Exports': {
    title: 'Govt Orders & Exports',
    hint: 'PCSO orders, PDLSC loading & export shipments',
    fullGuide: 'PCSO orders, agency & colour-code summary, 2026 PDLSC supervision, Export shipments/LC & LUT/ARN register',
    icon: Globe2,
    accent: 'text-teal-600 dark:text-teal-400',
    bgTint: 'bg-teal-50 dark:bg-teal-950/40 border-teal-200 dark:border-teal-900',
  },
  'Customer & Broker MIS': {
    title: 'Customers & Brokers',
    hint: 'Party sales, dues, credit limits & commissions',
    fullGuide: 'Customer sales, pending dues, ledger, credit limits, inactive customers, TCS 50L tracker, NAFED sales, broker sales, pending broker orders, commissions & rules',
    icon: Users,
    accent: 'text-indigo-600 dark:text-indigo-400',
    bgTint: 'bg-indigo-50 dark:bg-indigo-950/40 border-indigo-200 dark:border-indigo-900',
  },
  'Product, Rate & Mill MIS': {
    title: 'Products & Rates',
    hint: 'Item sales, jute grades, rates & discounts',
    fullGuide: 'Product & grade sales, mill sales, market rate history, competitor prices, discounts, HSN/specs & standard rate comparison',
    icon: Package,
    accent: 'text-amber-600 dark:text-amber-400',
    bgTint: 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-900',
  },
  'Production, Pack Stock & Bales': {
    title: 'Stock & Bales',
    hint: 'Daily packing, bale register, godowns & capacity',
    fullGuide: 'Production vs sales, batch stock, daily pack stock, bale register, godown capacity, stock locking, machine capacity & raw jute MRP',
    icon: Layers,
    accent: 'text-cyan-600 dark:text-cyan-400',
    bgTint: 'bg-cyan-50 dark:bg-cyan-950/40 border-cyan-200 dark:border-cyan-900',
  },
  'Dispatch, Gate & Logistics': {
    title: 'Dispatch & Delivery',
    hint: 'Dispatches, trucks, gate passes, DO & freight',
    fullGuide: 'Daily dispatch, transporters, weighbridge, freight comparison, Delivery Orders (DO), schedules, gate passes, IW entries, IW freight GST & pending POD',
    icon: Truck,
    accent: 'text-orange-600 dark:text-orange-400',
    bgTint: 'bg-orange-50 dark:bg-orange-950/40 border-orange-200 dark:border-orange-900',
  },
  'Quality, Claims & Returns': {
    title: 'Quality & Returns',
    hint: 'Inspections, lab tests, claims & returns',
    fullGuide: 'Inspections, rejections, weight shortage, sales returns, lab moisture/COA tests, quality claims & customer complaints',
    icon: ShieldCheck,
    accent: 'text-emerald-600 dark:text-emerald-400',
    bgTint: 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-900',
  },
  'Billing, GST & Statutory': {
    title: 'Bills & GST',
    hint: 'Tax invoices, GST register, HSN, IRN & E-Way',
    fullGuide: 'Full invoice register, GSTR-1 GST register, IRN/E-Way status, credit/debit notes, HSN summary (Table 12), GSTR-7 JC TDS, missing GST data check, cancelled/deleted bills & misc charges',
    icon: Receipt,
    accent: 'text-purple-600 dark:text-purple-400',
    bgTint: 'bg-purple-50 dark:bg-purple-950/40 border-purple-200 dark:border-purple-900',
  },
  'Finance, AR & Collections': {
    title: 'Payments & Dues',
    hint: 'Money received, pending bills & overdue alerts',
    fullGuide: 'Payment collections, receivable ageing (0–30 / 31–60 / 61–90 / 90+ days), advance payments, payment mode summary, sales vs collection gap & overdue follow-up list',
    icon: Wallet,
    accent: 'text-green-600 dark:text-green-400',
    bgTint: 'bg-green-50 dark:bg-green-950/40 border-green-200 dark:border-green-900',
  },
  'CRM Pipeline & Tenders': {
    title: 'Enquiries & Tenders',
    hint: 'Leads, quotations, price talks & tenders',
    fullGuide: 'Tenders, leads, opportunities, enquiries, quotations, price talks & sample dispatch',
    icon: Handshake,
    accent: 'text-sky-600 dark:text-sky-400',
    bgTint: 'bg-sky-50 dark:bg-sky-950/40 border-sky-200 dark:border-sky-900',
  },
  'Targets, Forecasts & Governance': {
    title: 'Targets & Checks',
    hint: 'Targets, budgets, forecasts & pending approvals',
    fullGuide: 'Targets vs actual, budgets vs actual, 3-month sales/demand/collection forecasts, unified alerts, corporate summary, pending HO approvals, incomplete KYC/GSTIN check & user activity log',
    icon: Target,
    accent: 'text-slate-600 dark:text-slate-400',
    bgTint: 'bg-slate-100 dark:bg-slate-900 border-slate-200 dark:border-slate-700',
  },
};

const MOST_USED_REPORTS: Array<{ code: string; title: string; hint: string; icon: React.ComponentType<{ className?: string }> }> = [
  { code: 'R171', title: 'Daily Sales', hint: "Today's & recent bills", icon: TrendingUp },
  { code: 'R207', title: 'Pending Bills (Dues)', hint: 'Who needs to pay', icon: Wallet },
  { code: 'R176', title: 'Pending Contracts', hint: 'Orders yet to supply', icon: ClipboardList },
  { code: 'R231', title: 'Govt PCSO Orders', hint: 'Bales, bags & status', icon: Building2 },
  { code: 'R204', title: 'GST Sales Register', hint: 'Ready for GST filing', icon: Receipt },
  { code: 'R195', title: 'Daily Dispatch', hint: 'Trucks & loaded bales', icon: Truck },
];

const QUICK_SEARCH_WORDS = ['sales', 'bills', 'gst', 'pcso', 'stock', 'bale', 'broker', 'overdue'];

const FAV_KEY = 'velora_report_favorites_v1';

function readStringList(key: string): string[] {
  try {
    const raw = localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function getDatePreset(preset: 'all' | 'today' | 'month' | 'fy'): { start: string; end: string } {
  const now = new Date();
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  if (preset === 'all') return { start: '', end: '' };
  if (preset === 'today') return { start: iso(now), end: iso(now) };
  if (preset === 'month') {
    const first = new Date(now.getFullYear(), now.getMonth(), 1);
    const last = new Date(now.getFullYear(), now.getMonth() + 1, 0);
    return { start: iso(first), end: iso(last) };
  }
  const fyStartYear = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
  return { start: `${fyStartYear}-04-01`, end: `${fyStartYear + 1}-03-31` };
}

function getFriendlyCategory(cat: string): FriendlyCategoryMeta {
  return (
    FRIENDLY_CATEGORIES[cat] || {
      title: cat,
      hint: 'View and download reports in this group',
      fullGuide: 'View and download reports in this group',
      icon: FolderOpen,
      accent: 'text-[var(--velora-ocean)]',
      bgTint: 'bg-[var(--velora-surface-tint)] border-[var(--velora-border)]',
    }
  );
}

export function MisReportsStudio({ onNavigate }: { onNavigate?: (route: string) => void } = {}) {
  const { selectedCompanyId, selectedMillId, numberMode, notify, theme } = useAuth();
  const [catalog, setCatalog] = useState<MisReportMeta[]>([]);
  const [savedReports, setSavedReports] = useState<SavedReport[]>([]);
  const [customerPerformance, setCustomerPerformance] = useState<CustomerPerfRow[]>([]);
  const [brokerPerformance, setBrokerPerformance] = useState<BrokerPerfRow[]>([]);

  // Two-step navigation: null = Reports Home, string = Open Report
  const [activeReportCode, setActiveReportCode] = useState<string | null>(null);
  const [selectedFolder, setSelectedFolder] = useState<string | null>(null);
  const [folderLayout, setFolderLayout] = useState<'table' | 'cards'>('table');
  const [searchText, setSearchText] = useState('');
  const [manualOpen, setManualOpen] = useState(false);

  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [activePreset, setActivePreset] = useState<'all' | 'today' | 'month' | 'fy' | 'custom'>('all');

  const [result, setResult] = useState<MisResult | null>(null);
  const [reportError, setReportError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const [favorites, setFavorites] = useState<string[]>(() => readStringList(FAV_KEY));

  // Simple view tabs: list | summary | chart
  const [viewMode, setViewMode] = useState<'list' | 'summary' | 'chart'>('list');
  const [groupByKey, setGroupByKey] = useState<string>('');
  const [totalOfKey, setTotalOfKey] = useState<string>('');

  // Save report modal
  const [saveOpen, setSaveOpen] = useState(false);
  const [saveName, setSaveName] = useState('');
  const [showSchedule, setShowSchedule] = useState(false);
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

  const runReport = async (code: string, overrideStart?: string, overrideEnd?: string) => {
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
      const firstText = res.columns.find((c) => c.type === 'text' || c.type === 'status')?.key || res.columns[0]?.key || '';
      const firstNum = res.columns.find((c) => c.type === 'currency' || c.type === 'number')?.key || '';
      setGroupByKey(firstText);
      setTotalOfKey(firstNum);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not load this report right now. Please try again.';
      setReportError(msg);
      notify('error', msg);
    } finally {
      setLoading(false);
    }
  };

  const openReport = (code: string) => {
    setActiveReportCode(code);
    setViewMode('list');
    setResult(null);
    setReportError(null);
    void runReport(code);
  };

  useEffect(() => {
    if (activeReportCode) {
      void runReport(activeReportCode);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedCompanyId, selectedMillId]);

  const groupedFolders = useMemo(() => {
    const map = new Map<string, MisReportMeta[]>();
    for (const r of catalog) {
      const list = map.get(r.category) || [];
      list.push(r);
      map.set(r.category, list);
    }
    return Array.from(map.entries()).map(([category, reports]) => ({
      category,
      meta: getFriendlyCategory(category),
      reports,
    }));
  }, [catalog]);

  const manualFolderRows = useMemo(
    () =>
      groupedFolders.map(({ category, meta, reports }) => ({
        category,
        title: meta.title,
        count: reports.length,
        hint: meta.fullGuide,
      })),
    [groupedFolders]
  );

  const searchResults = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    if (!q) return [];
    return catalog.filter((r) => {
      const friendly = getFriendlyCategory(r.category);
      return (
        r.name.toLowerCase().includes(q) ||
        r.description.toLowerCase().includes(q) ||
        r.code.toLowerCase().includes(q) ||
        friendly.title.toLowerCase().includes(q) ||
        friendly.fullGuide.toLowerCase().includes(q)
      );
    });
  }, [catalog, searchText]);

  const favoriteReports = useMemo(
    () => favorites.map((code) => catalog.find((c) => c.code === code)).filter((x): x is MisReportMeta => Boolean(x)),
    [favorites, catalog]
  );

  const activeFolderObj = useMemo(
    () => groupedFolders.find((f) => f.category === selectedFolder) || null,
    [groupedFolders, selectedFolder]
  );

  const activeMeta = activeReportCode ? catalog.find((c) => c.code === activeReportCode) || result?.meta || null : null;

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

  const summaryTotals = useMemo(() => {
    if (!result) return [];
    return result.columns
      .filter((c) => c.summable && result.totals[c.key] !== undefined)
      .slice(0, 5)
      .map((c) => ({
        key: c.key,
        label: c.label,
        value: c.type === 'currency' ? formatINR(result.totals[c.key], numberMode) : formatQuantity(result.totals[c.key]),
      }));
  }, [result, numberMode]);

  const summaryRows = useMemo(() => {
    if (!result || !groupByKey || !totalOfKey) return [];
    const map = new Map<string, { group: string; count: number; total: number }>();
    for (const r of result.rows) {
      const k = String(r[groupByKey] ?? 'Other');
      const prev = map.get(k) || { group: k, count: 0, total: 0 };
      prev.count += 1;
      prev.total = roundDecimal(prev.total + (Number(r[totalOfKey]) || 0), 2);
      map.set(k, prev);
    }
    return Array.from(map.values()).sort((a, b) => b.total - a.total);
  }, [result, groupByKey, totalOfKey]);

  const totalOfCol = result?.columns.find((c) => c.key === totalOfKey);

  const applyPreset = (preset: 'all' | 'today' | 'month' | 'fy') => {
    const { start, end } = getDatePreset(preset);
    setActivePreset(preset);
    setStartDate(start);
    setEndDate(end);
    if (activeReportCode) {
      void runReport(activeReportCode, start, end);
    }
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!saveName.trim() || !activeReportCode) return;
    try {
      await apiPost('/reports/saved', {
        report_code: activeReportCode,
        name: saveName.trim(),
        filters: { startDate, endDate, selectedCompanyId, selectedMillId },
        schedule_cron: scheduleCron.trim() || null,
        recipients: recipients.trim() || null,
      });
      notify('success', 'Report saved to your quick list.');
      setSaveOpen(false);
      setSaveName('');
      setShowSchedule(false);
      setScheduleCron('');
      setRecipients('');
      const refreshed = await apiGet<{ reports: MisReportMeta[]; saved: SavedReport[] }>('/reports/catalog');
      setSavedReports(refreshed.saved || []);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to save report.');
    }
  };

  const axisColor = theme === 'dark' ? '#CBD5E1' : '#334155';
  const gridColor = theme === 'dark' ? '#334155' : '#CBD5E1';
  const tooltipBg = theme === 'dark' ? '#1E293B' : '#FFFFFF';
  const tooltipText = theme === 'dark' ? '#F8FAFC' : '#0F172A';

  // ------------------------------------------------------------------
  // VIEW 2: OPEN REPORT (MATCHES MANUAL SECTION 3 & 4)
  // ------------------------------------------------------------------
  if (activeReportCode) {
    const isFav = favorites.includes(activeReportCode);
    const friendlyCat = activeMeta ? getFriendlyCategory(activeMeta.category) : null;

    return (
      <div className="space-y-3">
        {/* Top Back Bar & Title */}
        <div className="flex flex-wrap items-start justify-between gap-3 bg-[var(--velora-surface)] border border-[var(--velora-border)] rounded-xl p-4 shadow-2xs">
          <div className="min-w-0 space-y-1">
            <button
              type="button"
              onClick={() => setActiveReportCode(null)}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--velora-ocean)] hover:underline no-print"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to All Reports</span>
            </button>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-bold text-[var(--velora-ink)] tracking-tight">
                {activeMeta?.name || 'Loading report...'}
              </h1>
              {friendlyCat && (
                <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-[var(--velora-surface-tint)] border border-[var(--velora-border)] text-[var(--velora-ink-secondary)]">
                  {friendlyCat.title}
                </span>
              )}
            </div>
            {activeMeta?.description && (
              <p className="text-xs text-[var(--velora-ink-muted)] max-w-3xl">
                {activeMeta.description}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 no-print">
            <button
              type="button"
              onClick={() => setManualOpen(true)}
              className="velora-btn-outline h-8 text-xs"
            >
              <HelpCircle className="w-3.5 h-3.5 text-[var(--velora-ocean)]" />
              <span>Guide</span>
            </button>
            <button
              type="button"
              onClick={() => toggleFavorite(activeReportCode)}
              className="velora-btn-outline h-8 text-xs"
            >
              <Star className={`w-3.5 h-3.5 ${isFav ? 'fill-amber-500 text-amber-500' : ''}`} />
              <span>{isFav ? 'Saved' : 'Favorite'}</span>
            </button>
            <button
              type="button"
              onClick={() => setSaveOpen(true)}
              className="velora-btn-outline h-8 text-xs"
            >
              <Bookmark className="w-3.5 h-3.5 text-[var(--velora-coral)]" />
              <span>Save View</span>
            </button>
            <button
              type="button"
              onClick={() => void runReport(activeReportCode)}
              disabled={loading}
              className="velora-btn-primary h-8 text-xs"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        {/* Simple Date Filter & View Switch */}
        <div className="bg-[var(--velora-surface)] border border-[var(--velora-border)] rounded-xl p-3 flex flex-wrap items-center justify-between gap-3 no-print">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-bold text-[var(--velora-ink-secondary)] mr-1">
              Show dates:
            </span>
            {(
              [
                ['all', 'All Time'],
                ['today', 'Today'],
                ['month', 'This Month'],
                ['fy', 'This Year (FY)'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => applyPreset(key)}
                className={`px-2.5 py-1 rounded-md text-xs font-semibold border transition-colors ${
                  activePreset === key
                    ? 'bg-[#E6324B] text-white border-[#E6324B]'
                    : 'bg-[var(--velora-surface)] text-[var(--velora-ink)] border-[var(--velora-border)] hover:border-[var(--velora-coral)]'
                }`}
              >
                {label}
              </button>
            ))}

            <div className="flex items-center gap-1.5 ml-1">
              <input
                type="date"
                aria-label="From Date"
                value={startDate}
                onChange={(e) => {
                  setStartDate(e.target.value);
                  setActivePreset('custom');
                }}
                className="velora-mono-input h-8 text-xs w-32"
              />
              <span className="text-xs text-[var(--velora-ink-muted)]">to</span>
              <input
                type="date"
                aria-label="To Date"
                value={endDate}
                onChange={(e) => {
                  setEndDate(e.target.value);
                  setActivePreset('custom');
                }}
                className="velora-mono-input h-8 text-xs w-32"
              />
              {activePreset === 'custom' && (
                <button
                  type="button"
                  onClick={() => void runReport(activeReportCode)}
                  className="velora-btn-primary h-8 text-xs px-3"
                >
                  Apply
                </button>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1 p-0.5 rounded-lg bg-[var(--velora-surface-tint)] border border-[var(--velora-border)]">
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-semibold transition-colors ${
                viewMode === 'list'
                  ? 'bg-[var(--velora-surface)] text-[var(--velora-coral)] shadow-2xs'
                  : 'text-[var(--velora-ink-muted)] hover:text-[var(--velora-ink)]'
              }`}
            >
              <Table2 className="w-3.5 h-3.5" />
              <span>List</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('summary')}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-semibold transition-colors ${
                viewMode === 'summary'
                  ? 'bg-[var(--velora-surface)] text-[var(--velora-coral)] shadow-2xs'
                  : 'text-[var(--velora-ink-muted)] hover:text-[var(--velora-ink)]'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Summary</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('chart')}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-semibold transition-colors ${
                viewMode === 'chart'
                  ? 'bg-[var(--velora-surface)] text-[var(--velora-coral)] shadow-2xs'
                  : 'text-[var(--velora-ink-muted)] hover:text-[var(--velora-ink)]'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5" />
              <span>Chart</span>
            </button>
          </div>
        </div>

        {/* Friendly Error Notice */}
        {reportError && (
          <div className="flex items-start gap-2.5 rounded-xl border border-red-300 bg-red-50 dark:bg-red-950/30 dark:border-red-800 px-4 py-3 text-sm text-red-700 dark:text-red-300">
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
            <div>
              <div className="font-semibold">Unable to open this report right now</div>
              <div className="text-xs mt-0.5 opacity-90">{reportError}</div>
            </div>
          </div>
        )}

        {/* Quick Totals Row */}
        {result && summaryTotals.length > 0 && (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
            {summaryTotals.map((t) => (
              <div
                key={t.key}
                className="rounded-xl border border-[var(--velora-border)] bg-[var(--velora-surface)] px-3.5 py-2.5 shadow-2xs"
              >
                <div className="text-[11px] font-medium text-[var(--velora-ink-muted)] truncate">
                  Total {t.label}
                </div>
                <div className="mt-0.5 text-base font-bold font-mono tabular-nums text-[var(--velora-ink)] truncate">
                  {t.value}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Empty State Hint (matches Manual Section 6) */}
        {!loading && result && result.rows.length === 0 && (
          <div className="rounded-xl border border-dashed border-[var(--velora-border-strong)] bg-[var(--velora-surface)] px-6 py-10 text-center">
            <CheckCircle2 className="w-8 h-8 text-[var(--velora-ink-muted)] mx-auto mb-2 opacity-60" />
            <div className="text-sm font-semibold text-[var(--velora-ink)]">
              No records found for this report
            </div>
            <p className="text-xs text-[var(--velora-ink-muted)] mt-1">
              {startDate || endDate
                ? 'Click "All Time" in the date bar above. If still empty, no entries exist yet.'
                : 'No entries have been saved in this module yet. Once saved, click Refresh.'}
            </p>
            {(startDate || endDate) && (
              <button
                type="button"
                onClick={() => applyPreset('all')}
                className="mt-3 velora-btn-outline text-xs"
              >
                Show All Time
              </button>
            )}
          </div>
        )}

        {/* LIST VIEW */}
        {viewMode === 'list' && result && result.rows.length > 0 && (
          <EnterpriseTable
            title={result.meta.name}
            subtitle={`Showing ${result.rows.length} record(s) · Updated ${formatDateIN(result.refreshedAt, true)} · Use buttons on the right to download Excel, PDF, CSV or Print`}
            moduleCode="BI_MIS_REPORTS"
            columns={tableColumns}
            rows={result.rows}
            loading={loading}
          />
        )}

        {/* Loading State */}
        {loading && !result && (
          <div className="rounded-xl border border-[var(--velora-border)] bg-[var(--velora-surface)] px-6 py-14 text-center text-sm text-[var(--velora-ink-muted)]">
            <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-[var(--velora-coral)]" />
            Loading your report, please wait...
          </div>
        )}

        {/* SUMMARY VIEW */}
        {viewMode === 'summary' && result && result.rows.length > 0 && (
          <div className="rounded-xl border border-[var(--velora-border)] bg-[var(--velora-surface)] p-4 space-y-3">
            <p className="text-xs text-[var(--velora-ink-muted)]">
              Pick a column in <b>Group rows by</b> and <b>Add up totals of</b> to see combined totals.
            </p>
            <div className="flex flex-wrap items-end gap-3">
              <div className="min-w-[200px]">
                <label className="velora-label">Group rows by</label>
                <select
                  value={groupByKey}
                  onChange={(e) => setGroupByKey(e.target.value)}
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
                <label className="velora-label">Add up totals of</label>
                <select
                  value={totalOfKey}
                  onChange={(e) => setTotalOfKey(e.target.value)}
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

            {summaryRows.length === 0 ? (
              <p className="text-xs text-[var(--velora-ink-muted)] py-8 text-center">
                Pick a number column above to see totals.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="workspace-data w-full text-xs">
                  <thead>
                    <tr className="border-b border-[var(--velora-border)] text-[11px] uppercase text-[var(--velora-ink-muted)]">
                      <th className="py-2 text-left">Name</th>
                      <th className="py-2 text-right">How Many</th>
                      <th className="py-2 text-right">Total ({totalOfCol?.label})</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--velora-border)]/60">
                    {summaryRows.map((p) => (
                      <tr key={p.group}>
                        <td className="py-2 font-medium text-[var(--velora-ink)]">{p.group}</td>
                        <td className="py-2 text-right font-mono tabular-nums text-[var(--velora-ink-secondary)]">{p.count}</td>
                        <td className="py-2 text-right font-mono tabular-nums font-bold text-[var(--velora-ink)]">
                          {totalOfCol?.type === 'currency' ? formatINR(p.total, numberMode) : formatQuantity(p.total)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* CHART VIEW */}
        {viewMode === 'chart' && result && result.rows.length > 0 && (
          <div className="rounded-xl border border-[var(--velora-border)] bg-[var(--velora-surface)] p-4 space-y-3">
            <p className="text-xs text-[var(--velora-ink-muted)]">
              Visual bar chart of your top 12 items. Pick <b>Compare by</b> and <b>Show value of</b>.
            </p>
            <div className="flex flex-wrap items-end gap-3">
              <div className="min-w-[200px]">
                <label className="velora-label">Compare by</label>
                <select
                  value={groupByKey}
                  onChange={(e) => setGroupByKey(e.target.value)}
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
                <label className="velora-label">Show value of</label>
                <select
                  value={totalOfKey}
                  onChange={(e) => setTotalOfKey(e.target.value)}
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
            <div className="h-80">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={summaryRows.slice(0, 12)}>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
                  <XAxis dataKey="group" tick={{ fill: axisColor, fontSize: 11 }} />
                  <YAxis tick={{ fill: axisColor, fontSize: 11 }} />
                  <Tooltip
                    contentStyle={{ backgroundColor: tooltipBg, borderColor: gridColor, color: tooltipText, fontSize: 12, fontWeight: 600 }}
                    formatter={(v: unknown) =>
                      totalOfCol?.type === 'currency' ? formatINR(Number(v), numberMode) : formatQuantity(Number(v))
                    }
                  />
                  <Bar dataKey="total" fill="#1D4ED8" radius={[6, 6, 0, 0]} name={totalOfCol?.label || 'Total'} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}

        {/* Save View Modal */}
        {saveOpen && (
          <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 velora-modal-backdrop flex items-center justify-center p-4 no-print">
            <div className="w-full max-w-md bg-[var(--velora-surface)] border border-[var(--velora-border)] rounded-xl overflow-hidden shadow-xl">
              <div className="h-1.5 feather-accent-bar" />
              <div className="p-5">
                <h3 className="text-base font-bold text-[var(--velora-ink)] flex items-center gap-2">
                  <Bookmark className="w-4 h-4 text-[var(--velora-coral)]" />
                  <span>Save This Report</span>
                </h3>
                <p className="mt-1 text-xs text-[var(--velora-ink-muted)]">
                  Give this report a short name so you can open it quickly anytime from <b>Your Saved Reports</b>.
                </p>
                <form onSubmit={handleSaveConfig} className="mt-4 space-y-3 text-xs">
                  <div>
                    <label className="velora-label">Short Name *</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Monthly Pending Bills"
                      value={saveName}
                      onChange={(e) => setSaveName(e.target.value)}
                      className="velora-input h-9"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowSchedule((v) => !v)}
                    className="text-xs font-semibold text-[var(--velora-ocean)] hover:underline"
                  >
                    {showSchedule ? 'Hide optional email settings' : '+ Optional: Set auto-email schedule'}
                  </button>

                  {showSchedule && (
                    <div className="space-y-2.5 rounded-lg border border-[var(--velora-border)] bg-[var(--velora-surface-tint)] p-3">
                      <div>
                        <label className="velora-label">Repeat Schedule (optional)</label>
                        <input
                          type="text"
                          placeholder="e.g. 0 9 * * 1 (Every Monday 9 AM)"
                          value={scheduleCron}
                          onChange={(e) => setScheduleCron(e.target.value)}
                          className="velora-mono-input h-8"
                        />
                      </div>
                      <div>
                        <label className="velora-label">Email Addresses (optional)</label>
                        <input
                          type="text"
                          placeholder="owner@ballyjute.co.in"
                          value={recipients}
                          onChange={(e) => setRecipients(e.target.value)}
                          className="velora-input h-8"
                        />
                      </div>
                    </div>
                  )}

                  <div className="flex justify-end gap-2 pt-2">
                    <button type="button" onClick={() => setSaveOpen(false)} className="velora-btn-outline">
                      Cancel
                    </button>
                    <button type="submit" className="velora-btn-primary">
                      Save Report
                    </button>
                  </div>
                </form>
              </div>
            </div>
          </div>
        )}

        <ReportManualModal
          open={manualOpen}
          onClose={() => setManualOpen(false)}
          totalReports={catalog.length}
          folders={manualFolderRows}
          onOpenFolder={(cat) => {
            setActiveReportCode(null);
            setSelectedFolder(cat);
          }}
        />
      </div>
    );
  }

  // ------------------------------------------------------------------
  // VIEW 1: SIMPLE REPORTS HOME (MIRRORS THE USER MANUAL EXACTLY)
  // ------------------------------------------------------------------
  return (
    <div className="space-y-4">
      {/* Header + Help Manual Button + Search */}
      <div className="bg-[var(--velora-surface)] border border-[var(--velora-border)] rounded-xl p-4 shadow-2xs space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-[var(--velora-ink)] tracking-tight">
              Reports
            </h1>
            <p className="text-xs text-[var(--velora-ink-muted)] mt-0.5">
              Bally Jute Company Limited · <b>{catalog.length} live reports</b> in plain, everyday words. Click any card or folder to open, print, or download Excel/PDF.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setManualOpen(true)}
            className="velora-btn-outline h-8 text-xs shrink-0"
          >
            <BookOpen className="w-3.5 h-3.5 text-[var(--velora-ocean)]" />
            <span>How to Use (Manual)</span>
          </button>
        </div>

        <div className="space-y-2">
          <div className="relative max-w-2xl">
            <Search className="w-4 h-4 text-[var(--velora-ink-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchText}
              onChange={(e) => {
                setSearchText(e.target.value);
                if (e.target.value.trim()) setSelectedFolder(null);
              }}
              placeholder="Search in plain words... e.g. sales, bills, gst, pcso, stock, broker"
              className="velora-input h-10 pl-9 pr-9 text-sm rounded-lg"
            />
            {searchText && (
              <button
                type="button"
                onClick={() => setSearchText('')}
                aria-label="Clear search"
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--velora-ink-muted)] hover:text-[var(--velora-ink)]"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="text-[var(--velora-ink-muted)] font-medium mr-0.5">Quick search:</span>
            {QUICK_SEARCH_WORDS.map((word) => (
              <button
                key={word}
                type="button"
                onClick={() => {
                  setSearchText(word);
                  setSelectedFolder(null);
                }}
                className={`px-2 py-0.5 rounded border capitalize transition-colors ${
                  searchText.toLowerCase() === word
                    ? 'bg-[#E6324B] text-white border-[#E6324B]'
                    : 'bg-[var(--velora-surface-tint)] text-[var(--velora-ink-secondary)] border-[var(--velora-border)] hover:border-[var(--velora-coral)]'
                }`}
              >
                {word}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* SEARCH RESULTS */}
      {searchText.trim() !== '' && (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-[var(--velora-ink)]">
              Found {searchResults.length} report{searchResults.length === 1 ? '' : 's'} for &ldquo;{searchText.trim()}&rdquo;
            </h2>
            <button
              type="button"
              onClick={() => setSearchText('')}
              className="text-xs font-semibold text-[var(--velora-ocean)] hover:underline"
            >
              Clear search
            </button>
          </div>
          {searchResults.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--velora-border-strong)] bg-[var(--velora-surface)] p-8 text-center text-sm text-[var(--velora-ink-muted)]">
              No report matched &ldquo;{searchText.trim()}&rdquo;. Try clicking one of the quick search words above like <b>sales</b>, <b>bills</b>, <b>stock</b>, <b>pcso</b>, or <b>gst</b>.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {searchResults.map((r) => {
                const cat = getFriendlyCategory(r.category);
                return (
                  <button
                    key={r.code}
                    type="button"
                    onClick={() => openReport(r.code)}
                    className="group text-left rounded-xl border border-[var(--velora-border)] bg-[var(--velora-surface)] p-3.5 hover:border-[var(--velora-coral)] hover:shadow-xs transition-all flex items-start justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-[var(--velora-ink)] group-hover:text-[var(--velora-coral)]">
                        {r.name}
                      </div>
                      <div className="text-xs text-[var(--velora-ink-muted)] mt-0.5 line-clamp-2">
                        {r.description}
                      </div>
                      <div className="text-[11px] font-medium text-[var(--velora-ocean)] mt-1.5">
                        {cat.title}
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-[var(--velora-ink-muted)] shrink-0 mt-1 group-hover:text-[var(--velora-coral)]" />
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* OPEN FOLDER VIEW */}
      {searchText.trim() === '' && activeFolderObj && (
        <div className="space-y-3">
          <div className="bg-[var(--velora-surface)] border border-[var(--velora-border)] rounded-xl p-4">
            <button
              type="button"
              onClick={() => setSelectedFolder(null)}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--velora-ocean)] hover:underline mb-1"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to All Folders</span>
            </button>
            <h2 className="text-lg font-bold text-[var(--velora-ink)]">
              {activeFolderObj.meta.title}{' '}
              <span className="text-xs font-semibold text-[var(--velora-ink-muted)]">
                ({activeFolderObj.reports.length} reports)
              </span>
            </h2>
            <p className="text-xs text-[var(--velora-ink-muted)] mt-0.5">
              {activeFolderObj.meta.fullGuide}
            </p>
          </div>

          <div className="overflow-x-auto rounded-xl border border-[var(--velora-border)] bg-[var(--velora-surface)]">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-[var(--velora-surface-tint)] border-b border-[var(--velora-border)] text-[11px] uppercase text-[var(--velora-ink-secondary)]">
                  <th className="px-4 py-2.5 text-left font-bold">Report Name</th>
                  <th className="px-4 py-2.5 text-left font-bold">What It Shows</th>
                  <th className="px-3 py-2.5 text-center font-bold w-16">Star</th>
                  <th className="px-4 py-2.5 text-right font-bold w-24">Open</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--velora-border)]/70">
                {activeFolderObj.reports.map((r) => {
                  const starred = favorites.includes(r.code);
                  return (
                    <tr
                      key={r.code}
                      onClick={() => openReport(r.code)}
                      className="cursor-pointer hover:bg-[var(--velora-rose-tint)]/50 transition-colors"
                    >
                      <td className="px-4 py-2.5 font-bold text-[var(--velora-ink)] whitespace-nowrap">
                        {r.name}
                      </td>
                      <td className="px-4 py-2.5 text-[var(--velora-ink-secondary)]">
                        {r.description}
                      </td>
                      <td className="px-3 py-2.5 text-center">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleFavorite(r.code);
                          }}
                          title={starred ? 'Remove from favorites' : 'Save to favorites'}
                          className="p-1 text-[var(--velora-ink-muted)] hover:text-amber-500"
                        >
                          <Star className={`w-4 h-4 ${starred ? 'fill-amber-500 text-amber-500' : ''}`} />
                        </button>
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <span className="inline-flex items-center gap-0.5 text-xs font-semibold text-[var(--velora-coral)]">
                          Open
                          <ChevronRight className="w-3.5 h-3.5" />
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* DEFAULT HOME: EXACTLY LIKE THE MANUAL */}
      {searchText.trim() === '' && !activeFolderObj && (
        <>
          {/* Way 1: Most Used Reports */}
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <span className="w-5 h-5 rounded-full bg-[#E6324B] text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                1
              </span>
              <h2 className="text-sm font-bold text-[var(--velora-ink)]">
                Most Used Reports <span className="text-xs font-normal text-[var(--velora-ink-muted)]">(Fastest — click to open)</span>
              </h2>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
              {MOST_USED_REPORTS.map((q) => {
                const Icon = q.icon;
                return (
                  <button
                    key={q.code}
                    type="button"
                    onClick={() => openReport(q.code)}
                    className="group text-left rounded-xl border border-[var(--velora-border)] bg-[var(--velora-surface)] p-3 hover:border-[var(--velora-coral)] hover:shadow-xs transition-all"
                  >
                    <div className="w-8 h-8 rounded-lg bg-rose-50 dark:bg-rose-950/40 text-[var(--velora-coral)] flex items-center justify-center mb-2 group-hover:bg-[#E6324B] group-hover:text-white transition-colors">
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="text-xs font-bold text-[var(--velora-ink)] leading-snug">
                      {q.title}
                    </div>
                    <div className="text-[11px] text-[var(--velora-ink-muted)] mt-0.5">
                      {q.hint}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Your Saved Reports (only shown if user saved/starred any) */}
          {(favoriteReports.length > 0 || savedReports.length > 0) && (
            <div className="space-y-2">
              <h2 className="text-sm font-bold text-[var(--velora-ink)]">
                Your Saved Reports
              </h2>
              <div className="flex flex-wrap gap-2">
                {favoriteReports.map((r) => (
                  <button
                    key={`fav-${r.code}`}
                    type="button"
                    onClick={() => openReport(r.code)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 text-xs font-semibold text-[var(--velora-ink)] hover:border-amber-500"
                  >
                    <Star className="w-3.5 h-3.5 fill-amber-500 text-amber-500" />
                    <span>{r.name}</span>
                  </button>
                ))}
                {savedReports.map((s) => (
                  <button
                    key={`saved-${s.id}`}
                    type="button"
                    onClick={() => openReport(s.report_code)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--velora-border)] bg-[var(--velora-surface)] text-xs font-semibold text-[var(--velora-ink)] hover:border-[var(--velora-ocean)]"
                  >
                    <Bookmark className="w-3.5 h-3.5 text-[var(--velora-ocean)]" />
                    <span>{s.name}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Way 2: Topic Folders Table (EXACT same simple table as the manual!) */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="w-5 h-5 rounded-full bg-[#1D4ED8] text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                  2
                </span>
                <h2 className="text-sm font-bold text-[var(--velora-ink)]">
                  All Report Folders ({catalog.length} Reports){' '}
                  <span className="text-xs font-normal text-[var(--velora-ink-muted)]">— click any row to open</span>
                </h2>
              </div>

              <div className="flex items-center gap-1 p-0.5 rounded-lg bg-[var(--velora-surface-tint)] border border-[var(--velora-border)]">
                <button
                  type="button"
                  onClick={() => setFolderLayout('table')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-semibold ${
                    folderLayout === 'table'
                      ? 'bg-[var(--velora-surface)] text-[var(--velora-coral)] shadow-2xs'
                      : 'text-[var(--velora-ink-muted)]'
                  }`}
                >
                  <List className="w-3.5 h-3.5" />
                  <span>Table</span>
                </button>
                <button
                  type="button"
                  onClick={() => setFolderLayout('cards')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-semibold ${
                    folderLayout === 'cards'
                      ? 'bg-[var(--velora-surface)] text-[var(--velora-coral)] shadow-2xs'
                      : 'text-[var(--velora-ink-muted)]'
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                  <span>Cards</span>
                </button>
              </div>
            </div>

            {folderLayout === 'table' ? (
              <div className="overflow-x-auto rounded-xl border border-[var(--velora-border)] bg-[var(--velora-surface)] shadow-2xs">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-[var(--velora-surface-tint)] border-b border-[var(--velora-border-strong)] text-[11px] uppercase text-[var(--velora-ink-secondary)]">
                      <th className="px-4 py-2.5 text-left font-bold whitespace-nowrap">Folder Name</th>
                      <th className="px-3 py-2.5 text-center font-bold whitespace-nowrap w-20">Reports</th>
                      <th className="px-4 py-2.5 text-left font-bold">What Is Inside</th>
                      <th className="px-4 py-2.5 text-right font-bold whitespace-nowrap w-20">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--velora-border)]/70">
                    {groupedFolders.map(({ category, meta, reports }) => {
                      const Icon = meta.icon;
                      return (
                        <tr
                          key={category}
                          onClick={() => setSelectedFolder(category)}
                          className="cursor-pointer hover:bg-[var(--velora-rose-tint)]/55 transition-colors group"
                        >
                          <td className="px-4 py-2.5 whitespace-nowrap">
                            <div className="flex items-center gap-2.5">
                              <span className={`w-7 h-7 rounded-md border flex items-center justify-center shrink-0 ${meta.bgTint} ${meta.accent}`}>
                                <Icon className="w-3.5 h-3.5" />
                              </span>
                              <span className="text-[13px] font-bold text-[var(--velora-ink)] group-hover:text-[var(--velora-coral)]">
                                {meta.title}
                              </span>
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-center font-mono text-xs font-bold text-[var(--velora-ocean)]">
                            {reports.length}
                          </td>
                          <td className="px-4 py-2.5 text-[var(--velora-ink-secondary)] leading-snug">
                            {meta.fullGuide}
                          </td>
                          <td className="px-4 py-2.5 text-right whitespace-nowrap">
                            <span className="inline-flex items-center gap-0.5 text-xs font-semibold text-[var(--velora-coral)]">
                              Open
                              <ChevronRight className="w-3.5 h-3.5" />
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
                {groupedFolders.map(({ category, meta, reports }) => {
                  const Icon = meta.icon;
                  return (
                    <button
                      key={category}
                      type="button"
                      onClick={() => setSelectedFolder(category)}
                      className="group text-left rounded-xl border border-[var(--velora-border)] bg-[var(--velora-surface)] p-4 hover:border-[var(--velora-coral)] hover:shadow-xs transition-all flex items-start gap-3"
                    >
                      <div className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 ${meta.bgTint} ${meta.accent}`}>
                        <Icon className="w-4.5 h-4.5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-bold text-[var(--velora-ink)] group-hover:text-[var(--velora-coral)] truncate">
                            {meta.title}
                          </span>
                          <ChevronRight className="w-4 h-4 text-[var(--velora-ink-muted)] shrink-0 group-hover:text-[var(--velora-coral)]" />
                        </div>
                        <p className="text-xs text-[var(--velora-ink-muted)] mt-0.5 line-clamp-2">
                          {meta.hint}
                        </p>
                        <div className="text-[11px] font-semibold text-[var(--velora-ocean)] mt-1.5">
                          {reports.length} report{reports.length === 1 ? '' : 's'}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Section 3: Top Customers & Top Brokers */}
          <div className="space-y-2 pt-1">
            <div className="flex items-center gap-2">
              <span className="w-5 h-5 rounded-full bg-emerald-600 text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                3
              </span>
              <h2 className="text-sm font-bold text-[var(--velora-ink)]">
                Quick Summary — Top Customers &amp; Top Brokers
              </h2>
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              <div className="rounded-xl border border-[var(--velora-border)] bg-[var(--velora-surface)] p-4">
                <div className="flex items-center justify-between mb-2.5">
                  <div>
                    <h3 className="text-sm font-bold text-[var(--velora-ink)]">Top Customers</h3>
                    <p className="text-xs text-[var(--velora-ink-muted)]">Highest sales and pending balance</p>
                  </div>
                  {onNavigate && (
                    <button
                      type="button"
                      onClick={() => onNavigate('/master/customers')}
                      className="text-xs font-semibold text-[var(--velora-coral)] hover:underline"
                    >
                      View All
                    </button>
                  )}
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-[var(--velora-border-strong)] text-[11px] uppercase text-[var(--velora-ink-secondary)]">
                        <th className="py-1.5 text-left font-bold">Customer</th>
                        <th className="py-1.5 text-left font-bold">Type</th>
                        <th className="py-1.5 text-right font-bold">Total Sales</th>
                        <th className="py-1.5 text-right font-bold">Pending Due</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--velora-border)]/60">
                      {customerPerformance.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="py-4 text-center text-[var(--velora-ink-muted)]">
                            No customer records yet.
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
              </div>

              <div className="rounded-xl border border-[var(--velora-border)] bg-[var(--velora-surface)] p-4">
                <div className="flex items-center justify-between mb-2.5">
                  <div>
                    <h3 className="text-sm font-bold text-[var(--velora-ink)]">Top Brokers</h3>
                    <p className="text-xs text-[var(--velora-ink-muted)]">Orders booked vs delivered</p>
                  </div>
                  {onNavigate && (
                    <button
                      type="button"
                      onClick={() => onNavigate('/brokerage/settlements')}
                      className="text-xs font-semibold text-[var(--velora-ocean)] hover:underline"
                    >
                      View All
                    </button>
                  )}
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-[var(--velora-border-strong)] text-[11px] uppercase text-[var(--velora-ink-secondary)]">
                        <th className="py-1.5 text-left font-bold">Broker</th>
                        <th className="py-1.5 text-right font-bold">Booked (MT)</th>
                        <th className="py-1.5 text-right font-bold">Delivered (MT)</th>
                        <th className="py-1.5 text-right font-bold">Value</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--velora-border)]/60">
                      {brokerPerformance.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="py-4 text-center text-[var(--velora-ink-muted)]">
                            No broker records yet.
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
              </div>
            </div>
          </div>
        </>
      )}

      <ReportManualModal
        open={manualOpen}
        onClose={() => setManualOpen(false)}
        totalReports={catalog.length}
        folders={manualFolderRows}
        onOpenFolder={(cat) => {
          setSearchText('');
          setSelectedFolder(cat);
        }}
      />
    </div>
  );
}
