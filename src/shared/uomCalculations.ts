import { roundDecimal } from './formatters.ts';

export type RateBasis = 'Auto' | 'Bale' | 'Weight';
export type UomCategory = 'Weight' | 'Length' | 'Count' | 'Packaging' | 'Other';

export interface UnitLookupEntry {
  code?: string;
  name: string;
  unit_type?: string;
  category?: string;
  base_factor_kg?: number | null;
}

const YARD_TO_METER = 0.9144;

const WEIGHT_FACTOR_KG: Record<string, number> = {
  kg: 1,
  kgs: 1,
  kilogram: 1,
  kilograms: 1,
  qtl: 100,
  quintal: 100,
  quintals: 100,
  mt: 1000,
  'm.t': 1000,
  'm.t.': 1000,
  'm.ton': 1000,
  mton: 1000,
  'metric ton': 1000,
  'metric tons': 1000,
  'metric tonne': 1000,
  'metric tonnes': 1000,
  tonne: 1000,
  tonnes: 1000,
  ton: 1000,
  tons: 1000,
  g: 0.001,
  gm: 0.001,
  gms: 0.001,
  gram: 0.001,
  grams: 0.001,
};

const LENGTH_FACTOR_M: Record<string, number> = {
  m: 1,
  mtr: 1,
  mtrs: 1,
  meter: 1,
  meters: 1,
  metre: 1,
  metres: 1,
  yd: YARD_TO_METER,
  yds: YARD_TO_METER,
  yard: YARD_TO_METER,
  yards: YARD_TO_METER,
  cm: 0.01,
  cms: 0.01,
  centimeter: 0.01,
  centimeters: 0.01,
  ft: 0.3048,
  foot: 0.3048,
  feet: 0.3048,
  in: 0.0254,
  inch: 0.0254,
  inches: 0.0254,
};

const COUNT_KEYS = new Set(['pcs', 'pc', 'piece', 'pieces', 'bag', 'bags', 'nos', 'no', 'unit', 'units']);
const PACKAGING_KEYS = new Set([
  'bale',
  'bales',
  'per bale',
  'roll',
  'rolls',
  'truss',
  'bundle',
  'bundles',
  'cone',
  'cones',
  'precision yarn cone',
]);

function normKey(uom: unknown): string {
  return String(uom || '').trim().toLowerCase();
}

export function normalizeRateBasis(raw: unknown): RateBasis {
  const key = normKey(raw);
  if (key === 'bale' || key === 'bales' || key === 'bale-wise' || key === 'bale wise') {
    return 'Bale';
  }
  if (key === 'weight' || key === 'weight-wise' || key === 'weight wise' || key === 'net weight') {
    return 'Weight';
  }
  return 'Auto';
}

export function getWeightFactorKg(uom: unknown, unitEntries?: UnitLookupEntry[]): number | null {
  const key = normKey(uom);
  if (!key) return null;
  if (unitEntries && unitEntries.length > 0) {
    const match = unitEntries.find(
      (u) => normKey(u.name) === key || (u.code ? normKey(u.code) === key : false)
    );
    if (match && Number(match.base_factor_kg) > 0) {
      return Number(match.base_factor_kg);
    }
  }
  if (Object.hasOwn(WEIGHT_FACTOR_KG, key)) {
    return WEIGHT_FACTOR_KG[key];
  }
  return null;
}

export function getLengthFactorMeters(uom: unknown): number | null {
  const key = normKey(uom);
  if (!key) return null;
  if (Object.hasOwn(LENGTH_FACTOR_M, key)) {
    return LENGTH_FACTOR_M[key];
  }
  return null;
}

export function getUomCategory(uom: unknown, unitEntries?: UnitLookupEntry[]): UomCategory {
  const key = normKey(uom);
  if (!key) return 'Other';
  if (getWeightFactorKg(key, unitEntries) !== null) return 'Weight';
  if (getLengthFactorMeters(key) !== null) return 'Length';
  if (PACKAGING_KEYS.has(key)) return 'Packaging';
  if (COUNT_KEYS.has(key)) return 'Count';
  if (unitEntries && unitEntries.length > 0) {
    const match = unitEntries.find(
      (u) => normKey(u.name) === key || (u.code ? normKey(u.code) === key : false)
    );
    if (match?.category === 'Weight') return 'Weight';
    if (match?.category === 'Length') return 'Length';
    if (match?.category === 'Count') return 'Count';
    if (match?.category === 'Packaging' || match?.unit_type === 'Physical Packing') return 'Packaging';
  }
  return 'Other';
}

export function isWeightUom(uom: unknown, unitEntries?: UnitLookupEntry[]): boolean {
  return getWeightFactorKg(uom, unitEntries) !== null;
}

export function isLengthUom(uom: unknown): boolean {
  return getLengthFactorMeters(uom) !== null;
}

export function isPackagingUom(uom: unknown, unitEntries?: UnitLookupEntry[]): boolean {
  return getUomCategory(uom, unitEntries) === 'Packaging';
}

export function convertWeightFromMt(
  weightMt: number,
  targetUom: unknown,
  unitEntries?: UnitLookupEntry[],
  decimals = 3
): number {
  const safeMt = Number.isFinite(weightMt) ? weightMt : 0;
  const factorKg = getWeightFactorKg(targetUom, unitEntries);
  if (!factorKg || factorKg <= 0) return roundDecimal(safeMt, decimals);
  return roundDecimal((safeMt * 1000) / factorKg, decimals);
}

export function convertWeightToMt(
  value: number,
  sourceUom: unknown,
  unitEntries?: UnitLookupEntry[],
  decimals = 3
): number {
  const safeVal = Number.isFinite(value) ? value : 0;
  const factorKg = getWeightFactorKg(sourceUom, unitEntries);
  if (!factorKg || factorKg <= 0) return roundDecimal(safeVal, decimals);
  return roundDecimal((safeVal * factorKg) / 1000, decimals);
}

export function tryConvertUomQuantity(
  value: number,
  fromUom: unknown,
  toUom: unknown,
  unitEntries?: UnitLookupEntry[],
  decimals = 3
): { converted: boolean; value: number } {
  const safeVal = Number.isFinite(value) ? value : 0;
  const fromKey = normKey(fromUom);
  const toKey = normKey(toUom);
  if (!fromKey || !toKey || fromKey === toKey) {
    return { converted: false, value: safeVal };
  }

  const fromKg = getWeightFactorKg(fromKey, unitEntries);
  const toKg = getWeightFactorKg(toKey, unitEntries);
  if (fromKg && toKg) {
    if (fromKg === toKg) return { converted: true, value: safeVal };
    return { converted: true, value: roundDecimal((safeVal * fromKg) / toKg, decimals) };
  }

  const fromM = getLengthFactorMeters(fromKey);
  const toM = getLengthFactorMeters(toKey);
  if (fromM && toM) {
    if (fromM === toM) return { converted: true, value: safeVal };
    return { converted: true, value: roundDecimal((safeVal * fromM) / toM, decimals) };
  }

  return { converted: false, value: safeVal };
}

export function convertUomQuantity(
  value: number,
  fromUom: unknown,
  toUom: unknown,
  unitEntries?: UnitLookupEntry[],
  decimals = 3
): number {
  return tryConvertUomQuantity(value, fromUom, toUom, unitEntries, decimals).value;
}

export interface TaxInvoiceValuationInput {
  rateBasis?: unknown;
  rateUom?: unknown;
  packingQty: number;
  packingUnit: string;
  noOfUnit: number;
  unitName: string;
  quantityMyp: number;
  netWeightMt: number;
  pShtMt: number;
  rateValue: number;
  rateTypePct?: number;
  saleChannel?: string;
  totalDollar?: number;
  conversionRate?: number;
  unitEntries?: UnitLookupEntry[];
}

export interface TaxInvoiceValuationResult {
  rateBasis: RateBasis;
  effectiveRateUom: string;
  billableQty: number;
  materialValue: number;
  pShtValue: number;
  formulaDescription: string;
}

export function computeTaxInvoiceMaterialValuation(
  input: TaxInvoiceValuationInput
): TaxInvoiceValuationResult {
  const basis = normalizeRateBasis(input.rateBasis);
  const packingQty = Math.max(0, Number(input.packingQty) || 0);
  const noOfUnit = Math.max(0, Number(input.noOfUnit) || 0);
  const qtyMyp = Math.max(0, Number(input.quantityMyp) || 0);
  const netWtMt = Math.max(0, Number(input.netWeightMt) || 0);
  const pShtMt = Math.max(0, Number(input.pShtMt) || 0);
  const rate = Math.max(0, Number(input.rateValue) || 0);
  const ratePct = (Number.isFinite(Number(input.rateTypePct)) && Number(input.rateTypePct) > 0 ? Number(input.rateTypePct) : 100) / 100;
  const unitName = String(input.unitName || 'Bales').trim() || 'Bales';
  const packingUnit = String(input.packingUnit || 'Meter').trim() || 'Meter';
  const unitEntries = input.unitEntries;

  if (input.saleChannel === 'Export' && Number(input.totalDollar || 0) > 0) {
    const fxRate = Number(input.conversionRate) || 1;
    const fxMatVal = roundDecimal(Number(input.totalDollar) * fxRate, 2);
    const pShtVal = pShtMt > 0 && rate > 0 ? roundDecimal(pShtMt * rate * ratePct, 2) : 0;
    return {
      rateBasis: basis,
      effectiveRateUom: 'USD',
      billableQty: Number(input.totalDollar),
      materialValue: fxMatVal,
      pShtValue: pShtVal,
      formulaDescription: `Export FX: $${Number(input.totalDollar).toFixed(2)} × ${fxRate}`,
    };
  }

  if (basis === 'Bale') {
    const billableQty = noOfUnit;
    const materialValue = billableQty > 0 && rate > 0 ? roundDecimal(billableQty * rate * ratePct, 2) : 0;
    return {
      rateBasis: 'Bale',
      effectiveRateUom: unitName,
      billableQty,
      materialValue,
      pShtValue: 0,
      formulaDescription: `Bale-wise: ${billableQty} ${unitName} × ${rate}${ratePct !== 1 ? ` × ${(ratePct * 100).toFixed(2)}%` : ''}`,
    };
  }

  if (basis === 'Weight') {
    const requestedRateUom = String(input.rateUom || '').trim();
    const effectiveWeightUom = isWeightUom(requestedRateUom, unitEntries)
      ? requestedRateUom
      : isWeightUom(packingUnit, unitEntries)
      ? packingUnit
      : 'Metric Ton';
    const billableQty = convertWeightFromMt(netWtMt, effectiveWeightUom, unitEntries, 3);
    const pShtQty = convertWeightFromMt(pShtMt, effectiveWeightUom, unitEntries, 3);
    const materialValue = billableQty > 0 && rate > 0 ? roundDecimal(billableQty * rate * ratePct, 2) : 0;
    const pShtValue = pShtQty > 0 && rate > 0 ? roundDecimal(pShtQty * rate * ratePct, 2) : 0;
    return {
      rateBasis: 'Weight',
      effectiveRateUom: effectiveWeightUom,
      billableQty,
      materialValue,
      pShtValue,
      formulaDescription: `Weight-wise (${effectiveWeightUom}): ${billableQty} × ${rate}${ratePct !== 1 ? ` × ${(ratePct * 100).toFixed(2)}%` : ''}`,
    };
  }

  // Standard Auto mode: Packing > 0 -> Packing × No. of Unit; Packing == 0 -> Quantity (or Net Weight)
  const isActualMode = packingQty <= 0;
  let billableQty: number;
  if (!isActualMode) {
    billableQty = roundDecimal(packingQty * noOfUnit, 3);
  } else if (qtyMyp > 0) {
    billableQty = qtyMyp;
  } else if (isWeightUom(packingUnit, unitEntries) && netWtMt > 0) {
    billableQty = convertWeightFromMt(netWtMt, packingUnit, unitEntries, 3);
  } else {
    billableQty = netWtMt;
  }

  const materialValue = billableQty > 0 && rate > 0 ? roundDecimal(billableQty * rate * ratePct, 2) : 0;
  const pShtValue = pShtMt > 0 && rate > 0 ? roundDecimal(pShtMt * rate * ratePct, 2) : 0;
  const effectiveUom = !isActualMode ? packingUnit : qtyMyp > 0 ? packingUnit : isWeightUom(packingUnit, unitEntries) ? packingUnit : 'Metric Ton';
  return {
    rateBasis: 'Auto',
    effectiveRateUom: effectiveUom,
    billableQty,
    materialValue,
    pShtValue,
    formulaDescription: !isActualMode
      ? `Packing Mode (${packingUnit}): ${packingQty} × ${noOfUnit} = ${billableQty} × ${rate}`
      : `Actual Mode (${effectiveUom}): ${billableQty} × ${rate}`,
  };
}

export interface ProformaValuationInput {
  rateBasis?: unknown;
  netWeightMt: number;
  quantity: number;
  qtyUom: string;
  unitCount?: number;
  meters?: number;
  packingQty?: number;
  packingUom?: string;
  rate: number;
  ratePerUom: string;
  unitEntries?: UnitLookupEntry[];
}

export interface ProformaValuationResult {
  rateBasis: RateBasis;
  billableQty: number;
  effectiveUom: string;
  materialValue: number;
  formulaDescription: string;
}

export function computeProformaMaterialValuation(
  input: ProformaValuationInput
): ProformaValuationResult {
  const basis = normalizeRateBasis(input.rateBasis);
  const netWtMt = Math.max(0, Number(input.netWeightMt) || 0);
  const quantity = Math.max(0, Number(input.quantity) || 0);
  const unitCount = Math.max(0, Number(input.unitCount) || 0);
  const meters = Math.max(0, Number(input.meters) || 0);
  const packingQty = Math.max(0, Number(input.packingQty) || 0);
  const rate = Math.max(0, Number(input.rate) || 0);
  const qtyUom = String(input.qtyUom || 'Bales').trim() || 'Bales';
  const ratePerUom = String(input.ratePerUom || 'M.Ton').trim() || 'M.Ton';
  const unitEntries = input.unitEntries;

  if (basis === 'Bale') {
    const units = unitCount > 0 ? unitCount : quantity;
    const matVal = units > 0 && rate > 0 ? roundDecimal(units * rate, 2) : 0;
    const effectiveUom = isPackagingUom(qtyUom, unitEntries) ? qtyUom : 'Bales';
    return {
      rateBasis: 'Bale',
      billableQty: units,
      effectiveUom,
      materialValue: matVal,
      formulaDescription: `Bale-wise: ${units} ${effectiveUom} × ${rate}`,
    };
  }

  if (basis === 'Weight') {
    const weightUom = isWeightUom(ratePerUom, unitEntries)
      ? ratePerUom
      : isWeightUom(qtyUom, unitEntries)
      ? qtyUom
      : 'M.Ton';
    const convertedWt = convertWeightFromMt(netWtMt, weightUom, unitEntries, 3);
    const matVal = convertedWt > 0 && rate > 0 ? roundDecimal(convertedWt * rate, 2) : 0;
    return {
      rateBasis: 'Weight',
      billableQty: convertedWt,
      effectiveUom: weightUom,
      materialValue: matVal,
      formulaDescription: `Weight-wise (${weightUom}): ${convertedWt} × ${rate}`,
    };
  }

  // Auto mode: follow ratePerUom dynamically
  if (isPackagingUom(ratePerUom, unitEntries)) {
    const units = unitCount > 0 ? unitCount : quantity;
    const matVal = units > 0 && rate > 0 ? roundDecimal(units * rate, 2) : 0;
    return {
      rateBasis: 'Auto',
      billableQty: units,
      effectiveUom: ratePerUom,
      materialValue: matVal,
      formulaDescription: `Unit UOM (${ratePerUom}): ${units} × ${rate}`,
    };
  }

  if (isWeightUom(ratePerUom, unitEntries)) {
    const convertedWt = convertWeightFromMt(netWtMt, ratePerUom, unitEntries, 3);
    const matVal = convertedWt > 0 && rate > 0 ? roundDecimal(convertedWt * rate, 2) : 0;
    return {
      rateBasis: 'Auto',
      billableQty: convertedWt,
      effectiveUom: ratePerUom,
      materialValue: matVal,
      formulaDescription: `Weight UOM (${ratePerUom}): ${convertedWt} × ${rate}`,
    };
  }

  if (isLengthUom(ratePerUom)) {
    let billableLen = 0;
    if (isLengthUom(qtyUom) && quantity > 0) {
      billableLen = convertUomQuantity(quantity, qtyUom, ratePerUom, unitEntries, 3);
    } else if (meters > 0) {
      billableLen = convertUomQuantity(meters, 'Meter', ratePerUom, unitEntries, 3);
    } else if (packingQty > 0 && unitCount > 0) {
      const totalPacked = roundDecimal(packingQty * unitCount, 3);
      billableLen = input.packingUom && isLengthUom(input.packingUom)
        ? convertUomQuantity(totalPacked, input.packingUom, ratePerUom, unitEntries, 3)
        : totalPacked;
    } else if (netWtMt > 0) {
      billableLen = netWtMt;
    } else {
      billableLen = quantity;
    }
    const matVal = billableLen > 0 && rate > 0 ? roundDecimal(billableLen * rate, 2) : 0;
    return {
      rateBasis: 'Auto',
      billableQty: billableLen,
      effectiveUom: ratePerUom,
      materialValue: matVal,
      formulaDescription: `Length UOM (${ratePerUom}): ${billableLen} × ${rate}`,
    };
  }

  const fallbackQty = quantity > 0 ? quantity : netWtMt;
  const matVal = fallbackQty > 0 && rate > 0 ? roundDecimal(fallbackQty * rate, 2) : 0;
  return {
    rateBasis: 'Auto',
    billableQty: fallbackQty,
    effectiveUom: ratePerUom,
    materialValue: matVal,
    formulaDescription: `UOM (${ratePerUom}): ${fallbackQty} × ${rate}`,
  };
}
