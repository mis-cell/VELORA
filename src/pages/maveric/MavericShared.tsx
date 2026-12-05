import React, { useEffect, useMemo, useState } from 'react';
import { Search, X } from 'lucide-react';
import { apiGet } from '../../lib/api';
import { sanitizeCsvCell } from '../../shared/formatters';

export interface MavericLookups {
  customers: Array<{
    id: string;
    code: string;
    name: string;
    segment: string;
    gstin: string | null;
    gst_state_code: string | null;
    city: string | null;
    state: string | null;
    address: string | null;
    tds_tcs_flag: string;
    is_above_50l: number;
    cumulative_sale_inr: number;
  }>;
  brokers: Array<{
    id: string;
    code: string;
    name: string;
    gstin: string | null;
    state_code: string | null;
    commission_basis: string;
    commission_rate: number;
  }>;
  products: Array<{
    id: string;
    code: string;
    name: string;
    category: string;
    hsn_code: string;
    gst_rate_pct: number;
    standard_rate_inr: number;
    primary_uom: string;
    secondary_uom: string;
    kg_per_secondary_unit: number;
  }>;
  packaging_types: Array<{
    id: string;
    code: string;
    name: string;
    standard_bale_weight_kg: number;
    pieces_per_bale: number;
  }>;
  allocations: Array<Record<string, unknown>>;
  contracts: Array<Record<string, unknown>>;
  proformas: Array<Record<string, unknown>>;
  pcsos: Array<Record<string, unknown>>;
  tax_invoices: Array<Record<string, unknown>>;
  iw_entries: Array<Record<string, unknown>>;
  arns: Array<Record<string, unknown>>;
  unit_master: Array<{
    id: string;
    code: string;
    name: string;
    unit_type: 'Measurement' | 'Physical Packing';
    category: string;
    base_factor_kg: number | null;
    sort_order: number;
    status: 'Active' | 'Inactive';
  }>;
  units_of_measure: Array<{
    id: string;
    code: string;
    name: string;
    unit_type: 'Measurement' | 'Physical Packing';
    category: string;
    base_factor_kg: number | null;
    sort_order: number;
    status: 'Active' | 'Inactive';
  }>;
}

export function useMavericLookups() {
  const [lookups, setLookups] = useState<MavericLookups | null>(null);
  const [loading, setLoading] = useState(true);

  const reload = async () => {
    setLoading(true);
    try {
      const data = await apiGet<MavericLookups>('/maveric/lookups');
      setLookups(data);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void reload();
  }, []);

  return { lookups, loading, reload };
}

export interface LookupColumn {
  key: string;
  label: string;
}

interface F11LookupModalProps {
  open: boolean;
  title: string;
  rows: Array<Record<string, unknown>>;
  columns: LookupColumn[];
  onSelect: (row: Record<string, unknown>) => void;
  onClose: () => void;
}

export function F11LookupModal({ open, title, rows, columns, onSelect, onClose }: F11LookupModalProps) {
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (open) setQuery('');
  }, [open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((r) =>
      columns.some((c) => String(r[c.key] ?? '').toLowerCase().includes(q))
    );
  }, [rows, columns, query]);

  if (!open) return null;

  return (
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-[60] bg-black/55 backdrop-blur-xs flex items-center justify-center p-4 no-print">
      <div className="w-full max-w-3xl bg-white dark:bg-[#1A1824] border border-[#EBDCE2] dark:border-[#2D293E] rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[82vh]">
        <div className="h-[3px] w-full feather-accent-bar shrink-0" />
        <div className="px-4 py-3 border-b border-[#EBDCE2] dark:border-[#2D293E] flex items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-[#1F1926] dark:text-white">
              F11 Master Lookup — {title}
            </h3>
            <p className="text-[11px] text-[#6E5F73] dark:text-[#A99BB0]">
              Click any row to populate form fields automatically.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#6E5F73] hover:bg-[#FFF0F3] dark:hover:bg-[#252134]"
            aria-label="Close lookup"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-4 py-2.5 border-b border-[#F3E7EC] dark:border-[#252134] bg-[#FDF8FA] dark:bg-[#14121C]">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#E6324B] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') onClose();
                if (e.key === 'Enter' && filtered.length > 0) {
                  e.preventDefault();
                  onSelect(filtered[0]);
                  onClose();
                }
              }}
              placeholder={`Search ${title}... (Enter selects first match)`}
              className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-[#E7D8DF] dark:border-[#322C45] bg-white dark:bg-[#13111B] text-xs text-[#1F1926] dark:text-white focus:outline-none focus:border-[#E6324B]"
            />
          </div>
        </div>

        <div className="flex-1 overflow-auto">
          <table className="w-full text-xs text-left">
            <thead className="sticky top-0 bg-[#FAF4F6] dark:bg-[#232032] border-b border-[#EBDCE2] dark:border-[#2D293E] text-[#5A4C60] dark:text-[#C5B9CE]">
              <tr>
                {columns.map((c) => (
                  <th key={c.key} className="px-3 py-2 font-semibold whitespace-nowrap">
                    {c.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F3E7EC] dark:divide-[#252134]">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={columns.length} className="px-4 py-8 text-center text-[#6E5F73]">
                    No matching records found.
                  </td>
                </tr>
              ) : (
                filtered.map((row, idx) => (
                  <tr
                    key={String(row.id || idx)}
                    onClick={() => {
                      onSelect(row);
                      onClose();
                    }}
                    className="cursor-pointer hover:bg-[#FFF0F3] dark:hover:bg-[#261E2E] transition-colors"
                  >
                    {columns.map((c) => (
                      <td key={c.key} className="px-3 py-2 text-[#1F1926] dark:text-[#EFEAF4] whitespace-nowrap max-w-[260px] truncate">
                        {String(row[c.key] ?? '—')}
                      </td>
                    ))}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

interface F11TriggerInputProps {
  value: string;
  onChange: (val: string) => void;
  onOpenLookup: () => void;
  placeholder?: string;
  disabled?: boolean;
  readOnly?: boolean;
  compactTag?: boolean;
}

export function F11TriggerInput({
  value,
  onChange,
  onOpenLookup,
  placeholder,
  disabled,
  readOnly,
  compactTag,
}: F11TriggerInputProps) {
  return (
    <div className="flex items-center gap-1.5 w-full">
      <input
        type="text"
        value={value}
        disabled={disabled}
        readOnly={readOnly}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'F11' && !disabled) {
            e.preventDefault();
            onOpenLookup();
          }
        }}
        placeholder={placeholder}
        className="w-full px-2.5 py-1.5 rounded-md border border-[#DFCED6] dark:border-[#352F47] bg-white dark:bg-[#13111B] text-xs text-[#1F1926] dark:text-white focus:outline-none focus:border-[#E6324B] disabled:opacity-50"
      />
      <button
        type="button"
        disabled={disabled}
        onClick={onOpenLookup}
        title="Press F11 or click to open lookup"
        className="px-2 py-1.5 rounded-md border border-[#E6324B]/30 bg-[#FFF0F3] dark:bg-[#2B1B27] text-[#C81E45] dark:text-[#FB7185] text-[10px] font-mono font-bold hover:bg-[#E6324B] hover:text-white transition-colors shrink-0 disabled:opacity-40"
      >
        {compactTag ? 'F11' : '(Press F11)'}
      </button>
    </div>
  );
}

export function MavericShellCard({
  title,
  subtitle,
  rightSlot,
  children,
}: {
  title: string;
  subtitle?: string;
  rightSlot?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="bg-white/95 dark:bg-[#1A1824] border border-[#EBDCE2] dark:border-[#2D293E] rounded-xl shadow-xs overflow-hidden">
      <div className="h-[3px] w-full feather-accent-bar" />
      <div className="px-5 py-3.5 border-b border-[#EBDCE2] dark:border-[#2D293E] bg-gradient-to-r from-[#FFF7F8] via-white to-[#F2FAFC] dark:from-[#211B29] dark:via-[#1A1824] dark:to-[#16212A] flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5">
            <span className="text-[11px] font-mono font-bold tracking-widest uppercase text-[#E6324B]">
              VELORA
            </span>
            <span className="text-[#D4C2CB] dark:text-[#3E3754]">·</span>
            <h1 className="text-base font-bold text-[#1F1926] dark:text-white tracking-tight">
              {title}
            </h1>
          </div>
          {subtitle && (
            <p className="text-xs text-[#6E5F73] dark:text-[#A99BB0] mt-0.5">{subtitle}</p>
          )}
        </div>
        <div className="flex items-center gap-3">
          {rightSlot}
          <span className="hidden sm:inline-block text-xs font-semibold text-[#189AB4] dark:text-[#38BDF8]">
            Bally Jute Company Ltd.
          </span>
        </div>
      </div>
      <div className="p-5">{children}</div>
    </div>
  );
}

export function FieldRow({
  label,
  children,
  required,
  className = '',
}: {
  label: string;
  children: React.ReactNode;
  required?: boolean;
  className?: string;
}) {
  return (
    <div className={`flex flex-col gap-1 ${className}`}>
      <label className="text-xs font-semibold text-[#2d2035] dark:text-[#f2e8fa] leading-tight">
        {label}
        {required && <span className="text-[#E6324B] ml-0.5">*</span>}
      </label>
      {children}
    </div>
  );
}

export const inputCls =
  'w-full px-2.5 py-1.5 rounded-md border border-[#DFCED6] dark:border-[#352F47] bg-white dark:bg-[#13111B] text-xs text-[#1F1926] dark:text-white focus:outline-none focus:border-[#E6324B] disabled:opacity-55';

export const monoInputCls = `${inputCls} font-mono tabular-nums`;

export function toDisplayDate(iso?: string | null): string {
  if (!iso) return '';
  const m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  return String(iso);
}

export function lastDayOfMonthIso(year: number, month: number): string {
  const dt = new Date(Date.UTC(year, month, 0));
  return dt.toISOString().slice(0, 10);
}

export function downloadTextFile(filename: string, content: string, mime = 'text/plain;charset=utf-8'): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function downloadExcelCsv(filename: string, headers: string[], rows: Array<Array<string | number>>): void {
  const lines = [
    headers.map((h) => `"${sanitizeCsvCell(h).replace(/"/g, '""')}"`).join(','),
    ...rows.map((r) => r.map((v) => `"${sanitizeCsvCell(v).replace(/"/g, '""')}"`).join(',')),
  ];
  const baseName = filename.replace(/\.(xls|xlsx|csv)$/i, '');
  downloadTextFile(`${baseName}.csv`, '\uFEFF' + lines.join('\r\n'), 'text/csv;charset=utf-8');
}
