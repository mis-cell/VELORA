import React, { useEffect, useState } from 'react';
import { AlertTriangle, ArrowRight, CheckCircle2, RefreshCw, Truck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiGet } from '../lib/api';
import { ERPFormSection, ErpBadge } from '../components/ErpFormPrimitives';
import { formatDateIN, formatINR, formatPercentage, formatQuantity } from '../shared/formatters';

interface CommandCentreData {
  refreshedAt: string;
  kpis: {
    salesValueInr: number;
    pendingQtyMt: number;
    overdueQtyMt: number;
    outstandingInr: number;
    overdueReceivableInr: number;
    contractFulfilmentPct: number | null;
    pendingApprovalsCount: number;
  };
  pipeline: Array<{ stage: string; count: number; qty_mt: number; value_inr: number }>;
  overdueContracts: Array<{ id: string; document_number: string; customer_name: string; product_name: string; pending_qty_mt: number; valid_to: string; status: string }>;
  pendingApprovals: Array<{ id: string; document_number: string; title: string; requested_by: string; amount_inr: number; quantity_mt: number; created_at: string }>;
  recentDispatches: Array<{ id: string; document_number: string; dispatch_date: string; customer_name: string; vehicle_number: string; dispatched_qty_mt: number; pod_status: string; mill_name: string }>;
}

export function CommandCentre({ onNavigate }: { onNavigate: (route: string) => void }) {
  const { selectedCompanyId, selectedMillId, numberMode } = useAuth();
  const [data, setData] = useState<CommandCentreData | null>(null);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const res = await apiGet<CommandCentreData>('/dashboard/command-centre', {
        companyId: selectedCompanyId !== 'ALL' ? selectedCompanyId : undefined,
        millId: selectedMillId !== 'ALL' ? selectedMillId : undefined,
      });
      setData(res);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedCompanyId, selectedMillId]);

  if (loading && !data) {
    return <div className="py-16 text-center text-sm text-[var(--velora-ink-muted)]">Loading Sales Command Centre...</div>;
  }
  if (!data) return null;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[var(--velora-ink)] tracking-tight">Sales Command Centre</h1>
          <p className="text-xs text-[var(--velora-ink-muted)] mt-0.5">
            Bally Jute Company Limited · Live Order-to-Cash operations monitor · Refreshed {formatDateIN(data.refreshedAt, true)}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="velora-btn-primary"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Sync Live Desk</span>
        </button>
      </div>

      {/* Live Exception Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="p-3.5 rounded-lg bg-[var(--velora-surface)] border border-[var(--velora-border)]">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--velora-ink-muted)]">Open Contract Liability</div>
          <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-[var(--velora-ink)]">{formatQuantity(data.kpis.pendingQtyMt, 'MT')}</div>
          <div className="mt-1 text-xs text-[var(--velora-ink-muted)]">Fulfilment: {formatPercentage(data.kpis.contractFulfilmentPct)}</div>
        </div>
        <div className="p-3.5 rounded-lg bg-[var(--velora-surface)] border border-[var(--velora-border)]">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--velora-ink-muted)]">Overdue Contract Qty</div>
          <div className={`mt-1 text-2xl font-bold font-mono tabular-nums ${data.kpis.overdueQtyMt > 0 ? 'text-rose-700 dark:text-rose-400' : 'text-[var(--velora-ink)]'}`}>
            {formatQuantity(data.kpis.overdueQtyMt, 'MT')}
          </div>
          <div className="mt-1 text-xs text-[var(--velora-ink-muted)]">{data.overdueContracts.length} contract(s) past validity</div>
        </div>
        <div className="p-3.5 rounded-lg bg-[var(--velora-surface)] border border-[var(--velora-border)]">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--velora-ink-muted)]">Overdue Receivables</div>
          <div className={`mt-1 text-2xl font-bold font-mono tabular-nums ${data.kpis.overdueReceivableInr > 0 ? 'text-[var(--velora-ocean)]' : 'text-[var(--velora-ink)]'}`}>
            {formatINR(data.kpis.overdueReceivableInr, numberMode)}
          </div>
          <div className="mt-1 text-xs text-[var(--velora-ink-muted)]">Total AR: {formatINR(data.kpis.outstandingInr, numberMode)}</div>
        </div>
        <div className="p-3.5 rounded-lg bg-[var(--velora-surface)] border border-[var(--velora-border)]">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--velora-ink-muted)]">Pending Approvals</div>
          <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-[var(--velora-coral)]">
            {data.kpis.pendingApprovalsCount}
          </div>
          <button
            type="button"
            onClick={() => onNavigate('/workflow/approvals')}
            className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-[var(--velora-coral)] hover:underline"
          >
            <span>Open Approval Inbox</span>
            <ArrowRight className="w-3 h-3" />
          </button>
        </div>
      </div>

      {/* Pipeline Funnel + Pending Approvals */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <ERPFormSection
          stepNumber={1}
          title="Pre-Sales Opportunity Pipeline"
          tone="coral"
          rightSlot={
            <button type="button" onClick={() => onNavigate('/crm/opportunities')} className="text-xs font-semibold text-[var(--velora-coral)] hover:underline">
              Manage CRM
            </button>
          }
        >
          <div className="space-y-2">
            {data.pipeline.length === 0 ? (
              <p className="text-xs text-[var(--velora-ink-muted)]">No active pipeline opportunities.</p>
            ) : (
              data.pipeline.map((p) => (
                <div key={p.stage} className="p-2.5 rounded-md bg-[var(--velora-surface-alt)] border border-[var(--velora-border)] flex items-center justify-between text-xs">
                  <div>
                    <div className="font-semibold text-[var(--velora-ink)]">{p.stage}</div>
                    <div className="text-[var(--velora-ink-muted)]">{p.count} deal(s) · {formatQuantity(p.qty_mt, 'MT')}</div>
                  </div>
                  <div className="font-mono tabular-nums font-bold text-[var(--velora-ink)]">{formatINR(p.value_inr, numberMode)}</div>
                </div>
              ))
            )}
          </div>
        </ERPFormSection>

        <ERPFormSection
          stepNumber={2}
          title="Awaiting Commercial Approval"
          tone="ocean"
          rightSlot={
            <button type="button" onClick={() => onNavigate('/workflow/approvals')} className="text-xs font-semibold text-[var(--velora-ocean)] hover:underline">
              Action Queue
            </button>
          }
        >
          <div className="space-y-2">
            {data.pendingApprovals.length === 0 ? (
              <div className="py-6 text-center text-xs text-[var(--velora-ocean)] flex items-center justify-center gap-2 font-medium">
                <CheckCircle2 className="w-4 h-4" />
                <span>All workflow approvals are up to date.</span>
              </div>
            ) : (
              data.pendingApprovals.map((a) => (
                <div key={a.id} className="p-2.5 rounded-md bg-[var(--velora-surface-alt)] border border-[var(--velora-border)] flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <div className="font-semibold text-[var(--velora-ink)] truncate">{a.title}</div>
                    <div className="text-[var(--velora-ink-muted)] mt-0.5">
                      <span className="font-mono text-[var(--velora-coral)]">{a.document_number}</span> · By {a.requested_by} · {formatDateIN(a.created_at)}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-mono tabular-nums font-semibold text-[var(--velora-ink)]">{formatINR(a.amount_inr, numberMode)}</div>
                    <div className="text-[11px] font-mono tabular-nums text-[var(--velora-ink-muted)]">{formatQuantity(a.quantity_mt, 'MT')}</div>
                  </div>
                </div>
              ))
            )}
          </div>
        </ERPFormSection>
      </div>

      {/* Overdue Contracts + Recent Mill Dispatches */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <ERPFormSection
          stepNumber={3}
          title="Overdue Contracts Requiring Follow-Up"
          tone="rose"
          icon={<AlertTriangle className="w-3.5 h-3.5 text-[var(--velora-coral)]" />}
          rightSlot={
            <button type="button" onClick={() => onNavigate('/contracts/sales-contracts')} className="text-xs font-semibold text-[var(--velora-coral)] hover:underline">
              Contracts
            </button>
          }
        >
          {data.overdueContracts.length === 0 ? (
            <p className="text-xs text-[var(--velora-ink-muted)] py-4">No overdue open contracts.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-[var(--velora-border)] text-[11px] uppercase text-[var(--velora-ink-muted)]">
                    <th className="py-2 text-left">Contract</th>
                    <th className="py-2 text-left">Customer</th>
                    <th className="py-2 text-right">Pending MT</th>
                    <th className="py-2 text-right">Valid To</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--velora-border)]/60">
                  {data.overdueContracts.map((c) => (
                    <tr key={c.id}>
                      <td className="py-2 font-mono font-semibold text-[var(--velora-ink)]">{c.document_number}</td>
                      <td className="py-2 text-[var(--velora-ink-secondary)]">{c.customer_name}</td>
                      <td className="py-2 text-right font-mono tabular-nums text-rose-700 dark:text-rose-400 font-semibold">{formatQuantity(c.pending_qty_mt)}</td>
                      <td className="py-2 text-right font-mono tabular-nums text-[var(--velora-ink-muted)]">{formatDateIN(c.valid_to)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </ERPFormSection>

        <ERPFormSection
          stepNumber={4}
          title="Recent Mill Dispatches & POD"
          tone="lavender"
          icon={<Truck className="w-3.5 h-3.5 text-[var(--velora-ocean)]" />}
          rightSlot={
            <button type="button" onClick={() => onNavigate('/logistics/dispatches')} className="text-xs font-semibold text-[var(--velora-ocean)] hover:underline">
              Dispatches
            </button>
          }
        >
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-[var(--velora-border)] text-[11px] uppercase text-[var(--velora-ink-muted)]">
                  <th className="py-2 text-left">Dispatch / Vehicle</th>
                  <th className="py-2 text-left">Customer</th>
                  <th className="py-2 text-right">Qty MT</th>
                  <th className="py-2 text-right">POD</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--velora-border)]/60">
                {data.recentDispatches.map((d) => (
                  <tr key={d.id}>
                    <td className="py-2">
                      <div className="font-mono font-semibold text-[var(--velora-ink)]">{d.document_number}</div>
                      <div className="text-[11px] text-[var(--velora-ink-muted)]">{d.vehicle_number}</div>
                    </td>
                    <td className="py-2 text-[var(--velora-ink-secondary)]">{d.customer_name}</td>
                    <td className="py-2 text-right font-mono tabular-nums">{formatQuantity(d.dispatched_qty_mt)}</td>
                    <td className="py-2 text-right">
                      <ErpBadge tone={d.pod_status.toLowerCase().includes('deliver') || d.pod_status.toLowerCase().includes('clear') ? 'success' : 'ocean'}>
                        {d.pod_status}
                      </ErpBadge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </ERPFormSection>
      </div>
    </div>
  );
}
