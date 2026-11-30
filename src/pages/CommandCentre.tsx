import React, { useEffect, useState } from 'react';
import { AlertTriangle, ArrowRight, CheckCircle2, RefreshCw, Truck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiGet } from '../lib/api';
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
    return <div className="py-16 text-center text-sm text-[#6E5F73]">Loading Sales Command Centre...</div>;
  }
  if (!data) return null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#1F1926] dark:text-[#F6F3F8] tracking-tight">Sales Command Centre</h1>
          <p className="text-xs text-[#6E5F73] dark:text-[#8E7E94] mt-0.5">
            Bally Jute Company Limited · Live Order-to-Cash operations monitor · Refreshed {formatDateIN(data.refreshedAt, true)}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#E6324B] hover:bg-[#C81E45] text-white text-xs font-semibold"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Sync Live Desk</span>
        </button>
      </div>

      {/* Live Exception Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-xl bg-white dark:bg-[#1A1824] border border-[#EBDCE2] dark:border-[#2D293E]">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#6E5F73]">Open Contract Liability</div>
          <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-[#1F1926] dark:text-[#F6F3F8]">{formatQuantity(data.kpis.pendingQtyMt, 'MT')}</div>
          <div className="mt-1 text-xs text-[#6E5F73]">Fulfilment: {formatPercentage(data.kpis.contractFulfilmentPct)}</div>
        </div>
        <div className="p-4 rounded-xl bg-white dark:bg-[#1A1824] border border-[#EBDCE2] dark:border-[#2D293E]">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#6E5F73]">Overdue Contract Qty</div>
          <div className={`mt-1.5 text-2xl font-bold font-mono tabular-nums ${data.kpis.overdueQtyMt > 0 ? 'text-[#B91C1C] dark:text-red-400' : 'text-[#1F1926] dark:text-[#F6F3F8]'}`}>
            {formatQuantity(data.kpis.overdueQtyMt, 'MT')}
          </div>
          <div className="mt-1 text-xs text-[#6E5F73]">{data.overdueContracts.length} contract(s) past validity</div>
        </div>
        <div className="p-4 rounded-xl bg-white dark:bg-[#1A1824] border border-[#EBDCE2] dark:border-[#2D293E]">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#6E5F73]">Overdue Receivables</div>
          <div className={`mt-1.5 text-2xl font-bold font-mono tabular-nums ${data.kpis.overdueReceivableInr > 0 ? 'text-[#189AB4] dark:text-amber-400' : 'text-[#1F1926] dark:text-[#F6F3F8]'}`}>
            {formatINR(data.kpis.overdueReceivableInr, numberMode)}
          </div>
          <div className="mt-1 text-xs text-[#6E5F73]">Total AR: {formatINR(data.kpis.outstandingInr, numberMode)}</div>
        </div>
        <div className="p-4 rounded-xl bg-white dark:bg-[#1A1824] border border-[#EBDCE2] dark:border-[#2D293E]">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#6E5F73]">Pending Approvals</div>
          <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-[#E6324B] dark:text-[#38BDF8]">
            {data.kpis.pendingApprovalsCount}
          </div>
          <button
            type="button"
            onClick={() => onNavigate('/workflow/approvals')}
            className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-[#E6324B] dark:text-[#38BDF8] hover:underline"
          >
            <span>Open Approval Inbox</span>
            <ArrowRight className="w-3 h-3" />
          </button>
        </div>
      </div>

      {/* Pipeline Funnel + Pending Approvals */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="p-5 rounded-xl bg-white dark:bg-[#1A1824] border border-[#EBDCE2] dark:border-[#2D293E]">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-bold text-[#1F1926] dark:text-[#F6F3F8]">Pre-Sales Opportunity Pipeline</h2>
            <button type="button" onClick={() => onNavigate('/crm/opportunities')} className="text-xs font-medium text-[#E6324B] dark:text-[#38BDF8] hover:underline">
              Manage CRM
            </button>
          </div>
          <div className="space-y-2.5">
            {data.pipeline.length === 0 ? (
              <p className="text-xs text-[#6E5F73]">No active pipeline opportunities.</p>
            ) : (
              data.pipeline.map((p) => (
                <div key={p.stage} className="p-3 rounded-lg bg-[#FDF6F7] dark:bg-[#1F1926]/80 border border-[#EBDCE2] dark:border-[#2D293E] flex items-center justify-between text-xs">
                  <div>
                    <div className="font-semibold text-[#1F1926] dark:text-[#F6F3F8]">{p.stage}</div>
                    <div className="text-[#6E5F73]">{p.count} deal(s) · {formatQuantity(p.qty_mt, 'MT')}</div>
                  </div>
                  <div className="font-mono font-bold text-[#1F1926] dark:text-[#F6F3F8]">{formatINR(p.value_inr, numberMode)}</div>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="p-5 rounded-xl bg-white dark:bg-[#1A1824] border border-[#EBDCE2] dark:border-[#2D293E]">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-bold text-[#1F1926] dark:text-[#F6F3F8]">Awaiting Commercial Approval</h2>
            <button type="button" onClick={() => onNavigate('/workflow/approvals')} className="text-xs font-medium text-[#E6324B] dark:text-[#38BDF8] hover:underline">
              Action Queue
            </button>
          </div>
          <div className="space-y-2.5">
            {data.pendingApprovals.length === 0 ? (
              <div className="py-6 text-center text-xs text-emerald-700 dark:text-[#38BDF8] flex items-center justify-center gap-2">
                <CheckCircle2 className="w-4 h-4" />
                <span>All workflow approvals are up to date.</span>
              </div>
            ) : (
              data.pendingApprovals.map((a) => (
                <div key={a.id} className="p-3 rounded-lg bg-[#FDF6F7] dark:bg-[#1F1926]/80 border border-[#EBDCE2] dark:border-[#2D293E] flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <div className="font-semibold text-[#1F1926] dark:text-[#F6F3F8] truncate">{a.title}</div>
                    <div className="text-[#6E5F73] mt-0.5">
                      {a.document_number} · By {a.requested_by} · {formatDateIN(a.created_at)}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-mono font-semibold text-[#1F1926] dark:text-[#F6F3F8]">{formatINR(a.amount_inr, numberMode)}</div>
                    <div className="text-[11px] font-mono text-[#6E5F73]">{formatQuantity(a.quantity_mt, 'MT')}</div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Overdue Contracts + Recent Mill Dispatches */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="p-5 rounded-xl bg-white dark:bg-[#1A1824] border border-[#EBDCE2] dark:border-[#2D293E]">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-bold text-[#1F1926] dark:text-[#F6F3F8] flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-[#189AB4]" />
              <span>Overdue Contracts Requiring Follow-Up</span>
            </h2>
            <button type="button" onClick={() => onNavigate('/contracts/sales-contracts')} className="text-xs font-medium text-[#E6324B] dark:text-[#38BDF8] hover:underline">
              Contracts
            </button>
          </div>
          {data.overdueContracts.length === 0 ? (
            <p className="text-xs text-[#6E5F73] py-4">No overdue open contracts.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-[#EBDCE2] dark:border-[#2D293E] text-[11px] uppercase text-[#6E5F73]">
                    <th className="py-2 text-left">Contract</th>
                    <th className="py-2 text-left">Customer</th>
                    <th className="py-2 text-right">Pending MT</th>
                    <th className="py-2 text-right">Valid To</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F3E7EC] dark:divide-[#2D293E]">
                  {data.overdueContracts.map((c) => (
                    <tr key={c.id}>
                      <td className="py-2.5 font-mono font-semibold">{c.document_number}</td>
                      <td className="py-2.5">{c.customer_name}</td>
                      <td className="py-2.5 text-right font-mono text-[#B91C1C] dark:text-red-400 font-semibold">{formatQuantity(c.pending_qty_mt)}</td>
                      <td className="py-2.5 text-right font-mono">{formatDateIN(c.valid_to)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="p-5 rounded-xl bg-white dark:bg-[#1A1824] border border-[#EBDCE2] dark:border-[#2D293E]">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-bold text-[#1F1926] dark:text-[#F6F3F8] flex items-center gap-2">
              <Truck className="w-4 h-4 text-[#C81E45] dark:text-[#38BDF8]" />
              <span>Recent Mill Dispatches &amp; POD</span>
            </h2>
            <button type="button" onClick={() => onNavigate('/logistics/dispatches')} className="text-xs font-medium text-[#E6324B] dark:text-[#38BDF8] hover:underline">
              Dispatches
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-[#EBDCE2] dark:border-[#2D293E] text-[11px] uppercase text-[#6E5F73]">
                  <th className="py-2 text-left">Dispatch / Vehicle</th>
                  <th className="py-2 text-left">Customer</th>
                  <th className="py-2 text-right">Qty MT</th>
                  <th className="py-2 text-right">POD</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F3E7EC] dark:divide-[#2D293E]">
                {data.recentDispatches.map((d) => (
                  <tr key={d.id}>
                    <td className="py-2.5">
                      <div className="font-mono font-semibold">{d.document_number}</div>
                      <div className="text-[11px] text-[#6E5F73]">{d.vehicle_number}</div>
                    </td>
                    <td className="py-2.5">{d.customer_name}</td>
                    <td className="py-2.5 text-right font-mono">{formatQuantity(d.dispatched_qty_mt)}</td>
                    <td className="py-2.5 text-right font-semibold text-[#E6324B] dark:text-[#38BDF8]">{d.pod_status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
