import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, FileCheck2, Info, Landmark, Plus, ShieldAlert, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiGet, apiPost, apiPut } from '../lib/api';
import { ENTITY_CONFIGS } from '../shared/entities';
import { formatDateIN, formatQuantity } from '../shared/formatters';
import { EntityDrawerForm } from '../components/EntityDrawerForm';
import { ERPFormSection, ErpBadge } from '../components/ErpFormPrimitives';

interface JuteSmartSummary {
  kpis: {
    activePcsos: number;
    totalAllocatedBales: number;
    totalAllocatedBags: number;
    totalOrderedMt: number;
    totalDeliveredMt: number;
    totalPendingMt: number;
    pdlscApprovedBales: number;
    dispatchBlockedPcsos: number;
    juteSmartSyncStatus: string;
  };
  pcsos: Array<Record<string, unknown>>;
  pdlscList: Array<Record<string, unknown>>;
}

export function GovernmentJuteSmartPage() {
  const { can, notify, refreshLookups } = useAuth();
  const [data, setData] = useState<JuteSmartSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [pcsoDrawer, setPcsoDrawer] = useState(false);
  const [pdlscDrawer, setPdlscDrawer] = useState<{ open: boolean; prefillGovId?: string }>({ open: false });

  const load = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await apiGet<JuteSmartSummary>('/jute-smart/summary');
      setData(res);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to load Government Sales & JUTE-SMART summary.';
      setLoadError(msg);
      notify('error', msg);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleCreatePcso = async (payload: Record<string, unknown>) => {
    await apiPost('/entities/government_orders', payload);
    notify('success', 'Government PCSO allocation created.');
    await load();
    await refreshLookups();
  };

  const handleCreatePdlsc = async (payload: Record<string, unknown>) => {
    await apiPost('/entities/pdlsc_certificates', payload);
    notify('success', '2026 PDLSC certificate recorded and synced to PCSO dispatch eligibility.');
    await load();
    await refreshLookups();
  };

  const approvePdlsc = async (cert: Record<string, unknown>) => {
    try {
      await apiPut(`/entities/pdlsc_certificates/${String(cert.id)}`, {
        status: 'Approved',
      });
      notify('success', `PDLSC ${String(cert.certificate_number || cert.document_number || '')} approved — linked PCSO dispatch unblocked.`);
      await load();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to approve PDLSC.');
    }
  };

  const canAddGov = can('GOV_JUTE_SMART', 'add') || can('TRADE_GOV', 'add');
  const canAddPdlsc = can('TRADE_PDLSC', 'add') || can('GOV_JUTE_SMART', 'add');
  const canEditPdlsc = can('TRADE_PDLSC', 'edit') || can('GOV_JUTE_SMART', 'edit');

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="register-heading flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[var(--velora-ink-strong)] tracking-tight">
            Government Sales &amp; 2026 JUTE-SMART Compliance Desk
          </h1>
          <p className="text-xs text-[var(--velora-ink-muted)] mt-0.5">
            Bally Jute Company Limited · PCSO / JCO Allocations, ICALL &amp; INOTE Tracking, and 2026 Pre-Dispatch Loading Supervision Certificates (PDLSC)
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canAddPdlsc && (
            <button
              type="button"
              onClick={() => setPdlscDrawer({ open: true })}
              className="velora-btn-secondary"
            >
              <FileCheck2 className="w-3.5 h-3.5" />
              <span>Record PDLSC Certificate</span>
            </button>
          )}
          {canAddGov && (
            <button
              type="button"
              onClick={() => setPcsoDrawer(true)}
              className="velora-btn-primary"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New PCSO Allocation</span>
            </button>
          )}
        </div>
      </div>

      {/* Error Alert (Distinguishes DB/API Failure from Empty Dataset) */}
      {loadError && (
        <div className="p-4 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-300 dark:border-red-800 flex items-center justify-between gap-3 text-xs text-red-900 dark:text-red-200">
          <div className="font-semibold">Failed to load Government Sales &amp; JUTE-SMART data: {loadError}</div>
          <button type="button" onClick={() => void load()} className="velora-btn-outline shrink-0">
            Retry
          </button>
        </div>
      )}

      {/* Honest JUTE-SMART Portal Integration Banner */}
      <div className="p-3 rounded-lg bg-[var(--velora-cyan-tint)] border border-[#167FA8]/30 flex items-start gap-2.5 text-xs text-[var(--velora-ink)]">
        <Info className="w-4 h-4 mt-0.5 shrink-0 text-[var(--velora-ocean)]" />
        <div>
          <span className="font-semibold">JUTE-SMART Portal Sync Status:</span>{' '}
          {data?.kpis.juteSmartSyncStatus || 'Configuration Required (Office of Jute Commissioner API Not Connected)'}. All PCSO allocations, ICALL/INOTE references, and 2026 PDLSC certificates are actively governed inside Velora with live server-side conditional dispatch blocking.
        </div>
      </div>

      {/* KPI Cards */}
      {data && (
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          {[
            { label: 'Active PCSO Orders', value: String(data.kpis.activePcsos), sub: 'FCI / State Agencies' },
            { label: 'Allocated Bales', value: formatQuantity(data.kpis.totalAllocatedBales, 'Bales', 0), sub: `${formatQuantity(data.kpis.totalAllocatedBags, 'Bags', 0)}` },
            { label: 'Supplied / Pending MT', value: `${data.kpis.totalDeliveredMt} / ${data.kpis.totalPendingMt} MT`, sub: `Of ${data.kpis.totalOrderedMt} MT ordered` },
            { label: 'PDLSC Approved Bales', value: formatQuantity(data.kpis.pdlscApprovedBales, 'Bales', 0), sub: 'Cleared for dispatch' },
            {
              label: 'Dispatch-Blocked PCSOs',
              value: String(data.kpis.dispatchBlockedPcsos),
              sub: data.kpis.dispatchBlockedPcsos > 0 ? 'Awaiting 2026 PDLSC approval' : 'All supervised PCSOs cleared',
              danger: data.kpis.dispatchBlockedPcsos > 0,
            },
          ].map((k) => (
            <div
              key={k.label}
              className={`p-3.5 rounded-lg bg-[var(--velora-surface)] border shadow-2xs ${
                k.danger ? 'border-[#E6324B]/50' : 'border-[var(--velora-border)]'
              }`}
            >
              <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--velora-ink-muted)]">{k.label}</div>
              <div className={`mt-1 text-lg font-bold font-mono tabular-nums ${k.danger ? 'text-[var(--velora-coral)]' : 'text-[var(--velora-ink-strong)]'}`}>
                {k.value}
              </div>
              <div className="mt-0.5 text-[11px] text-[var(--velora-ink-muted)]">{k.sub}</div>
            </div>
          ))}
        </div>
      )}

      {/* PCSO Register */}
      <ERPFormSection
        stepNumber="01"
        tone="coral"
        icon={<Landmark className="w-4 h-4" />}
        title="PCSO Allocation, ICALL & INOTE Control Register"
        rightSlot={<ErpBadge tone="coral">{data?.pcsos.length || 0} allocations</ErpBadge>}
        bodyClassName="p-0"
      >
        <div className="overflow-x-auto">
          <table className="workspace-data w-full text-xs">
            <thead>
              <tr className="bg-[var(--velora-surface-tint)] border-b border-[var(--velora-border)] text-[11px] uppercase text-[var(--velora-ink-muted)]">
                <th className="px-3.5 py-2.5 text-left">PCSO / Agency</th>
                <th className="px-3.5 py-2.5 text-left">Month &amp; Consignee</th>
                <th className="px-3.5 py-2.5 text-right">Bales / Bags</th>
                <th className="px-3.5 py-2.5 text-right">Supplied / Pending MT</th>
                <th className="px-3.5 py-2.5 text-left">ICALL / INOTE</th>
                <th className="px-3.5 py-2.5 text-left">2026 PDLSC Dispatch Gate</th>
                <th className="px-3.5 py-2.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--velora-border)]">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-[var(--velora-ink-muted)]">
                    Loading PCSO allocations...
                  </td>
                </tr>
              ) : (data?.pcsos || []).length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-[var(--velora-ink-muted)]">
                    No PCSO allocations found.
                  </td>
                </tr>
              ) : (
                (data?.pcsos || []).map((row) => {
                  const needsPdlsc = Number(row.loading_supervision_required) === 1;
                  const pdlscStatus = String(row.pdlsc_status || 'Pending');
                  const isBlocked = needsPdlsc && pdlscStatus !== 'Approved';
                  return (
                    <tr key={String(row.id)} className="hover:bg-[var(--velora-surface-tint)]/60">
                      <td className="px-3.5 py-2.5">
                        <div className="font-mono font-bold text-[var(--velora-ink-strong)]">{String(row.pcso_number || row.document_number)}</div>
                        <div className="text-[11px] text-[var(--velora-ink-muted)]">{String(row.agency_name)}</div>
                      </td>
                      <td className="px-3.5 py-2.5">
                        <div className="font-semibold text-[var(--velora-ink)]">{String(row.allocation_month || '—')}</div>
                        <div className="text-[11px] text-[var(--velora-ink-muted)] truncate max-w-[200px]">{String(row.consignee_name || '—')}</div>
                      </td>
                      <td className="px-3.5 py-2.5 text-right font-mono tabular-nums">
                        <div className="font-semibold">{formatQuantity(Number(row.allocated_bales || 0), 'Bales', 0)}</div>
                        <div className="text-[11px] text-[var(--velora-ink-muted)]">{formatQuantity(Number(row.allocated_bags || 0), 'Bags', 0)}</div>
                      </td>
                      <td className="px-3.5 py-2.5 text-right font-mono tabular-nums">
                        <div className="text-[var(--velora-ocean)] font-semibold">{Number(row.delivered_qty_mt || 0).toFixed(2)} MT</div>
                        <div className="text-[11px] text-[var(--velora-coral)]">Bal: {Number(row.pending_qty_mt || 0).toFixed(2)} MT</div>
                      </td>
                      <td className="px-3.5 py-2.5 text-[11px]">
                        <div className="font-mono">ICALL: {String(row.icall_number || '—')}</div>
                        <div className="font-mono text-[var(--velora-ink-muted)]">
                          INOTE: {String(row.inote_number || 'Pending')} ({String(row.inote_status || 'Pending')})
                        </div>
                      </td>
                      <td className="px-3.5 py-2.5">
                        {isBlocked ? (
                          <ErpBadge tone="danger">
                            <ShieldAlert className="w-3 h-3" />
                            <span>Dispatch Blocked ({pdlscStatus})</span>
                          </ErpBadge>
                        ) : (
                          <ErpBadge tone="ocean">
                            <ShieldCheck className="w-3 h-3" />
                            <span>{needsPdlsc ? 'PDLSC Approved' : 'Supervision Exempt'}</span>
                          </ErpBadge>
                        )}
                      </td>
                      <td className="px-3.5 py-2.5 text-right">
                        {isBlocked && canAddPdlsc ? (
                          <button
                            type="button"
                            onClick={() => setPdlscDrawer({ open: true, prefillGovId: String(row.id) })}
                            className="velora-btn-secondary"
                          >
                            Issue PDLSC
                          </button>
                        ) : (
                          <span className="text-[var(--velora-ink-muted)] text-[11px] font-mono">Cleared</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </ERPFormSection>

      {/* 2026 PDLSC Certificates Register */}
      <ERPFormSection
        stepNumber="02"
        tone="ocean"
        icon={<FileCheck2 className="w-4 h-4" />}
        title="2026 Pre-Dispatch Loading Supervision Certificates (PDLSC)"
        rightSlot={<ErpBadge tone="ocean">{data?.pdlscList.length || 0} certificates</ErpBadge>}
        bodyClassName="p-0"
      >
        <div className="overflow-x-auto">
          <table className="workspace-data w-full text-xs">
            <thead>
              <tr className="bg-[var(--velora-surface-tint)] border-b border-[var(--velora-border)] text-[11px] uppercase text-[var(--velora-ink-muted)]">
                <th className="px-3.5 py-2.5 text-left">Certificate No</th>
                <th className="px-3.5 py-2.5 text-left">Linked PCSO</th>
                <th className="px-3.5 py-2.5 text-left">Agency &amp; Officer</th>
                <th className="px-3.5 py-2.5 text-left">Supervision Date</th>
                <th className="px-3.5 py-2.5 text-left">Vehicle / Wagon</th>
                <th className="px-3.5 py-2.5 text-right">Bales Cleared</th>
                <th className="px-3.5 py-2.5 text-left">Status</th>
                <th className="px-3.5 py-2.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--velora-border)]">
              {(data?.pdlscList || []).map((cert) => {
                const st = String(cert.status || 'Pending');
                return (
                  <tr key={String(cert.id)} className="hover:bg-[var(--velora-surface-tint)]/60">
                    <td className="px-3.5 py-2.5 font-mono font-bold text-[var(--velora-ink-strong)]">
                      {String(cert.certificate_number || cert.document_number || '—')}
                    </td>
                    <td className="px-3.5 py-2.5 font-mono text-[var(--velora-ink-secondary)]">
                      {String(cert.pcso_no || cert.pcso_number || cert.government_order_id || '—')}
                    </td>
                    <td className="px-3.5 py-2.5">
                      <div className="font-medium">{String(cert.inspection_agency || '—')}</div>
                      <div className="text-[11px] text-[var(--velora-ink-muted)]">{String(cert.supervising_officer || cert.supervisor_name || '—')}</div>
                    </td>
                    <td className="px-3.5 py-2.5 font-mono">{formatDateIN(String(cert.supervision_date || cert.loading_date || ''))}</td>
                    <td className="px-3.5 py-2.5 font-mono">{String(cert.vehicle_or_wagon_no || cert.vehicle_number || '—')}</td>
                    <td className="px-3.5 py-2.5 text-right font-mono font-semibold">{String(cert.bales_supervised ?? cert.supervised_bales ?? 0)}</td>
                    <td className="px-3.5 py-2.5">
                      <ErpBadge tone={st === 'Approved' ? 'ocean' : st === 'Rejected' ? 'danger' : 'warning'}>
                        {st === 'Approved' ? <CheckCircle2 className="w-3 h-3" /> : <AlertTriangle className="w-3 h-3" />}
                        <span>{st}</span>
                      </ErpBadge>
                    </td>
                    <td className="px-3.5 py-2.5 text-right">
                      {st !== 'Approved' && canEditPdlsc ? (
                        <button
                          type="button"
                          onClick={() => void approvePdlsc(cert)}
                          className="velora-btn-primary"
                        >
                          Approve PDLSC
                        </button>
                      ) : (
                        <span className="text-[var(--velora-ink-muted)] text-[11px]">Verified</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </ERPFormSection>

      {/* Create PCSO Drawer */}
      {pcsoDrawer && ENTITY_CONFIGS.government_orders && (
        <EntityDrawerForm
          config={ENTITY_CONFIGS.government_orders}
          mode="create"
          onClose={() => setPcsoDrawer(false)}
          onSubmit={handleCreatePcso}
        />
      )}

      {/* Record PDLSC Drawer */}
      {pdlscDrawer.open && ENTITY_CONFIGS.pdlsc_certificates && (
        <EntityDrawerForm
          config={ENTITY_CONFIGS.pdlsc_certificates}
          mode="create"
          initialData={pdlscDrawer.prefillGovId ? { government_order_id: pdlscDrawer.prefillGovId } : null}
          onClose={() => setPdlscDrawer({ open: false })}
          onSubmit={handleCreatePdlsc}
        />
      )}
    </div>
  );
}
