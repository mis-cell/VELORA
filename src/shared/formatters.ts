/**
 * VELORA Shared Financial, Indian Regional & Safe Decimal Formatting Utilities
 * Default Locale: en-IN | Currency: INR | Timezone: Asia/Kolkata | Date: DD-MM-YYYY
 */

export type NumberDisplayMode = 'standard' | 'indian_compact';

/** Round to fixed decimals using safe integer scaling to avoid float drift */
export function roundDecimal(value: number, decimals = 2): number {
  if (!Number.isFinite(value)) return 0;
  const factor = Math.pow(10, decimals);
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

/** Exact percentage calculation following Section 16 rules: returns null (display N/A) when denominator is 0 or missing */
export function safePercentage(numerator: number | null | undefined, denominator: number | null | undefined, decimals = 2): number | null {
  if (numerator === null || numerator === undefined || denominator === null || denominator === undefined) {
    return null;
  }
  if (!Number.isFinite(numerator) || !Number.isFinite(denominator) || denominator === 0) {
    return null;
  }
  return roundDecimal((numerator / denominator) * 100, decimals);
}

export function formatPercentage(value: number | null | undefined, decimals = 2): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return 'N/A';
  }
  return `${value.toFixed(decimals)}%`;
}

/** Indian comma grouping (12,34,567.89) or Lakh/Crore compact notation */
export function formatINR(
  amount: number | null | undefined,
  mode: NumberDisplayMode = 'standard',
  currency = 'INR'
): string {
  if (amount === null || amount === undefined || !Number.isFinite(amount)) {
    return 'N/A';
  }
  const symbol = currency === 'INR' ? '₹' : currency === 'USD' ? '$' : currency === 'EUR' ? '€' : currency === 'GBP' ? '£' : `${currency} `;
  const sign = amount < 0 ? '-' : '';
  const abs = Math.abs(amount);

  if (mode === 'indian_compact' && currency === 'INR') {
    if (abs >= 1_00_00_000) {
      return `${sign}${symbol}${(abs / 1_00_00_000).toFixed(2)} Cr`;
    }
    if (abs >= 1_00_000) {
      return `${sign}${symbol}${(abs / 1_00_000).toFixed(2)} L`;
    }
  }

  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(abs);
  return `${sign}${symbol}${formatted}`;
}

export function formatQuantity(qty: number | null | undefined, unit?: string, decimals = 2): string {
  if (qty === null || qty === undefined || !Number.isFinite(qty)) {
    return 'N/A';
  }
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(qty);
  return unit ? `${formatted} ${unit}` : formatted;
}

/** Formats ISO date/timestamp to Indian business standard DD-MM-YYYY */
export function formatDateIN(iso: string | null | undefined, includeTime = false): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  if (!includeTime) return `${dd}-${mm}-${yyyy}`;
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${dd}-${mm}-${yyyy} ${hh}:${min}`;
}

/** Protects CSV exports against spreadsheet formula injection (=, +, -, @, tab, CR) */
export function sanitizeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  let str = String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}
