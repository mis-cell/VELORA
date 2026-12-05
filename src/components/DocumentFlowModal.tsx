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
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
      <div className="w-full max-w-3xl bg-white dark:bg-[#1A1824] border border-[#EBDCE2] dark:border-[#352F47] rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
        <div className="px-6 py-4 border-b border-[#EBDCE2] dark:border-[#2D293E] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <GitBranch className="w-5 h-5 text-[#E6324B] dark:text-[#38BDF8]" />
            <div>
              <h3 className="text-base font-bold text-[#1F1926] dark:text-white">
                Order-to-Cash Document Flow
              </h3>
              {data?.contractNumber && (
                <p className="text-xs text-[#6E5F73] dark:text-[#8E7E94]">
                  {data.contractNumber} · {data.customerName} · {data.productName}
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#8E7E94] hover:text-[#5A4C60] dark:hover:text-stone-200"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto flex-1">
          {loading && <div className="text-sm text-[#6E5F73] py-8 text-center">Tracing linked commercial documents...</div>}
          {error && <div className="text-sm text-red-600 dark:text-red-400 py-6 text-center">{error}</div>}
          {!loading && !error && (!data || data.nodes.length === 0) && (
            <div className="text-sm text-[#6E5F73] py-8 text-center">
              No linked upstream or downstream contract chain found for this record.
            </div>
          )}

          {!loading && data && data.nodes.length > 0 && (
            <div className="space-y-3">
              {data.nodes.map((node, idx) => (
                <div
                  key={`${node.stage}-${node.docNo}-${idx}`}
                  className="p-3.5 rounded-lg border border-[#EBDCE2] dark:border-[#2D293E] bg-[#FDF6F7]/70 dark:bg-[#131715] flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-semibold text-[#E6324B] dark:text-[#38BDF8]">{node.stage}</span>
                      <span className="text-[#8E7E94]">·</span>
                      <span className="font-mono font-semibold text-[#1F1926] dark:text-white">{node.docNo}</span>
                      <span className="text-[#8E7E94]">·</span>
                      <span className="font-mono text-[#6E5F73] dark:text-[#8E7E94]">{formatDateIN(node.date)}</span>
                    </div>
                    <p className="mt-1 text-xs text-[#5A4C60] dark:text-[#C5B9CE]">{node.detail}</p>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className="text-xs font-semibold text-emerald-700 dark:text-[#38BDF8]">{node.status}</span>
                    <button
                      type="button"
                      onClick={() => {
                        onNavigate(node.route);
                        onClose();
                      }}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#E6324B] dark:text-[#38BDF8] hover:underline whitespace-nowrap"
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
