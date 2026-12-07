import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  ClipboardCheck,
  FileText,
  Maximize2,
  Minimize2,
  Package,
  RotateCcw,
  Save,
  Send,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import type { EntityConfig, EntityFieldDef } from '../shared/entities';
import { ERPFormSection, ERPSectionNav, ErpBadge, type SectionTone } from './ErpFormPrimitives';
import { NumericInput } from './NumericInput';

interface EntityDrawerFormProps {
  config: EntityConfig;
  mode: 'create' | 'edit' | 'view';
  initialData?: Record<string, unknown> | null;
  onClose: () => void;
  onSubmit: (payload: Record<string, unknown>, submitMode: 'save' | 'save_new' | 'draft' | 'submit') => Promise<void>;
}

function getLookupLabel(item: Record<string, unknown>): string {
  const code = item.code || item.document_number;
  const name = item.name || item.label || item.document_number;
  if (code && name && code !== name) return `${code} · ${name}`;
  return String(name || code || item.id);
}

interface SectionGroup {
  id: string;
  title: string;
  subtitle: string;
  tone: SectionTone;
  icon: React.ReactNode;
  fields: EntityFieldDef[];
}

function classifyFieldBucket(f: EntityFieldDef): 'identity' | 'party' | 'commercial' | 'workflow' {
  const k = f.key.toLowerCase();
  if (
    /^(document_number|code|name|title|short_name|display_name|symbol|category|entity_type|record_type|sub_type|financial_year|reference_|source_|effective_|valid_|issue_date|due_date|.*_date$|.*_number$|.*_no$)/.test(
      k
    ) &&
    !/(party|customer|buyer|broker|transporter|vehicle|driver|lr_|gstin|pan)/.test(k)
  ) {
    return 'identity';
  }
  if (
    /(customer|buyer|party|broker|territory|godown|warehouse|transporter|vehicle|driver|lr_|address|city|state|pincode|country|gstin|pan|cin|contact|phone|mobile|email|port|destination|origin|shipping)/.test(
      k
    )
  ) {
    return 'party';
  }
  if (
    /(product|item|spec|uom|unit|packing|bale|qty|quantity|weight|tare|gross|net|rate|price|amount|value|tax|gst|cgst|sgst|igst|tds|tcs|discount|commission|brokerage|freight|charge|budget|target|currency|payment|credit|lc_|term|condition|lot|batch|hsn|hs_|gsm|dimension|grade|quality)/.test(
      k
    )
  ) {
    return 'commercial';
  }
  if (
    /(status|priority|remark|note|description|reason|attachment|approval|active|is_|ho_|verify|audit)/.test(k) ||
    f.type === 'textarea' ||
    f.type === 'boolean'
  ) {
    return 'workflow';
  }
  return 'identity';
}

export function EntityDrawerForm({ config, mode, initialData, onClose, onSubmit }: EntityDrawerFormProps) {
  const { lookups } = useAuth();
  const [form, setForm] = useState<Record<string, unknown>>({});
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const buildInitialForm = () => {
    const today = new Date().toISOString().slice(0, 10);
    const next: Record<string, unknown> = {};
    for (const f of config.fields) {
      if (initialData && initialData[f.key] !== undefined && initialData[f.key] !== null) {
        next[f.key] = f.type === 'boolean' ? Boolean(Number(initialData[f.key])) : initialData[f.key];
      } else if (f.key === 'company_id') {
        next[f.key] = 'comp-bjcl';
      } else if (f.key === 'mill_id') {
        next[f.key] = 'mill-bally';
      } else if (f.type === 'date' && f.required) {
        next[f.key] = today;
      } else if (f.defaultValue !== undefined) {
        next[f.key] = f.defaultValue === 0 ? '' : f.defaultValue;
      } else if (f.type === 'boolean') {
        next[f.key] = false;
      } else {
        next[f.key] = '';
      }
    }
    return next;
  };

  useEffect(() => {
    setForm(buildInitialForm());
    setDirty(false);
    setError(null);
    setConfirmDiscard(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config.key, mode, initialData?.id]);

  const setField = (key: string, value: unknown) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setDirty(true);
  };

  const requestClose = () => {
    if (dirty && mode !== 'view') {
      setConfirmDiscard(true);
    } else {
      onClose();
    }
  };

  // Single-mill architecture: never expose company_id or mill_id selectors in forms
  const formFields = useMemo(
    () => config.fields.filter((f) => !f.hideInForm && f.key !== 'company_id' && f.key !== 'mill_id'),
    [config.fields]
  );

  // Organize all fields into clean business sections with guaranteed 100% coverage
  const groupedSections: SectionGroup[] = useMemo(() => {
    const buckets: Record<'identity' | 'party' | 'commercial' | 'workflow', EntityFieldDef[]> = {
      identity: [],
      party: [],
      commercial: [],
      workflow: [],
    };
    for (const f of formFields) {
      buckets[classifyFieldBucket(f)].push(f);
    }

    const rawSections: SectionGroup[] = [
      {
        id: 'sec-identity',
        title: 'Identity & Document References',
        subtitle: `${config.singular} master identification and effective dates`,
        tone: 'coral',
        icon: <FileText className="w-3.5 h-3.5" />,
        fields: buckets.identity,
      },
      {
        id: 'sec-party',
        title: 'Parties, Logistics & Location',
        subtitle: 'Counterparty, destination, GSTIN, and dispatch details',
        tone: 'ocean',
        icon: <Building2 className="w-3.5 h-3.5" />,
        fields: buckets.party,
      },
      {
        id: 'sec-commercial',
        title: 'Specification, Quantities & Commercials',
        subtitle: 'Units, weights, rates, taxes, and commercial parameters',
        tone: 'rose',
        icon: <Package className="w-3.5 h-3.5" />,
        fields: buckets.commercial,
      },
      {
        id: 'sec-workflow',
        title: 'Status, Controls & Remarks',
        subtitle: 'Workflow flags, approvals, and notes',
        tone: 'lavender',
        icon: <ClipboardCheck className="w-3.5 h-3.5" />,
        fields: buckets.workflow,
      },
    ];

    return rawSections.filter((s) => s.fields.length > 0);
  }, [formFields, config.singular]);

  const handleAction = async (submitMode: 'save' | 'save_new' | 'draft' | 'submit') => {
    setError(null);
    for (const f of formFields) {
      if (f.readOnly) continue;
      if (f.required && submitMode !== 'draft') {
        const val = form[f.key];
        if (val === '' || val === null || val === undefined) {
          setError(`"${f.label}" is required.`);
          return;
        }
      }
    }

    const payload: Record<string, unknown> = {};
    for (const f of config.fields) {
      if (f.hideInForm) continue;
      if (f.readOnly && mode === 'create') continue;
      if (f.key === 'company_id') {
        payload[f.key] = 'comp-bjcl';
        continue;
      }
      if (f.key === 'mill_id') {
        payload[f.key] = 'mill-bally';
        continue;
      }
      const v = form[f.key];
      if (f.type === 'number' || f.type === 'currency') {
        payload[f.key] = v === '' || v === null || v === undefined ? 0 : Number(v);
      } else if (f.type === 'boolean') {
        payload[f.key] = v ? 1 : 0;
      } else {
        payload[f.key] = v === '' ? null : v;
      }
    }

    if (submitMode === 'draft') payload.status = 'Draft';
    if (submitMode === 'submit') payload.status = 'Pending Approval';

    setBusy(true);
    try {
      await onSubmit(payload, submitMode);
      if (submitMode === 'save_new') {
        setForm(buildInitialForm());
        setDirty(false);
      } else {
        onClose();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save record.');
    } finally {
      setBusy(false);
    }
  };

  const renderInput = (f: EntityFieldDef) => {
    const disabled = mode === 'view' || (f.readOnly && mode === 'create') || (f.readOnly && mode === 'edit');
    const val = form[f.key];

    if (f.type === 'boolean') {
      return (
        <label className="inline-flex items-center gap-2 h-8 px-2.5 rounded border border-[var(--velora-border)] bg-[var(--velora-surface-alt)] text-xs font-medium text-[var(--velora-ink)] cursor-pointer select-none">
          <input
            type="checkbox"
            disabled={disabled}
            checked={Boolean(val)}
            onChange={(e) => setField(f.key, e.target.checked)}
            className="rounded border-[var(--velora-border-strong)] accent-[#E6324B]"
          />
          <span>{Boolean(val) ? 'Enabled' : 'Disabled'}</span>
        </label>
      );
    }

    if (f.type === 'select') {
      return (
        <select
          disabled={disabled}
          value={String(val ?? '')}
          onChange={(e) => setField(f.key, e.target.value)}
          className={disabled ? 'velora-readonly-input' : 'velora-input'}
        >
          <option value="">Select {f.label}...</option>
          {(f.options || []).map((opt) => (
            <option key={opt} value={opt}>
              {opt}
            </option>
          ))}
        </select>
      );
    }

    if (f.type === 'lookup' && f.lookupKey) {
      const list = lookups[f.lookupKey] || [];
      return (
        <select
          disabled={disabled}
          value={String(val ?? '')}
          onChange={(e) => setField(f.key, e.target.value)}
          className={disabled ? 'velora-readonly-input' : 'velora-input'}
        >
          <option value="">Select {f.label}...</option>
          {list.map((item) => (
            <option key={String(item.id)} value={String(item.id)}>
              {getLookupLabel(item)}
            </option>
          ))}
        </select>
      );
    }

    if (f.type === 'textarea') {
      return (
        <textarea
          rows={2}
          disabled={disabled}
          placeholder={f.placeholder || ''}
          value={String(val ?? '')}
          onChange={(e) => setField(f.key, e.target.value)}
          className={disabled ? 'velora-readonly-input min-h-[54px] py-1.5' : 'velora-input'}
        />
      );
    }

    const isNumeric = f.type === 'number' || f.type === 'currency';
    const cls = disabled ? 'velora-readonly-input' : isNumeric ? 'velora-mono-input' : 'velora-input';

    if (isNumeric) {
      return (
        <NumericInput
          step="any"
          disabled={disabled}
          placeholder={f.readOnly && mode === 'create' ? 'Auto-generated on save' : f.placeholder || ''}
          value={val as number | string | null | undefined}
          onChange={(e) => setField(f.key, e.target.value)}
          className={cls}
        />
      );
    }

    return (
      <input
        type={f.type === 'date' ? 'date' : 'text'}
        disabled={disabled}
        placeholder={f.readOnly && mode === 'create' ? 'Auto-generated on save' : f.placeholder || ''}
        value={String(val ?? '')}
        onChange={(e) => setField(f.key, e.target.value)}
        className={cls}
      />
    );
  };

  const hasStatusField = config.fields.some((f) => f.key === 'status');

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-[2px] p-2 sm:p-4 no-print"
    >
      <div
        className={`bg-[var(--velora-surface)] border border-[var(--velora-border)] shadow-2xl flex flex-col overflow-hidden transition-all duration-150 ${
          isFullscreen
            ? 'w-full h-full rounded-lg'
            : 'w-full max-w-5xl max-h-[92vh] rounded-xl'
        }`}
      >
        <div className="h-[3px] w-full feather-accent-bar shrink-0" />

        {/* Header */}
        <div className="px-4 py-2.5 border-b border-[var(--velora-border)] bg-gradient-to-r from-[#FFF0F3]/85 via-[var(--velora-surface)] to-[#EAF9FC]/80 dark:from-[#261622] dark:via-[#191625] dark:to-[#132934] flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0 flex items-center gap-2.5 flex-wrap">
            <ErpBadge tone={mode === 'create' ? 'coral' : mode === 'edit' ? 'ocean' : 'lavender'}>
              {mode === 'create' ? 'New Entry' : mode === 'edit' ? 'Edit Record' : 'View Record'}
            </ErpBadge>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-[var(--velora-ink-strong)] truncate">
                {config.singular}
                {initialData?.document_number ? ` · ${String(initialData.document_number)}` : ''}
              </h3>
              <p className="text-[11px] text-[var(--velora-ink-muted)] truncate">
                {config.title} · Bally Jute Company Limited · {formFields.length} fields
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setIsFullscreen((v) => !v)}
              title={isFullscreen ? 'Exit Full Screen' : 'Expand Full Screen'}
              aria-label={isFullscreen ? 'Exit Full Screen' : 'Expand Full Screen'}
              className="p-1.5 rounded border border-[var(--velora-border)] bg-[var(--velora-surface)] text-[var(--velora-ink-secondary)] hover:border-[var(--velora-ocean)] hover:text-[var(--velora-ocean)] transition-colors"
            >
              {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={requestClose}
              aria-label="Close form"
              className="p-1.5 rounded border border-[var(--velora-border)] bg-[var(--velora-surface)] text-[var(--velora-ink-secondary)] hover:border-[var(--velora-coral)] hover:text-[var(--velora-coral)] transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Unsaved Change Warning Banner */}
        {confirmDiscard && (
          <div className="px-4 py-2 bg-amber-50 dark:bg-amber-950/60 border-b border-amber-200 dark:border-amber-900 flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-2 text-xs text-amber-900 dark:text-amber-200">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>You have unsaved changes. Discard them and close this form?</span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setConfirmDiscard(false)}
                className="velora-btn-outline !py-1 !px-2.5"
              >
                Keep Editing
              </button>
              <button
                type="button"
                onClick={onClose}
                className="px-2.5 py-1 rounded bg-[#B91C1C] hover:bg-[#991B1B] text-white text-xs font-semibold"
              >
                Discard
              </button>
            </div>
          </div>
        )}

        {/* Error Banner */}
        {error && (
          <div className="mx-4 mt-3 px-3 py-2 rounded-md bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 text-xs font-medium text-rose-700 dark:text-rose-300 shrink-0">
            {error}
          </div>
        )}

        {/* Section-Wise Compact ERP Form Body */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-4 feather-canvas space-y-3">
          {groupedSections.length >= 3 && (
            <ERPSectionNav
              items={groupedSections.map((s, idx) => ({
                id: s.id,
                step: idx + 1,
                label: s.title.split(',')[0],
              }))}
            />
          )}

          {groupedSections.map((sec, idx) => (
            <ERPFormSection
              key={sec.id}
              id={sec.id}
              stepNumber={idx + 1}
              title={sec.title}
              subtitle={sec.subtitle}
              tone={sec.tone}
              icon={sec.icon}
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-3 gap-y-2.5">
                {sec.fields.map((f) => (
                  <div
                    key={f.key}
                    className={
                      f.type === 'textarea' || /address|description|remarks/i.test(f.key)
                        ? 'sm:col-span-2 lg:col-span-3'
                        : ''
                    }
                  >
                    <label className="velora-label">
                      {f.label}
                      {f.required && !f.readOnly && <span className="text-[var(--velora-coral)] ml-0.5">*</span>}
                    </label>
                    {renderInput(f)}
                  </div>
                ))}
              </div>
            </ERPFormSection>
          ))}
        </div>

        {/* Footer Actions */}
        <div className="px-4 py-2.5 border-t border-[var(--velora-border)] bg-[var(--velora-surface-alt)] flex flex-wrap items-center justify-between gap-2 shrink-0">
          {mode !== 'view' ? (
            <>
              <button
                type="button"
                onClick={() => {
                  setForm(buildInitialForm());
                  setDirty(false);
                  setError(null);
                }}
                className="velora-btn-outline"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>

              <div className="flex flex-wrap items-center gap-2">
                {mode === 'create' && hasStatusField && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleAction('draft')}
                    className="velora-btn-outline"
                  >
                    Save as Draft
                  </button>
                )}
                {mode === 'create' && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleAction('save_new')}
                    className="velora-btn-outline !border-[var(--velora-ocean)]/45 !text-[var(--velora-ocean)]"
                  >
                    Save &amp; New
                  </button>
                )}
                {mode === 'create' && config.workflowStatuses && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleAction('submit')}
                    className="velora-btn-secondary"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Submit for Approval</span>
                  </button>
                )}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleAction('save')}
                  className="velora-btn-primary"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{busy ? 'Saving...' : mode === 'create' ? 'Save Record' : 'Update Record'}</span>
                </button>
              </div>
            </>
          ) : (
            <div className="w-full flex justify-end">
              <button type="button" onClick={onClose} className="velora-btn-outline">
                Close
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
