import React, { useEffect, useState } from 'react';
import { CheckCircle2, Clock, RefreshCw, XCircle } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiGet, apiPost } from '../lib/api';
import { formatDateIN, formatINR, formatQuantity } from '../shared/formatters';

interface ApprovalItem {
  id: string;
  document_number: string;
  entity_type: string;
  entity_id: string;
  module_code: string;
  title: string;
  requested_by: string;
  requested_by_id?: string | null;
  amount_inr: number;
  quantity_mt: number;
  status: string;
  decision_by?: string | null;
  decision_at?: string | null;
  decision_remarks?: string | null;
  created_at: string;
}

export function WorkflowApprovals() {
  const { can, numberMode, notify } = useAuth();
  const [requests, setRequests] = useState<ApprovalItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'pending' | 'history'>('pending');
  const [decisionTarget, setDecisionTarget] = useState<{ item: ApprovalItem; decision: 'Approved' | 'Rejected' } | null>(null);
  const [remarks, setRemarks] = useState('');
  const [busy, setBusy] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const res = await apiGet<{ requests: ApprovalItem[] }>('/approvals');
      setRequests(res.requests || []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const pending = requests.filter((r) => r.status === 'Pending Approval');
  const history = requests.filter((r) => r.status !== 'Pending Approval');
  const activeList = tab === 'pending' ? pending : history;

  const submitDecision = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!decisionTarget) return;
    setBusy(true);
    try {
      await apiPost(`/approvals/${decisionTarget.item.id}/decide`, {
        decision: decisionTarget.decision,
        remarks,
      });
      notify('success', `${decisionTarget.item.document_number} marked ${decisionTarget.decision}.`);
      setDecisionTarget(null);
      setRemarks('');
      await load();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to submit approval decision.');
    } finally {
      setBusy(false);
    }
  };

  const canApprove = can('BI_WORKFLOWS', 'approve');

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#1F1926] dark:text-[#F6F3F8] tracking-tight">
            Workflow &amp; Commercial Approval Inbox (Req #38, #117)
          </h1>
          <p className="text-xs text-[#6E5F73] dark:text-[#8E7E94] mt-0.5">
            Bally Jute Company Limited · Maker-checker governed approvals for Sales Contracts, Amendments, Brokerage Settlements, and Credit/Debit Notes
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#E6324B] hover:bg-[#C81E45] text-white text-xs font-semibold"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh Inbox</span>
        </button>
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setTab('pending')}
          className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold ${
            tab === 'pending'
              ? 'bg-[#E6324B] text-white'
              : 'bg-white dark:bg-[#1A1824] border border-[#EBDCE2] dark:border-[#2D293E] text-[#5A4C60] dark:text-[#C5B9CE]'
          }`}
        >
          Pending Approval ({pending.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('history')}
          className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold ${
            tab === 'history'
              ? 'bg-[#E6324B] text-white'
              : 'bg-white dark:bg-[#1A1824] border border-[#EBDCE2] dark:border-[#2D293E] text-[#5A4C60] dark:text-[#C5B9CE]'
          }`}
        >
          Decision History ({history.length})
        </button>
      </div>

      <div className="space-y-3">
        {loading ? (
          <div className="py-12 text-center text-xs text-[#6E5F73]">Loading approval queue...</div>
        ) : activeList.length === 0 ? (
          <div className="p-10 rounded-xl bg-white dark:bg-[#1A1824] border border-[#EBDCE2] dark:border-[#2D293E] text-center text-xs text-[#6E5F73]">
            No {tab === 'pending' ? 'pending approvals' : 'historical decisions'} found.
          </div>
        ) : (
          activeList.map((item) => (
            <div
              key={item.id}
              className="p-4 rounded-xl bg-white dark:bg-[#1A1824] border border-[#EBDCE2] dark:border-[#2D293E] flex flex-wrap items-center justify-between gap-4"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-mono font-bold text-[#E6324B] dark:text-[#38BDF8]">{item.document_number}</span>
                  <span className="text-[#8E7E94]">·</span>
                  <span className="font-mono text-[#6E5F73] uppercase text-[11px]">{item.entity_type.replace(/_/g, ' ')}</span>
                  <span className="text-[#8E7E94]">·</span>
                  <span className="text-[#6E5F73]">Submitted by {item.requested_by} on {formatDateIN(item.created_at, true)}</span>
                </div>
                <h3 className="mt-1 text-sm font-bold text-[#1F1926] dark:text-[#F6F3F8]">{item.title}</h3>
                {item.decision_remarks && (
                  <p className="mt-1 text-xs text-[#6E5F73] dark:text-[#8E7E94]">
                    Decision by {item.decision_by}: {item.decision_remarks}
                  </p>
                )}
              </div>

              <div className="flex items-center gap-5 shrink-0">
                <div className="text-right">
                  <div className="font-mono font-bold text-sm text-[#1F1926] dark:text-[#F6F3F8]">
                    {formatINR(item.amount_inr, numberMode)}
                  </div>
                  {item.quantity_mt > 0 && (
                    <div className="font-mono text-xs text-[#6E5F73]">{formatQuantity(item.quantity_mt, 'MT')}</div>
                  )}
                </div>

                {item.status === 'Pending Approval' ? (
                  canApprove ? (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setDecisionTarget({ item, decision: 'Approved' });
                          setRemarks('');
                        }}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#E6324B] hover:bg-[#C81E45] text-white text-xs font-semibold whitespace-nowrap"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Approve</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setDecisionTarget({ item, decision: 'Rejected' });
                          setRemarks('');
                        }}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-red-300 dark:border-red-800 text-[#B91C1C] dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 text-xs font-semibold whitespace-nowrap"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>Reject</span>
                      </button>
                    </div>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#189AB4] dark:text-amber-400">
                      <Clock className="w-3.5 h-3.5" />
                      <span>Pending</span>
                    </span>
                  )
                ) : (
                  <span
                    className={`text-xs font-bold ${
                      item.status === 'Approved' ? 'text-[#E6324B] dark:text-[#38BDF8]' : 'text-[#B91C1C] dark:text-red-400'
                    }`}
                  >
                    {item.status}
                  </span>
                )}
              </div>
            </div>
          ))
        )}
      </div>

      {/* Decision Remarks Modal */}
      {decisionTarget && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white dark:bg-[#1A1824] border border-[#EBDCE2] dark:border-[#2D293E] rounded-xl p-6 shadow-xl">
            <h3 className="text-base font-bold text-[#1F1926] dark:text-[#F6F3F8]">
              Confirm {decisionTarget.decision}: {decisionTarget.item.document_number}
            </h3>
            <p className="mt-1 text-xs text-[#6E5F73]">{decisionTarget.item.title}</p>
            <form onSubmit={submitDecision} className="mt-4 space-y-3 text-xs">
              <div>
                <label className="block font-semibold mb-1">
                  Approval Remarks {decisionTarget.decision === 'Rejected' && <span className="text-[#B91C1C]">*</span>}
                </label>
                <textarea
                  rows={3}
                  required={decisionTarget.decision === 'Rejected'}
                  placeholder={
                    decisionTarget.decision === 'Rejected'
                      ? 'State commercial or compliance reason for rejection...'
                      : 'Optional approval remarks...'
                  }
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-[#E5D5DC] dark:border-[#2D293E] bg-white dark:bg-[#1F1926]"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setDecisionTarget(null)}
                  className="px-3.5 py-2 rounded-lg border border-[#E5D5DC] dark:border-[#2D293E] font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className={`px-4 py-2 rounded-lg text-white font-semibold disabled:opacity-60 ${
                    decisionTarget.decision === 'Approved' ? 'bg-[#E6324B] hover:bg-[#C81E45]' : 'bg-[#B91C1C] hover:bg-red-800'
                  }`}
                >
                  {busy ? 'Submitting...' : `Confirm ${decisionTarget.decision}`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
