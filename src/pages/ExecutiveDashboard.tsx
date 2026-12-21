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
import { IndianRupee, FileSignature, Clock3, Receipt, Wallet, Target, ArrowUpRight, RefreshCw, SlidersHorizontal } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiGet } from '../lib/api';
import { ERPFormSection } from '../components/ErpFormPrimitives';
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

const CHANNEL_COLORS = ['#8960E8', '#089F95', '#EA8C39'];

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

  const axisColor = theme === 'dark' ? '#CBD5E1' : '#334155';
  const gridColor = theme === 'dark' ? '#334155' : '#CBD5E1';
  const tooltipBg = theme === 'dark' ? '#1E293B' : '#FFFFFF';
  const tooltipText = theme === 'dark' ? '#F8FAFC' : '#0F172A';

  if (loading && !data) {
    return <div className="py-16 text-center text-sm text-[var(--velora-ink-muted)]">Computing live Bally Jute commercial metrics...</div>;
  }
  if (error) {
    return <div className="p-5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-sm text-rose-700 dark:text-rose-300">{error}</div>;
  }
  if (!data) return null;

  const { kpis } = data;

  const primaryKpis = [
    {
      Icon: IndianRupee,
      label: 'Total Sales Value',
      value: formatINR(kpis.salesValueInr, numberMode),
      sub: `${formatQuantity(kpis.salesQtyMt, 'MT')} · ${kpis.invoiceCount} invoices`,
      route: '/finance/invoices',
    },
    {
      Icon: FileSignature,
      label: 'Booked Contract Volume',
      value: formatQuantity(kpis.contractQtyMt, 'MT'),
      sub: `Delivered ${formatQuantity(kpis.deliveredQtyMt, 'MT')} · Fulfilment ${formatPercentage(kpis.contractFulfilmentPct)}`,
      route: '/contracts/sales-contracts',
    },
    {
      Icon: Clock3,
      label: 'Pending / Overdue Contracts',
      value: formatQuantity(kpis.pendingQtyMt, 'MT'),
      sub: `Overdue past validity: ${formatQuantity(kpis.overdueQtyMt, 'MT')}`,
      tone: kpis.overdueQtyMt > 0 ? 'warn' : 'neutral',
      route: '/contracts/sales-contracts',
    },
    {
      Icon: Receipt,
      label: 'Outstanding Receivables',
      value: formatINR(kpis.outstandingInr, numberMode),
      sub: `Overdue AR: ${formatINR(kpis.overdueReceivableInr, numberMode)}`,
      tone: kpis.overdueReceivableInr > 0 ? 'danger' : 'neutral',
      route: '/finance/receipts',
    },
    {
      Icon: Wallet,
      label: 'Payment Collection',
      value: formatINR(kpis.paymentCollectionInr, numberMode),
      sub: `Collection efficiency: ${formatPercentage(kpis.collectionPct)}`,
      tone: 'good',
      route: '/finance/receipts',
    },
    {
      Icon: Target,
      label: 'Sales Target Achievement',
      value: formatPercentage(kpis.targetAchievementPct),
      sub: `Mill Target: ${formatINR(kpis.targetValueInr, numberMode)} · ${kpis.pendingApprovalsCount} pending approvals`,
      route: '/executive/targets',
    },
  ];

  return (
    <div className="space-y-3.5">
      {/* Page Header */}
      <div className="mill-heading">
        <div className="mill-banner">
          <div className="min-w-0">
            <div className="mill-eyebrow">Bally Jute Company Limited</div>
            <h1 className="text-lg font-bold text-[var(--velora-ink-strong)] tracking-tight leading-tight">Executive Sales Dashboard</h1>
            <p className="text-[11px] font-medium text-[var(--velora-ink-secondary)] mt-0.5">
              Last refreshed {formatDateIN(data.refreshedAt, true)}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowCustomise((v) => !v)}
              className="velora-btn-outline"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Widgets</span>
            </button>
            <button
              type="button"
              onClick={() => void load()}
              className="velora-btn-primary"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>
        </div>
      </div>

      {/* Widget Customiser */}
      {showCustomise && (
        <ERPFormSection title="Visible Dashboard Panels" tone="lavender" bodyClassName="flex flex-wrap items-center gap-4 text-xs">
          {(Object.keys(widgets) as Array<keyof typeof widgets>).map((k) => (
            <label key={k} className="inline-flex items-center gap-1.5 cursor-pointer capitalize text-[var(--velora-ink)] font-medium">
              <input
                type="checkbox"
                checked={widgets[k]}
                onChange={() => setWidgets((prev) => ({ ...prev, [k]: !prev[k] }))}
                className="rounded border-[var(--velora-border-strong)] accent-[var(--velora-primary)]"
              />
              <span>{k}</span>
            </label>
          ))}
        </ERPFormSection>
      )}

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2.5">
        {primaryKpis.map((item) => (
          <button
            key={item.label}
            type="button"
            onClick={() => onNavigate(item.route)}
            className="metric-card executive-metric text-left group"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="metric-title">
                <span className="metric-symbol"><item.Icon size={15} /></span>
                {item.label}
              </span>
              <ArrowUpRight className="w-3.5 h-3.5 text-[var(--velora-ink-muted)] group-hover:text-[var(--velora-primary)] transition-colors shrink-0" />
            </div>
            <div
              className={`metric-number ${
                item.tone === 'danger'
                  ? 'text-red-700 dark:text-red-400'
                  : item.tone === 'warn'
                  ? 'text-amber-700 dark:text-amber-300'
                  : item.tone === 'good'
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-[var(--velora-ink-strong)]'
              }`}
            >
              {item.value}
            </div>
            <div className="metric-caption">{item.sub}</div>
          </button>
        ))}
      </div>

      {/* Charts Row 1: Monthly Sales Trend + Channel Mix */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
        {widgets.trends && (
          <ERPFormSection
            stepNumber={1}
            title="Monthly Sales Revenue Trend"
            subtitle="Posted invoice revenue split by trade channel"
            tone="coral"
            className="lg:col-span-2"
            rightSlot={
              <button
                type="button"
                onClick={() => onNavigate('/analytics/percentages')}
                className="text-xs font-semibold text-[var(--velora-coral)] hover:underline whitespace-nowrap"
              >
                50 Percentage KPIs
              </button>
            }
          >
            <div className="h-56">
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
                      color: tooltipText,
                      fontSize: 12,
                      fontWeight: 600,
                    }}
                  />
                  <Area type="monotone" dataKey="domestic_inr" stackId="1" stroke="#8960E8" fill="#8960E8" fillOpacity={0.22} name="Domestic" />
                  <Area type="monotone" dataKey="export_inr" stackId="1" stroke="#089F95" fill="#089F95" fillOpacity={0.22} name="Export" />
                  <Area type="monotone" dataKey="govt_inr" stackId="1" stroke="#EA8C39" fill="#EA8C39" fillOpacity={0.22} name="Government" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </ERPFormSection>
        )}

        {widgets.channels && (
          <ERPFormSection
            stepNumber={2}
            title="Domestic · Export · Govt Mix"
            subtitle="Share of invoiced revenue"
            tone="ocean"
            bodyClassName="flex flex-col"
          >
            <div className="h-48">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={data.channelMix} dataKey="valueInr" nameKey="channel" innerRadius={48} outerRadius={76} paddingAngle={3}>
                    {data.channelMix.map((entry, idx) => (
                      <Cell key={entry.channel} fill={CHANNEL_COLORS[idx % CHANNEL_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(val: unknown) => formatINR(Number(val), numberMode)}
                    contentStyle={{ backgroundColor: tooltipBg, borderColor: gridColor, color: tooltipText, fontSize: 12, fontWeight: 600 }}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="mt-2 space-y-2 pt-2 border-t border-[var(--velora-border)]">
              {data.channelMix.map((c, idx) => (
                <div key={c.channel} className="flex items-center justify-between text-xs">
                  <span className="flex items-center gap-2 text-[var(--velora-ink-secondary)]">
                    <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ backgroundColor: CHANNEL_COLORS[idx % CHANNEL_COLORS.length] }} />
                    <span>{c.channel}</span>
                  </span>
                  <span className="font-mono tabular-nums font-semibold text-[var(--velora-ink)]">
                    {formatINR(c.valueInr, numberMode)} · {formatPercentage(c.sharePct)}
                  </span>
                </div>
              ))}
            </div>
          </ERPFormSection>
        )}
      </div>

      {/* Bally Jute Mill Sales vs Receivables & Product Performance */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        {widgets.receivables && (
          <ERPFormSection
            stepNumber={3}
            title="Bally Jute Mill Sales vs Receivables"
            subtitle="Invoiced revenue vs open customer receivables"
            tone="rose"
            rightSlot={
              <button
                type="button"
                onClick={() => onNavigate('/inventory/bales')}
                className="text-xs font-semibold text-[var(--velora-coral)] hover:underline"
              >
                Bale Register
              </button>
            }
          >
            <div className="h-52">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.millPerformance}>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
                  <XAxis dataKey="code" tick={{ fill: axisColor, fontSize: 11 }} />
                  <YAxis tick={{ fill: axisColor, fontSize: 11 }} tickFormatter={(v) => `₹${(Number(v) / 100000).toFixed(0)}L`} />
                  <Tooltip
                    formatter={(val: unknown) => formatINR(Number(val), numberMode)}
                    contentStyle={{ backgroundColor: tooltipBg, borderColor: gridColor, color: tooltipText, fontSize: 12, fontWeight: 600 }}
                  />
                  <Bar dataKey="sales_inr" fill="#8960E8" name="Invoiced Sales" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="outstanding_inr" fill="#089F95" name="Outstanding AR" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </ERPFormSection>
        )}

        {widgets.products && (
          <ERPFormSection
            stepNumber={4}
            title="Jute Product Line Performance"
            subtitle="Top billed jute SKUs by tonnage & revenue"
            tone="lavender"
            rightSlot={
              <button
                type="button"
                onClick={() => onNavigate('/jute/workbench')}
                className="text-xs font-semibold text-[var(--velora-ocean)] hover:underline"
              >
                Jute Desk
              </button>
            }
          >
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-[var(--velora-border-strong)] text-[11px] uppercase text-[var(--velora-ink-secondary)]">
                    <th className="py-1.5 text-left font-bold">SKU / Product</th>
                    <th className="py-1.5 text-left font-bold">Category</th>
                    <th className="py-1.5 text-right font-bold">Billed MT</th>
                    <th className="py-1.5 text-right font-bold">Sales Value</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--velora-border)]/60">
                  {data.productPerformance.map((p) => (
                    <tr key={p.id}>
                      <td className="py-1.5 pr-2 font-medium text-[var(--velora-ink)]">
                        {p.name}
                        <span className="ml-1.5 font-mono text-[10px] text-[var(--velora-ink-muted)]">{p.code}</span>
                      </td>
                      <td className="py-1.5 pr-2 text-[var(--velora-ink-muted)]">{p.category}</td>
                      <td className="py-1.5 text-right font-mono tabular-nums">{formatQuantity(p.qty_mt)}</td>
                      <td className="py-1.5 text-right font-mono tabular-nums font-semibold text-[var(--velora-ink)]">
                        {formatINR(p.sales_inr, numberMode)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </ERPFormSection>
        )}
      </div>

      {/* Customer & Broker Rankings */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        {widgets.customers && (
          <ERPFormSection
            stepNumber={5}
            title="Top Customer Accounts"
            tone="coral"
            rightSlot={
              <button
                type="button"
                onClick={() => onNavigate('/master/customers')}
                className="text-xs font-semibold text-[var(--velora-coral)] hover:underline"
              >
                All Customers
              </button>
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
                  {data.customerPerformance.map((c) => (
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
                  ))}
                </tbody>
              </table>
            </div>
          </ERPFormSection>
        )}

        {widgets.brokers && (
          <ERPFormSection
            stepNumber={6}
            title="Broker Contract Performance"
            tone="ocean"
            rightSlot={
              <button
                type="button"
                onClick={() => onNavigate('/brokerage/settlements')}
                className="text-xs font-semibold text-[var(--velora-ocean)] hover:underline"
              >
                Brokerage Ledger
              </button>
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
                  {data.brokerPerformance.map((b) => (
                    <tr key={b.id}>
                      <td className="py-1.5 pr-2 font-medium text-[var(--velora-ink)]">{b.name}</td>
                      <td className="py-1.5 text-right font-mono tabular-nums">{formatQuantity(b.contracted_qty_mt)}</td>
                      <td className="py-1.5 text-right font-mono tabular-nums text-[var(--velora-coral)]">{formatQuantity(b.delivered_qty_mt)}</td>
                      <td className="py-1.5 text-right font-mono tabular-nums font-semibold text-[var(--velora-ink)]">
                        {formatINR(b.contract_value_inr, numberMode)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </ERPFormSection>
        )}
      </div>
    </div>
  );
}
