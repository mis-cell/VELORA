import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  ExternalLink,
  FileText,
  History,
  Loader2,
  MessageSquarePlus,
  RotateCcw,
  Send,
  Sparkles,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { ApiError, apiDelete, apiGet, apiPost, getSessionToken } from '../lib/api';

interface GeneratedFileMeta {
  fileId: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  downloadUrl: string;
  entityType: string | null;
  entityId: string | null;
  documentNumber?: string;
}

interface ProposalView {
  proposalId: string;
  actionType: string;
  moduleCode: string;
  title: string;
  summary: string;
  status: 'pending' | 'confirmed' | 'cancelled' | 'expired' | 'failed';
  expiresAt: string;
  preview: Record<string, unknown>;
  result?: {
    recordId?: string;
    documentNumber?: string;
    route?: string;
    file?: GeneratedFileMeta;
    pdfError?: string;
    retryPdfInvoiceId?: string;
  };
}

interface CopilotCard {
  id: string;
  type: 'record' | 'choices' | 'report' | 'approval' | 'file' | 'proposal' | 'guide' | 'comparison';
  title: string;
  subtitle?: string;
  badge?: string;
  tone?: 'neutral' | 'success' | 'warning' | 'danger' | 'info';
  route?: string;
  routeLabel?: string;
  fields?: Array<{ label: string; value: string }>;
  rows?: Array<Record<string, unknown>>;
  columns?: string[];
  choices?: Array<{
    id: string;
    label: string;
    meta?: string;
    followUpPrompt: string;
  }>;
  files?: GeneratedFileMeta[];
  proposal?: ProposalView;
  steps?: string[];
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  cards?: CopilotCard[];
  files?: GeneratedFileMeta[];
  links?: Array<{ label: string; route: string }>;
  status?: 'streaming' | 'done' | 'error' | 'aborted';
  clientRequestId?: string;
  sourcePrompt?: string;
  errorDetail?: string;
}

interface ConversationSummary {
  id: string;
  title: string;
  active_route: string | null;
  updated_at: string;
}

interface CopilotStatusResponse {
  configured: boolean;
  model: string;
  notice: string | null;
}

interface CopilotPanelProps {
  open: boolean;
  onClose: () => void;
  currentRoute: string;
  onNavigate: (route: string) => void;
}

function getSuggestedPrompts(route: string): string[] {
  if (route.includes('tax-invoice') || route.includes('finance/invoices')) {
    return [
      'Show recent tax invoices.',
      'Create an invoice from a sales order, show me the preview, then give me the PDF after I confirm.',
      'Prepare the monthly sales report and export it.',
    ];
  }
  if (route.includes('weighbridge')) {
    return [
      "Show today's weighbridge entries.",
      'How do I enter a new weighbridge reading?',
    ];
  }
  if (route.includes('bales') || route.includes('inventory')) {
    return [
      'Find bale lot BL-2407 and show its movement history.',
      "Show today's weighbridge entries.",
    ];
  }
  if (route.includes('approvals')) {
    return [
      'What approvals are waiting for me?',
      "Why did this month's sales drop compared with last month?",
    ];
  }
  return [
    'What approvals are waiting for me?',
    "Why did this month's sales drop compared with last month?",
    "Show today's weighbridge entries.",
    'Prepare the monthly sales report and export it.',
  ];
}

function createClientId(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  return `cid-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function buildAuthHeaders(extra?: Record<string, string>): Record<string, string> {
  const token = getSessionToken();
  return {
    'X-Requested-With': 'XMLHttpRequest',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(extra || {}),
  };
}

export function CopilotPanel({ open, onClose, currentRoute, onNavigate }: CopilotPanelProps) {
  const { user, notify } = useAuth();
  const [statusInfo, setStatusInfo] = useState<CopilotStatusResponse | null>(null);
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [liveStatus, setLiveStatus] = useState('');
  const [liveAnnouncement, setLiveAnnouncement] = useState('');
  const [proposalBusyId, setProposalBusyId] = useState<string | null>(null);
  const [downloadingFileId, setDownloadingFileId] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const prevUserIdRef = useRef<string | null>(user?.id || null);

  // Clear all client chat state immediately on sign-out or user switch
  useEffect(() => {
    const uid = user?.id || null;
    if (prevUserIdRef.current !== uid) {
      abortRef.current?.abort();
      setStatusInfo(null);
      setConversations([]);
      setActiveConversationId(null);
      setMessages([]);
      setInput('');
      setStreaming(false);
      setLiveStatus('');
      setHistoryOpen(false);
      prevUserIdRef.current = uid;
    }
  }, [user?.id]);

  const loadConversations = useCallback(async () => {
    if (!user) return;
    try {
      const res = await apiGet<{ conversations: ConversationSummary[] }>('/copilot/conversations');
      setConversations(res.conversations || []);
    } catch {
      // Ignore silent failure on history refresh
    }
  }, [user]);

  useEffect(() => {
    if (!open || !user) return;
    setTimeout(() => inputRef.current?.focus(), 60);
    apiGet<CopilotStatusResponse>('/copilot/status')
      .then((res) => setStatusInfo(res))
      .catch(() => setStatusInfo(null));
    void loadConversations();
  }, [open, user, loadConversations]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && open) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, liveStatus]);

  const startNewConversation = () => {
    abortRef.current?.abort();
    setStreaming(false);
    setLiveStatus('');
    setActiveConversationId(null);
    setMessages([]);
    setHistoryOpen(false);
    setLiveAnnouncement('Started a new Velora Copilot conversation.');
    setTimeout(() => inputRef.current?.focus(), 40);
  };

  const openConversation = async (convId: string) => {
    try {
      const data = await apiGet<{
        conversation: ConversationSummary;
        messages: Array<{ id: string; role: 'user' | 'assistant'; content: string; structured_json: string | null; client_request_id: string | null }>;
        proposals: Array<Record<string, unknown>>;
      }>(`/copilot/conversations/${convId}`);

      const proposalMap = new Map<string, ProposalView>();
      for (const p of data.proposals || []) {
        proposalMap.set(String(p.id), {
          proposalId: String(p.id),
          actionType: String(p.action_type),
          moduleCode: String(p.module_code),
          title: String(p.title),
          summary: String(p.summary),
          status: String(p.status) as ProposalView['status'],
          expiresAt: String(p.expires_at),
          preview: JSON.parse(String(p.preview_json || '{}')),
          result: p.executed_result_json ? JSON.parse(String(p.executed_result_json)) : undefined,
        });
      }

      const hydrated: ChatMessage[] = (data.messages || []).map((m) => {
        const sj = m.structured_json ? (JSON.parse(m.structured_json) as { cards?: CopilotCard[]; files?: GeneratedFileMeta[]; links?: Array<{ label: string; route: string }> }) : {};
        const updatedCards = (sj.cards || []).map((card) => {
          if (card.proposal && proposalMap.has(card.proposal.proposalId)) {
            return { ...card, proposal: proposalMap.get(card.proposal.proposalId) };
          }
          return card;
        });
        return {
          id: m.id,
          role: m.role,
          content: m.content,
          cards: updatedCards,
          files: sj.files,
          links: sj.links,
          status: 'done',
          clientRequestId: m.client_request_id || undefined,
        };
      });

      setActiveConversationId(convId);
      setMessages(hydrated);
      setHistoryOpen(false);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to load conversation.');
    }
  };

  const deleteConversation = async (convId: string) => {
    try {
      await apiDelete(`/copilot/conversations/${convId}`);
      setConversations((prev) => prev.filter((c) => c.id !== convId));
      if (activeConversationId === convId) {
        startNewConversation();
      }
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to delete conversation.');
    }
  };

  const downloadPrivateFile = async (file: GeneratedFileMeta) => {
    setDownloadingFileId(file.fileId);
    try {
      const resp = await fetch(file.downloadUrl, {
        method: 'GET',
        credentials: 'include',
        headers: buildAuthHeaders(),
      });
      if (!resp.ok) {
        const errBody = await resp.json().catch(() => ({ error: 'File download failed.' }));
        throw new Error(errBody.error || `Download failed (${resp.status})`);
      }
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = file.filename || 'velora-document.pdf';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      setLiveAnnouncement(`Downloaded ${file.filename}`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not download file.');
    } finally {
      setDownloadingFileId(null);
    }
  };

  const updateProposalInMessages = (updatedProposal: ProposalView) => {
    setMessages((prev) =>
      prev.map((msg) => ({
        ...msg,
        cards: msg.cards?.map((card) =>
          card.proposal?.proposalId === updatedProposal.proposalId
            ? {
                ...card,
                badge:
                  updatedProposal.status === 'confirmed'
                    ? 'Completed'
                    : updatedProposal.status === 'cancelled'
                    ? 'Cancelled'
                    : updatedProposal.status === 'expired'
                    ? 'Expired'
                    : card.badge,
                tone:
                  updatedProposal.status === 'confirmed'
                    ? 'success'
                    : updatedProposal.status === 'cancelled'
                    ? 'neutral'
                    : 'danger',
                proposal: updatedProposal,
              }
            : card
        ),
      }))
    );
  };

  const handleConfirmProposal = async (proposal: ProposalView) => {
    if (proposalBusyId) return;
    setProposalBusyId(proposal.proposalId);
    try {
      const res = await apiPost<{ ok: boolean; proposal: ProposalView; idempotentReplay?: boolean; pdfError?: string }>(
        `/copilot/actions/${proposal.proposalId}/confirm`,
        {}
      );
      if (res.proposal) {
        updateProposalInMessages(res.proposal);
        setLiveAnnouncement(`Confirmed ${res.proposal.title}.`);
        if (res.pdfError) {
          notify('warning', `Record saved (${res.proposal.result?.documentNumber || ''}), but PDF generation failed. Use Retry PDF.`);
        } else {
          notify('success', `${res.proposal.title} completed.`);
        }
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        updateProposalInMessages({ ...proposal, status: 'expired' });
        notify('warning', err.message);
      } else {
        notify('error', err instanceof Error ? err.message : 'Action confirmation failed.');
      }
    } finally {
      setProposalBusyId(null);
    }
  };

  const handleCancelProposal = async (proposal: ProposalView) => {
    if (proposalBusyId) return;
    setProposalBusyId(proposal.proposalId);
    try {
      const res = await apiPost<{ ok: boolean; proposal: ProposalView }>(`/copilot/actions/${proposal.proposalId}/cancel`, {});
      if (res.proposal) {
        updateProposalInMessages(res.proposal);
        setLiveAnnouncement('Cancelled proposed action.');
      }
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to cancel proposal.');
    } finally {
      setProposalBusyId(null);
    }
  };

  const handleRetryInvoicePdf = async (proposal: ProposalView, invoiceId: string) => {
    setProposalBusyId(proposal.proposalId);
    try {
      const res = await apiPost<{ ok: boolean; file: GeneratedFileMeta }>(`/copilot/invoices/${invoiceId}/pdf`, {
        proposalId: proposal.proposalId,
      });
      if (res.file) {
        updateProposalInMessages({
          ...proposal,
          result: {
            ...proposal.result,
            file: res.file,
            pdfError: undefined,
            retryPdfInvoiceId: undefined,
          },
        });
        notify('success', 'Invoice PDF generated.');
      }
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to retry PDF generation.');
    } finally {
      setProposalBusyId(null);
    }
  };

  const sendPrompt = async (
    rawText: string,
    opts?: { reuseClientRequestId?: string; retryAssistantMessageId?: string }
  ) => {
    const promptText = rawText.trim();
    if (!promptText || streaming) return;

    const clientRequestId = opts?.reuseClientRequestId || createClientId();
    const assistantTempId = opts?.retryAssistantMessageId || `ast-${Date.now()}`;

    if (opts?.retryAssistantMessageId) {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantTempId
            ? { ...m, content: '', cards: [], files: [], links: [], status: 'streaming', errorDetail: undefined }
            : m
        )
      );
    } else {
      const userMsg: ChatMessage = {
        id: `usr-${Date.now()}`,
        role: 'user',
        content: promptText,
        status: 'done',
        clientRequestId,
      };
      const astMsg: ChatMessage = {
        id: assistantTempId,
        role: 'assistant',
        content: '',
        cards: [],
        status: 'streaming',
        clientRequestId,
        sourcePrompt: promptText,
      };
      setMessages((prev) => [...prev, userMsg, astMsg]);
      setInput('');
    }

    const controller = new AbortController();
    abortRef.current = controller;
    setStreaming(true);
    setLiveStatus('Connecting to Velora Copilot...');
    setLiveAnnouncement('Velora Copilot is processing your request.');

    try {
      const resp = await fetch('/api/v1/copilot/chat/stream', {
        method: 'POST',
        credentials: 'include',
        headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          conversationId: activeConversationId || undefined,
          prompt: promptText,
          activeRoute: currentRoute,
          clientRequestId,
        }),
        signal: controller.signal,
      });

      if (resp.status === 401) {
        throw new Error('Your session has expired. Please sign in again.');
      }
      if (!resp.ok || !resp.body) {
        const errPayload = await resp.json().catch(() => ({ error: `Server error (${resp.status})` }));
        throw new Error(errPayload.error || `Request failed (${resp.status})`);
      }

      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        let sepIdx = buffer.indexOf('\n\n');
        while (sepIdx !== -1) {
          const frame = buffer.slice(0, sepIdx);
          buffer = buffer.slice(sepIdx + 2);
          sepIdx = buffer.indexOf('\n\n');

          let eventName = 'message';
          let dataLine = '';
          for (const line of frame.split('\n')) {
            if (line.startsWith('event:')) eventName = line.slice(6).trim();
            else if (line.startsWith('data:')) dataLine += line.slice(5).trim();
          }
          if (!dataLine) continue;
          const payload = JSON.parse(dataLine) as Record<string, unknown>;

          if (eventName === 'meta' && payload.conversationId) {
            setActiveConversationId(String(payload.conversationId));
          } else if (eventName === 'status' && payload.message) {
            setLiveStatus(String(payload.message));
          } else if (eventName === 'delta' && payload.text) {
            const deltaText = String(payload.text);
            setMessages((prev) =>
              prev.map((m) => (m.id === assistantTempId ? { ...m, content: m.content + deltaText } : m))
            );
          } else if (eventName === 'card' && payload.card) {
            const card = payload.card as CopilotCard;
            setMessages((prev) =>
              prev.map((m) => (m.id === assistantTempId ? { ...m, cards: [...(m.cards || []), card] } : m))
            );
          } else if (eventName === 'done') {
            if (payload.conversationId) setActiveConversationId(String(payload.conversationId));
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantTempId
                  ? {
                      ...m,
                      id: String(payload.messageId || assistantTempId),
                      content: String(payload.text || m.content),
                      cards: (payload.cards as CopilotCard[]) || m.cards || [],
                      files: (payload.files as GeneratedFileMeta[]) || [],
                      links: (payload.links as Array<{ label: string; route: string }>) || [],
                      status: 'done',
                    }
                  : m
              )
            );
            setLiveAnnouncement('Velora Copilot response complete.');
          } else if (eventName === 'error') {
            throw new Error(String(payload.error || 'Copilot response failed.'));
          }
        }
      }

      void loadConversations();
    } catch (err) {
      const aborted = controller.signal.aborted;
      const errMsg = aborted
        ? 'Response stopped by user.'
        : err instanceof Error
        ? err.message
        : 'Temporary connection error.';
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantTempId
            ? {
                ...m,
                status: aborted ? 'aborted' : 'error',
                errorDetail: errMsg,
              }
            : m
        )
      );
      setLiveAnnouncement(errMsg);
    } finally {
      setStreaming(false);
      setLiveStatus('');
      abortRef.current = null;
    }
  };

  const stopStreaming = () => {
    abortRef.current?.abort();
  };

  const suggestedPrompts = useMemo(() => getSuggestedPrompts(currentRoute), [currentRoute]);

  if (!open || !user) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#1F1926]/35 backdrop-blur-[1px] no-print"
      role="dialog"
      aria-modal="true"
      aria-label="Velora Copilot Assistant"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="sr-only" aria-live="polite">
        {liveAnnouncement}
      </div>

      <aside className="relative flex flex-col w-full sm:w-[460px] lg:w-[500px] h-[100dvh] bg-white dark:bg-[#1A1824] border-l border-[#E7D8DF] dark:border-[#2D293E] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-[#EBDCE2] dark:border-[#2D293E] bg-[#FDF7F8] dark:bg-[#13111B] shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-[#E6324B] to-[#189AB4] text-white flex items-center justify-center shrink-0 shadow-sm">
              <Sparkles className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-[#1F1926] dark:text-white truncate">Velora Copilot</h2>
              <p className="text-[11px] text-[#6E5F73] dark:text-[#A99BB0] truncate">
                {user.role_name} · {currentRoute}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setHistoryOpen((v) => !v)}
              title="Conversation History"
              aria-label="Conversation History"
              className={`p-1.5 rounded-lg border text-xs transition-colors ${
                historyOpen
                  ? 'border-[#E6324B]/50 bg-[#FFF0F3] text-[#C81E45]'
                  : 'border-transparent text-[#5A4C60] dark:text-[#C5B9CE] hover:bg-[#FFF0F3] dark:hover:bg-[#252134]'
              }`}
            >
              <History className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={startNewConversation}
              title="New Conversation"
              aria-label="New Conversation"
              className="p-1.5 rounded-lg text-[#5A4C60] dark:text-[#C5B9CE] hover:bg-[#FFF0F3] dark:hover:bg-[#252134]"
            >
              <MessageSquarePlus className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              title="Close Copilot (Esc)"
              aria-label="Close Copilot"
              className="p-1.5 rounded-lg text-[#5A4C60] dark:text-[#C5B9CE] hover:bg-[#FFF0F3] dark:hover:bg-[#252134]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Missing Gemini API Key Notice */}
        {statusInfo && !statusInfo.configured && (
          <div className="px-4 py-2 bg-amber-50 dark:bg-amber-950/50 border-b border-amber-200 dark:border-amber-800 text-[11px] text-amber-900 dark:text-amber-200 flex items-start gap-2 shrink-0">
            <AlertCircle className="w-3.5 h-3.5 mt-0.5 shrink-0 text-amber-600" />
            <span>{statusInfo.notice}</span>
          </div>
        )}

        {/* History Overlay */}
        {historyOpen && (
          <div className="border-b border-[#EBDCE2] dark:border-[#2D293E] bg-[#FDF9FA] dark:bg-[#161420] max-h-60 overflow-y-auto px-3 py-2 space-y-1 shrink-0">
            <div className="flex items-center justify-between px-1 pb-1">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-[#6E5F73]">Recent Conversations</span>
              <button type="button" onClick={startNewConversation} className="text-[11px] font-medium text-[#E6324B] hover:underline">
                + New Chat
              </button>
            </div>
            {conversations.length === 0 ? (
              <p className="text-xs text-[#6E5F73] px-1 py-2">No saved conversations yet.</p>
            ) : (
              conversations.map((c) => (
                <div
                  key={c.id}
                  className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs ${
                    c.id === activeConversationId
                      ? 'bg-[#FFF0F3] dark:bg-[#2A1A26] text-[#C81E45] font-medium'
                      : 'hover:bg-white dark:hover:bg-[#1E1B2B] text-[#1F1926] dark:text-[#E7D7DF]'
                  }`}
                >
                  <button type="button" onClick={() => void openConversation(c.id)} className="flex-1 text-left truncate">
                    {c.title}
                  </button>
                  <button
                    type="button"
                    onClick={() => void deleteConversation(c.id)}
                    aria-label={`Delete conversation ${c.title}`}
                    className="p-1 text-[#8E7E94] hover:text-[#E6324B]"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>
        )}

        {/* Messages Area */}
        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
          {messages.length === 0 && (
            <div className="space-y-4">
              <div className="rounded-xl border border-[#EBDCE2] dark:border-[#2D293E] bg-[#FDF7F8] dark:bg-[#13111B] p-4">
                <p className="text-xs font-semibold text-[#1F1926] dark:text-white mb-1">
                  Ask anything about Velora ERP
                </p>
                <p className="text-xs text-[#6E5F73] dark:text-[#A99BB0] leading-relaxed">
                  Query approvals, bale lot history, weighments, monthly sales comparisons, or prepare a Tax Invoice from a Sales Order with PDF download. Supports English, Hindi, and Hinglish.
                </p>
              </div>

              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-[#6E5F73]">
                  Suggested for this screen
                </div>
                <div className="flex flex-col gap-1.5">
                  {suggestedPrompts.map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => void sendPrompt(p)}
                      className="text-left text-xs px-3 py-2 rounded-lg border border-[#E7D8DF] dark:border-[#322C45] bg-white dark:bg-[#1F1C2C] text-[#1F1926] dark:text-[#E7D7DF] hover:border-[#E6324B]/60 hover:bg-[#FFF0F3]/60 dark:hover:bg-[#252134] transition-colors"
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {messages.map((msg) => (
            <div key={msg.id} className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'} space-y-2`}>
              <div
                className={`max-w-[92%] rounded-xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap break-words [overflow-wrap:anywhere] ${
                  msg.role === 'user'
                    ? 'bg-[#1F1926] text-white'
                    : 'bg-[#FDF7F8] dark:bg-[#13111B] border border-[#EBDCE2] dark:border-[#2D293E] text-[#1F1926] dark:text-[#E7D7DF]'
                }`}
              >
                {msg.content || (msg.status === 'streaming' ? 'Working...' : '')}
                {msg.status === 'streaming' && liveStatus && (
                  <div className="mt-2 pt-2 border-t border-[#EBDCE2]/60 dark:border-[#2D293E] flex items-center gap-1.5 text-[11px] text-[#189AB4]">
                    <Loader2 className="w-3 h-3 animate-spin" />
                    <span>{liveStatus}</span>
                  </div>
                )}
              </div>

              {/* Error / Aborted Retry Bar */}
              {(msg.status === 'error' || msg.status === 'aborted') && (
                <div className="flex items-center gap-2 text-[11px] text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 px-3 py-1.5 rounded-lg">
                  <span>{msg.errorDetail}</span>
                  {msg.sourcePrompt && (
                    <button
                      type="button"
                      onClick={() =>
                        void sendPrompt(msg.sourcePrompt!, {
                          reuseClientRequestId: msg.clientRequestId,
                          retryAssistantMessageId: msg.id,
                        })
                      }
                      className="inline-flex items-center gap-1 font-semibold underline hover:opacity-80"
                    >
                      <RotateCcw className="w-3 h-3" />
                      Retry
                    </button>
                  )}
                </div>
              )}

              {/* Structured Result / Choice / Proposal / File Cards */}
              {msg.cards?.map((card) => (
                <div
                  key={card.id}
                  className={`w-full rounded-xl border p-3 text-xs space-y-2.5 ${
                    card.type === 'proposal' && card.proposal?.status === 'pending'
                      ? 'border-amber-300 dark:border-amber-700 bg-amber-50/70 dark:bg-amber-950/25'
                      : card.proposal?.status === 'confirmed'
                      ? 'border-emerald-300 dark:border-emerald-700 bg-emerald-50/60 dark:bg-emerald-950/25'
                      : 'border-[#E7D8DF] dark:border-[#322C45] bg-white dark:bg-[#1E1B2B]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold text-[#1F1926] dark:text-white">{card.title}</div>
                      {card.subtitle && <div className="text-[11px] text-[#6E5F73] dark:text-[#A99BB0] mt-0.5">{card.subtitle}</div>}
                    </div>
                    {card.badge && (
                      <span
                        className={`shrink-0 px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                          card.tone === 'success'
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-200'
                            : card.tone === 'warning'
                            ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/60 dark:text-amber-200'
                            : card.tone === 'danger'
                            ? 'bg-rose-100 text-rose-800 dark:bg-rose-900/60 dark:text-rose-200'
                            : 'bg-cyan-100 text-cyan-900 dark:bg-cyan-900/60 dark:text-cyan-200'
                        }`}
                      >
                        {card.badge}
                      </span>
                    )}
                  </div>

                  {card.fields && card.fields.length > 0 && (
                    <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11px]">
                      {card.fields.map((f) => (
                        <div key={f.label} className="min-w-0">
                          <dt className="text-[#6E5F73] dark:text-[#A99BB0] truncate">{f.label}</dt>
                          <dd className="font-medium text-[#1F1926] dark:text-white truncate">{f.value}</dd>
                        </div>
                      ))}
                    </dl>
                  )}

                  {card.steps && card.steps.length > 0 && (
                    <ol className="list-decimal list-inside space-y-1 text-[11px] text-[#3B3042] dark:text-[#D5C9DD]">
                      {card.steps.map((s, idx) => (
                        <li key={idx}>{s}</li>
                      ))}
                    </ol>
                  )}

                  {card.choices && card.choices.length > 0 && (
                    <div className="space-y-1.5">
                      {card.choices.map((ch) => (
                        <button
                          key={ch.id}
                          type="button"
                          disabled={streaming}
                          onClick={() => void sendPrompt(ch.followUpPrompt)}
                          className="w-full text-left px-2.5 py-2 rounded-lg border border-[#E7D8DF] dark:border-[#322C45] hover:border-[#E6324B] hover:bg-[#FFF0F3]/60 dark:hover:bg-[#252134] transition-colors"
                        >
                          <div className="font-semibold text-[#1F1926] dark:text-white">{ch.label}</div>
                          {ch.meta && <div className="text-[10px] text-[#6E5F73] dark:text-[#A99BB0]">{ch.meta}</div>}
                        </button>
                      ))}
                    </div>
                  )}

                  {card.rows && card.rows.length > 0 && card.columns && (
                    <div className="overflow-x-auto border border-[#EBDCE2] dark:border-[#2D293E] rounded-lg">
                      <table className="w-full text-left text-[11px]">
                        <thead className="bg-[#FDF7F8] dark:bg-[#13111B] text-[#6E5F73]">
                          <tr>
                            {card.columns.map((col) => (
                              <th key={col} className="px-2 py-1.5 font-semibold whitespace-nowrap">
                                {col}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#F3E7EC] dark:divide-[#252134]">
                          {card.rows.slice(0, 6).map((row, rIdx) => (
                            <tr key={rIdx}>
                              {card.columns!.map((col) => (
                                <td key={col} className="px-2 py-1.5 whitespace-nowrap text-[#1F1926] dark:text-[#E7D7DF]">
                                  {row[col] === null || row[col] === undefined ? '—' : String(row[col])}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {/* File Download Buttons */}
                  {card.files && card.files.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {card.files.map((file) => (
                        <button
                          key={file.fileId}
                          type="button"
                          disabled={downloadingFileId === file.fileId}
                          onClick={() => void downloadPrivateFile(file)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1F1926] hover:bg-[#32293D] text-white text-[11px] font-semibold"
                        >
                          {downloadingFileId === file.fileId ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Download className="w-3.5 h-3.5" />
                          )}
                          <span>Download {file.filename.endsWith('.csv') ? 'CSV' : 'Invoice / Report PDF'}</span>
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Two-Phase Proposal Controls */}
                  {card.proposal && (
                    <div className="pt-1 border-t border-black/10 dark:border-white/10 space-y-2">
                      {card.proposal.status === 'pending' && (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={proposalBusyId === card.proposal.proposalId}
                            onClick={() => void handleConfirmProposal(card.proposal!)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-gradient-to-r from-[#E6324B] to-[#189AB4] text-white text-[11px] font-semibold shadow-sm hover:opacity-95 disabled:opacity-60"
                          >
                            {proposalBusyId === card.proposal.proposalId ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <CheckCircle2 className="w-3.5 h-3.5" />
                            )}
                            <span>Confirm & Execute</span>
                          </button>
                          <button
                            type="button"
                            disabled={proposalBusyId === card.proposal.proposalId}
                            onClick={() => void handleCancelProposal(card.proposal!)}
                            className="px-3 py-1.5 rounded-lg border border-[#D8C7CF] dark:border-[#3A344F] text-[11px] font-medium hover:bg-black/5"
                          >
                            Cancel
                          </button>
                        </div>
                      )}

                      {card.proposal.status === 'confirmed' && card.proposal.result && (
                        <div className="space-y-1.5">
                          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>
                              Completed: {card.proposal.result.documentNumber || card.proposal.result.recordId}
                            </span>
                          </div>
                          {card.proposal.result.file && (
                            <button
                              type="button"
                              onClick={() => void downloadPrivateFile(card.proposal!.result!.file!)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1F1926] hover:bg-[#32293D] text-white text-[11px] font-semibold"
                            >
                              <FileText className="w-3.5 h-3.5" />
                              <span>Download {card.proposal.result.file.filename}</span>
                            </button>
                          )}
                          {card.proposal.result.retryPdfInvoiceId && (
                            <div className="flex items-center gap-2 text-[11px] text-amber-800 dark:text-amber-200">
                              <span>PDF error: {card.proposal.result.pdfError}</span>
                              <button
                                type="button"
                                onClick={() =>
                                  void handleRetryInvoicePdf(card.proposal!, card.proposal!.result!.retryPdfInvoiceId!)
                                }
                                className="px-2.5 py-1 rounded bg-amber-600 text-white font-semibold"
                              >
                                Retry PDF Only
                              </button>
                            </div>
                          )}
                        </div>
                      )}

                      {card.proposal.status === 'cancelled' && (
                        <div className="text-[11px] text-[#6E5F73]">Action cancelled. No ERP records were modified.</div>
                      )}
                      {card.proposal.status === 'expired' && (
                        <div className="text-[11px] text-rose-700 dark:text-rose-300">
                          Preview expired or data changed. Ask Copilot for a fresh preview.
                        </div>
                      )}
                    </div>
                  )}

                  {card.route && (
                    <div className="pt-1">
                      <button
                        type="button"
                        onClick={() => onNavigate(card.route!)}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#189AB4] hover:underline"
                      >
                        <ExternalLink className="w-3 h-3" />
                        <span>{card.routeLabel || `Open ${card.route}`}</span>
                      </button>
                    </div>
                  )}
                </div>
              ))}

              {/* Loose file attachments if not already shown inside a card */}
              {msg.files &&
                msg.files.length > 0 &&
                !(msg.cards || []).some((c) => c.files?.length) && (
                  <div className="flex flex-wrap gap-2">
                    {msg.files.map((file) => (
                      <button
                        key={file.fileId}
                        type="button"
                        onClick={() => void downloadPrivateFile(file)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1F1926] text-white text-[11px] font-semibold"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Download {file.filename}</span>
                      </button>
                    ))}
                  </div>
                )}
            </div>
          ))}
          <div ref={scrollEndRef} />
        </div>

        {/* Composer */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendPrompt(input);
          }}
          className="p-3 border-t border-[#EBDCE2] dark:border-[#2D293E] bg-[#FDF7F8] dark:bg-[#13111B] shrink-0 space-y-2"
        >
          <div className="flex items-end gap-2">
            <textarea
              ref={inputRef}
              rows={2}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void sendPrompt(input);
                }
              }}
              placeholder="Ask Velora Copilot (English / Hindi / Hinglish)..."
              aria-label="Message Velora Copilot"
              className="flex-1 resize-none rounded-xl border border-[#E7D8DF] dark:border-[#322C45] bg-white dark:bg-[#1E1B2B] px-3 py-2 text-xs text-[#1F1926] dark:text-white placeholder:text-[#8E7E94] focus:outline-none focus:border-[#E6324B]"
            />
            {streaming ? (
              <button
                type="button"
                onClick={stopStreaming}
                aria-label="Stop response"
                className="h-9 px-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold inline-flex items-center gap-1 shrink-0"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
                <span>Stop</span>
              </button>
            ) : (
              <button
                type="submit"
                disabled={!input.trim()}
                aria-label="Send message"
                className="h-9 px-3 rounded-xl bg-gradient-to-r from-[#E6324B] to-[#189AB4] hover:opacity-95 disabled:opacity-45 text-white text-xs font-semibold inline-flex items-center gap-1 shrink-0"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Send</span>
              </button>
            )}
          </div>
        </form>
      </aside>
    </div>
  );
}
