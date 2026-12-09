import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Eye,
  FileSpreadsheet,
  Pencil,
  Power,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiDelete, apiGet, apiPatch, apiPost, apiPut } from '../lib/api';
import { DashboardHeader } from '../components/DashboardHeader';
import { DashboardKpis } from '../components/DashboardKpis';
import { EnterpriseTable, type TableColumnDef } from '../components/EnterpriseTable';
import { ErpBadge } from '../components/ErpFormPrimitives';
import { NumericInput } from '../components/NumericInput';

interface PackingMasterRecord extends Record<string, unknown> {
  id: string;
  code: string;
  uom: string;
  packing: string;
  qty: number;
  standard_bale_weight_kg: number;
  strapping_spec: string;
  moisture_allowance_pct: number;
  sort_order: number;
  status: string;
  source?: string;
}

interface PackingFormState {
  code: string;
  uom: string;
  packing: string;
  qty: string;
  standard_bale_weight_kg: string;
  strapping_spec: string;
  moisture_allowance_pct: string;
  status: 'Active' | 'Inactive';
}

const DEFAULT_FORM: PackingFormState = {
  code: '',
  uom: 'Mtr',
  packing: '',
  qty: '0',
  standard_bale_weight_kg: '0',
  strapping_spec: '',
  moisture_allowance_pct: '14',
  status: 'Active',
};

function parseCsvImportRows(csvText: string): Array<{ uom: string; packing: string; qty: number; status?: string; code?: string }> {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (!lines.length) return [];

  const splitLine = (line: string): string[] => {
    const out: string[] = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        out.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  };

  const firstCells = splitLine(lines[0]).map((c) => c.toLowerCase());
  const hasHeader = firstCells.some((c) => ['uom', 'packing', 'qty', 'code', 'name'].includes(c));
  const dataLines = hasHeader ? lines.slice(1) : lines;

  const colIndex = (candidates: string[], fallback: number) => {
    if (!hasHeader) return fallback;
    const idx = firstCells.findIndex((c) => candidates.includes(c));
    return idx >= 0 ? idx : -1;
  };

  const iUom = colIndex(['uom', 'unit'], 0);
  const iPacking = colIndex(['packing', 'name', 'description', 'packing_name'], 1);
  const iQty = colIndex(['qty', 'quantity', 'pieces_per_bale'], 2);
  const iStatus = colIndex(['status'], 3);
  const iCode = colIndex(['code', 'packing_code'], -1);

  const parsed: Array<{ uom: string; packing: string; qty: number; status?: string; code?: string }> = [];
  for (const line of dataLines) {
    const cells = splitLine(line);
    const packing = (iPacking >= 0 ? cells[iPacking] : cells[1] || '').trim();
    if (!packing) continue;
    const uom = ((iUom >= 0 ? cells[iUom] : cells[0]) || 'Mtr').trim() || 'Mtr';
    const qty = Number(iQty >= 0 ? cells[iQty] : cells[2] || 0);
    const status = iStatus >= 0 && cells[iStatus] ? cells[iStatus].trim() : 'Active';
    const code = iCode >= 0 && cells[iCode] ? cells[iCode].trim() : undefined;
    parsed.push({
      uom,
      packing,
      qty: Number.isFinite(qty) && qty >= 0 ? qty : 0,
      status,
      code,
    });
  }
  return parsed;
}

export function PackingMasterPage() {
  const { can, notify, refreshLookups } = useAuth();
  const canAdd = can('MASTER_PACKAGING', 'add');
  const canEdit = can('MASTER_PACKAGING', 'edit');
  const canDelete = can('MASTER_PACKAGING', 'delete');
  const canImport = can('MASTER_PACKAGING', 'import') || canAdd;

  const [rows, setRows] = useState<PackingMasterRecord[]>([]);
  const [sourceTable, setSourceTable] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [uomFilter, setUomFilter] = useState<string>('ALL');

  const [modalMode, setModalMode] = useState<'create' | 'edit' | 'view' | null>(null);
  const [activeRecord, setActiveRecord] = useState<PackingMasterRecord | null>(null);
  const [form, setForm] = useState<PackingFormState>(DEFAULT_FORM);
  const [saving, setSaving] = useState(false);

  const [confirmDelete, setConfirmDelete] = useState<PackingMasterRecord | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState('');
  const [importing, setImporting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await apiGet<{ rows: PackingMasterRecord[]; total?: number; sourceTable?: string | null }>(
        '/velora/packing-master',
        { includeInactive: 'true' }
      );
      setRows(res.rows || []);
      setSourceTable(res.sourceTable || 'Packing_Master');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to load Packing Master records from PostgreSQL.';
      setLoadError(msg);
      notify('error', msg);
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  const uomOptions = useMemo(() => {
    const set = new Set<string>();
    for (const r of rows) {
      const u = String(r.uom || '').trim();
      if (u) set.add(u);
    }
    return ['ALL', ...Array.from(set).sort()];
  }, [rows]);

  const filteredRows = useMemo(() => {
    if (uomFilter === 'ALL') return rows;
    return rows.filter((r) => String(r.uom || '').toLowerCase() === uomFilter.toLowerCase());
  }, [rows, uomFilter]);

  const stats = useMemo(() => {
    const active = rows.filter((r) => String(r.status || 'Active').toLowerCase() === 'active').length;
    const inactive = rows.length - active;
    const uoms = new Set(rows.map((r) => String(r.uom || '').trim()).filter(Boolean)).size;
    return { active, inactive, uoms };
  }, [rows]);

  const openCreate = () => {
    setActiveRecord(null);
    setForm(DEFAULT_FORM);
    setModalMode('create');
  };

  const openEdit = (rec: PackingMasterRecord) => {
    setActiveRecord(rec);
    setForm({
      code: String(rec.code || ''),
      uom: String(rec.uom || 'Mtr'),
      packing: String(rec.packing || ''),
      qty: String(rec.qty ?? 0),
      standard_bale_weight_kg: String(rec.standard_bale_weight_kg ?? 0),
      strapping_spec: String(rec.strapping_spec || ''),
      moisture_allowance_pct: String(rec.moisture_allowance_pct ?? 14),
      status: String(rec.status || 'Active') === 'Inactive' ? 'Inactive' : 'Active',
    });
    setModalMode('edit');
  };

  const openView = (rec: PackingMasterRecord) => {
    setActiveRecord(rec);
    setModalMode('view');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const packing = form.packing.trim();
    const uom = form.uom.trim() || 'Mtr';
    const qty = Number(form.qty);
    if (!packing) {
      notify('error', 'Packing description is required.');
      return;
    }
    if (!Number.isFinite(qty) || qty < 0) {
      notify('error', 'Quantity must be a valid non-negative number.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        code: form.code.trim() || undefined,
        uom,
        packing,
        qty,
        standard_bale_weight_kg: Number(form.standard_bale_weight_kg) || 0,
        strapping_spec: form.strapping_spec.trim(),
        moisture_allowance_pct: Number(form.moisture_allowance_pct) || 14,
        status: form.status,
      };

      if (modalMode === 'edit' && activeRecord) {
        await apiPut(`/velora/packing-master/${encodeURIComponent(activeRecord.id)}`, payload);
        notify('success', `Packing Master "${packing}" updated in database.`);
      } else {
        await apiPost('/velora/packing-master', payload);
        notify('success', `Packing Master "${packing}" saved to database.`);
      }
      setModalMode(null);
      await load();
      await refreshLookups();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to save Packing Master record.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (rec: PackingMasterRecord) => {
    const nextStatus = String(rec.status || 'Active') === 'Active' ? 'Inactive' : 'Active';
    try {
      await apiPatch(`/velora/packing-master/${encodeURIComponent(rec.id)}/status`, { status: nextStatus });
      notify('success', `${rec.packing} (${rec.uom}) marked ${nextStatus}.`);
      await load();
      await refreshLookups();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to update packing status.');
    }
  };

  const handleDelete = async () => {
    if (!confirmDelete) return;
    try {
      await apiDelete(`/velora/packing-master/${encodeURIComponent(confirmDelete.id)}`);
      notify('success', `Packing Master record "${confirmDelete.packing}" deleted.`);
      setConfirmDelete(null);
      await load();
      await refreshLookups();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to delete Packing Master record.');
    }
  };

  const handleImportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseCsvImportRows(importText);
    if (!parsed.length) {
      notify('error', 'No valid rows detected. Include UOM, PACKING, QTY columns.');
      return;
    }
    setImporting(true);
    try {
      const res = await apiPost<{ inserted: number; skipped: number; errors: string[] }>('/velora/packing-master/import', {
        rows: parsed,
      });
      notify(
        'success',
        `Imported ${res.inserted} packing standard(s)${res.skipped ? `, skipped ${res.skipped} duplicate(s)` : ''}.`
      );
      setImportOpen(false);
      setImportText('');
      await load();
      await refreshLookups();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Import failed.');
    } finally {
      setImporting(false);
    }
  };

  const handleDownloadTemplate = () => {
    const sample = ['UOM,PACKING,QTY,STATUS', 'Mtr,500 Mtr,500,Active', 'Pcs,500Pcs,500,Active', 'Yds,1000 Yds,1000,Active'].join('\n');
    const blob = new Blob([sample], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'velora_packing_master_template.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const columns: TableColumnDef[] = useMemo(
    () => [
      { key: 'code', label: 'Code', type: 'text' },
      {
        key: 'uom',
        label: 'UOM',
        type: 'text',
        render: (r) => <ErpBadge tone="ocean">{String(r.uom || '—')}</ErpBadge>,
      },
      { key: 'packing', label: 'Packing Standard', type: 'text' },
      { key: 'qty', label: 'Qty / Unit', type: 'number', summable: true },
      { key: 'standard_bale_weight_kg', label: 'Std Bale Wt (KG)', type: 'number' },
      { key: 'strapping_spec', label: 'Strapping & Liner', type: 'text' },
      { key: 'status', label: 'Status', type: 'status' },
    ],
    []
  );

  return (
    <div className="space-y-4">
      <DashboardHeader
        title="Packing Master"
        subtitle={`Live PostgreSQL synchronisation (${sourceTable || 'Packing_Master'}) · Packaging & Baling Standards`}
        count={rows.length}
        newButtonLabel="+ New Packing Standard"
        onNewClick={openCreate}
        canCreate={canAdd}
        onRefresh={() => void load()}
        isRefreshing={loading}
        rightSlot={
          canImport ? (
            <button type="button" onClick={() => setImportOpen(true)} className="velora-btn-outline">
              <Upload className="w-3.5 h-3.5" />
              <span>Import CSV</span>
            </button>
          ) : undefined
        }
      />

      <DashboardKpis
        cards={[
          { label: 'Total Standards', value: rows.length, sublabel: sourceTable || 'Packing_Master', icon: 'records' },
          { label: 'Active Standards', value: stats.active, sublabel: 'Selectable in Sales & Invoices', icon: 'status' },
          { label: 'Inactive Standards', value: stats.inactive, sublabel: 'Retained historical records', icon: 'category' },
          { label: 'UOM Coverage', value: `${stats.uoms} UOMs`, sublabel: 'Distinct unit bases', icon: 'quantity' },
        ]}
      />

      {/* UOM Quick Filter Strip */}
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-xs font-bold text-[var(--velora-ink-secondary)] mr-1">Filter by UOM:</span>
        {uomOptions.map((u) => (
          <button
            key={u}
            type="button"
            onClick={() => setUomFilter(u)}
            className={uomFilter === u ? 'velora-btn-primary !py-1 !px-2.5' : 'velora-btn-outline !py-1 !px-2.5'}
          >
            {u === 'ALL' ? `All (${rows.length})` : u}
          </button>
        ))}
      </div>

      <EnterpriseTable
        title="Packing Master Register"
        subtitle="Authorized packaging definitions from PostgreSQL"
        moduleCode="MASTER_PACKAGING"
        columns={columns}
        rows={filteredRows}
        loading={loading}
        error={loadError}
        onRetry={() => void load()}
        statusFilterOptions={['Active', 'Inactive']}
        onRowClick={(r) => openView(r as PackingMasterRecord)}
        rowActions={(row) => {
          const rec = row as PackingMasterRecord;
          const isActive = String(rec.status || 'Active') === 'Active';
          return (
            <div className="inline-flex items-center gap-1">
              <button
                type="button"
                onClick={() => openView(rec)}
                className="p-1.5 rounded text-[var(--velora-ink-secondary)] hover:bg-[var(--velora-primary-tint)] hover:text-[var(--velora-ink-strong)]"
                title="View Details"
              >
                <Eye className="w-3.5 h-3.5" />
              </button>
              {canEdit && (
                <button
                  type="button"
                  onClick={() => void handleToggleStatus(rec)}
                  className={`p-1.5 rounded ${
                    isActive
                      ? 'text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/40'
                      : 'text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40'
                  }`}
                  title={isActive ? 'Mark Inactive' : 'Activate Standard'}
                >
                  <Power className="w-3.5 h-3.5" />
                </button>
              )}
              {canEdit && (
                <button
                  type="button"
                  onClick={() => openEdit(rec)}
                  className="p-1.5 rounded text-[var(--velora-primary)] dark:text-[#60A5FA] hover:bg-[var(--velora-primary-tint)]"
                  title="Edit"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
              )}
              {canDelete && (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(rec)}
                  className="p-1.5 rounded text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40"
                  title="Delete"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          );
        }}
      />

      {/* Add / Edit / View Modal */}
      {modalMode && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 velora-modal-backdrop flex items-center justify-center p-4">
          <div className="w-full max-w-xl bg-[var(--velora-surface)] border border-[var(--velora-border-strong)] rounded-xl overflow-hidden shadow-2xl">
            <div className="h-[3px] w-full feather-accent-bar" />
            <div className="px-5 py-3 velora-modal-header flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="w-4 h-4 text-[var(--velora-primary)]" />
                <h3 className="text-sm font-bold text-[var(--velora-ink-strong)]">
                  {modalMode === 'create'
                    ? 'New Packing Master Entry'
                    : modalMode === 'edit'
                    ? `Edit Packing Master · ${activeRecord?.code || ''}`
                    : `Packing Standard Details · ${activeRecord?.code || ''}`}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setModalMode(null)}
                className="p-1 rounded text-[var(--velora-ink-muted)] hover:text-[var(--velora-ink-strong)]"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {modalMode === 'view' && activeRecord ? (
              <div className="p-5 space-y-4 text-xs">
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  <div>
                    <div className="velora-label">Code</div>
                    <div className="font-mono font-bold text-[var(--velora-ink-strong)]">{activeRecord.code}</div>
                  </div>
                  <div>
                    <div className="velora-label">UOM</div>
                    <ErpBadge tone="ocean">{activeRecord.uom}</ErpBadge>
                  </div>
                  <div>
                    <div className="velora-label">Status</div>
                    <ErpBadge tone={activeRecord.status === 'Active' ? 'success' : 'danger'}>{activeRecord.status}</ErpBadge>
                  </div>
                  <div className="col-span-2 sm:col-span-2">
                    <div className="velora-label">Packing Description</div>
                    <div className="font-bold text-sm text-[var(--velora-ink-strong)]">{activeRecord.packing}</div>
                  </div>
                  <div>
                    <div className="velora-label">Qty / Unit</div>
                    <div className="font-mono font-bold text-sm text-[var(--velora-ink-strong)]">{activeRecord.qty}</div>
                  </div>
                  <div>
                    <div className="velora-label">Std Bale Weight (KG)</div>
                    <div className="font-mono font-semibold text-[var(--velora-ink)]">
                      {activeRecord.standard_bale_weight_kg ?? 0}
                    </div>
                  </div>
                  <div>
                    <div className="velora-label">Moisture Regain %</div>
                    <div className="font-mono font-semibold text-[var(--velora-ink)]">
                      {activeRecord.moisture_allowance_pct ?? 14}%
                    </div>
                  </div>
                  <div>
                    <div className="velora-label">DB Table</div>
                    <div className="font-mono text-[var(--velora-ink-secondary)]">{activeRecord.source || 'Packing_Master'}</div>
                  </div>
                  <div className="col-span-2 sm:col-span-3">
                    <div className="velora-label">Strapping &amp; Liner Specification</div>
                    <div className="text-[var(--velora-ink)]">{activeRecord.strapping_spec || '—'}</div>
                  </div>
                </div>
                <div className="flex justify-end gap-2 pt-3 border-t border-[var(--velora-border)]">
                  {canEdit && (
                    <button type="button" onClick={() => openEdit(activeRecord)} className="velora-btn-secondary">
                      <Pencil className="w-3.5 h-3.5" />
                      <span>Edit Record</span>
                    </button>
                  )}
                  <button type="button" onClick={() => setModalMode(null)} className="velora-btn-outline">
                    Close
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSave} className="p-5 space-y-3 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="velora-label">Packing Code (Auto if blank)</label>
                    <input
                      type="text"
                      value={form.code}
                      onChange={(e) => setForm((f) => ({ ...f, code: e.target.value }))}
                      placeholder="e.g. PM-01"
                      className="velora-input font-mono"
                    />
                  </div>
                  <div>
                    <label className="velora-label">UOM *</label>
                    <select
                      value={form.uom}
                      onChange={(e) => setForm((f) => ({ ...f, uom: e.target.value }))}
                      className="velora-input"
                      required
                    >
                      {['Mtr', 'Pcs', 'Yds', 'Kg', 'Bales', 'Truss', 'Rolls'].map((u) => (
                        <option key={u} value={u}>
                          {u}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="velora-label">Packing Standard Name *</label>
                    <input
                      type="text"
                      required
                      value={form.packing}
                      onChange={(e) => setForm((f) => ({ ...f, packing: e.target.value }))}
                      placeholder="e.g. 500 Mtr / 500Pcs / 1000 Yds Iron Bound"
                      className="velora-input"
                    />
                  </div>
                  <div>
                    <label className="velora-label">Quantity per Unit *</label>
                    <NumericInput
                      value={form.qty}
                      onChange={(e) => setForm((f) => ({ ...f, qty: e.target.value }))}
                      placeholder="0"
                      min={0}
                      step="any"
                      className="velora-mono-input"
                    />
                  </div>
                  <div>
                    <label className="velora-label">Std Bale Weight (KG)</label>
                    <NumericInput
                      value={form.standard_bale_weight_kg}
                      onChange={(e) => setForm((f) => ({ ...f, standard_bale_weight_kg: e.target.value }))}
                      placeholder="0"
                      min={0}
                      step="any"
                      className="velora-mono-input"
                    />
                  </div>
                  <div>
                    <label className="velora-label">Moisture Allowance %</label>
                    <NumericInput
                      value={form.moisture_allowance_pct}
                      onChange={(e) => setForm((f) => ({ ...f, moisture_allowance_pct: e.target.value }))}
                      placeholder="14"
                      min={0}
                      max={40}
                      step="0.1"
                      className="velora-mono-input"
                    />
                  </div>
                  <div>
                    <label className="velora-label">Status *</label>
                    <select
                      value={form.status}
                      onChange={(e) => setForm((f) => ({ ...f, status: e.target.value as 'Active' | 'Inactive' }))}
                      className="velora-input"
                    >
                      <option value="Active">Active</option>
                      <option value="Inactive">Inactive</option>
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="velora-label">Strapping &amp; Liner Spec</label>
                    <input
                      type="text"
                      value={form.strapping_spec}
                      onChange={(e) => setForm((f) => ({ ...f, strapping_spec: e.target.value }))}
                      placeholder="e.g. Double Iron Hoop + Poly Liner"
                      className="velora-input"
                    />
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-3 border-t border-[var(--velora-border)]">
                  <button type="button" onClick={() => setModalMode(null)} className="velora-btn-outline">
                    Cancel
                  </button>
                  <button type="submit" disabled={saving} className="velora-btn-primary">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>{saving ? 'Saving...' : modalMode === 'edit' ? 'Update Standard' : 'Save Standard'}</span>
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Import CSV Modal */}
      {importOpen && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 velora-modal-backdrop flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-[var(--velora-surface)] border border-[var(--velora-border-strong)] rounded-xl overflow-hidden shadow-2xl">
            <div className="h-[3px] w-full feather-accent-bar" />
            <div className="px-5 py-3 velora-modal-header flex items-center justify-between">
              <h3 className="text-sm font-bold text-[var(--velora-ink-strong)]">Import Packing Master (CSV)</h3>
              <button type="button" onClick={() => setImportOpen(false)} className="text-[var(--velora-ink-muted)] hover:text-[var(--velora-ink-strong)]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleImportSubmit} className="p-5 space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[var(--velora-ink-secondary)]">
                  Upload a CSV file or paste rows with columns: <code>UOM,PACKING,QTY,STATUS</code>
                </span>
                <button type="button" onClick={handleDownloadTemplate} className="velora-btn-outline !py-1 !px-2.5">
                  <Download className="w-3 h-3" />
                  <span>Template</span>
                </button>
              </div>
              <input
                type="file"
                accept=".csv,text/csv"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  void file.text().then((txt) => setImportText(txt));
                }}
                className="velora-input h-auto py-1.5"
              />
              <textarea
                rows={6}
                required
                value={importText}
                onChange={(e) => setImportText(e.target.value)}
                placeholder={'UOM,PACKING,QTY,STATUS\nMtr,500 Mtr,500,Active\nPcs,500Pcs,500,Active'}
                className="velora-input font-mono text-xs"
              />
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setImportOpen(false)} className="velora-btn-outline">
                  Cancel
                </button>
                <button type="submit" disabled={importing} className="velora-btn-primary">
                  <Upload className="w-3.5 h-3.5" />
                  <span>{importing ? 'Importing...' : 'Import to PostgreSQL'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {confirmDelete && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 velora-modal-backdrop flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-[var(--velora-surface)] border border-[var(--velora-border-strong)] rounded-xl overflow-hidden shadow-xl">
            <div className="h-[3px] w-full feather-accent-bar" />
            <div className="p-5">
              <h3 className="text-sm font-bold text-[var(--velora-ink-strong)]">Confirm Delete Packing Standard</h3>
              <p className="mt-1.5 text-xs text-[var(--velora-ink-secondary)]">
                Are you sure you want to permanently remove{' '}
                <span className="font-mono font-bold text-[var(--velora-ink-strong)]">
                  {confirmDelete.packing} ({confirmDelete.uom} · {confirmDelete.qty})
                </span>
                ? This action is recorded in the audit trail.
              </p>
              <div className="mt-4 flex justify-end gap-2">
                <button type="button" onClick={() => setConfirmDelete(null)} className="velora-btn-outline">
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => void handleDelete()}
                  className="px-3.5 py-1.5 rounded-md bg-red-700 hover:bg-red-800 text-white text-xs font-bold"
                >
                  Delete Record
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
