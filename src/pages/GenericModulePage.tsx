import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRightLeft, Eye, GitBranch, Info, Pencil, Power, Trash2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiDelete, apiGet, apiPost, apiPut } from '../lib/api';
import { ENTITY_CONFIGS } from '../shared/entities';
import { EnterpriseTable, type TableColumnDef } from '../components/EnterpriseTable';
import { EntityDrawerForm } from '../components/EntityDrawerForm';
import { DocumentFlowModal } from '../components/DocumentFlowModal';
import { DashboardHeader } from '../components/DashboardHeader';
import { DashboardKpis } from '../components/DashboardKpis';
import { roundDecimal } from '../shared/formatters';

interface GenericModulePageProps {
  entityKey: string;
  onNavigate: (route: string) => void;
}

export function GenericModulePage({ entityKey, onNavigate }: GenericModulePageProps) {
  const config = ENTITY_CONFIGS[entityKey];
  const { lookups, can, notify, refreshLookups } = useAuth();

  const [rows, setRows] = useState<Array<Record<string, unknown>>>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [drawer, setDrawer] = useState<{ open: boolean; mode: 'create' | 'edit' | 'view'; record: Record<string, unknown> | null }>({
    open: false,
    mode: 'create',
    record: null,
  });
  const [flowId, setFlowId] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<Record<string, unknown> | null>(null);

  const load = async () => {
    if (!config) return;
    setLoading(true);
    setLoadError(null);
    try {
      const res = await apiGet<{ rows: Array<Record<string, unknown>> }>(`/entities/${config.key}`);
      setRows(res.rows || []);
    } catch (err) {
      const msg = err instanceof Error ? err.message : `Unable to load ${config.title}.`;
      setLoadError(msg);
      notify('error', msg);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entityKey]);

  const lookupDisplay = useMemo(() => {
    const maps: Record<string, Record<string, string>> = {};
    for (const [k, list] of Object.entries(lookups)) {
      const m: Record<string, string> = {};
      for (const item of list || []) {
        m[String(item.id)] = String(item.name || item.document_number || item.code || item.id);
      }
      maps[k] = m;
    }
    return maps;
  }, [lookups]);

  const kpiStats = useMemo(() => {
    if (!config) return { active: 0, pending: 0 };
    let totalQty = 0;
    let hasQty = false;
    let totalVal = 0;
    let hasVal = false;
    let active = 0;
    let pending = 0;

    for (const f of config.fields) {
      if (f.summable) {
        if (f.type === 'currency' || f.key.includes('value') || f.key.includes('amount') || f.key.includes('price')) {
          hasVal = true;
          for (const r of rows) {
            const v = Number(r[f.key]);
            if (Number.isFinite(v)) totalVal += v;
          }
        } else if (f.type === 'number' || f.key.includes('qty') || f.key.includes('weight') || f.key.includes('bales')) {
          hasQty = true;
          for (const r of rows) {
            const v = Number(r[f.key]);
            if (Number.isFinite(v)) totalQty += v;
          }
        }
      }
    }

    for (const r of rows) {
      const s = String(r.status || '').toLowerCase();
      if (['active', 'approved', 'posted', 'cleared', 'verified', 'completed'].some((k) => s.includes(k))) {
        active++;
      } else if (['draft', 'pending', 'open', 'submitted'].some((k) => s.includes(k))) {
        pending++;
      }
    }

    return {
      totalQty: hasQty ? roundDecimal(totalQty, 3) : undefined,
      totalVal: hasVal ? roundDecimal(totalVal, 2) : undefined,
      active,
      pending,
    };
  }, [config, rows]);

  const columns: TableColumnDef[] = useMemo(() => {
    if (!config) return [];
    return config.fields
      .filter((f) => !f.hideInTable && f.key !== 'company_id' && f.key !== 'mill_id')
      .map((f): TableColumnDef => {
        if (f.type === 'lookup' && f.lookupKey) {
          const lk = f.lookupKey;
          return {
            key: f.key,
            label: f.label,
            type: 'text',
            render: (row) => {
              const id = row[f.key];
              if (!id) return <span className="text-[var(--velora-ink-muted)]">—</span>;
              return <span>{lookupDisplay[lk]?.[String(id)] || String(id)}</span>;
            },
            exportValue: (row) => {
              const id = row[f.key];
              return id ? lookupDisplay[lk]?.[String(id)] || String(id) : '';
            },
          };
        }
        return {
          key: f.key,
          label: f.label,
          type: f.key === 'status' ? 'status' : f.type === 'select' || f.type === 'textarea' || f.type === 'lookup' ? 'text' : f.type,
          summable: f.summable,
        };
      });
  }, [config, lookupDisplay]);

  if (!config) {
    return <div className="p-6 text-sm text-red-600">Module configuration not found for {entityKey}.</div>;
  }

  const statusField = config.fields.find((f) => f.key === 'status');
  const canAdd = can(config.moduleCode, 'add');
  const canEdit = can(config.moduleCode, 'edit');
  const canDelete = can(config.moduleCode, 'delete');

  const handleSave = async (payload: Record<string, unknown>) => {
    if (drawer.mode === 'create') {
      await apiPost(`/entities/${config.key}`, payload);
      notify('success', `${config.singular} created successfully.`);
    } else if (drawer.mode === 'edit' && drawer.record?.id) {
      await apiPut(`/entities/${config.key}/${String(drawer.record.id)}`, payload);
      notify('success', `${config.singular} updated successfully.`);
    }
    await load();
    await refreshLookups();
  };

  const handleDelete = async () => {
    if (!confirmDelete?.id) return;
    try {
      await apiDelete(`/entities/${config.key}/${String(confirmDelete.id)}`);
      notify('success', `${config.singular} deleted.`);
      setConfirmDelete(null);
      await load();
      await refreshLookups();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to delete record.');
    }
  };

  const handleToggleUnitStatus = async (row: Record<string, unknown>) => {
    if (!row.id) return;
    const nextStatus = String(row.status || 'Active') === 'Active' ? 'Inactive' : 'Active';
    try {
      await apiPut(`/entities/${config.key}/${String(row.id)}`, { status: nextStatus });
      notify('success', `${String(row.name || row.code)} marked ${nextStatus}.`);
      await load();
      await refreshLookups();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to update status.');
    }
  };

  const handleConvertQuotation = async (row: Record<string, unknown>) => {
    try {
      const res = await apiPost<{ document_number: string }>(`/quotations/${String(row.id)}/convert`);
      notify('success', `Converted quotation to Sales Contract ${res.document_number} (Submitted for Approval).`);
      await load();
      await refreshLookups();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to convert quotation.');
    }
  };

  return (
    <div className="space-y-4">
      <DashboardHeader
        title={config.title}
        count={rows.length}
        newButtonLabel={`+ New ${config.singular}`}
        onNewClick={() => setDrawer({ open: true, mode: 'create', record: null })}
        canCreate={canAdd}
        onRefresh={() => void load()}
      />

      <DashboardKpis
        totalRecords={rows.length}
        totalQuantityMt={kpiStats.totalQty}
        totalValueInr={kpiStats.totalVal}
        activeCount={kpiStats.active}
        pendingCount={kpiStats.pending}
      />

      {/* Honest GST E-Invoice / E-Way Bill Notice on Invoices page */}
      {config.key === 'sales_invoices' && (
        <div className="p-3 rounded-lg bg-[var(--velora-cyan-tint)] border border-[var(--velora-ocean)]/30 flex items-start gap-2.5 text-xs text-[var(--velora-ink)]">
          <Info className="w-4 h-4 mt-0.5 shrink-0 text-[var(--velora-ocean)]" />
          <div>
            <span className="font-semibold">GST Statutory Controls:</span> CGST/SGST (intra-state West Bengal) and IGST (inter-state) are automatically computed from customer state &amp; HSN master. Posted invoices are financially immutable. Use the Sales Transactions IRN and e-Way Bill registers to record references issued by the GST portals.
          </div>
        </div>
      )}

      {/* Honest Cost Sheet non-profit notice */}
      {config.key === 'contract_cost_sheets' && (
        <div className="p-3 rounded-lg bg-[var(--velora-rose-tint)] border border-[var(--velora-border)] flex items-start gap-2.5 text-xs text-[var(--velora-ink-secondary)]">
          <Info className="w-4 h-4 mt-0.5 shrink-0 text-[var(--velora-coral)]" />
          <div>
            Contract Cost Sheets track operational expenditure breakdown (raw jute, spinning/weaving conversion, packing, freight, and brokerage) for Bally Jute mill cost control. Profit margin calculations are excluded by corporate policy.
          </div>
        </div>
      )}

      <EnterpriseTable
        title={config.title}
        moduleCode={config.moduleCode}
        columns={columns}
        rows={rows}
        loading={loading}
        error={loadError}
        onRetry={() => void load()}
        statusFilterOptions={statusField?.options}
        onRowClick={(r) => setDrawer({ open: true, mode: 'view', record: r })}
        rowActions={(row) => (
          <div className="inline-flex items-center gap-1">
            {config.hasDocumentFlow && (
              <button
                type="button"
                onClick={() => setFlowId(String(row.id))}
                className="p-1.5 rounded text-[var(--velora-ocean)] hover:bg-[var(--velora-cyan-tint)]"
                title="View Order-to-Cash Document Flow"
              >
                <GitBranch className="w-3.5 h-3.5" />
              </button>
            )}
            {config.key === 'quotations' && row.status !== 'Converted' && can('CONTRACTS_SALES', 'add') && (
              <button
                type="button"
                onClick={() => void handleConvertQuotation(row)}
                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[var(--velora-cyan-tint)] text-[var(--velora-ocean)] border border-[var(--velora-ocean)]/30 hover:opacity-90 text-[11px] font-semibold"
                title="Convert Quotation to Sales Contract"
              >
                <ArrowRightLeft className="w-3 h-3" />
                <span>Convert</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setDrawer({ open: true, mode: 'view', record: row })}
              className="p-1.5 rounded text-[var(--velora-ink-muted)] hover:bg-[var(--velora-surface-tint)] hover:text-[var(--velora-ink)]"
              title="View Details"
            >
              <Eye className="w-3.5 h-3.5" />
            </button>
            {canEdit && (config.key === 'unit_master' || config.key === 'units_of_measure') && (
              <button
                type="button"
                onClick={() => void handleToggleUnitStatus(row)}
                className={`p-1.5 rounded ${
                  String(row.status || 'Active') === 'Active'
                    ? 'text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-950/40'
                    : 'text-[var(--velora-ocean)] hover:bg-[var(--velora-cyan-tint)]'
                }`}
                title={String(row.status || 'Active') === 'Active' ? 'Deactivate Unit' : 'Activate Unit'}
              >
                <Power className="w-3.5 h-3.5" />
              </button>
            )}
            {canEdit && (
              <button
                type="button"
                onClick={() => setDrawer({ open: true, mode: 'edit', record: row })}
                className="p-1.5 rounded text-[var(--velora-coral)] hover:bg-[var(--velora-rose-tint)]"
                title="Edit"
              >
                <Pencil className="w-3.5 h-3.5" />
              </button>
            )}
            {canDelete && (
              <button
                type="button"
                onClick={() => setConfirmDelete(row)}
                className="p-1.5 rounded text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                title="Delete"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}
      />

      {drawer.open && (
        <EntityDrawerForm
          config={config}
          mode={drawer.mode}
          initialData={drawer.record}
          onClose={() => setDrawer({ open: false, mode: 'create', record: null })}
          onSubmit={handleSave}
        />
      )}

      {flowId && (
        <DocumentFlowModal
          entityType={config.key}
          recordId={flowId}
          onClose={() => setFlowId(null)}
          onNavigate={onNavigate}
        />
      )}

      {confirmDelete && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 velora-modal-backdrop flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-[var(--velora-surface)] border border-[var(--velora-border)] rounded-xl overflow-hidden shadow-xl">
            <div className="h-1.5 feather-accent-bar" />
            <div className="p-5">
              <h3 className="text-sm font-bold text-[var(--velora-ink)]">Confirm Delete {config.singular}</h3>
              <p className="mt-1.5 text-xs text-[var(--velora-ink-muted)]">
                Are you sure you want to permanently remove{' '}
                <span className="font-mono font-semibold text-[var(--velora-ink)]">
                  {String(confirmDelete.document_number || confirmDelete.name || confirmDelete.code || confirmDelete.id)}
                </span>
                ? This action is recorded in the audit trail.
              </p>
              <div className="mt-4 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmDelete(null)}
                  className="velora-btn-outline"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => void handleDelete()}
                  className="velora-btn-primary"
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
