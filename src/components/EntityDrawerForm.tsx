import React, { useEffect, useState } from 'react';
import { AlertTriangle, RotateCcw, Save, Send, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import type { EntityConfig, EntityFieldDef } from '../shared/entities';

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

export function EntityDrawerForm({ config, mode, initialData, onClose, onSubmit }: EntityDrawerFormProps) {
  const { lookups } = useAuth();
  const [form, setForm] = useState<Record<string, unknown>>({});
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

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
        next[f.key] = f.defaultValue;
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
  const formFields = config.fields.filter(
    (f) => !f.hideInForm && f.key !== 'company_id' && f.key !== 'mill_id'
  );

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
        <label className="inline-flex items-center gap-2 text-xs text-[#3B3042] dark:text-[#E7D7DF] mt-1 cursor-pointer">
          <input
            type="checkbox"
            disabled={disabled}
            checked={Boolean(val)}
            onChange={(e) => setField(f.key, e.target.checked)}
            className="rounded border-[#E5D5DC] accent-[#E6324B]"
          />
          <span>Enabled</span>
        </label>
      );
    }

    if (f.type === 'select') {
      return (
        <select
          disabled={disabled}
          value={String(val ?? '')}
          onChange={(e) => setField(f.key, e.target.value)}
          className="w-full px-3 py-2 rounded-lg border border-[#E5D5DC] dark:border-stone-700 bg-white dark:bg-[#13111B] text-xs text-[#1F1926] dark:text-white disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-[#C81E45]"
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
          className="w-full px-3 py-2 rounded-lg border border-[#E5D5DC] dark:border-stone-700 bg-white dark:bg-[#13111B] text-xs text-[#1F1926] dark:text-white disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-[#C81E45]"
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
          rows={3}
          disabled={disabled}
          placeholder={f.placeholder || ''}
          value={String(val ?? '')}
          onChange={(e) => setField(f.key, e.target.value)}
          className="w-full px-3 py-2 rounded-lg border border-[#E5D5DC] dark:border-stone-700 bg-white dark:bg-[#13111B] text-xs text-[#1F1926] dark:text-white disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-[#C81E45]"
        />
      );
    }

    return (
      <input
        type={f.type === 'number' || f.type === 'currency' ? 'number' : f.type === 'date' ? 'date' : 'text'}
        step={f.type === 'number' || f.type === 'currency' ? 'any' : undefined}
        disabled={disabled}
        placeholder={f.readOnly && mode === 'create' ? 'Auto-generated on save' : f.placeholder || ''}
        value={String(val ?? '')}
        onChange={(e) => setField(f.key, e.target.value)}
        className={`w-full px-3 py-2 rounded-lg border border-[#E5D5DC] dark:border-stone-700 bg-white dark:bg-[#13111B] text-xs text-[#1F1926] dark:text-white disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-[#C81E45] ${
          f.type === 'number' || f.type === 'currency' ? 'font-mono tabular-nums' : ''
        }`}
      />
    );
  };

  const hasStatusField = config.fields.some((f) => f.key === 'status');

  return (
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex justify-end bg-black/60 no-print">
      <div className="w-full max-w-2xl bg-white dark:bg-[#1A1824] h-full shadow-2xl border-l border-[#EBDCE2] dark:border-[#2D293E] flex flex-col">
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#EBDCE2] dark:border-[#2D293E] flex items-center justify-between shrink-0">
          <div>
            <h3 className="text-base font-bold text-[#1F1926] dark:text-white">
              {mode === 'create' ? `New ${config.singular}` : mode === 'edit' ? `Edit ${config.singular}` : `${config.singular} Details`}
            </h3>
            <p className="text-xs text-[#6E5F73] dark:text-[#8E7E94]">
              {config.title} · Bally Jute Company Limited
              {initialData?.document_number ? ` · ${String(initialData.document_number)}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={requestClose}
            className="p-1.5 rounded-lg text-[#8E7E94] hover:text-[#5A4C60] dark:hover:text-stone-200"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Unsaved Change Warning Banner */}
        {confirmDiscard && (
          <div className="px-6 py-3 bg-amber-50 dark:bg-amber-950/50 border-b border-amber-200 dark:border-amber-900 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs text-amber-900 dark:text-amber-200">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>You have unsaved changes. Discard them and close this form?</span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setConfirmDiscard(false)}
                className="px-2.5 py-1 rounded border border-amber-300 dark:border-amber-800 text-xs font-medium"
              >
                Keep Editing
              </button>
              <button
                type="button"
                onClick={onClose}
                className="px-2.5 py-1 rounded bg-[#B91C1C] text-white text-xs font-semibold"
              >
                Discard
              </button>
            </div>
          </div>
        )}

        {/* Error Banner */}
        {error && (
          <div className="mx-6 mt-4 p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        {/* Form Body */}
        <div className="flex-1 overflow-y-auto p-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {formFields.map((f) => (
              <div key={f.key} className={f.type === 'textarea' ? 'sm:col-span-2' : ''}>
                <label className="block text-xs font-semibold text-[#3B3042] dark:text-[#E7D7DF] mb-1">
                  {f.label}
                  {f.required && !f.readOnly && <span className="text-red-600 ml-0.5">*</span>}
                </label>
                {renderInput(f)}
              </div>
            ))}
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-6 py-3.5 border-t border-[#EBDCE2] dark:border-[#2D293E] bg-[#FDF6F7] dark:bg-[#131715] flex flex-wrap items-center justify-between gap-2 shrink-0">
          {mode !== 'view' ? (
            <>
              <button
                type="button"
                onClick={() => {
                  setForm(buildInitialForm());
                  setDirty(false);
                  setError(null);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E5D5DC] dark:border-stone-700 text-xs font-medium text-[#3B3042] dark:text-[#C5B9CE] hover:bg-white dark:hover:bg-[#252134] whitespace-nowrap"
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
                    className="px-3 py-1.5 rounded-lg border border-[#E5D5DC] dark:border-stone-700 text-xs font-medium text-[#3B3042] dark:text-[#E7D7DF] hover:bg-white dark:hover:bg-[#252134] disabled:opacity-50 whitespace-nowrap"
                  >
                    Save as Draft
                  </button>
                )}
                {mode === 'create' && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleAction('save_new')}
                    className="px-3 py-1.5 rounded-lg border border-emerald-300 dark:border-emerald-800 text-xs font-semibold text-[#E6324B] dark:text-[#38BDF8] hover:bg-emerald-50 dark:hover:bg-emerald-950/30 disabled:opacity-50 whitespace-nowrap"
                  >
                    Save &amp; New
                  </button>
                )}
                {mode === 'create' && config.workflowStatuses && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleAction('submit')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#189AB4] hover:bg-[#92400E] text-white text-xs font-semibold disabled:opacity-50 whitespace-nowrap"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Submit for Approval</span>
                  </button>
                )}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleAction('save')}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-[#E6324B] hover:bg-[#C81E45] text-white text-xs font-semibold disabled:opacity-50 whitespace-nowrap"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{busy ? 'Saving...' : mode === 'create' ? 'Save Record' : 'Update Record'}</span>
                </button>
              </div>
            </>
          ) : (
            <div className="w-full flex justify-end">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-1.5 rounded-lg border border-[#E5D5DC] dark:border-stone-700 text-xs font-medium"
              >
                Close
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
