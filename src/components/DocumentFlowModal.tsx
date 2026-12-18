import React, { useEffect, useState } from 'react';
import { ArrowRight, GitBranch, X } from 'lucide-react';
import { apiGet } from '../lib/api';
import { formatDateIN } from '../shared/formatters';

interface FlowNode {
  stage: string;
  docNo: string;
  date: string;
  status: string;
  detail: string;
  route: string;
}

interface FlowResponse {
  contractNumber?: string;
  customerName?: string;
  productName?: string;
  nodes: FlowNode[];
}

interface DocumentFlowModalProps {
  entityType: string;
  recordId: string;
  onClose: () => void;
  onNavigate: (route: string) => void;
}

export function DocumentFlowModal({ entityType, recordId, onClose, onNavigate }: DocumentFlowModalProps) {
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<FlowResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    apiGet<FlowResponse>(`/document-flow/${entityType}/${recordId}`)
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load document flow.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [entityType, recordId]);

  return (
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4 no-print">
      <div className="w-full max-w-3xl bg-[var(--velora-surface)] border border-[var(--velora-border)] workspace-dialog rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
        <div className="h-[3px] w-full feather-accent-bar shrink-0" />
        <div className="px-5 py-3 border-b border-[var(--velora-border)] bg-gradient-to-r from-[var(--velora-rose-tint)] via-[var(--velora-surface)] to-[var(--velora-cyan-tint)] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <GitBranch className="w-5 h-5 text-[var(--velora-coral)]" />
            <div>
              <h3 className="text-sm font-bold text-[var(--velora-ink-strong)]">
                Order-to-Cash Document Flow
              </h3>
              {data?.contractNumber && (
                <p className="text-[11px] text-[var(--velora-ink-muted)]">
                  {data.contractNumber} · {data.customerName} · {data.productName}
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-md text-[var(--velora-ink-muted)] hover:text-[var(--velora-coral)] hover:bg-[var(--velora-rose-tint)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 overflow-y-auto flex-1">
          {loading && <div className="text-xs text-[var(--velora-ink-muted)] py-8 text-center">Tracing linked commercial documents...</div>}
          {error && <div className="text-xs text-red-600 dark:text-red-400 py-6 text-center">{error}</div>}
          {!loading && !error && (!data || data.nodes.length === 0) && (
            <div className="text-xs text-[var(--velora-ink-muted)] py-8 text-center">
              No linked upstream or downstream contract chain found for this record.
            </div>
          )}

          {!loading && data && data.nodes.length > 0 && (
            <div className="space-y-2.5">
              {data.nodes.map((node, idx) => (
                <div
                  key={`${node.stage}-${node.docNo}-${idx}`}
                  className="p-3 rounded-lg border border-[var(--velora-border)] bg-[var(--velora-surface-alt)] flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-semibold text-[var(--velora-coral)]">{node.stage}</span>
                      <span className="text-[var(--velora-ink-muted)]">·</span>
                      <span className="font-mono font-semibold text-[var(--velora-ink-strong)]">{node.docNo}</span>
                      <span className="text-[var(--velora-ink-muted)]">·</span>
                      <span className="font-mono text-[var(--velora-ink-muted)]">{formatDateIN(node.date)}</span>
                    </div>
                    <p className="mt-0.5 text-xs text-[var(--velora-ink-secondary)]">{node.detail}</p>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className="text-xs font-semibold text-[var(--velora-ocean)]">{node.status}</span>
                    <button
                      type="button"
                      onClick={() => {
                        onNavigate(node.route);
                        onClose();
                      }}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--velora-coral)] hover:underline whitespace-nowrap"
                    >
                      <span>Open</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
