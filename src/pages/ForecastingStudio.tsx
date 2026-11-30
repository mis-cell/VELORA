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

  const axisColor = theme === 'dark' ? '#A8A29E' : '#57534E';
  const gridColor = theme === 'dark' ? '#2D293E' : '#EBDCE2';
  const tooltipBg = theme === 'dark' ? '#1F1926' : '#FFFFFF';

  if (loading && !data) {
    return <div className="py-16 text-center text-sm text-[#6E5F73]">Running statistical OLS trend models...</div>;
  }
  if (!data) return null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#1F1926] dark:text-[#F6F3F8] tracking-tight">
            Statistical Sales Forecasting, Demand Planning &amp; Risk Analytics
          </h1>
          <p className="text-xs text-[#6E5F73] dark:text-[#8E7E94] mt-0.5">
            {data.method} · {data.dataSufficiency}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#E6324B] hover:bg-[#C81E45] text-white text-xs font-semibold"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Re-run Model</span>
        </button>
      </div>

      {/* Model Transparency Card */}
      <div className="p-4 rounded-xl bg-white dark:bg-[#1A1824] border border-[#EBDCE2] dark:border-[#2D293E] grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
        <div>
          <div className="text-[11px] font-semibold uppercase text-[#6E5F73]">Historical Basis</div>
          <div className="mt-1 font-semibold text-[#1F1926] dark:text-[#F6F3F8]">{data.historicalPeriod}</div>
        </div>
        <div>
          <div className="text-[11px] font-semibold uppercase text-[#6E5F73]">Forecast Horizon</div>
          <div className="mt-1 font-semibold text-[#1F1926] dark:text-[#F6F3F8]">{data.forecastPeriod}</div>
        </div>
        <div>
          <div className="text-[11px] font-semibold uppercase text-[#6E5F73] flex items-center gap-1">
            <Info className="w-3.5 h-3.5 text-[#E6324B] dark:text-[#38BDF8]" />
            <span>Model Assumptions</span>
          </div>
          <ul className="mt-1 space-y-0.5 text-[#5A4C60] dark:text-[#8E7E94] list-disc list-inside">
            {data.assumptions.map((a, i) => (
              <li key={i}>{a}</li>
            ))}
          </ul>
        </div>
      </div>

      {/* Historical + Projected Chart */}
      <div className="p-5 rounded-xl bg-white dark:bg-[#1A1824] border border-[#EBDCE2] dark:border-[#2D293E]">
        <div className="flex items-center gap-2 mb-4">
          <TrendingUp className="w-4 h-4 text-[#E6324B] dark:text-[#38BDF8]" />
          <h2 className="text-sm font-bold text-[#1F1926] dark:text-[#F6F3F8]">Revenue Actuals vs 3-Month Statistical Projection</h2>
        </div>
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={combinedSeries}>
              <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
              <XAxis dataKey="period" tick={{ fill: axisColor, fontSize: 11 }} />
              <YAxis tick={{ fill: axisColor, fontSize: 11 }} tickFormatter={(v) => `₹${(Number(v) / 100000).toFixed(0)}L`} />
              <Tooltip
                formatter={(val: unknown) => formatINR(Number(val), numberMode)}
                contentStyle={{ backgroundColor: tooltipBg, borderColor: gridColor, fontSize: 12 }}
              />
              <Area type="monotone" dataKey="bandHigh" stroke="none" fill="#D9468F" fillOpacity={0.14} name="80% Upper Band" />
              <Line type="monotone" dataKey="actualSales" stroke="#C81E45" strokeWidth={2.5} dot={{ r: 4 }} name="Historical Actual" />
              <Line type="monotone" dataKey="projectedSales" stroke="#189AB4" strokeWidth={2.5} strokeDasharray="5 5" dot={{ r: 4 }} name="OLS Projected" />
            </ComposedChart>
          </ResponsiveContainer>
        </div>

        {/* Forecast Table */}
        {data.forecastRows.length > 0 && (
          <div className="mt-5 overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-[#EBDCE2] dark:border-[#2D293E] text-[11px] uppercase text-[#6E5F73]">
                  <th className="py-2 text-left">Forecast Month</th>
                  <th className="py-2 text-right">Demand Qty (MT)</th>
                  <th className="py-2 text-right">Qty 80% Range</th>
                  <th className="py-2 text-right">Projected Sales</th>
                  <th className="py-2 text-right">Projected Collection</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F3E7EC] dark:divide-[#2D293E]">
                {data.forecastRows.map((f) => (
                  <tr key={f.period}>
                    <td className="py-2.5 font-mono font-semibold">{f.period}</td>
                    <td className="py-2.5 text-right font-mono tabular-nums font-semibold">{formatQuantity(f.projectedQtyMt)}</td>
                    <td className="py-2.5 text-right font-mono tabular-nums text-[#6E5F73]">
                      {formatQuantity(f.qtyLowMt)} – {formatQuantity(f.qtyHighMt)}
                    </td>
                    <td className="py-2.5 text-right font-mono tabular-nums font-semibold text-[#189AB4] dark:text-amber-400">
                      {formatINR(f.projectedSalesInr, numberMode)}
                    </td>
                    <td className="py-2.5 text-right font-mono tabular-nums text-[#E6324B] dark:text-[#38BDF8]">
                      {formatINR(f.projectedCollectionInr, numberMode)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Risk Tables */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="p-5 rounded-xl bg-white dark:bg-[#1A1824] border border-[#EBDCE2] dark:border-[#2D293E]">
          <h2 className="text-sm font-bold text-[#1F1926] dark:text-[#F6F3F8] flex items-center gap-2 mb-3">
            <AlertTriangle className="w-4 h-4 text-[#189AB4]" />
            <span>Contract Fulfilment Delay Risk</span>
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-[#EBDCE2] dark:border-[#2D293E] text-[11px] uppercase text-[#6E5F73]">
                  <th className="py-2 text-left">Contract / Customer</th>
                  <th className="py-2 text-right">Pending MT</th>
                  <th className="py-2 text-right">Valid To</th>
                  <th className="py-2 text-right">Risk</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F3E7EC] dark:divide-[#2D293E]">
                {data.contractRisks.map((r) => (
                  <tr key={r.document_number}>
                    <td className="py-2.5">
                      <div className="font-mono font-semibold">{r.document_number}</div>
                      <div className="text-[11px] text-[#6E5F73]">{r.customer_name}</div>
                    </td>
                    <td className="py-2.5 text-right font-mono">{formatQuantity(r.pending_qty_mt)}</td>
                    <td className="py-2.5 text-right font-mono">{formatDateIN(r.valid_to)}</td>
                    <td className={`py-2.5 text-right font-semibold ${r.riskLevel === 'Critical' || r.riskLevel === 'High' ? 'text-[#B91C1C] dark:text-red-400' : r.riskLevel === 'Medium' ? 'text-[#189AB4] dark:text-amber-400' : 'text-[#E6324B] dark:text-[#38BDF8]'}`}>
                      {r.riskLevel}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="p-5 rounded-xl bg-white dark:bg-[#1A1824] border border-[#EBDCE2] dark:border-[#2D293E]">
          <h2 className="text-sm font-bold text-[#1F1926] dark:text-[#F6F3F8] mb-3">Customer Credit &amp; Payment Risk</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-[#EBDCE2] dark:border-[#2D293E] text-[11px] uppercase text-[#6E5F73]">
                  <th className="py-2 text-left">Customer</th>
                  <th className="py-2 text-right">Overdue AR</th>
                  <th className="py-2 text-right">Credit Util</th>
                  <th className="py-2 text-right">Risk</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F3E7EC] dark:divide-[#2D293E]">
                {data.paymentRisks.map((p) => (
                  <tr key={p.code}>
                    <td className="py-2.5">
                      <div className="font-medium text-[#1F1926] dark:text-[#F6F3F8]">{p.name}</div>
                      <div className="text-[11px] text-[#6E5F73]">{p.segment} · Limit {formatINR(p.credit_limit_inr, numberMode)}</div>
                    </td>
                    <td className="py-2.5 text-right font-mono">{formatINR(p.overdue_inr, numberMode)}</td>
                    <td className="py-2.5 text-right font-mono">{formatPercentage(p.creditUtilPct)}</td>
                    <td className={`py-2.5 text-right font-semibold ${p.riskLevel === 'High' ? 'text-[#B91C1C] dark:text-red-400' : p.riskLevel === 'Medium' ? 'text-[#189AB4] dark:text-amber-400' : 'text-[#E6324B] dark:text-[#38BDF8]'}`}>
                      {p.riskLevel}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
