import React, { useEffect, useState } from 'react';
import { CheckCircle2, Clock, RefreshCw, XCircle } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiGet, apiPost } from '../lib/api';
import { ERPFormSection, ErpBadge } from '../components/ErpFormPrimitives';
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
    <div className="space-y-5">
      <div className="register-heading flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[var(--velora-ink)] tracking-tight">
            Workflow &amp; Commercial Approval Inbox (Req #38, #117)
          </h1>
          <p className="text-xs text-[var(--velora-ink-muted)] mt-0.5">
            Bally Jute Company Limited · Maker-checker governed approvals for Sales Contracts, Amendments, Brokerage Settlements, and Credit/Debit Notes
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="velora-btn-primary"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh Inbox</span>
        </button>
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setTab('pending')}
          className={tab === 'pending' ? 'velora-btn-primary' : 'velora-btn-outline'}
        >
          Pending Approval ({pending.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('history')}
          className={tab === 'history' ? 'velora-btn-secondary' : 'velora-btn-outline'}
        >
          Decision History ({history.length})
        </button>
      </div>

      <ERPFormSection
        stepNumber={activeList.length}
        title={tab === 'pending' ? 'Pending Commercial Approvals Queue' : 'Historical Maker-Checker Decisions'}
        subtitle={tab === 'pending' ? 'Awaiting authorised commercial sign-off' : 'Audit trail of approved & rejected requests'}
        tone={tab === 'pending' ? 'coral' : 'ocean'}
      >
        <div className="space-y-2.5">
          {loading ? (
            <div className="py-10 text-center text-xs text-[var(--velora-ink-muted)]">Loading approval queue...</div>
          ) : activeList.length === 0 ? (
            <div className="p-8 rounded-lg bg-[var(--velora-surface-alt)] border border-[var(--velora-border)] text-center text-xs text-[var(--velora-ink-muted)]">
              No {tab === 'pending' ? 'pending approvals' : 'historical decisions'} found.
            </div>
          ) : (
            activeList.map((item) => (
              <div
                key={item.id}
                className="p-3.5 rounded-lg bg-[var(--velora-surface-alt)] border border-[var(--velora-border)] flex flex-wrap items-center justify-between gap-4"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-mono font-bold text-[var(--velora-coral)]">{item.document_number}</span>
                    <ErpBadge tone="ocean">{item.entity_type.replace(/_/g, ' ')}</ErpBadge>
                    <span className="text-[var(--velora-ink-muted)]">
                      Submitted by {item.requested_by} on {formatDateIN(item.created_at, true)}
                    </span>
                  </div>
                  <h3 className="mt-1 text-sm font-bold text-[var(--velora-ink)]">{item.title}</h3>
                  {item.decision_remarks && (
                    <p className="mt-1 text-xs text-[var(--velora-ink-muted)]">
                      Decision by {item.decision_by}: {item.decision_remarks}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-4 shrink-0">
                  <div className="text-right">
                    <div className="font-mono tabular-nums font-bold text-sm text-[var(--velora-ink)]">
                      {formatINR(item.amount_inr, numberMode)}
                    </div>
                    {item.quantity_mt > 0 && (
                      <div className="font-mono tabular-nums text-xs text-[var(--velora-ink-muted)]">
                        {formatQuantity(item.quantity_mt, 'MT')}
                      </div>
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
                          className="velora-btn-primary"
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
                          className="velora-btn-outline text-rose-700 dark:text-rose-400 border-rose-300 dark:border-rose-800 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          <span>Reject</span>
                        </button>
                      </div>
                    ) : (
                      <ErpBadge tone="ocean">
                        <Clock className="w-3 h-3" />
                        <span>Pending</span>
                      </ErpBadge>
                    )
                  ) : (
                    <ErpBadge tone={item.status === 'Approved' ? 'success' : 'danger'}>
                      {item.status}
                    </ErpBadge>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </ERPFormSection>

      {/* Decision Remarks Modal */}
      {decisionTarget && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 velora-modal-backdrop flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-[var(--velora-surface)] border border-[var(--velora-border)] rounded-xl overflow-hidden shadow-xl">
            <div className="h-1.5 feather-accent-bar" />
            <div className="p-5">
              <h3 className="text-base font-bold text-[var(--velora-ink)]">
                Confirm {decisionTarget.decision}: {decisionTarget.item.document_number}
              </h3>
              <p className="mt-1 text-xs text-[var(--velora-ink-muted)]">{decisionTarget.item.title}</p>
              <form onSubmit={submitDecision} className="mt-4 space-y-3 text-xs">
                <div>
                  <label className="velora-label">
                    Approval Remarks {decisionTarget.decision === 'Rejected' && <span className="text-[var(--velora-coral)]">*</span>}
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
                    className="velora-input"
                  />
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setDecisionTarget(null)}
                    className="velora-btn-outline"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={busy}
                    className={
                      decisionTarget.decision === 'Approved'
                        ? 'velora-btn-primary'
                        : 'velora-btn-secondary bg-[#B91C1C] hover:bg-red-800'
                    }
                  >
                    {busy ? 'Submitting...' : `Confirm ${decisionTarget.decision}`}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
