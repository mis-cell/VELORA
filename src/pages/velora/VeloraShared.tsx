import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';
import { apiGet } from '../../lib/api';
import { sanitizeCsvCell } from '../../shared/formatters';

export interface VeloraLookups {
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
    rate_basis?: string | null;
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
    unit_per_bale?: number;
    unit?: string;
    gsm?: number;
    width?: number;
    weight_ton_per_bale?: number;
  }>;
  qualities?: VeloraLookups['products'];
  packaging_types: Array<{
    id: string;
    code: string;
    name: string;
    standard_bale_weight_kg: number;
    pieces_per_bale: number;
  }>;
  packing_master?: Array<{
    id: string;
    code: string;
    uom: string;
    packing: string;
    qty: number;
    sort_order?: number;
    status?: string;
  }>;
  allocations: Array<Record<string, unknown>>;
  contracts: Array<Record<string, unknown>>;
  proformas: Array<Record<string, unknown>>;
  pcsos: Array<Record<string, unknown>>;
  tax_invoices: Array<Record<string, unknown>>;
  iw_entries: Array<Record<string, unknown>>;
  arns: Array<Record<string, unknown>>;
  transporters?: Array<{
    id: string;
    code: string;
    name: string;
    gstin: string;
    address: string;
  }>;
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
  errors?: Record<string, string>;
}

export function useVeloraLookups() {
  const [lookups, setLookups] = useState<VeloraLookups | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = async () => {
    setLoading(true);
    setError(null);
    let next: VeloraLookups | null = null;
    let errMsg: string | null = null;

    try {
      const data = await apiGet<VeloraLookups>('/velora/lookups');
      next = { ...data };
      if (data.errors && Object.keys(data.errors).length > 0) {
        errMsg = Object.entries(data.errors)
          .slice(0, 2)
          .map(([k, v]) => `${k}: ${v}`)
          .join(' | ');
      }
    } catch (err) {
      errMsg = err instanceof Error ? err.message : 'Unable to load master lookups from database.';
    }

    // Defensive fallback if /velora/lookups failed (e.g., before backend restart) or returned empty
    if (!next) {
      next = {
        customers: [],
        brokers: [],
        products: [],
        qualities: [],
        packaging_types: [],
        packing_master: [],
        allocations: [],
        contracts: [],
        proformas: [],
        pcsos: [],
        tax_invoices: [],
        iw_entries: [],
        arns: [],
        unit_master: [],
        units_of_measure: [],
      };
    }

    if ((!next.qualities || next.qualities.length === 0) && (!next.products || next.products.length === 0)) {
      try {
        const prodRes = await apiGet<{ rows: VeloraLookups['products'] }>('/entities/products', { status: 'Active' });
        if (prodRes.rows?.length) {
          next.products = prodRes.rows;
          next.qualities = prodRes.rows;
        }
      } catch {
        // keep primary error if any
      }
    }

    if (!next.packing_master || next.packing_master.length === 0) {
      try {
        const pmRes = await apiGet<{ rows: VeloraLookups['packing_master'] }>('/velora/packing-master', { includeInactive: 'false' });
        if (pmRes.rows?.length) {
          next.packing_master = pmRes.rows;
        }
      } catch {
        // keep primary error if any
      }
    }

    setLookups(next);
    setError(errMsg);
    setLoading(false);
  };

  useEffect(() => {
    void reload();
  }, []);

  return { lookups, loading, error, reload };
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
  error?: string | null;
  onRetry?: () => void;
  onSelect: (row: Record<string, unknown>) => void;
  onClose: () => void;
}

export function F11LookupModal({ open, title, rows, columns, error, onRetry, onSelect, onClose }: F11LookupModalProps) {
  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);
  const rowRefs = useRef<Array<HTMLTableRowElement | null>>([]);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const scrollByKeyRef = useRef(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((r) =>
      columns.some((c) => String(r[c.key] ?? '').toLowerCase().includes(q))
    );
  }, [rows, columns, query]);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIdx(0);
      rowRefs.current = [];
      scrollByKeyRef.current = false;
      requestAnimationFrame(() => searchInputRef.current?.focus());
    }
  }, [open]);

  useEffect(() => {
    setActiveIdx(0);
    scrollByKeyRef.current = false;
  }, [query]);

  useEffect(() => {
    if (filtered.length > 0 && activeIdx >= filtered.length) {
      setActiveIdx(filtered.length - 1);
    }
  }, [filtered.length, activeIdx]);

  useEffect(() => {
    if (!open || !scrollByKeyRef.current) return;
    scrollByKeyRef.current = false;
    const rowEl = rowRefs.current[activeIdx];
    rowEl?.scrollIntoView({ block: 'nearest' });
  }, [activeIdx, open]);

  if (!open) return null;

  const selectIndex = (idx: number) => {
    const chosen = filtered[idx];
    if (!chosen) return;
    onSelect(chosen);
    onClose();
  };

  const handleNavigationKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      onClose();
      return;
    }
    if (filtered.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      e.stopPropagation();
      scrollByKeyRef.current = true;
      setActiveIdx((prev) => (prev + 1 < filtered.length ? prev + 1 : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      e.stopPropagation();
      scrollByKeyRef.current = true;
      setActiveIdx((prev) => (prev - 1 >= 0 ? prev - 1 : filtered.length - 1));
    } else if (e.key === 'PageDown') {
      e.preventDefault();
      e.stopPropagation();
      scrollByKeyRef.current = true;
      setActiveIdx((prev) => Math.min(filtered.length - 1, prev + 8));
    } else if (e.key === 'PageUp') {
      e.preventDefault();
      e.stopPropagation();
      scrollByKeyRef.current = true;
      setActiveIdx((prev) => Math.max(0, prev - 8));
    } else if (e.key === 'Home') {
      e.preventDefault();
      e.stopPropagation();
      scrollByKeyRef.current = true;
      setActiveIdx(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      e.stopPropagation();
      scrollByKeyRef.current = true;
      setActiveIdx(filtered.length - 1);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation();
      selectIndex(activeIdx >= 0 && activeIdx < filtered.length ? activeIdx : 0);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      onKeyDown={handleNavigationKeyDown}
      className="fixed inset-0 z-[60] velora-modal-backdrop flex items-center justify-center p-4 no-print"
    >
      <div className="w-full max-w-3xl bg-[var(--velora-surface)] border border-[var(--velora-border-strong)] workspace-dialog rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[82vh]">
        <div className="h-[3px] w-full feather-accent-bar shrink-0" />
        <div className="px-4 py-2.5 velora-modal-header flex items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-extrabold text-[var(--velora-ink-strong)]">
              F11 Master Lookup — {title}
            </h3>
            <p className="text-[11px] font-medium text-[var(--velora-ink-secondary)]">
              Use ↑ / ↓ arrow keys to highlight, then press Enter or click any row to populate form fields.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-md text-[var(--velora-ink-secondary)] hover:text-[var(--velora-coral)] hover:bg-[var(--velora-rose-tint)]"
            aria-label="Close lookup"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-4 py-2 border-b border-[var(--velora-border)] bg-[var(--velora-surface-alt)]">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[var(--velora-primary)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              ref={searchInputRef}
              type="text"
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={`Search ${title}... (↑/↓ move, Enter selects)`}
              style={{ paddingLeft: '2.25rem' }}
              className="velora-input pl-9"
            />
          </div>
        </div>

        <div className="flex-1 overflow-auto">
          <table className="workspace-data w-full text-xs text-left">
            <thead className="sticky top-0 z-10 velora-table-head border-b-2 border-[var(--velora-border-strong)]">
              <tr>
                {columns.map((c) => (
                  <th key={c.key} className="px-3 py-2 font-bold whitespace-nowrap">
                    {c.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--velora-border)]">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={columns.length} className="px-4 py-8 text-center">
                    {error ? (
                      <div className="inline-flex flex-col items-center gap-2 max-w-md px-4 py-3 rounded-lg border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/50 text-red-800 dark:text-red-200">
                        <span className="font-bold text-xs">Failed to load master records from database</span>
                        <span className="text-[11px] font-mono">{error}</span>
                        {onRetry && (
                          <button type="button" onClick={onRetry} className="velora-btn-outline !py-1 !px-2.5">
                            Retry Load
                          </button>
                        )}
                      </div>
                    ) : (
                      <span className="text-[var(--velora-ink-muted)]">No matching records found.</span>
                    )}
                  </td>
                </tr>
              ) : (
                filtered.map((row, idx) => {
                  const isActive = idx === activeIdx;
                  return (
                    <tr
                      key={String(row.id || idx)}
                      ref={(el) => {
                        rowRefs.current[idx] = el;
                      }}
                      aria-selected={isActive}
                      data-active={isActive ? 'true' : undefined}
                      onMouseEnter={() => setActiveIdx(idx)}
                      onClick={() => selectIndex(idx)}
                      className={`cursor-pointer transition-colors ${
                        isActive
                          ? 'bg-[var(--velora-primary-tint)] ring-1 ring-inset ring-[var(--velora-primary)]/45 font-semibold'
                          : 'even:bg-[var(--velora-surface-alt)] hover:bg-[var(--velora-primary-tint)]/70'
                      }`}
                    >
                      {columns.map((c) => (
                        <td
                          key={c.key}
                          className={`px-3 py-1.5 whitespace-nowrap max-w-[260px] truncate ${
                            isActive ? 'text-[var(--velora-ink-strong)]' : 'text-[var(--velora-ink)]'
                          }`}
                        >
                          {String(row[c.key] ?? '—')}
                        </td>
                      ))}
                    </tr>
                  );
                })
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
  ariaLabel?: string;
  listId?: string;
}

export function F11TriggerInput({
  value,
  onChange,
  onOpenLookup,
  placeholder,
  disabled,
  readOnly,
  compactTag,
  ariaLabel,
  listId,
}: F11TriggerInputProps) {
  return (
    <div className="flex items-center gap-1 w-full">
      <input
        type="text"
        aria-label={ariaLabel}
        list={listId}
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
        className="velora-input disabled:opacity-55"
      />
      <button
        type="button"
        disabled={disabled}
        onClick={onOpenLookup}
        title="Press F11 or click to open lookup"
        className="h-[32px] px-2 rounded-md border border-[#E6324B]/35 bg-[var(--velora-rose-tint)] text-[var(--velora-coral)] text-[10px] font-mono font-bold hover:bg-[#E6324B] hover:text-white transition-colors shrink-0 disabled:opacity-40 whitespace-nowrap cursor-pointer"
      >
        {compactTag ? 'F11' : '(F11)'}
      </button>
    </div>
  );
}

export function VeloraShellCard({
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
    <div className="bg-[var(--velora-surface)] border border-[var(--velora-border)] rounded-lg shadow-xs overflow-hidden">
      <div className="h-[3px] w-full feather-accent-bar" />
      <div className="register-heading rounded-none border-0 border-b border-[var(--velora-border)] flex flex-wrap items-center justify-between gap-2.5">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-[10.5px] font-mono font-bold tracking-widest uppercase text-[var(--velora-coral)]">
              VELORA
            </span>
            <span className="text-[var(--velora-border-strong)]">·</span>
            <h1 className="text-[14.5px] font-bold text-[var(--velora-ink-strong)] tracking-tight leading-tight">
              {title}
            </h1>
          </div>
          {subtitle && (
            <p className="text-[11px] text-[var(--velora-ink-muted)] mt-0.5 leading-snug">{subtitle}</p>
          )}
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          {rightSlot}
          <span className="hidden sm:inline-block text-[11.5px] font-semibold text-[var(--velora-ocean)]">
            Bally Jute Company Ltd.
          </span>
        </div>
      </div>
      <div className="p-3">{children}</div>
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
    <div className={`flex flex-col gap-0.5 min-w-0 ${className}`}>
      <label className="velora-label truncate" title={label}>
        {label}
        {required && <span className="text-[var(--velora-coral)] ml-0.5">*</span>}
      </label>
      {children}
    </div>
  );
}

export const inputCls = 'velora-input disabled:opacity-60';
export const monoInputCls = 'velora-mono-input disabled:opacity-60';
export const readOnlyInputCls = 'velora-readonly-input';
export const calcInputCls = 'velora-calc-input';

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
