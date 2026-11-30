import React, { useEffect, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowUpRight, RefreshCw, SlidersHorizontal } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiGet } from '../lib/api';
import { formatDateIN, formatINR, formatPercentage, formatQuantity } from '../shared/formatters';

interface DashboardData {
  refreshedAt: string;
  kpis: {
    salesQtyMt: number;
    salesValueInr: number;
    contractQtyMt: number;
    deliveredQtyMt: number;
    pendingQtyMt: number;
    overdueQtyMt: number;
    outstandingInr: number;
    overdueReceivableInr: number;
    paymentCollectionInr: number;
    targetValueInr: number;
    targetAchievementPct: number | null;
    contractFulfilmentPct: number | null;
    collectionPct: number | null;
    domesticSalesInr: number;
    exportSalesInr: number;
    govtSalesInr: number;
    pendingApprovalsCount: number;
    activeContractCount: number;
    invoiceCount: number;
  };
  channelMix: Array<{ channel: string; valueInr: number; sharePct: number | null }>;
  monthlyTrends: Array<{ month: string; qty_mt: number; sales_inr: number; domestic_inr: number; export_inr: number; govt_inr: number }>;
  millPerformance: Array<{ id: string; code: string; name: string; qty_mt: number; sales_inr: number; outstanding_inr: number }>;
  customerPerformance: Array<{ id: string; code: string; name: string; segment: string; qty_mt: number; sales_inr: number; outstanding_inr: number; credit_limit_inr: number }>;
  brokerPerformance: Array<{ id: string; code: string; name: string; contracted_qty_mt: number; delivered_qty_mt: number; contract_value_inr: number }>;
  productPerformance: Array<{ id: string; code: string; name: string; category: string; qty_mt: number; sales_inr: number }>;
}

const CHANNEL_COLORS = ['#C81E45', '#189AB4', '#D9468F'];

export function ExecutiveDashboard({ onNavigate }: { onNavigate: (route: string) => void }) {
  const { selectedCompanyId, selectedMillId, numberMode, theme } = useAuth();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showCustomise, setShowCustomise] = useState(false);
  const [widgets, setWidgets] = useState({
    trends: true,
    channels: true,
    receivables: true,
    customers: true,
    brokers: true,
    products: true,
  });

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiGet<DashboardData>('/dashboard/executive', {
        companyId: selectedCompanyId !== 'ALL' ? selectedCompanyId : undefined,
        millId: selectedMillId !== 'ALL' ? selectedMillId : undefined,
      });
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load executive dashboard.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedCompanyId, selectedMillId]);

  const axisColor = theme === 'dark' ? '#A8A29E' : '#57534E';
  const gridColor = theme === 'dark' ? '#2D293E' : '#EBDCE2';
  const tooltipBg = theme === 'dark' ? '#1F1926' : '#FFFFFF';

  if (loading && !data) {
    return <div className="py-16 text-center text-sm text-[#6E5F73]">Computing live Bally Jute commercial metrics...</div>;
  }
  if (error) {
    return <div className="p-6 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-sm text-red-700 dark:text-red-300">{error}</div>;
  }
  if (!data) return null;

  const { kpis } = data;

  const primaryKpis = [
    {
      label: 'Total Sales Value',
      value: formatINR(kpis.salesValueInr, numberMode),
      sub: `${formatQuantity(kpis.salesQtyMt, 'MT')} · ${kpis.invoiceCount} invoices`,
      route: '/finance/invoices',
    },
    {
      label: 'Booked Contract Volume',
      value: formatQuantity(kpis.contractQtyMt, 'MT'),
      sub: `Delivered ${formatQuantity(kpis.deliveredQtyMt, 'MT')} · Fulfilment ${formatPercentage(kpis.contractFulfilmentPct)}`,
      route: '/contracts/sales-contracts',
    },
    {
      label: 'Pending / Overdue Contracts',
      value: formatQuantity(kpis.pendingQtyMt, 'MT'),
      sub: `Overdue past validity: ${formatQuantity(kpis.overdueQtyMt, 'MT')}`,
      tone: kpis.overdueQtyMt > 0 ? 'warn' : 'neutral',
      route: '/contracts/sales-contracts',
    },
    {
      label: 'Outstanding Receivables',
      value: formatINR(kpis.outstandingInr, numberMode),
      sub: `Overdue AR: ${formatINR(kpis.overdueReceivableInr, numberMode)}`,
      tone: kpis.overdueReceivableInr > 0 ? 'danger' : 'neutral',
      route: '/finance/receipts',
    },
    {
      label: 'Payment Collection',
      value: formatINR(kpis.paymentCollectionInr, numberMode),
      sub: `Collection efficiency: ${formatPercentage(kpis.collectionPct)}`,
      tone: 'good',
      route: '/finance/receipts',
    },
    {
      label: 'Sales Target Achievement',
      value: formatPercentage(kpis.targetAchievementPct),
      sub: `Mill Target: ${formatINR(kpis.targetValueInr, numberMode)} · ${kpis.pendingApprovalsCount} pending approvals`,
      route: '/executive/targets',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#1F1926] dark:text-[#F6F3F8] tracking-tight">Executive Sales Dashboard</h1>
          <p className="text-xs text-[#6E5F73] dark:text-[#8E7E94] mt-0.5">
            Bally Jute Company Limited · Live SQL commercial metrics · Last refreshed {formatDateIN(data.refreshedAt, true)}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowCustomise((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E5D5DC] dark:border-[#2D293E] bg-white dark:bg-[#1A1824] text-xs font-medium text-[#3B3042] dark:text-[#E7D7DF] hover:bg-[#FDF6F7] dark:hover:bg-[#252134] whitespace-nowrap"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Widgets</span>
          </button>
          <button
            type="button"
            onClick={() => void load()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#E6324B] hover:bg-[#C81E45] text-white text-xs font-semibold whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Widget Customiser */}
      {showCustomise && (
        <div className="p-4 rounded-xl bg-white dark:bg-[#1A1824] border border-[#EBDCE2] dark:border-[#2D293E] flex flex-wrap items-center gap-4 text-xs">
          <span className="font-semibold text-[#3B3042] dark:text-[#E7D7DF]">Visible Panels:</span>
          {(Object.keys(widgets) as Array<keyof typeof widgets>).map((k) => (
            <label key={k} className="inline-flex items-center gap-1.5 cursor-pointer capitalize">
              <input
                type="checkbox"
                checked={widgets[k]}
                onChange={() => setWidgets((prev) => ({ ...prev, [k]: !prev[k] }))}
                className="rounded border-[#E5D5DC] accent-[#E6324B]"
              />
              <span>{k}</span>
            </label>
          ))}
        </div>
      )}

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
        {primaryKpis.map((item) => (
          <button
            key={item.label}
            type="button"
            onClick={() => onNavigate(item.route)}
            className="text-left p-5 rounded-xl bg-white dark:bg-[#1A1824] border border-[#EBDCE2] dark:border-[#2D293E] hover:border-[#E6324B]/50 dark:hover:border-[#E6324B]/60 transition-colors group"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#6E5F73] dark:text-[#8E7E94]">
                {item.label}
              </span>
              <ArrowUpRight className="w-4 h-4 text-[#8E7E94] group-hover:text-[#E6324B] dark:group-hover:text-[#FB7185] transition-colors shrink-0" />
            </div>
            <div
              className={`mt-2 text-2xl font-bold font-mono tabular-nums tracking-tight ${
                item.tone === 'danger'
                  ? 'text-[#B91C1C] dark:text-red-400'
                  : item.tone === 'warn'
                  ? 'text-[#189AB4] dark:text-amber-400'
                  : item.tone === 'good'
                  ? 'text-[#E6324B] dark:text-[#38BDF8]'
                  : 'text-[#1F1926] dark:text-[#F6F3F8]'
              }`}
            >
              {item.value}
            </div>
            <div className="mt-1.5 text-xs text-[#6E5F73] dark:text-[#8E7E94]">{item.sub}</div>
          </button>
        ))}
      </div>

      {/* Charts Row 1: Monthly Sales Trend + Channel Mix */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {widgets.trends && (
          <div className="lg:col-span-2 p-5 rounded-xl bg-white dark:bg-[#1A1824] border border-[#EBDCE2] dark:border-[#2D293E]">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-sm font-bold text-[#1F1926] dark:text-[#F6F3F8]">Monthly Sales Revenue Trend</h2>
                <p className="text-xs text-[#6E5F73] dark:text-[#8E7E94]">Posted invoice revenue split by trade channel</p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('/analytics/percentages')}
                className="text-xs font-medium text-[#E6324B] dark:text-[#38BDF8] hover:underline whitespace-nowrap"
              >
                50 Percentage KPIs
              </button>
            </div>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data.monthlyTrends}>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
                  <XAxis dataKey="month" tick={{ fill: axisColor, fontSize: 11 }} />
                  <YAxis
                    tick={{ fill: axisColor, fontSize: 11 }}
                    tickFormatter={(v) => `₹${(Number(v) / 100000).toFixed(0)}L`}
                  />
                  <Tooltip
                    formatter={(val: unknown) => formatINR(Number(val), numberMode)}
                    contentStyle={{
                      backgroundColor: tooltipBg,
                      borderColor: gridColor,
                      fontSize: 12,
                    }}
                  />
                  <Area type="monotone" dataKey="domestic_inr" stackId="1" stroke="#C81E45" fill="#C81E45" fillOpacity={0.25} name="Domestic" />
                  <Area type="monotone" dataKey="export_inr" stackId="1" stroke="#189AB4" fill="#189AB4" fillOpacity={0.25} name="Export" />
                  <Area type="monotone" dataKey="govt_inr" stackId="1" stroke="#D9468F" fill="#D9468F" fillOpacity={0.25} name="Government" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}

        {widgets.channels && (
          <div className="p-5 rounded-xl bg-white dark:bg-[#1A1824] border border-[#EBDCE2] dark:border-[#2D293E] flex flex-col">
            <h2 className="text-sm font-bold text-[#1F1926] dark:text-[#F6F3F8]">Domestic · Export · Govt Mix</h2>
            <p className="text-xs text-[#6E5F73] dark:text-[#8E7E94]">Share of invoiced revenue</p>
            <div className="h-48 mt-2">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={data.channelMix} dataKey="valueInr" nameKey="channel" innerRadius={48} outerRadius={76} paddingAngle={3}>
                    {data.channelMix.map((entry, idx) => (
                      <Cell key={entry.channel} fill={CHANNEL_COLORS[idx % CHANNEL_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(val: unknown) => formatINR(Number(val), numberMode)}
                    contentStyle={{ backgroundColor: tooltipBg, borderColor: gridColor, fontSize: 12 }}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="mt-auto space-y-2 pt-2 border-t border-[#EBDCE2] dark:border-[#2D293E]">
              {data.channelMix.map((c, idx) => (
                <div key={c.channel} className="flex items-center justify-between text-xs">
                  <span className="flex items-center gap-2 text-[#3B3042] dark:text-[#C5B9CE]">
                    <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ backgroundColor: CHANNEL_COLORS[idx % CHANNEL_COLORS.length] }} />
                    <span>{c.channel}</span>
                  </span>
                  <span className="font-mono tabular-nums font-semibold text-[#1F1926] dark:text-[#F6F3F8]">
                    {formatINR(c.valueInr, numberMode)} · {formatPercentage(c.sharePct)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Bally Jute Mill Sales vs Receivables & Product Performance */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {widgets.receivables && (
          <div className="p-5 rounded-xl bg-white dark:bg-[#1A1824] border border-[#EBDCE2] dark:border-[#2D293E]">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-sm font-bold text-[#1F1926] dark:text-[#F6F3F8]">Bally Jute Mill Sales vs Receivables</h2>
                <p className="text-xs text-[#6E5F73] dark:text-[#8E7E94]">Invoiced revenue vs open customer receivables</p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('/inventory/bales')}
                className="text-xs font-medium text-[#E6324B] dark:text-[#38BDF8] hover:underline"
              >
                Bale Register
              </button>
            </div>
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.millPerformance}>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
                  <XAxis dataKey="code" tick={{ fill: axisColor, fontSize: 11 }} />
                  <YAxis tick={{ fill: axisColor, fontSize: 11 }} tickFormatter={(v) => `₹${(Number(v) / 100000).toFixed(0)}L`} />
                  <Tooltip
                    formatter={(val: unknown) => formatINR(Number(val), numberMode)}
                    contentStyle={{ backgroundColor: tooltipBg, borderColor: gridColor, fontSize: 12 }}
                  />
                  <Bar dataKey="sales_inr" fill="#C81E45" name="Invoiced Sales" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="outstanding_inr" fill="#189AB4" name="Outstanding AR" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}

        {widgets.products && (
          <div className="p-5 rounded-xl bg-white dark:bg-[#1A1824] border border-[#EBDCE2] dark:border-[#2D293E]">
            <div className="flex items-center justify-between mb-3">
              <div>
                <h2 className="text-sm font-bold text-[#1F1926] dark:text-[#F6F3F8]">Jute Product Line Performance</h2>
                <p className="text-xs text-[#6E5F73] dark:text-[#8E7E94]">Top billed jute SKUs by tonnage &amp; revenue</p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('/jute/workbench')}
                className="text-xs font-medium text-[#E6324B] dark:text-[#38BDF8] hover:underline"
              >
                Jute Desk
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-[#EBDCE2] dark:border-[#2D293E] text-[11px] uppercase text-[#6E5F73]">
                    <th className="py-2 text-left font-semibold">SKU / Product</th>
                    <th className="py-2 text-left font-semibold">Category</th>
                    <th className="py-2 text-right font-semibold">Billed MT</th>
                    <th className="py-2 text-right font-semibold">Sales Value</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F3E7EC] dark:divide-[#2D293E]/80">
                  {data.productPerformance.map((p) => (
                    <tr key={p.id}>
                      <td className="py-2.5 pr-2 font-medium text-[#1F1926] dark:text-[#F6F3F8]">
                        {p.name}
                        <span className="ml-1.5 font-mono text-[10px] text-[#8E7E94]">{p.code}</span>
                      </td>
                      <td className="py-2.5 pr-2 text-[#5A4C60] dark:text-[#8E7E94]">{p.category}</td>
                      <td className="py-2.5 text-right font-mono tabular-nums">{formatQuantity(p.qty_mt)}</td>
                      <td className="py-2.5 text-right font-mono tabular-nums font-semibold">{formatINR(p.sales_inr, numberMode)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Customer & Broker Rankings */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {widgets.customers && (
          <div className="p-5 rounded-xl bg-white dark:bg-[#1A1824] border border-[#EBDCE2] dark:border-[#2D293E]">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-bold text-[#1F1926] dark:text-[#F6F3F8]">Top Customer Accounts</h2>
              <button
                type="button"
                onClick={() => onNavigate('/master/customers')}
                className="text-xs font-medium text-[#E6324B] dark:text-[#38BDF8] hover:underline"
              >
                All Customers
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-[#EBDCE2] dark:border-[#2D293E] text-[11px] uppercase text-[#6E5F73]">
                    <th className="py-2 text-left font-semibold">Customer</th>
                    <th className="py-2 text-left font-semibold">Channel</th>
                    <th className="py-2 text-right font-semibold">Billed</th>
                    <th className="py-2 text-right font-semibold">Outstanding</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F3E7EC] dark:divide-[#2D293E]/80">
                  {data.customerPerformance.map((c) => (
                    <tr key={c.id}>
                      <td className="py-2.5 pr-2 font-medium text-[#1F1926] dark:text-[#F6F3F8]">{c.name}</td>
                      <td className="py-2.5 pr-2 text-[#6E5F73] dark:text-[#8E7E94]">{c.segment}</td>
                      <td className="py-2.5 text-right font-mono tabular-nums font-semibold">{formatINR(c.sales_inr, numberMode)}</td>
                      <td className={`py-2.5 text-right font-mono tabular-nums ${c.outstanding_inr > 0 ? 'text-[#189AB4] dark:text-amber-400 font-semibold' : 'text-[#8E7E94]'}`}>
                        {formatINR(c.outstanding_inr, numberMode)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {widgets.brokers && (
          <div className="p-5 rounded-xl bg-white dark:bg-[#1A1824] border border-[#EBDCE2] dark:border-[#2D293E]">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-bold text-[#1F1926] dark:text-[#F6F3F8]">Broker Contract Performance</h2>
              <button
                type="button"
                onClick={() => onNavigate('/brokerage/settlements')}
                className="text-xs font-medium text-[#E6324B] dark:text-[#38BDF8] hover:underline"
              >
                Brokerage Ledger
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-[#EBDCE2] dark:border-[#2D293E] text-[11px] uppercase text-[#6E5F73]">
                    <th className="py-2 text-left font-semibold">Broker Firm</th>
                    <th className="py-2 text-right font-semibold">Booked MT</th>
                    <th className="py-2 text-right font-semibold">Delivered MT</th>
                    <th className="py-2 text-right font-semibold">Contract Value</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F3E7EC] dark:divide-[#2D293E]/80">
                  {data.brokerPerformance.map((b) => (
                    <tr key={b.id}>
                      <td className="py-2.5 pr-2 font-medium text-[#1F1926] dark:text-[#F6F3F8]">{b.name}</td>
                      <td className="py-2.5 text-right font-mono tabular-nums">{formatQuantity(b.contracted_qty_mt)}</td>
                      <td className="py-2.5 text-right font-mono tabular-nums text-[#E6324B] dark:text-[#38BDF8]">{formatQuantity(b.delivered_qty_mt)}</td>
                      <td className="py-2.5 text-right font-mono tabular-nums font-semibold">{formatINR(b.contract_value_inr, numberMode)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
