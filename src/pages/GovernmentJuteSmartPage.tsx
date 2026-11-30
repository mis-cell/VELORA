import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, FileCheck2, Info, Landmark, Plus, ShieldAlert, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiGet, apiPost, apiPut } from '../lib/api';
import { ENTITY_CONFIGS } from '../shared/entities';
import { formatDateIN, formatQuantity } from '../shared/formatters';
import { EntityDrawerForm } from '../components/EntityDrawerForm';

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
  const [pcsoDrawer, setPcsoDrawer] = useState(false);
  const [pdlscDrawer, setPdlscDrawer] = useState<{ open: boolean; prefillGovId?: string }>({ open: false });

  const load = async () => {
    setLoading(true);
    try {
      const res = await apiGet<JuteSmartSummary>('/jute-smart/summary');
      setData(res);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to load Government Sales & JUTE-SMART summary.');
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
      notify('success', `PDLSC ${String(cert.certificate_number)} approved — linked PCSO dispatch unblocked.`);
      await load();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to approve PDLSC.');
    }
  };

  const canAddGov = can('GOV_JUTE_SMART', 'add') || can('TRADE_GOV', 'add');
  const canAddPdlsc = can('TRADE_PDLSC', 'add') || can('GOV_JUTE_SMART', 'add');
  const canEditPdlsc = can('TRADE_PDLSC', 'edit') || can('GOV_JUTE_SMART', 'edit');

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#1F1926] dark:text-white tracking-tight">
            Government Sales &amp; 2026 JUTE-SMART Compliance Desk
          </h1>
          <p className="text-xs text-[#6E5F73] dark:text-[#8E7E94] mt-0.5">
            Bally Jute Company Limited · PCSO / JCO Allocations, ICALL &amp; INOTE Tracking, and 2026 Pre-Dispatch Loading Supervision Certificates (PDLSC)
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canAddPdlsc && (
            <button
              type="button"
              onClick={() => setPdlscDrawer({ open: true })}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#189AB4] hover:bg-[#92400E] text-white text-xs font-semibold whitespace-nowrap"
            >
              <FileCheck2 className="w-4 h-4" />
              <span>Record PDLSC Certificate</span>
            </button>
          )}
          {canAddGov && (
            <button
              type="button"
              onClick={() => setPcsoDrawer(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#E6324B] hover:bg-[#C81E45] text-white text-xs font-semibold whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>New PCSO Allocation</span>
            </button>
          )}
        </div>
      </div>

      {/* Honest JUTE-SMART Portal Integration Banner */}
      <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 flex items-start gap-2.5 text-xs text-amber-950 dark:text-amber-200">
        <Info className="w-4 h-4 mt-0.5 shrink-0 text-[#189AB4]" />
        <div>
          <span className="font-semibold">JUTE-SMART Portal Sync Status:</span>{' '}
          {data?.kpis.juteSmartSyncStatus || 'Configuration Required (Office of Jute Commissioner API Not Connected)'}. All PCSO allocations, ICALL/INOTE references, and 2026 PDLSC certificates are actively governed inside Velora with live server-side conditional dispatch blocking.
        </div>
      </div>

      {/* KPI Cards */}
      {data && (
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3.5">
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
              className={`p-4 rounded-xl bg-white dark:bg-[#1A1824] border ${
                k.danger ? 'border-red-300 dark:border-red-900' : 'border-[#EBDCE2] dark:border-[#2D293E]'
              }`}
            >
              <div className="text-[11px] font-semibold uppercase tracking-wide text-[#6E5F73] dark:text-[#8E7E94]">{k.label}</div>
              <div className={`mt-1 text-xl font-bold font-mono tabular-nums ${k.danger ? 'text-red-700 dark:text-red-400' : 'text-[#1F1926] dark:text-white'}`}>
                {k.value}
              </div>
              <div className="mt-0.5 text-[11px] text-[#6E5F73] dark:text-[#8E7E94]">{k.sub}</div>
            </div>
          ))}
        </div>
      )}

      {/* PCSO Register */}
      <div className="bg-white dark:bg-[#1A1824] border border-[#EBDCE2] dark:border-[#2D293E] rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#EBDCE2] dark:border-[#2D293E] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Landmark className="w-4 h-4 text-[#E6324B] dark:text-[#38BDF8]" />
            <h2 className="text-sm font-bold text-[#1F1926] dark:text-white">
              PCSO Allocation, ICALL &amp; INOTE Control Register
            </h2>
          </div>
          <span className="text-xs font-mono text-[#6E5F73]">{data?.pcsos.length || 0} allocations</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-[#FDF6F7] dark:bg-[#131715] border-b border-[#EBDCE2] dark:border-[#2D293E] text-[11px] uppercase text-[#6E5F73]">
                <th className="px-3.5 py-2.5 text-left">PCSO / Agency</th>
                <th className="px-3.5 py-2.5 text-left">Month &amp; Consignee</th>
                <th className="px-3.5 py-2.5 text-right">Bales / Bags</th>
                <th className="px-3.5 py-2.5 text-right">Supplied / Pending MT</th>
                <th className="px-3.5 py-2.5 text-left">ICALL / INOTE</th>
                <th className="px-3.5 py-2.5 text-left">2026 PDLSC Dispatch Gate</th>
                <th className="px-3.5 py-2.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F3E7EC] dark:divide-[#232825]">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-[#6E5F73]">
                    Loading PCSO allocations...
                  </td>
                </tr>
              ) : (data?.pcsos || []).length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-[#6E5F73]">
                    No PCSO allocations found.
                  </td>
                </tr>
              ) : (
                (data?.pcsos || []).map((row) => {
                  const needsPdlsc = Number(row.loading_supervision_required) === 1;
                  const pdlscStatus = String(row.pdlsc_status || 'Pending');
                  const isBlocked = needsPdlsc && pdlscStatus !== 'Approved';
                  return (
                    <tr key={String(row.id)} className="hover:bg-[#FDF6F7] dark:hover:bg-[#1D221F]/60">
                      <td className="px-3.5 py-3">
                        <div className="font-mono font-bold text-[#1F1926] dark:text-white">{String(row.pcso_number || row.document_number)}</div>
                        <div className="text-[11px] text-[#6E5F73]">{String(row.agency_name)}</div>
                      </td>
                      <td className="px-3.5 py-3">
                        <div className="font-semibold text-stone-800 dark:text-[#E7D7DF]">{String(row.allocation_month || '—')}</div>
                        <div className="text-[11px] text-[#6E5F73] truncate max-w-[200px]">{String(row.consignee_name || '—')}</div>
                      </td>
                      <td className="px-3.5 py-3 text-right font-mono tabular-nums">
                        <div className="font-semibold">{formatQuantity(Number(row.allocated_bales || 0), 'Bales', 0)}</div>
                        <div className="text-[11px] text-[#6E5F73]">{formatQuantity(Number(row.allocated_bags || 0), 'Bags', 0)}</div>
                      </td>
                      <td className="px-3.5 py-3 text-right font-mono tabular-nums">
                        <div className="text-emerald-700 dark:text-[#38BDF8] font-semibold">{Number(row.delivered_qty_mt || 0).toFixed(2)} MT</div>
                        <div className="text-[11px] text-amber-700 dark:text-amber-400">Bal: {Number(row.pending_qty_mt || 0).toFixed(2)} MT</div>
                      </td>
                      <td className="px-3.5 py-3 text-[11px]">
                        <div className="font-mono">ICALL: {String(row.icall_number || '—')}</div>
                        <div className="font-mono text-[#6E5F73]">
                          INOTE: {String(row.inote_number || 'Pending')} ({String(row.inote_status || 'Pending')})
                        </div>
                      </td>
                      <td className="px-3.5 py-3">
                        {isBlocked ? (
                          <div className="inline-flex items-center gap-1.5 text-red-700 dark:text-red-400 font-semibold">
                            <ShieldAlert className="w-4 h-4 shrink-0" />
                            <span>Dispatch Blocked ({pdlscStatus})</span>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-[#38BDF8] font-semibold">
                            <ShieldCheck className="w-4 h-4 shrink-0" />
                            <span>{needsPdlsc ? 'PDLSC Approved' : 'Supervision Exempt'}</span>
                          </div>
                        )}
                      </td>
                      <td className="px-3.5 py-3 text-right">
                        {isBlocked && canAddPdlsc ? (
                          <button
                            type="button"
                            onClick={() => setPdlscDrawer({ open: true, prefillGovId: String(row.id) })}
                            className="px-2.5 py-1 rounded bg-[#189AB4] hover:bg-[#92400E] text-white text-[11px] font-semibold whitespace-nowrap"
                          >
                            Issue PDLSC
                          </button>
                        ) : (
                          <span className="text-[#8E7E94] text-[11px] font-mono">Cleared</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 2026 PDLSC Certificates Register */}
      <div className="bg-white dark:bg-[#1A1824] border border-[#EBDCE2] dark:border-[#2D293E] rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#EBDCE2] dark:border-[#2D293E] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <FileCheck2 className="w-4 h-4 text-[#189AB4] dark:text-amber-400" />
            <h2 className="text-sm font-bold text-[#1F1926] dark:text-white">
              2026 Pre-Dispatch Loading Supervision Certificates (PDLSC)
            </h2>
          </div>
          <span className="text-xs font-mono text-[#6E5F73]">{data?.pdlscList.length || 0} certificates</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-[#FDF6F7] dark:bg-[#131715] border-b border-[#EBDCE2] dark:border-[#2D293E] text-[11px] uppercase text-[#6E5F73]">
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
            <tbody className="divide-y divide-[#F3E7EC] dark:divide-[#232825]">
              {(data?.pdlscList || []).map((cert) => {
                const st = String(cert.status || 'Pending');
                return (
                  <tr key={String(cert.id)} className="hover:bg-[#FDF6F7] dark:hover:bg-[#1D221F]/60">
                    <td className="px-3.5 py-2.5 font-mono font-bold text-[#1F1926] dark:text-white">
                      {String(cert.certificate_number)}
                    </td>
                    <td className="px-3.5 py-2.5 font-mono text-[#5A4C60] dark:text-[#C5B9CE]">
                      {String(cert.pcso_number || cert.government_order_id)}
                    </td>
                    <td className="px-3.5 py-2.5">
                      <div className="font-medium">{String(cert.inspection_agency || '—')}</div>
                      <div className="text-[11px] text-[#6E5F73]">{String(cert.supervising_officer || '—')}</div>
                    </td>
                    <td className="px-3.5 py-2.5 font-mono">{formatDateIN(String(cert.supervision_date || ''))}</td>
                    <td className="px-3.5 py-2.5 font-mono">{String(cert.vehicle_or_wagon_no || '—')}</td>
                    <td className="px-3.5 py-2.5 text-right font-mono font-semibold">{String(cert.bales_supervised || 0)}</td>
                    <td className="px-3.5 py-2.5">
                      <span
                        className={`inline-flex items-center gap-1 font-semibold ${
                          st === 'Approved'
                            ? 'text-emerald-700 dark:text-[#38BDF8]'
                            : st === 'Rejected'
                            ? 'text-red-700 dark:text-red-400'
                            : 'text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        {st === 'Approved' ? (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        ) : (
                          <AlertTriangle className="w-3.5 h-3.5" />
                        )}
                        <span>{st}</span>
                      </span>
                    </td>
                    <td className="px-3.5 py-2.5 text-right">
                      {st !== 'Approved' && canEditPdlsc ? (
                        <button
                          type="button"
                          onClick={() => void approvePdlsc(cert)}
                          className="px-2.5 py-1 rounded bg-[#E6324B] hover:bg-[#C81E45] text-white text-[11px] font-semibold"
                        >
                          Approve PDLSC
                        </button>
                      ) : (
                        <span className="text-[#8E7E94] text-[11px]">Verified</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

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
