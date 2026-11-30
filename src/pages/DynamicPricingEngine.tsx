import React, { useEffect, useMemo, useState } from 'react';
import { Calculator, Scale, Tag } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiPost } from '../lib/api';
import { formatDateIN, formatINR, formatQuantity, roundDecimal } from '../shared/formatters';

interface PricingResponse {
  product: { id: string; code: string; name: string; category: string };
  marketReference: { rate_per_mt_inr: number; rate_date: string; market_name: string } | null;
  appliedDiscountRule: { name: string; discount_pct: number } | null;
  breakdown: {
    baseRatePerMt: number;
    qualityPremiumPerMt: number;
    discountPct: number;
    discountPerMt: number;
    netRateExMillPerMt: number;
    freightPerMt: number;
    landedRatePerMt: number;
    gstPct: number;
    taxableTotalInr: number;
    freightTotalInr: number;
    gstAmountInr: number;
    grandTotalInr: number;
    estimatedBales: number;
    secondaryUom: string;
  };
}

export function DynamicPricingEngine() {
  const { lookups, numberMode, notify } = useAuth();
  const products = lookups.products || [];
  const [activeMode, setActiveMode] = useState<'engine' | 'calculator'>('engine');

  // Dynamic Rate Engine state
  const [productId, setProductId] = useState('');
  const [qtyMt, setQtyMt] = useState(120);
  const [freightPerMt, setFreightPerMt] = useState(1450);
  const [qualityPremium, setQualityPremium] = useState(600);
  const [channel, setChannel] = useState('Domestic');
  const [result, setResult] = useState<PricingResponse | null>(null);
  const [busy, setBusy] = useState(false);

  // Commercial Jute Calculator state (PCS -> Full Bales + Loose Bags + Std MT + GST)
  const [contractPcs, setContractPcs] = useState(125250);
  const [pcsPerBale, setPcsPerBale] = useState(500);
  const [weightPerBagG, setWeightPerBagG] = useState(580);
  const [rateMode, setRateMode] = useState<'per_1000_bags' | 'per_mt'>('per_1000_bags');
  const [unitRate, setUnitRate] = useState(69500);
  const [discountPct, setDiscountPct] = useState(1.25);
  const [taxableFreight, setTaxableFreight] = useState(42000);
  const [gstPct, setGstPct] = useState(5);
  const [dispatchedBales, setDispatchedBales] = useState(145);

  useEffect(() => {
    if (!productId && products.length > 0) {
      setProductId(String(products[0].id));
    }
  }, [products, productId]);

  const calculate = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!productId) return;
    setBusy(true);
    try {
      const res = await apiPost<PricingResponse>('/pricing/calculate', {
        product_id: productId,
        quantity_mt: qtyMt,
        freight_per_mt: freightPerMt,
        quality_premium_inr: qualityPremium,
        channel,
      });
      setResult(res);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to calculate price.');
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (productId) void calculate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [productId]);

  const calc = useMemo(() => {
    const safePcs = Math.max(0, Number(contractPcs) || 0);
    const safePerBale = Math.max(1, Number(pcsPerBale) || 500);
    const safeWtG = Math.max(1, Number(weightPerBagG) || 580);
    const fullBales = Math.floor(safePcs / safePerBale);
    const looseBags = safePcs % safePerBale;
    const totalBalesDecimal = roundDecimal(safePcs / safePerBale, 3);
    const stdWeightKg = roundDecimal((safePcs * safeWtG) / 1000, 2);
    const stdWeightMt = roundDecimal(stdWeightKg / 1000, 3);
    const baleWeightKg = roundDecimal((safePerBale * safeWtG) / 1000, 2);

    const baseValueInr =
      rateMode === 'per_1000_bags'
        ? roundDecimal((safePcs / 1000) * (Number(unitRate) || 0), 2)
        : roundDecimal(stdWeightMt * (Number(unitRate) || 0), 2);
    const discountInr = roundDecimal((baseValueInr * (Number(discountPct) || 0)) / 100, 2);
    const netGoodsInr = roundDecimal(baseValueInr - discountInr, 2);
    const taxableValueInr = roundDecimal(netGoodsInr + (Number(taxableFreight) || 0), 2);
    const gstAmountInr = roundDecimal((taxableValueInr * (Number(gstPct) || 0)) / 100, 2);
    const grandTotalInr = roundDecimal(taxableValueInr + gstAmountInr, 2);

    const effectiveRatePerBag = safePcs > 0 ? roundDecimal(grandTotalInr / safePcs, 2) : 0;
    const effectiveRatePerMt = stdWeightMt > 0 ? roundDecimal(grandTotalInr / stdWeightMt, 2) : 0;

    const dispatchPct = totalBalesDecimal > 0 ? Math.min(100, roundDecimal((dispatchedBales / totalBalesDecimal) * 100, 1)) : 0;
    const pendingBales = Math.max(0, roundDecimal(totalBalesDecimal - dispatchedBales, 2));

    return {
      fullBales,
      looseBags,
      totalBalesDecimal,
      stdWeightKg,
      stdWeightMt,
      baleWeightKg,
      baseValueInr,
      discountInr,
      netGoodsInr,
      taxableValueInr,
      gstAmountInr,
      grandTotalInr,
      effectiveRatePerBag,
      effectiveRatePerMt,
      dispatchPct,
      pendingBales,
    };
  }, [contractPcs, pcsPerBale, weightPerBagG, rateMode, unitRate, discountPct, taxableFreight, gstPct, dispatchedBales]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#1F1926] dark:text-white tracking-tight">
            Dynamic Jute Pricing Engine &amp; Commercial Calculator
          </h1>
          <p className="text-xs text-[#6E5F73] dark:text-[#8E7E94] mt-0.5">
            Bally Jute Company Limited · Live IJMA spot benchmarks, volume rebate slabs, PCS-to-Bales-to-MT conversion, and GST costing
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setActiveMode('engine')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
              activeMode === 'engine'
                ? 'bg-[#E6324B] text-white'
                : 'bg-white dark:bg-[#1A1824] border border-[#EBDCE2] dark:border-[#2D293E] text-[#3B3042] dark:text-[#C5B9CE]'
            }`}
          >
            <Tag className="w-3.5 h-3.5" />
            <span>Dynamic Rate Engine</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveMode('calculator')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
              activeMode === 'calculator'
                ? 'bg-[#E6324B] text-white'
                : 'bg-white dark:bg-[#1A1824] border border-[#EBDCE2] dark:border-[#2D293E] text-[#3B3042] dark:text-[#C5B9CE]'
            }`}
          >
            <Scale className="w-3.5 h-3.5" />
            <span>Commercial Jute Calculator</span>
          </button>
        </div>
      </div>

      {activeMode === 'engine' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <form
            onSubmit={calculate}
            className="lg:col-span-5 p-5 rounded-xl bg-white dark:bg-[#1A1824] border border-[#EBDCE2] dark:border-[#2D293E] space-y-4 text-xs"
          >
            <div className="flex items-center gap-2 font-bold text-sm text-[#1F1926] dark:text-white">
              <Calculator className="w-4 h-4 text-[#E6324B] dark:text-[#38BDF8]" />
              <span>Commercial Pricing Parameters</span>
            </div>

            <div>
              <label className="block font-semibold mb-1">Jute Product SKU</label>
              <select
                value={productId}
                onChange={(e) => setProductId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[#E5D5DC] dark:border-stone-700 bg-white dark:bg-[#13111B]"
              >
                {products.map((p) => (
                  <option key={String(p.id)} value={String(p.id)}>
                    {String(p.code)} · {String(p.name)} ({String(p.category)})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold mb-1">Order Quantity (MT)</label>
                <input
                  type="number"
                  step="0.5"
                  min="0.5"
                  value={qtyMt}
                  onChange={(e) => setQtyMt(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-lg border border-[#E5D5DC] dark:border-stone-700 bg-white dark:bg-[#13111B] font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Sales Channel</label>
                <select
                  value={channel}
                  onChange={(e) => setChannel(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-[#E5D5DC] dark:border-stone-700 bg-white dark:bg-[#13111B]"
                >
                  <option value="Domestic">Domestic (GST Applicable)</option>
                  <option value="Export">Export (Zero-Rated LUT)</option>
                  <option value="Government">Government PCSO / JCO Supply</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold mb-1">Freight / MT (INR)</label>
                <input
                  type="number"
                  min="0"
                  value={freightPerMt}
                  onChange={(e) => setFreightPerMt(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-lg border border-[#E5D5DC] dark:border-stone-700 bg-white dark:bg-[#13111B] font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Spec / Quality Premium (INR/MT)</label>
                <input
                  type="number"
                  min="0"
                  value={qualityPremium}
                  onChange={(e) => setQualityPremium(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-lg border border-[#E5D5DC] dark:border-stone-700 bg-white dark:bg-[#13111B] font-mono"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 rounded-lg bg-[#E6324B] hover:bg-[#C81E45] text-white font-semibold"
            >
              {busy ? 'Calculating...' : 'Compute Commercial Rate'}
            </button>
          </form>

          <div className="lg:col-span-7 p-5 rounded-xl bg-white dark:bg-[#1A1824] border border-[#EBDCE2] dark:border-[#2D293E]">
            {!result ? (
              <div className="py-12 text-center text-xs text-[#6E5F73]">Select a jute product to compute pricing breakdown.</div>
            ) : (
              <div className="space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-[#EBDCE2] dark:border-[#2D293E]">
                  <div>
                    <div className="text-[11px] font-mono text-[#E6324B] dark:text-[#38BDF8] font-semibold">
                      {result.product.code} · {result.product.category}
                    </div>
                    <h2 className="text-base font-bold text-[#1F1926] dark:text-white">{result.product.name}</h2>
                    {result.marketReference && (
                      <div className="text-xs text-[#6E5F73] mt-0.5">
                        Benchmark: {result.marketReference.market_name} ({formatDateIN(result.marketReference.rate_date)}) ·{' '}
                        {formatINR(result.marketReference.rate_per_mt_inr, numberMode)}/MT
                      </div>
                    )}
                  </div>
                  <div className="text-right">
                    <div className="text-[11px] uppercase font-semibold text-[#6E5F73]">Grand Landed Quote</div>
                    <div className="text-2xl font-bold font-mono tabular-nums text-[#1F1926] dark:text-white">
                      {formatINR(result.breakdown.grandTotalInr, numberMode)}
                    </div>
                    <div className="text-xs font-mono text-[#6E5F73]">
                      Est. {formatQuantity(result.breakdown.estimatedBales, result.breakdown.secondaryUom, 0)}
                    </div>
                  </div>
                </div>

                {result.appliedDiscountRule && (
                  <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 flex items-center gap-2 text-xs text-emerald-800 dark:text-emerald-200">
                    <Tag className="w-4 h-4 shrink-0" />
                    <span>
                      Auto-matched Volume Discount Scheme: <strong>{result.appliedDiscountRule.name}</strong> ({result.appliedDiscountRule.discount_pct}%)
                    </span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  {[
                    { label: 'Base Benchmark Rate / MT', value: formatINR(result.breakdown.baseRatePerMt, numberMode) },
                    { label: 'Quality / Spec Premium / MT', value: formatINR(result.breakdown.qualityPremiumPerMt, numberMode) },
                    { label: `Volume Slab Discount (${result.breakdown.discountPct}%)`, value: `- ${formatINR(result.breakdown.discountPerMt, numberMode)}` },
                    { label: 'Net Ex-Mill Rate / MT', value: formatINR(result.breakdown.netRateExMillPerMt, numberMode), bold: true },
                    { label: 'Freight / MT', value: formatINR(result.breakdown.freightPerMt, numberMode) },
                    { label: 'Landed Rate / MT (Pre-Tax)', value: formatINR(result.breakdown.landedRatePerMt, numberMode), bold: true },
                    { label: 'Total Taxable Goods Value', value: formatINR(result.breakdown.taxableTotalInr, numberMode) },
                    { label: `GST (${result.breakdown.gstPct}%)`, value: formatINR(result.breakdown.gstAmountInr, numberMode) },
                  ].map((row) => (
                    <div
                      key={row.label}
                      className="p-3 rounded-lg bg-[#FDF6F7] dark:bg-[#131715] border border-[#EBDCE2] dark:border-[#2D293E] flex items-center justify-between"
                    >
                      <span className="text-[#5A4C60] dark:text-[#8E7E94]">{row.label}</span>
                      <span className={`font-mono tabular-nums ${row.bold ? 'font-bold text-[#1F1926] dark:text-white' : 'font-medium'}`}>
                        {row.value}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      ) : (
        /* Tab 2: Interactive Commercial Jute Calculator */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-5 p-5 rounded-xl bg-white dark:bg-[#1A1824] border border-[#EBDCE2] dark:border-[#2D293E] space-y-4 text-xs">
            <div className="flex items-center gap-2 font-bold text-sm text-[#1F1926] dark:text-white">
              <Scale className="w-4 h-4 text-[#189AB4]" />
              <span>Jute Quantity, Packing &amp; Commercial Inputs</span>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold mb-1">Contract Quantity (PCS / Bags)</label>
                <input
                  type="number"
                  min="0"
                  value={contractPcs}
                  onChange={(e) => setContractPcs(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-lg border border-[#E5D5DC] dark:border-stone-700 bg-white dark:bg-[#13111B] font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Pieces per Standard Bale</label>
                <input
                  type="number"
                  min="1"
                  value={pcsPerBale}
                  onChange={(e) => setPcsPerBale(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-lg border border-[#E5D5DC] dark:border-stone-700 bg-white dark:bg-[#13111B] font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold mb-1">Std Weight / Bag (grams)</label>
                <input
                  type="number"
                  min="50"
                  value={weightPerBagG}
                  onChange={(e) => setWeightPerBagG(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-lg border border-[#E5D5DC] dark:border-stone-700 bg-white dark:bg-[#13111B] font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Rate Basis</label>
                <select
                  value={rateMode}
                  onChange={(e) => {
                    const next = e.target.value as 'per_1000_bags' | 'per_mt';
                    setRateMode(next);
                    setUnitRate(next === 'per_1000_bags' ? 69500 : 119800);
                  }}
                  className="w-full px-3 py-2 rounded-lg border border-[#E5D5DC] dark:border-stone-700 bg-white dark:bg-[#13111B]"
                >
                  <option value="per_1000_bags">INR per 1,000 Bags</option>
                  <option value="per_mt">INR per Metric Ton (MT)</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold mb-1">
                  Rate ({rateMode === 'per_1000_bags' ? 'INR / 1,000 Bags' : 'INR / MT'})
                </label>
                <input
                  type="number"
                  min="0"
                  value={unitRate}
                  onChange={(e) => setUnitRate(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-lg border border-[#E5D5DC] dark:border-stone-700 bg-white dark:bg-[#13111B] font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Trade Discount (%)</label>
                <input
                  type="number"
                  step="0.25"
                  min="0"
                  max="50"
                  value={discountPct}
                  onChange={(e) => setDiscountPct(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-lg border border-[#E5D5DC] dark:border-stone-700 bg-white dark:bg-[#13111B] font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block font-semibold mb-1">Freight (INR)</label>
                <input
                  type="number"
                  min="0"
                  value={taxableFreight}
                  onChange={(e) => setTaxableFreight(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-lg border border-[#E5D5DC] dark:border-stone-700 bg-white dark:bg-[#13111B] font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">GST Rate (%)</label>
                <select
                  value={gstPct}
                  onChange={(e) => setGstPct(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-lg border border-[#E5D5DC] dark:border-stone-700 bg-white dark:bg-[#13111B] font-mono"
                >
                  <option value={0}>0% (Export LUT)</option>
                  <option value={5}>5% (HSN 6305 / 5310)</option>
                  <option value={12}>12% (Processed)</option>
                  <option value={18}>18% (Services)</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">Dispatched Bales</label>
                <input
                  type="number"
                  min="0"
                  value={dispatchedBales}
                  onChange={(e) => setDispatchedBales(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-lg border border-[#E5D5DC] dark:border-stone-700 bg-white dark:bg-[#13111B] font-mono"
                />
              </div>
            </div>
          </div>

          <div className="lg:col-span-7 p-5 rounded-xl bg-white dark:bg-[#1A1824] border border-[#EBDCE2] dark:border-[#2D293E] space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-[#EBDCE2] dark:border-[#2D293E]">
              <div>
                <div className="text-[11px] uppercase font-semibold text-[#189AB4] dark:text-amber-400">
                  Bally Jute Commercial Output
                </div>
                <h2 className="text-base font-bold text-[#1F1926] dark:text-white">
                  {formatQuantity(calc.fullBales, 'Full Bales', 0)} + {formatQuantity(calc.looseBags, 'Loose Bags', 0)}
                </h2>
                <div className="text-xs text-[#6E5F73] mt-0.5 font-mono">
                  Std Weight: {calc.stdWeightMt} MT ({formatQuantity(calc.stdWeightKg, 'KG', 1)}) · {calc.baleWeightKg} KG / Bale
                </div>
              </div>
              <div className="text-right">
                <div className="text-[11px] uppercase font-semibold text-[#6E5F73]">Grand Invoice Value (Incl. GST)</div>
                <div className="text-2xl font-bold font-mono tabular-nums text-[#E6324B] dark:text-[#38BDF8]">
                  {formatINR(calc.grandTotalInr, numberMode)}
                </div>
                <div className="text-xs font-mono text-[#6E5F73]">
                  {formatINR(calc.effectiveRatePerBag)} / Bag · {formatINR(calc.effectiveRatePerMt, numberMode)} / MT
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              {[
                { label: 'Base Goods Value', value: formatINR(calc.baseValueInr, numberMode) },
                { label: `Trade Discount (${discountPct}%)`, value: `- ${formatINR(calc.discountInr, numberMode)}` },
                { label: 'Net Ex-Mill Goods Value', value: formatINR(calc.netGoodsInr, numberMode), bold: true },
                { label: 'Taxable Freight / Logistics', value: formatINR(taxableFreight, numberMode) },
                { label: 'Total Taxable Value', value: formatINR(calc.taxableValueInr, numberMode), bold: true },
                { label: `GST @ ${gstPct}%`, value: formatINR(calc.gstAmountInr, numberMode) },
              ].map((row) => (
                <div
                  key={row.label}
                  className="p-3 rounded-lg bg-[#FDF6F7] dark:bg-[#131715] border border-[#EBDCE2] dark:border-[#2D293E] flex items-center justify-between"
                >
                  <span className="text-[#5A4C60] dark:text-[#8E7E94]">{row.label}</span>
                  <span className={`font-mono tabular-nums ${row.bold ? 'font-bold text-[#1F1926] dark:text-white' : 'font-medium'}`}>
                    {row.value}
                  </span>
                </div>
              ))}
            </div>

            {/* Dispatch Progress Simulator */}
            <div className="p-4 rounded-lg bg-[#FDF6F7] dark:bg-[#131715] border border-[#EBDCE2] dark:border-[#2D293E]">
              <div className="flex items-center justify-between text-xs mb-2">
                <span className="font-semibold text-[#1F1926] dark:text-white">Contract Fulfillment &amp; Dispatch Progress</span>
                <span className="font-mono font-bold text-[#E6324B] dark:text-[#38BDF8]">
                  {calc.dispatchPct}% Dispatched · Pending {calc.pendingBales} Bales
                </span>
              </div>
              <div className="w-full h-2.5 rounded-full bg-stone-200 dark:bg-stone-800 overflow-hidden">
                <div
                  className="h-full bg-[#E6324B] dark:bg-emerald-500 transition-all"
                  style={{ width: `${calc.dispatchPct}%` }}
                />
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
