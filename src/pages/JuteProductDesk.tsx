import React, { useEffect, useState } from 'react';
import { Layers, RefreshCw } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiGet } from '../lib/api';
import { ERPFormSection } from '../components/ErpFormPrimitives';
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
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[var(--velora-ink)] tracking-tight">
            Jute Product Category Workbench (Req #59–#63)
          </h1>
          <p className="text-xs text-[var(--velora-ink-muted)] mt-0.5">
            Bally Jute Company Limited · Dedicated commercial desk across Jute Yarn, Hessian, Sacking, Raw Jute, and Jute Waste / By-Products
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="velora-btn-primary"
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
            className={current?.category === cat.category ? 'velora-btn-primary' : 'velora-btn-outline'}
          >
            {cat.category} ({cat.skuCount})
          </button>
        ))}
      </div>

      {current && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div className="p-3.5 rounded-lg bg-[var(--velora-surface)] border border-[var(--velora-border)]">
              <div className="text-[11px] font-semibold uppercase text-[var(--velora-ink-muted)]">Billed Revenue</div>
              <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-[var(--velora-ink)]">{formatINR(current.billedValueInr, numberMode)}</div>
              <div className="mt-1 text-xs text-[var(--velora-ink-muted)]">{formatQuantity(current.billedQtyMt, 'MT')} invoiced</div>
            </div>
            <div className="p-3.5 rounded-lg bg-[var(--velora-surface)] border border-[var(--velora-border)]">
              <div className="text-[11px] font-semibold uppercase text-[var(--velora-ink-muted)]">Unreserved ATP Stock</div>
              <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-[var(--velora-coral)]">
                {formatQuantity(current.availableStockMt, 'MT')}
              </div>
              <div className="mt-1 text-xs text-[var(--velora-ink-muted)]">{formatQuantity(current.balesInStock, 'Bales/Packs', 0)}</div>
            </div>
            <div className="p-3.5 rounded-lg bg-[var(--velora-surface)] border border-[var(--velora-border)]">
              <div className="text-[11px] font-semibold uppercase text-[var(--velora-ink-muted)]">Reserved Stock</div>
              <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-[var(--velora-ink)]">{formatQuantity(current.reservedStockMt, 'MT')}</div>
              <div className="mt-1 text-xs text-[var(--velora-ink-muted)]">Locked for active release orders</div>
            </div>
            <div className="p-3.5 rounded-lg bg-[var(--velora-surface)] border border-[var(--velora-border)]">
              <div className="text-[11px] font-semibold uppercase text-[var(--velora-ink-muted)]">Open Contract Balance</div>
              <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-[var(--velora-ocean)]">
                {formatQuantity(current.pendingContractMt, 'MT')}
              </div>
              <div className="mt-1 text-xs text-[var(--velora-ink-muted)]">Pending dispatch obligation</div>
            </div>
          </div>

          <ERPFormSection
            stepNumber={current.products.length}
            title={`${current.category} — Technical SKUs & Standards`}
            tone="ocean"
            icon={<Layers className="w-3.5 h-3.5 text-[var(--velora-coral)]" />}
            bodyClassName="p-0"
          >
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-[var(--velora-surface-tint)] border-b border-[var(--velora-border)] text-[11px] uppercase text-[var(--velora-ink-muted)]">
                    <th className="px-4 py-2.5 text-left">SKU / Product</th>
                    <th className="px-4 py-2.5 text-left">Grade</th>
                    <th className="px-4 py-2.5 text-left">Technical Spec</th>
                    <th className="px-4 py-2.5 text-left">HSN / GST</th>
                    <th className="px-4 py-2.5 text-right">Pack Weight</th>
                    <th className="px-4 py-2.5 text-right">Std Rate (INR/MT)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--velora-border)]/60">
                  {current.products.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-[var(--velora-ink-muted)]">No SKUs registered in this jute category.</td>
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
                          <td className="px-4 py-2.5">
                            <div className="font-semibold text-[var(--velora-ink)]">{p.name}</div>
                            <div className="font-mono text-[11px] text-[var(--velora-ink-muted)]">{p.code}</div>
                          </td>
                          <td className="px-4 py-2.5 text-[var(--velora-ink-secondary)]">{p.grade_name || 'Standard'}</td>
                          <td className="px-4 py-2.5 text-[var(--velora-ink-secondary)]">{specs || 'Commercial Grade'}</td>
                          <td className="px-4 py-2.5 font-mono tabular-nums">
                            {p.hsn_code} · {p.gst_rate_pct}%
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                            {p.kg_per_secondary_unit} KG/{p.secondary_uom}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold text-[var(--velora-ink)]">
                            {formatINR(p.standard_rate_inr, numberMode)}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </ERPFormSection>
        </>
      )}
    </div>
  );
}
