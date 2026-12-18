import React, { useEffect, useMemo, useState } from 'react';
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertTriangle, Info, RefreshCw, TrendingUp } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiGet } from '../lib/api';
import { ERPFormSection, ErpBadge } from '../components/ErpFormPrimitives';
import { formatDateIN, formatINR, formatPercentage, formatQuantity } from '../shared/formatters';

interface ForecastResponse {
  refreshedAt: string;
  dataSufficiency: string;
  historicalPeriod: string;
  forecastPeriod: string;
  method: string;
  assumptions: string[];
  history: Array<{ period: string; qty_mt: number; sales_inr: number; collected_inr: number }>;
  forecastRows: Array<{
    period: string;
    projectedQtyMt: number;
    qtyLowMt: number;
    qtyHighMt: number;
    projectedSalesInr: number;
    salesLowInr: number;
    salesHighInr: number;
    projectedCollectionInr: number;
  }>;
  contractRisks: Array<{
    document_number: string;
    customer_name: string;
    product_name: string;
    pending_qty_mt: number;
    net_contract_qty_mt: number;
    valid_to: string;
    days_to_expiry: number;
    riskLevel: string;
  }>;
  paymentRisks: Array<{
    code: string;
    name: string;
    segment: string;
    credit_limit_inr: number;
    credit_exposure_inr: number;
    overdue_inr: number;
    total_ar_inr: number;
    creditUtilPct: number;
    riskLevel: string;
  }>;
}

export function ForecastingStudio() {
  const { selectedCompanyId, selectedMillId, numberMode, theme } = useAuth();
  const [data, setData] = useState<ForecastResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const res = await apiGet<ForecastResponse>('/analytics/forecasts', {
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

  const combinedSeries = useMemo(() => {
    if (!data) return [];
    const hist = data.history.map((h) => ({
      period: h.period,
      actualSales: h.sales_inr,
      projectedSales: null as number | null,
      bandLow: null as number | null,
      bandHigh: null as number | null,
    }));
    const proj = data.forecastRows.map((f) => ({
      period: `${f.period} (F)`,
      actualSales: null as number | null,
      projectedSales: f.projectedSalesInr,
      bandLow: f.salesLowInr,
      bandHigh: f.salesHighInr,
    }));
    return [...hist, ...proj];
  }, [data]);

  const axisColor = theme === 'dark' ? '#CBD5E1' : '#334155';
  const gridColor = theme === 'dark' ? '#334155' : '#CBD5E1';
  const tooltipBg = theme === 'dark' ? '#1E293B' : '#FFFFFF';
  const tooltipText = theme === 'dark' ? '#F8FAFC' : '#0F172A';

  if (loading && !data) {
    return <div className="py-16 text-center text-sm text-[var(--velora-ink-muted)]">Running statistical OLS trend models...</div>;
  }
  if (!data) return null;

  return (
    <div className="space-y-5">
      <div className="register-heading flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[var(--velora-ink)] tracking-tight">
            Statistical Sales Forecasting, Demand Planning &amp; Risk Analytics
          </h1>
          <p className="text-xs text-[var(--velora-ink-muted)] mt-0.5">
            {data.method} · {data.dataSufficiency}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="velora-btn-primary"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Re-run Model</span>
        </button>
      </div>

      {/* Model Transparency Card */}
      <ERPFormSection
        stepNumber={1}
        title="Model Governance & Assumptions"
        tone="lavender"
        icon={<Info className="w-3.5 h-3.5 text-[var(--velora-ocean)]" />}
        bodyClassName="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs"
      >
        <div>
          <div className="text-[11px] font-semibold uppercase text-[var(--velora-ink-muted)]">Historical Basis</div>
          <div className="mt-1 font-semibold text-[var(--velora-ink)]">{data.historicalPeriod}</div>
        </div>
        <div>
          <div className="text-[11px] font-semibold uppercase text-[var(--velora-ink-muted)]">Forecast Horizon</div>
          <div className="mt-1 font-semibold text-[var(--velora-ink)]">{data.forecastPeriod}</div>
        </div>
        <div>
          <div className="text-[11px] font-semibold uppercase text-[var(--velora-ink-muted)]">Model Assumptions</div>
          <ul className="mt-1 space-y-0.5 text-[var(--velora-ink-secondary)] list-disc list-inside">
            {data.assumptions.map((a, i) => (
              <li key={i}>{a}</li>
            ))}
          </ul>
        </div>
      </ERPFormSection>

      {/* Historical + Projected Chart */}
      <ERPFormSection
        stepNumber={2}
        title="Revenue Actuals vs 3-Month Statistical Projection"
        tone="coral"
        icon={<TrendingUp className="w-3.5 h-3.5 text-[var(--velora-coral)]" />}
      >
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={combinedSeries}>
              <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
              <XAxis dataKey="period" tick={{ fill: axisColor, fontSize: 11 }} />
              <YAxis tick={{ fill: axisColor, fontSize: 11 }} tickFormatter={(v) => `₹${(Number(v) / 100000).toFixed(0)}L`} />
              <Tooltip
                formatter={(val: unknown) => formatINR(Number(val), numberMode)}
                contentStyle={{ backgroundColor: tooltipBg, borderColor: gridColor, color: tooltipText, fontSize: 12, fontWeight: 600 }}
              />
              <Area type="monotone" dataKey="bandHigh" stroke="none" fill="#1D4ED8" fillOpacity={0.14} name="80% Upper Band" />
              <Line type="monotone" dataKey="actualSales" stroke="#1D4ED8" strokeWidth={2.5} dot={{ r: 4 }} name="Historical Actual" />
              <Line type="monotone" dataKey="projectedSales" stroke="#0E7490" strokeWidth={2.5} strokeDasharray="5 5" dot={{ r: 4 }} name="OLS Projected" />
            </ComposedChart>
          </ResponsiveContainer>
        </div>

        {/* Forecast Table */}
        {data.forecastRows.length > 0 && (
          <div className="mt-4 overflow-x-auto">
            <table className="workspace-data w-full text-xs">
              <thead>
                <tr className="border-b border-[var(--velora-border)] text-[11px] uppercase text-[var(--velora-ink-muted)]">
                  <th className="py-2 text-left">Forecast Month</th>
                  <th className="py-2 text-right">Demand Qty (MT)</th>
                  <th className="py-2 text-right">Qty 80% Range</th>
                  <th className="py-2 text-right">Projected Sales</th>
                  <th className="py-2 text-right">Projected Collection</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--velora-border)]/60">
                {data.forecastRows.map((f) => (
                  <tr key={f.period}>
                    <td className="py-2 font-mono font-semibold text-[var(--velora-ink)]">{f.period}</td>
                    <td className="py-2 text-right font-mono tabular-nums font-semibold text-[var(--velora-ink)]">{formatQuantity(f.projectedQtyMt)}</td>
                    <td className="py-2 text-right font-mono tabular-nums text-[var(--velora-ink-muted)]">
                      {formatQuantity(f.qtyLowMt)} – {formatQuantity(f.qtyHighMt)}
                    </td>
                    <td className="py-2 text-right font-mono tabular-nums font-semibold text-[var(--velora-ocean)]">
                      {formatINR(f.projectedSalesInr, numberMode)}
                    </td>
                    <td className="py-2 text-right font-mono tabular-nums text-[var(--velora-coral)]">
                      {formatINR(f.projectedCollectionInr, numberMode)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </ERPFormSection>

      {/* Risk Tables */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <ERPFormSection
          stepNumber={3}
          title="Contract Fulfilment Delay Risk"
          tone="rose"
          icon={<AlertTriangle className="w-3.5 h-3.5 text-[var(--velora-coral)]" />}
        >
          <div className="overflow-x-auto">
            <table className="workspace-data w-full text-xs">
              <thead>
                <tr className="border-b border-[var(--velora-border)] text-[11px] uppercase text-[var(--velora-ink-muted)]">
                  <th className="py-2 text-left">Contract / Customer</th>
                  <th className="py-2 text-right">Pending MT</th>
                  <th className="py-2 text-right">Valid To</th>
                  <th className="py-2 text-right">Risk</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--velora-border)]/60">
                {data.contractRisks.map((r) => (
                  <tr key={r.document_number}>
                    <td className="py-2">
                      <div className="font-mono font-semibold text-[var(--velora-ink)]">{r.document_number}</div>
                      <div className="text-[11px] text-[var(--velora-ink-muted)]">{r.customer_name}</div>
                    </td>
                    <td className="py-2 text-right font-mono tabular-nums">{formatQuantity(r.pending_qty_mt)}</td>
                    <td className="py-2 text-right font-mono tabular-nums">{formatDateIN(r.valid_to)}</td>
                    <td className="py-2 text-right">
                      <ErpBadge tone={r.riskLevel === 'Critical' || r.riskLevel === 'High' ? 'danger' : r.riskLevel === 'Medium' ? 'warning' : 'ocean'}>
                        {r.riskLevel}
                      </ErpBadge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </ERPFormSection>

        <ERPFormSection
          stepNumber={4}
          title="Customer Credit & Payment Risk"
          tone="ocean"
        >
          <div className="overflow-x-auto">
            <table className="workspace-data w-full text-xs">
              <thead>
                <tr className="border-b border-[var(--velora-border)] text-[11px] uppercase text-[var(--velora-ink-muted)]">
                  <th className="py-2 text-left">Customer</th>
                  <th className="py-2 text-right">Overdue AR</th>
                  <th className="py-2 text-right">Credit Util</th>
                  <th className="py-2 text-right">Risk</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--velora-border)]/60">
                {data.paymentRisks.map((p) => (
                  <tr key={p.code}>
                    <td className="py-2">
                      <div className="font-medium text-[var(--velora-ink)]">{p.name}</div>
                      <div className="text-[11px] text-[var(--velora-ink-muted)]">{p.segment} · Limit {formatINR(p.credit_limit_inr, numberMode)}</div>
                    </td>
                    <td className="py-2 text-right font-mono tabular-nums">{formatINR(p.overdue_inr, numberMode)}</td>
                    <td className="py-2 text-right font-mono tabular-nums">{formatPercentage(p.creditUtilPct)}</td>
                    <td className="py-2 text-right">
                      <ErpBadge tone={p.riskLevel === 'High' ? 'danger' : p.riskLevel === 'Medium' ? 'warning' : 'ocean'}>
                        {p.riskLevel}
                      </ErpBadge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </ERPFormSection>
      </div>
    </div>
  );
}
