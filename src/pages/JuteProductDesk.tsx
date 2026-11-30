import React, { useEffect, useState } from 'react';
import { Layers, RefreshCw } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiGet } from '../lib/api';
import { formatINR, formatQuantity } from '../shared/formatters';

interface JuteProductRow {
  id: string;
  code: string;
  name: string;
  grade_name?: string | null;
  gsm?: number | null;
  yarn_count?: string | null;
  ply?: number | null;
  width_inch?: number | null;
  length_inch?: number | null;
  standard_weight_g?: number | null;
  hsn_code: string;
  gst_rate_pct: number;
  standard_rate_inr: number;
  kg_per_secondary_unit: number;
  secondary_uom: string;
}

interface JuteCategorySummary {
  category: string;
  skuCount: number;
  billedQtyMt: number;
  billedValueInr: number;
  availableStockMt: number;
  reservedStockMt: number;
  balesInStock: number;
  pendingContractMt: number;
  products: JuteProductRow[];
}

export function JuteProductDesk() {
  const { selectedCompanyId, selectedMillId, numberMode } = useAuth();
  const [categories, setCategories] = useState<JuteCategorySummary[]>([]);
  const [activeCat, setActiveCat] = useState<string>('Sacking');
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const res = await apiGet<{ categories: JuteCategorySummary[] }>('/jute/workbench', {
        companyId: selectedCompanyId !== 'ALL' ? selectedCompanyId : undefined,
        millId: selectedMillId !== 'ALL' ? selectedMillId : undefined,
      });
      setCategories(res.categories || []);
      if (res.categories?.length && !res.categories.some((c) => c.category === activeCat)) {
        setActiveCat(res.categories[0].category);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedCompanyId, selectedMillId]);

  const current = categories.find((c) => c.category === activeCat) || categories[0];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#1F1926] dark:text-[#F6F3F8] tracking-tight">
            Jute Product Category Workbench (Req #59–#63)
          </h1>
          <p className="text-xs text-[#6E5F73] dark:text-[#8E7E94] mt-0.5">
            Bally Jute Company Limited · Dedicated commercial desk across Jute Yarn, Hessian, Sacking, Raw Jute, and Jute Waste / By-Products
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#E6324B] hover:bg-[#C81E45] text-white text-xs font-semibold"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Category Switcher Tabs */}
      <div className="flex flex-wrap gap-2">
        {categories.map((cat) => (
          <button
            key={cat.category}
            type="button"
            onClick={() => setActiveCat(cat.category)}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
              current?.category === cat.category
                ? 'bg-[#E6324B] text-white'
                : 'bg-white dark:bg-[#1A1824] border border-[#EBDCE2] dark:border-[#2D293E] text-[#3B3042] dark:text-[#E7D7DF] hover:bg-[#FDF6F7] dark:hover:bg-[#252134]'
            }`}
          >
            {cat.category} ({cat.skuCount})
          </button>
        ))}
      </div>

      {current && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 rounded-xl bg-white dark:bg-[#1A1824] border border-[#EBDCE2] dark:border-[#2D293E]">
              <div className="text-[11px] font-semibold uppercase text-[#6E5F73]">Billed Revenue</div>
              <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-[#1F1926] dark:text-[#F6F3F8]">{formatINR(current.billedValueInr, numberMode)}</div>
              <div className="mt-1 text-xs text-[#6E5F73]">{formatQuantity(current.billedQtyMt, 'MT')} invoiced</div>
            </div>
            <div className="p-4 rounded-xl bg-white dark:bg-[#1A1824] border border-[#EBDCE2] dark:border-[#2D293E]">
              <div className="text-[11px] font-semibold uppercase text-[#6E5F73]">Unreserved ATP Stock</div>
              <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-[#E6324B] dark:text-[#38BDF8]">
                {formatQuantity(current.availableStockMt, 'MT')}
              </div>
              <div className="mt-1 text-xs text-[#6E5F73]">{formatQuantity(current.balesInStock, 'Bales/Packs', 0)}</div>
            </div>
            <div className="p-4 rounded-xl bg-white dark:bg-[#1A1824] border border-[#EBDCE2] dark:border-[#2D293E]">
              <div className="text-[11px] font-semibold uppercase text-[#6E5F73]">Reserved Stock</div>
              <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-[#1F1926] dark:text-[#F6F3F8]">{formatQuantity(current.reservedStockMt, 'MT')}</div>
              <div className="mt-1 text-xs text-[#6E5F73]">Locked for active release orders</div>
            </div>
            <div className="p-4 rounded-xl bg-white dark:bg-[#1A1824] border border-[#EBDCE2] dark:border-[#2D293E]">
              <div className="text-[11px] font-semibold uppercase text-[#6E5F73]">Open Contract Balance</div>
              <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-[#189AB4] dark:text-amber-400">
                {formatQuantity(current.pendingContractMt, 'MT')}
              </div>
              <div className="mt-1 text-xs text-[#6E5F73]">Pending dispatch obligation</div>
            </div>
          </div>

          <div className="bg-white dark:bg-[#1A1824] border border-[#EBDCE2] dark:border-[#2D293E] rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#EBDCE2] dark:border-[#2D293E] flex items-center gap-2">
              <Layers className="w-4 h-4 text-[#C81E45] dark:text-[#38BDF8]" />
              <h2 className="text-sm font-bold text-[#1F1926] dark:text-[#F6F3F8]">{current.category} — Technical SKUs &amp; Standards</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-[#FDF6F7] dark:bg-[#1F1926]/80 border-b border-[#EBDCE2] dark:border-[#2D293E] text-[11px] uppercase text-[#6E5F73]">
                    <th className="px-4 py-2.5 text-left">SKU / Product</th>
                    <th className="px-4 py-2.5 text-left">Grade</th>
                    <th className="px-4 py-2.5 text-left">Technical Spec</th>
                    <th className="px-4 py-2.5 text-left">HSN / GST</th>
                    <th className="px-4 py-2.5 text-right">Pack Weight</th>
                    <th className="px-4 py-2.5 text-right">Std Rate (INR/MT)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F3E7EC] dark:divide-[#2D293E]">
                  {current.products.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-[#6E5F73]">No SKUs registered in this jute category.</td>
                    </tr>
                  ) : (
                    current.products.map((p) => {
                      const specs = [
                        p.gsm ? `${p.gsm} GSM` : null,
                        p.yarn_count ? `Count ${p.yarn_count}` : null,
                        p.ply ? `${p.ply}-Ply` : null,
                        p.width_inch && p.length_inch ? `${p.width_inch}"×${p.length_inch}"` : null,
                        p.standard_weight_g ? `${p.standard_weight_g}g` : null,
                      ]
                        .filter(Boolean)
                        .join(' · ');
                      return (
                        <tr key={p.id}>
                          <td className="px-4 py-3">
                            <div className="font-semibold text-[#1F1926] dark:text-[#F6F3F8]">{p.name}</div>
                            <div className="font-mono text-[11px] text-[#8E7E94]">{p.code}</div>
                          </td>
                          <td className="px-4 py-3">{p.grade_name || 'Standard'}</td>
                          <td className="px-4 py-3 text-[#5A4C60] dark:text-[#C5B9CE]">{specs || 'Commercial Grade'}</td>
                          <td className="px-4 py-3 font-mono">
                            {p.hsn_code} · {p.gst_rate_pct}%
                          </td>
                          <td className="px-4 py-3 text-right font-mono">
                            {p.kg_per_secondary_unit} KG/{p.secondary_uom}
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-semibold">{formatINR(p.standard_rate_inr, numberMode)}</td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
