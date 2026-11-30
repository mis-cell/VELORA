import React, { useEffect, useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Download, FileSpreadsheet, FileText, RefreshCw, Search } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiGet } from '../lib/api';
import { exportToCsv, exportToExcel, exportToPdf } from '../lib/exports';
import { formatDateIN, formatPercentage, formatQuantity } from '../shared/formatters';

interface PercentageMetric {
  id: number;
  category: 'Sales & Contract' | 'Customer & Broker' | 'Financial & Commercial' | 'Corporate & Jute Industry';
  name: string;
  formula: string;
  numeratorLabel: string;
  numeratorValue: number;
  denominatorLabel: string;
  denominatorValue: number;
  unit: string;
  valuePct: number | null;
  dataSource: string;
  eligiblePopulation: string;
}

interface AnalyticsResponse {
  refreshedAt: string;
  reportingDate: string;
  metrics: PercentageMetric[];
}

const CATEGORIES = [
  'All 50 Metrics',
  'Sales & Contract',
  'Customer & Broker',
  'Financial & Commercial',
  'Corporate & Jute Industry',
] as const;

export function PercentageAnalytics() {
  const { selectedCompanyId, selectedMillId, can, user, theme } = useAuth();
  const [data, setData] = useState<AnalyticsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]>('All 50 Metrics');
  const [search, setSearch] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      const res = await apiGet<AnalyticsResponse>('/analytics/percentages', {
        companyId: selectedCompanyId !== 'ALL' ? selectedCompanyId : undefined,
        millId: selectedMillId !== 'ALL' ? selectedMillId : undefined,
      });
      setData(res);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedCompanyId, selectedMillId]);

  const filtered = useMemo(() => {
    if (!data) return [];
    const q = search.trim().toLowerCase();
    return data.metrics.filter((m) => {
      if (category !== 'All 50 Metrics' && m.category !== category) return false;
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        m.formula.toLowerCase().includes(q) ||
        String(m.id).includes(q) ||
        m.dataSource.toLowerCase().includes(q)
      );
    });
  }, [data, category, search]);

  const chartData = useMemo(
    () =>
      filtered
        .filter((m) => m.valuePct !== null && m.valuePct >= 0 && m.valuePct <= 150)
        .slice(0, 12)
        .map((m) => ({ code: `#${m.id}`, name: m.name, valuePct: m.valuePct })),
    [filtered]
  );

  const exportPayload = () => ({
    title: `Velora 50 Percentage Analytics (${category})`,
    subtitle: `Bally Jute Company Limited · Live SQL computation · Reporting Date: ${data?.reportingDate || ''}`,
    generatedBy: user?.full_name,
    fileName: 'Velora_50_Percentage_Analytics',
    columns: [
      { key: 'id', label: 'Req #' },
      { key: 'category', label: 'Category' },
      { key: 'name', label: 'KPI Name' },
      { key: 'valueFormatted', label: 'Value %', align: 'right' as const },
      { key: 'numeratorValue', label: 'Numerator', align: 'right' as const },
      { key: 'denominatorValue', label: 'Denominator', align: 'right' as const },
      { key: 'formula', label: 'Formula' },
      { key: 'dataSource', label: 'Data Source' },
    ],
    rows: filtered.map((m) => ({
      ...m,
      valueFormatted: formatPercentage(m.valuePct),
    })),
  });

  const axisColor = theme === 'dark' ? '#A8A29E' : '#57534E';
  const gridColor = theme === 'dark' ? '#2D293E' : '#EBDCE2';
  const tooltipBg = theme === 'dark' ? '#1F1926' : '#FFFFFF';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#1F1926] dark:text-[#F6F3F8] tracking-tight">
            50 Advanced Percentage Analytics (Req #121–#170)
          </h1>
          <p className="text-xs text-[#6E5F73] dark:text-[#8E7E94] mt-0.5">
            Computed from underlying SQL sums (never averaged percentages; zero denominators shown as N/A) ·{' '}
            {data ? `Refreshed ${formatDateIN(data.refreshedAt, true)}` : ''}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {can('BI_PERCENTAGES', 'export_excel') && (
            <button
              type="button"
              onClick={() => exportToExcel(exportPayload())}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#E5D5DC] dark:border-[#2D293E] bg-white dark:bg-[#1A1824] text-xs font-medium text-[#E6324B] dark:text-[#38BDF8]"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Excel</span>
            </button>
          )}
          {can('BI_PERCENTAGES', 'export_pdf') && (
            <button
              type="button"
              onClick={() => exportToPdf(exportPayload())}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#E5D5DC] dark:border-[#2D293E] bg-white dark:bg-[#1A1824] text-xs font-medium text-[#B91C1C] dark:text-red-400"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>PDF</span>
            </button>
          )}
          {can('BI_PERCENTAGES', 'export_csv') && (
            <button
              type="button"
              onClick={() => exportToCsv(exportPayload())}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#E5D5DC] dark:border-[#2D293E] bg-white dark:bg-[#1A1824] text-xs font-medium text-[#3B3042] dark:text-[#E7D7DF]"
            >
              <Download className="w-3.5 h-3.5" />
              <span>CSV</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => void load()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#E6324B] hover:bg-[#C81E45] text-white text-xs font-semibold"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Recalculate</span>
          </button>
        </div>
      </div>

      {/* Category Tabs & Search */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                category === cat
                  ? 'bg-[#E6324B] text-white'
                  : 'bg-white dark:bg-[#1A1824] border border-[#EBDCE2] dark:border-[#2D293E] text-[#5A4C60] dark:text-[#C5B9CE] hover:bg-[#FDF6F7] dark:hover:bg-[#252134]'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
        <div className="relative w-full sm:w-64">
          <Search className="w-4 h-4 text-[#8E7E94] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Filter KPIs by name, # or formula..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-3 py-1.5 rounded-lg border border-[#E5D5DC] dark:border-[#2D293E] bg-white dark:bg-[#1A1824] text-xs"
          />
        </div>
      </div>

      {/* Comparison Bar Chart */}
      {chartData.length > 0 && (
        <div className="p-5 rounded-xl bg-white dark:bg-[#1A1824] border border-[#EBDCE2] dark:border-[#2D293E]">
          <h2 className="text-sm font-bold text-[#1F1926] dark:text-[#F6F3F8] mb-3">KPI Comparison Snapshot ({category})</h2>
          <div className="h-52">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
                <XAxis dataKey="code" tick={{ fill: axisColor, fontSize: 11 }} />
                <YAxis tick={{ fill: axisColor, fontSize: 11 }} tickFormatter={(v) => `${v}%`} />
                <Tooltip
                  formatter={(v: unknown) => `${Number(v).toFixed(2)}%`}
                  contentStyle={{ backgroundColor: tooltipBg, borderColor: gridColor, fontSize: 12 }}
                  labelFormatter={(label) => {
                    const hit = chartData.find((c) => c.code === label);
                    return hit ? `${hit.code} · ${hit.name}` : String(label);
                  }}
                />
                <Bar dataKey="valuePct" fill="#C81E45" radius={[4, 4, 0, 0]} name="Percentage %" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* 50 Metrics Cards / Audit Table */}
      {loading && !data ? (
        <div className="py-12 text-center text-sm text-[#6E5F73]">Computing 50 SQL percentage formulas...</div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map((m) => (
            <div
              key={m.id}
              className="p-4 rounded-xl bg-white dark:bg-[#1A1824] border border-[#EBDCE2] dark:border-[#2D293E] flex flex-col justify-between"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-[11px] font-mono text-[#6E5F73] dark:text-[#8E7E94]">
                      #{m.id} · {m.category}
                    </div>
                    <h3 className="text-sm font-bold text-[#1F1926] dark:text-[#F6F3F8] mt-0.5">{m.name}</h3>
                  </div>
                  <div
                    className={`text-xl font-bold font-mono tabular-nums shrink-0 ${
                      m.valuePct === null
                        ? 'text-[#8E7E94]'
                        : m.valuePct < 0
                        ? 'text-[#B91C1C] dark:text-red-400'
                        : 'text-[#E6324B] dark:text-[#38BDF8]'
                    }`}
                  >
                    {formatPercentage(m.valuePct)}
                  </div>
                </div>

                <div className="mt-3 p-2.5 rounded-lg bg-[#FDF6F7] dark:bg-[#1F1926]/80 text-[11px] space-y-1">
                  <div className="flex justify-between gap-2">
                    <span className="text-[#6E5F73] truncate">{m.numeratorLabel}:</span>
                    <span className="font-mono tabular-nums font-semibold text-stone-800 dark:text-[#E7D7DF] shrink-0">
                      {formatQuantity(m.numeratorValue)} {m.unit}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[#6E5F73] truncate">{m.denominatorLabel}:</span>
                    <span className="font-mono tabular-nums font-semibold text-stone-800 dark:text-[#E7D7DF] shrink-0">
                      {formatQuantity(m.denominatorValue)} {m.unit}
                    </span>
                  </div>
                </div>
              </div>

              <div className="mt-3 pt-2.5 border-t border-stone-100 dark:border-[#2D293E] text-[11px] text-[#6E5F73] dark:text-[#8E7E94] space-y-0.5">
                <div>
                  <span className="font-semibold text-[#5A4C60] dark:text-[#C5B9CE]">Formula:</span> {m.formula}
                </div>
                <div>
                  <span className="font-semibold text-[#5A4C60] dark:text-[#C5B9CE]">Source:</span> {m.dataSource} · {m.eligiblePopulation}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
