import { roundDecimal } from './formatters.ts';
import { GST_STATE_CODES, HANDLING_TRANSPORT_RATES } from './proformaDetails.ts';

const VALID_GST_STATE_CODES = new Set(GST_STATE_CODES.map((s) => s.code));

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

export interface UnitMasterRecord extends UnitLookupEntry {
  status?: string | null;
  sort_order?: number | null;
}

export type UnitRole = 'physical' | 'measurement';

export interface ClassifiedUnitSets {
  measurementUnits: string[];
  physicalUnits: string[];
  measurementMap: Map<string, string>;
  physicalMap: Map<string, string>;
}

const PHYSICAL_ONLY_UNIT_KEYS = new Set([
  'bale',
  'bales',
  'truss',
  'trusses',
  'roll',
  'rolls',
  'bundle',
  'bundles',
]);

const PHYSICAL_ALIAS_PAIRS: ReadonlyArray<readonly [string, string]> = [
  ['bale', 'bales'],
  ['roll', 'rolls'],
  ['bundle', 'bundles'],
  ['truss', 'trusses'],
];

const MEASUREMENT_ALIAS_GROUPS: ReadonlyArray<readonly string[]> = [
  ['meter', 'meters', 'metre', 'metres', 'mtr', 'mtrs', 'm'],
  ['pieces', 'piece', 'pcs', 'pc'],
  ['yards', 'yard', 'yds', 'yd'],
  ['kg', 'kgs', 'kilogram', 'kilograms'],
  ['metric ton', 'metric tons', 'metric tonne', 'metric tonnes', 'm.ton', 'mton', 'm.t.', 'm.t', 'mt'],
  ['quintal', 'quintals', 'qtl'],
];

export function isUnitRowActive(status: unknown): boolean {
  const s = normKey(status);
  if (!s) return true;
  return s === 'active' || s === '1' || s === 'true' || s === 'y' || s === 'yes';
}

export function classifyUnitRecord(entry: Pick<UnitLookupEntry, 'code' | 'name' | 'unit_type' | 'category'>): UnitRole {
  const nameKey = normKey(entry.name);
  const codeKey = normKey(entry.code);
  const typeKey = normKey(entry.unit_type);
  const catKey = normKey(entry.category);

  // Known physical container units (Bales, Truss, Rolls, Bundles) must always be Physical Packing
  // and must never leak into Measurement (Packing Unit / Quantity Unit) dropdowns.
  if (PHYSICAL_ONLY_UNIT_KEYS.has(nameKey) || PHYSICAL_ONLY_UNIT_KEYS.has(codeKey)) {
    return 'physical';
  }
  if (typeKey.includes('physical') || typeKey.includes('packing')) {
    return 'physical';
  }
  if (catKey === 'packaging' || catKey === 'physical packing') {
    return 'physical';
  }
  if (nameKey === 'piece' && !typeKey.includes('measurement')) {
    return 'physical';
  }
  return 'measurement';
}

export function buildClassifiedUnitSets(
  rows: ReadonlyArray<UnitMasterRecord>,
  measurementDefaults: ReadonlyArray<string>,
  physicalDefaults: ReadonlyArray<string>
): ClassifiedUnitSets {
  const measurementByName = new Map<string, { name: string; code: string; sort_order: number }>();
  const physicalByName = new Map<string, { name: string; code: string; sort_order: number }>();
  const inactiveMeasurement = new Set<string>();
  const inactivePhysical = new Set<string>();

  for (const r of rows) {
    const name = String(r.name || '').trim();
    if (!name) continue;
    const key = name.toLowerCase();
    const role = classifyUnitRecord(r);
    if (!isUnitRowActive(r.status)) {
      if (role === 'physical') inactivePhysical.add(key);
      else inactiveMeasurement.add(key);
      continue;
    }
    const sort = Number.isFinite(Number(r.sort_order)) ? Number(r.sort_order) : 99;
    const code = normKey(r.code);
    const targetMap = role === 'physical' ? physicalByName : measurementByName;
    const existing = targetMap.get(key);
    if (!existing || sort < existing.sort_order) {
      targetMap.set(key, { name, code, sort_order: sort });
    }
  }

  const measurementMap = new Map<string, string>();
  const physicalMap = new Map<string, string>();

  const registerPhysicalAliases = (canonicalName: string, code = '') => {
    const key = canonicalName.toLowerCase();
    if (!physicalMap.has(key)) physicalMap.set(key, canonicalName);
    if (code && !physicalMap.has(code)) physicalMap.set(code, canonicalName);
    for (const [singular, plural] of PHYSICAL_ALIAS_PAIRS) {
      if (key === singular || key === plural || code === singular || code === plural) {
        if (!physicalMap.has(singular)) physicalMap.set(singular, canonicalName);
        if (!physicalMap.has(plural)) physicalMap.set(plural, canonicalName);
      }
    }
  };

  const registerMeasurementAliases = (canonicalName: string, code = '') => {
    const key = canonicalName.toLowerCase();
    if (!measurementMap.has(key)) measurementMap.set(key, canonicalName);
    if (code && !PHYSICAL_ONLY_UNIT_KEYS.has(code) && !measurementMap.has(code)) {
      measurementMap.set(code, canonicalName);
    }
    for (const group of MEASUREMENT_ALIAS_GROUPS) {
      if (group.includes(key) || (code && group.includes(code))) {
        for (const alias of group) {
          if (alias === 'piece' && key !== 'piece') continue;
          if (!measurementMap.has(alias)) measurementMap.set(alias, canonicalName);
        }
      }
    }
  };

  const sortedPhysical = Array.from(physicalByName.values()).sort(
    (a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name)
  );
  for (const item of sortedPhysical) {
    registerPhysicalAliases(item.name, item.code);
  }
  for (const def of physicalDefaults) {
    const key = def.toLowerCase();
    if (!physicalMap.has(key) && !inactivePhysical.has(key)) {
      physicalByName.set(key, { name: def, code: '', sort_order: 900 + physicalByName.size });
      registerPhysicalAliases(def);
    }
  }

  const sortedMeasurement = Array.from(measurementByName.values()).sort(
    (a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name)
  );
  for (const item of sortedMeasurement) {
    registerMeasurementAliases(item.name, item.code);
  }
  for (const def of measurementDefaults) {
    const key = def.toLowerCase();
    if (!measurementMap.has(key) && !inactiveMeasurement.has(key)) {
      measurementByName.set(key, { name: def, code: '', sort_order: 900 + measurementByName.size });
      registerMeasurementAliases(def);
    }
  }

  const physicalUnits = Array.from(physicalByName.values())
    .sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name))
    .map((x) => x.name);

  const measurementUnits = Array.from(measurementByName.values())
    .sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name))
    .map((x) => x.name);

  return {
    measurementUnits,
    physicalUnits,
    measurementMap,
    physicalMap,
  };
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

export function isBaleUnit(unitName: unknown): boolean {
  return /^\s*bales?\s*$/i.test(String(unitName || ''));
}

export function resolveTaxInvoiceRateBasis(
  rateBasis: unknown,
  unitName: unknown,
  customerRateBasis?: unknown
): 'Bale' | 'Weight' {
  const explicit = normalizeRateBasis(rateBasis);
  if (explicit === 'Bale' || explicit === 'Weight') return explicit;
  const partyBasis = normalizeRateBasis(customerRateBasis);
  if (partyBasis === 'Bale' || partyBasis === 'Weight') return partyBasis;
  return isBaleUnit(unitName) ? 'Bale' : 'Weight';
}

export type QualityCalculationType = 'Actual' | 'Other';

export function isKgQuantityUnit(uom: unknown): boolean {
  const key = normKey(uom);
  return key === 'kg' || key === 'kgs' || key === 'kilogram' || key === 'kilograms';
}

export function resolveTaxInvoiceQualityType(
  qualityType: unknown,
  packingCode?: unknown,
  packingName?: unknown
): QualityCalculationType {
  const normalized = normKey(qualityType);
  if (normalized === 'other') return 'Other';
  if (normalized === 'actual') return 'Actual';
  const hasPackingMaster =
    String(packingCode ?? '').trim().length > 0 || String(packingName ?? '').trim().length > 0;
  return hasPackingMaster ? 'Other' : 'Actual';
}

export function computeDefaultPShtMt(netWeightMt: number): number {
  const safeNet = Math.max(0, Number(netWeightMt) || 0);
  return safeNet > 0 ? roundDecimal(safeNet * 0.0075, 4) : 0;
}

/**
 * Matches Excel: ROUNDUP(IF(Unit="Piece", UnitPerBale*GSM/1000000, IF(Unit="Meter", UnitPerBale*GSM*Width/100000000, 0)), 3)
 */
export function computeQualityWeightPerBaleMt(input: {
  unit?: unknown;
  unitPerBale?: unknown;
  gsm?: unknown;
  width?: unknown;
}): number {
  const unitKey = normKey(input.unit);
  const unitPerBale = Math.max(0, Number(input.unitPerBale) || 0);
  const gsm = Math.max(0, Number(input.gsm) || 0);
  const width = Math.max(0, Number(input.width) || 0);

  let raw = 0;
  if (unitKey === 'piece' || unitKey === 'pieces' || unitKey === 'pcs' || unitKey === 'pc') {
    raw = (unitPerBale * gsm) / 1_000_000;
  } else if (unitKey === 'meter' || unitKey === 'meters' || unitKey === 'metre' || unitKey === 'metres' || unitKey === 'mtr') {
    raw = (unitPerBale * gsm * width) / 100_000_000;
  } else {
    return 0;
  }

  if (raw <= 0 || !Number.isFinite(raw)) return 0;
  return Math.ceil(raw * 1000 - 1e-9) / 1000;
}

export function computeNetWeightFromQualityBales(weightTonPerBale: number, noOfUnit: number): number {
  const safeWeight = Math.max(0, Number(weightTonPerBale) || 0);
  const safeUnits = Math.max(0, Number(noOfUnit) || 0);
  if (safeWeight <= 0 || safeUnits <= 0) return 0;
  return roundDecimal(safeWeight * safeUnits, 3);
}

export function isRollsUnit(unitName: unknown): boolean {
  return /^\s*rolls?\s*$/i.test(String(unitName || ''));
}

export function extractQualityGmsPerMtr(
  qualityName: unknown,
  qualityMeta?: { gsm?: unknown; width?: unknown; gms_per_mtr?: unknown; weight_per_mtr?: unknown } | null
): number {
  const text = String(qualityName || '');
  const match = text.match(/(\d+(?:\.\d+)?)\s*(?:gms?|gm|g)\s*\/\s*(?:mtr|meter|metre|m)\b/i);
  if (match) {
    const parsed = Number(match[1]);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  const explicit = Number(qualityMeta?.gms_per_mtr ?? qualityMeta?.weight_per_mtr ?? 0);
  if (Number.isFinite(explicit) && explicit > 0) return explicit;
  const gsm = Number(qualityMeta?.gsm ?? 0);
  const width = Number(qualityMeta?.width ?? 0);
  if (Number.isFinite(gsm) && gsm > 0 && Number.isFinite(width) && width > 0) {
    return roundDecimal((gsm * width) / 100, 4);
  }
  return 0;
}

export function parsePackingMeters(packingName: unknown, uom: unknown): number {
  const defaultMeters = isRollsUnit(uom) ? 500 : 1000;
  const raw = String(packingName || '').trim();
  if (!raw || /^actual$/i.test(raw) || raw === '0') return defaultMeters;
  const m = raw.match(/(\d+(?:\.\d+)?)\s*(?:mtr|meter|metre|m)\b/i);
  if (m) {
    const parsed = Number(m[1]);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  if (/^\d+(?:\.\d+)?$/.test(raw)) {
    const parsed = Number(raw);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return defaultMeters;
}

export interface RollsBalesPricingInput {
  quantity: unknown;
  uom: unknown;
  gmsPerMtr: unknown;
  packingMeters?: unknown;
  packingName?: unknown;
  actualPrice?: unknown;
  ratePerMt?: unknown;
  actualPriceDecimals?: number;
}

export interface RollsBalesPricingResult {
  mode: 'Rolls' | 'Bales';
  defaultPackingLabel: string;
  packingMeters: number;
  convertedMeters: number;
  exactWeightMt: number;
  weightMt: number;
  actualPrice: number;
  totalValue: number;
  ratePerMt: number;
  basicPrice: number;
}

export function computeRollsBalesPricing(
  input: RollsBalesPricingInput
): RollsBalesPricingResult | null {
  const isRolls = isRollsUnit(input.uom);
  const isBales = isBaleUnit(input.uom);
  if (!isRolls && !isBales) return null;

  const mode: 'Rolls' | 'Bales' = isRolls ? 'Rolls' : 'Bales';
  const defaultPackingLabel = isRolls ? 'Actual' : '1000Mtr';
  const explicitPack = Number(input.packingMeters);
  const packingMeters =
    Number.isFinite(explicitPack) && explicitPack > 0
      ? explicitPack
      : parsePackingMeters(input.packingName, mode);

  const qty = Math.max(0, Number(input.quantity) || 0);
  const gmsPerMtr = Math.max(0, Number(input.gmsPerMtr) || 0);
  const convertedMeters = qty > 0 ? roundDecimal(qty * packingMeters, 2) : 0;
  const exactWeightMt =
    convertedMeters > 0 && gmsPerMtr > 0 ? (convertedMeters * gmsPerMtr) / 1_000_000 : 0;
  const weightMt = exactWeightMt > 0 ? roundDecimal(exactWeightMt, 3) : 0;
  const priceDecimals =
    typeof input.actualPriceDecimals === 'number' ? input.actualPriceDecimals : 2;

  if (mode === 'Rolls') {
    const actualPrice = Math.max(0, Number(input.actualPrice) || 0);
    const totalValue =
      convertedMeters > 0 && actualPrice > 0
        ? roundDecimal((convertedMeters / 100) * actualPrice, 2)
        : 0;
    const ratePerMt =
      totalValue > 0 && exactWeightMt > 0 ? roundDecimal(totalValue / exactWeightMt, 0) : 0;
    return {
      mode,
      defaultPackingLabel,
      packingMeters,
      convertedMeters,
      exactWeightMt,
      weightMt,
      actualPrice,
      totalValue,
      ratePerMt,
      basicPrice: ratePerMt,
    };
  }

  // Bales mode: Rate / M.Ton is entered manually; Actual Price = ((weight * Rate) / converted) * 100
  const ratePerMt = Math.max(0, Number(input.ratePerMt) || 0);
  const actualPrice =
    weightMt > 0 && ratePerMt > 0 && convertedMeters > 0
      ? roundDecimal(((weightMt * ratePerMt) / convertedMeters) * 100, priceDecimals)
      : 0;
  const totalValue =
    weightMt > 0 && ratePerMt > 0 ? roundDecimal(weightMt * ratePerMt, 2) : 0;
  return {
    mode,
    defaultPackingLabel,
    packingMeters,
    convertedMeters,
    exactWeightMt,
    weightMt,
    actualPrice,
    totalValue,
    ratePerMt,
    basicPrice: ratePerMt,
  };
}

export function computeTaxInvoiceBrandingPrice(
  saleChannel: unknown,
  quantityMyp: unknown
): number {
  const channel = String(saleChannel || '').trim().toLowerCase();
  if (channel !== 'government') return 0;
  const qty = Number(quantityMyp);
  if (!Number.isFinite(qty) || qty <= 0) return 0;
  return roundDecimal(qty * 0.5, 2);
}

export function computeTaxInvoiceHandlingCharge(
  handlingChargeType: unknown,
  quantityMyp: unknown,
  fallbackManualAmount?: unknown
): number {
  const typeKey = String(handlingChargeType || '').trim();
  if (!typeKey) return 0;
  if (Object.hasOwn(HANDLING_TRANSPORT_RATES, typeKey)) {
    const handlingCost = HANDLING_TRANSPORT_RATES[typeKey as keyof typeof HANDLING_TRANSPORT_RATES];
    const qty = Math.max(0, Number(quantityMyp) || 0);
    if (handlingCost <= 0 || qty <= 0) return 0;
    return roundDecimal((handlingCost * qty) / 100, 2);
  }
  const fallback = Number(fallbackManualAmount);
  return Number.isFinite(fallback) && fallback > 0 ? roundDecimal(fallback, 2) : 0;
}

export function computeTaxInvoiceFobValue(
  totalDollar: unknown,
  conversionRate: unknown
): number {
  const dollars = Number(totalDollar);
  const rate = Number(conversionRate);
  if (!Number.isFinite(dollars) || dollars <= 0 || !Number.isFinite(rate) || rate <= 0) {
    return 0;
  }
  return roundDecimal(dollars * rate, 2);
}

export function normalizeBuyerStateCode(stateCode: unknown): string {
  if (stateCode === null || stateCode === undefined) return '';
  const trimmed = String(stateCode).trim();
  if (!trimmed) return '';
  if (!/^\d{1,2}$/.test(trimmed)) return '';
  const padded = trimmed.padStart(2, '0');
  return VALID_GST_STATE_CODES.has(padded) ? padded : '';
}

export interface TaxInvoiceGstSplitInput {
  saleChannel: unknown;
  buyerStateCode: unknown;
  gstPercent: unknown;
  taxableAmount: unknown;
  tcsAmount?: unknown;
  above50L?: boolean;
}

export interface TaxInvoiceGstSplitResult {
  normalizedBuyerStateCode: string;
  isWestBengal: boolean;
  isExport: boolean;
  hasValidBuyerState: boolean;
  gstPercent: number;
  cgstPct: number;
  sgstPct: number;
  igstPct: number;
  cgstAmt: number;
  sgstAmt: number;
  igstAmt: number;
  totalGstAmt: number;
  tcsAmt: number;
  totalInvoiceAmt: number;
}

export function computeTaxInvoiceGstSplit(
  input: TaxInvoiceGstSplitInput
): TaxInvoiceGstSplitResult {
  const channelKey = String(input.saleChannel || '').trim().toLowerCase();
  const isExport = channelKey === 'export';
  const normalizedBuyerStateCode = normalizeBuyerStateCode(input.buyerStateCode);
  const hasValidBuyerState = normalizedBuyerStateCode !== '';
  const isWestBengal = normalizedBuyerStateCode === '19';

  const rawTaxable = Number(input.taxableAmount);
  const taxable = Number.isFinite(rawTaxable) && rawTaxable > 0 ? roundDecimal(rawTaxable, 2) : 0;

  const rawGstPct = Number(input.gstPercent);
  const gstPercent = isExport
    ? 0
    : Number.isFinite(rawGstPct) && rawGstPct >= 0
    ? roundDecimal(rawGstPct, 2)
    : 0;

  let cgstPct = 0;
  let sgstPct = 0;
  let igstPct = 0;

  // Apply GST strictly when non-Export and Buyer State Code is valid (never auto-apply IGST on blank/invalid state code)
  if (!isExport && hasValidBuyerState && gstPercent > 0) {
    if (isWestBengal) {
      cgstPct = roundDecimal(gstPercent / 2, 2);
      sgstPct = roundDecimal(gstPercent / 2, 2);
      igstPct = 0;
    } else {
      cgstPct = 0;
      sgstPct = 0;
      igstPct = gstPercent;
    }
  }

  // All CGST, SGST, IGST amounts are computed exclusively on Taxable Amount
  const cgstAmt = cgstPct > 0 ? roundDecimal((taxable * cgstPct) / 100, 2) : 0;
  const sgstAmt = sgstPct > 0 ? roundDecimal((taxable * sgstPct) / 100, 2) : 0;
  const igstAmt = igstPct > 0 ? roundDecimal((taxable * igstPct) / 100, 2) : 0;
  const totalGstAmt = roundDecimal(cgstAmt + sgstAmt + igstAmt, 2);

  const rawTcs = Number(input.tcsAmount);
  const manualTcs = Number.isFinite(rawTcs) && rawTcs > 0 ? roundDecimal(rawTcs, 2) : 0;
  const tcsAmt =
    input.above50L && !isExport
      ? roundDecimal((taxable + totalGstAmt) * 0.001, 2)
      : manualTcs;

  const totalInvoiceAmt = roundDecimal(taxable + totalGstAmt + tcsAmt, 2);

  return {
    normalizedBuyerStateCode,
    isWestBengal,
    isExport,
    hasValidBuyerState,
    gstPercent,
    cgstPct,
    sgstPct,
    igstPct,
    cgstAmt,
    sgstAmt,
    igstAmt,
    totalGstAmt,
    tcsAmt,
    totalInvoiceAmt,
  };
}

export function computeTaxInvoiceTaxableAmount(input: {
  materialValue: number;
  handlingCharge?: number;
  brandingCharge?: number;
  otherChargesSigned?: number;
  discountAmount?: number;
}): number {
  const mat = Number.isFinite(Number(input.materialValue)) ? Number(input.materialValue) : 0;
  const handling = Number.isFinite(Number(input.handlingCharge)) ? Number(input.handlingCharge) : 0;
  const branding = Number.isFinite(Number(input.brandingCharge)) ? Number(input.brandingCharge) : 0;
  const other = Number.isFinite(Number(input.otherChargesSigned)) ? Number(input.otherChargesSigned) : 0;
  const discount = Number.isFinite(Number(input.discountAmount)) ? Number(input.discountAmount) : 0;
  // Auto-calculated Government Branding Price applies only once Material Value > 0
  // so Taxable Amount never jumps (e.g., to Qty × 0.50) before a Rate is entered.
  // Explicitly selected Handling Charge, Other Charges, and Discounts are reflected; P/Sht Value is never added.
  const applicableBranding = mat > 0 ? branding : 0;
  return Math.max(0, roundDecimal(mat + handling + applicableBranding + other - discount, 2));
}

export interface TaxInvoiceValuationInput {
  rateBasis?: unknown;
  customerRateBasis?: unknown;
  rateUom?: unknown;
  qualityType?: unknown;
  packingCode?: unknown;
  packingName?: unknown;
  packingQty: number;
  packingUnit: string;
  noOfUnit: number;
  unitName: string;
  quantityMyp: number;
  quantityUnit?: string;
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
  qualityType: QualityCalculationType;
  isYarn: boolean;
  rateBasis: 'Bale' | 'Weight';
  effectiveRateUom: string;
  billableQty: number;
  materialValue: number;
  pShtValue: number;
  formulaDescription: string;
}

export function computeTaxInvoiceMaterialValuation(
  input: TaxInvoiceValuationInput
): TaxInvoiceValuationResult {
  const qualityType = resolveTaxInvoiceQualityType(input.qualityType, input.packingCode, input.packingName);
  const qty = Math.max(0, Number(input.quantityMyp) || 0);
  const pShtMt = Math.max(0, Number(input.pShtMt) || 0);
  const rate = Math.max(0, Number(input.rateValue) || 0);
  const ratePct = (Number.isFinite(Number(input.rateTypePct)) && Number(input.rateTypePct) > 0 ? Number(input.rateTypePct) : 100) / 100;
  const qtyUnit = String(input.quantityUnit || input.packingUnit || 'Meter').trim() || 'Meter';
  const unitName = String(input.unitName || 'Bales').trim() || 'Bales';
  const isYarn = isKgQuantityUnit(qtyUnit);
  const effectiveBasis: 'Bale' | 'Weight' = isYarn
    ? 'Weight'
    : resolveTaxInvoiceRateBasis(input.rateBasis, unitName, input.customerRateBasis);
  const pShtValue = pShtMt > 0 && rate > 0 ? roundDecimal(pShtMt * rate * ratePct, 2) : 0;

  if (input.saleChannel === 'Export' && Number(input.totalDollar || 0) > 0) {
    const fxRate = Number(input.conversionRate) || 1;
    const fxMatVal = roundDecimal(Number(input.totalDollar) * fxRate, 2);
    return {
      qualityType,
      isYarn,
      rateBasis: effectiveBasis,
      effectiveRateUom: 'USD',
      billableQty: Number(input.totalDollar),
      materialValue: fxMatVal,
      pShtValue,
      formulaDescription: `Export FX: $${Number(input.totalDollar).toFixed(2)} × ${fxRate}`,
    };
  }

  if (isYarn) {
    const materialValue = qty > 0 && rate > 0 ? roundDecimal((qty / 1000) * rate * ratePct, 2) : 0;
    return {
      qualityType,
      isYarn: true,
      rateBasis: 'Weight',
      effectiveRateUom: 'MT (1,000 Kg)',
      billableQty: roundDecimal(qty / 1000, 4),
      materialValue,
      pShtValue,
      formulaDescription: `Yarn (${qtyUnit}): (${qty} / 1,000) × ${rate}${ratePct !== 1 ? ` × ${(ratePct * 100).toFixed(2)}%` : ''}`,
    };
  }

  const materialValue = qty > 0 && rate > 0 ? roundDecimal((rate / 100) * qty * ratePct, 2) : 0;
  return {
    qualityType,
    isYarn: false,
    rateBasis: effectiveBasis,
    effectiveRateUom: `Per 100 ${qtyUnit}`,
    billableQty: qty,
    materialValue,
    pShtValue,
    formulaDescription: `(${rate} / 100) × ${qty} ${qtyUnit}${ratePct !== 1 ? ` × ${(ratePct * 100).toFixed(2)}%` : ''}`,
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
