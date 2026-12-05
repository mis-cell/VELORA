import React, { useState } from 'react';
import { AlertTriangle, Maximize2, Minimize2, RotateCcw, Save, X } from 'lucide-react';

export interface IntegratedEntryModalProps {
  open?: boolean;
  isOpen?: boolean;
  title: string;
  subtitle?: string;
  mode: 'create' | 'edit' | 'view';
  isDirty?: boolean;
  busy?: boolean;
  disabled?: boolean;
  onClose: () => void;
  onReset?: () => void;
  onSave?: ((mode: 'save' | 'save_new' | 'save_close' | 'draft') => void | Promise<void>) | (() => void | Promise<void>);
  onSaveAndNew?: () => void | Promise<void>;
  saveLabel?: string;
  allowSaveNew?: boolean;
  allowDraft?: boolean;
  maxWidthClass?: string;
  defaultFullScreen?: boolean;
  children: React.ReactNode;
}

export function IntegratedEntryModal({
  open,
  isOpen,
  title,
  subtitle,
  mode,
  isDirty = false,
  busy = false,
  disabled = false,
  onClose,
  onReset,
  onSave,
  onSaveAndNew,
  saveLabel,
  allowSaveNew = true,
  allowDraft = false,
  maxWidthClass = 'max-w-7xl',
  defaultFullScreen = true,
  children,
}: IntegratedEntryModalProps) {
  const [showDiscardAlert, setShowDiscardAlert] = useState(false);
  const [isFullScreen, setIsFullScreen] = useState(defaultFullScreen);

  const shouldRender = open !== undefined ? open : isOpen !== undefined ? isOpen : true;
  if (!shouldRender) return null;

  const handleRequestClose = () => {
    if (isDirty && mode !== 'view') {
      setShowDiscardAlert(true);
    } else {
      onClose();
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className={`fixed inset-0 z-50 bg-black/60 no-print backdrop-blur-xs animate-in fade-in duration-150 ${
        isFullScreen ? 'flex flex-col p-0' : 'overflow-y-auto flex items-start justify-center p-2 sm:p-4 md:p-6'
      }`}
    >
      <div
        className={`w-full bg-[var(--velora-canvas-bg)] text-[var(--velora-ink)] flex flex-col overflow-hidden ${
          isFullScreen
            ? 'h-full w-full rounded-none border-0 shadow-none'
            : `${maxWidthClass} my-auto rounded-xl shadow-2xl border border-[var(--velora-border)] max-h-[94vh]`
        }`}
      >
        <div className="h-[3px] w-full feather-accent-bar shrink-0" />

        {/* Header */}
        <div className="px-4 sm:px-5 py-2 border-b border-[var(--velora-border)] flex items-center justify-between shrink-0 bg-gradient-to-r from-[var(--velora-rose-tint)] via-[var(--velora-surface)] to-[var(--velora-cyan-tint)]">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span
                className={`px-2 py-0.5 rounded-[4px] border text-[10px] font-bold uppercase tracking-wider ${
                  mode === 'create'
                    ? 'bg-[var(--velora-rose-tint)] text-[var(--velora-coral)] border-[#E6324B]/30'
                    : mode === 'edit'
                    ? 'bg-[var(--velora-cyan-tint)] text-[var(--velora-ocean)] border-[#167FA8]/30'
                    : 'bg-[var(--velora-lavender-tint)] text-[var(--velora-ink-secondary)] border-[var(--velora-border)]'
                }`}
              >
                {mode === 'create' ? 'New Entry' : mode === 'edit' ? 'Edit Record' : 'Read-Only View'}
              </span>
              <h2 className="text-[15px] font-bold text-[var(--velora-ink-strong)] truncate">{title}</h2>
            </div>
            {subtitle && (
              <p className="text-[11px] text-[var(--velora-ink-muted)] mt-0.5 truncate">{subtitle}</p>
            )}
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setIsFullScreen((prev) => !prev)}
              className="p-1.5 rounded-md text-[var(--velora-ink-muted)] hover:text-[var(--velora-ink-strong)] hover:bg-[var(--velora-surface)] transition-colors cursor-pointer"
              title={isFullScreen ? 'Exit full screen' : 'Expand to full screen'}
              aria-label={isFullScreen ? 'Exit full screen' : 'Expand to full screen'}
            >
              {isFullScreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={handleRequestClose}
              className="p-1.5 rounded-md text-[var(--velora-ink-muted)] hover:text-[var(--velora-coral)] hover:bg-[var(--velora-surface)] transition-colors cursor-pointer"
              title="Close form and return to dashboard"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Unsaved Changes Confirmation Banner */}
        {showDiscardAlert && (
          <div className="px-4 sm:px-5 py-2.5 bg-amber-50 dark:bg-amber-950/50 border-b border-amber-200 dark:border-amber-900 flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-2 text-xs font-semibold text-amber-900 dark:text-amber-200">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>You have unsaved changes. Discard them and return to dashboard?</span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setShowDiscardAlert(false)}
                className="px-2.5 py-1 rounded border border-amber-300 dark:border-amber-800 text-xs font-medium text-amber-900 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-900/40"
              >
                Keep Editing
              </button>
              <button
                type="button"
                onClick={onClose}
                className="px-2.5 py-1 rounded bg-[#B91C1C] hover:bg-red-800 text-white text-xs font-semibold"
              >
                Discard &amp; Close
              </button>
            </div>
          </div>
        )}

        {/* Form Body */}
        <div className="flex-1 overflow-y-auto p-3 sm:px-5 sm:py-3.5 space-y-2.5 feather-canvas">
          {children}
        </div>

        {/* Footer Actions */}
        <div className="px-4 sm:px-5 py-2 border-t border-[var(--velora-border)] bg-[var(--velora-surface)] flex flex-wrap items-center justify-between gap-2.5 shrink-0">
          <div className="flex items-center gap-2">
            {mode !== 'view' && onReset && (
              <button
                type="button"
                disabled={busy}
                onClick={onReset}
                className="velora-btn-outline disabled:opacity-50"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleRequestClose}
              className="velora-btn-outline"
            >
              Cancel
            </button>
          </div>

          {mode !== 'view' ? (
            <div className="flex flex-wrap items-center gap-2">
              {allowDraft && onSave && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onSave('draft')}
                  className="velora-btn-outline disabled:opacity-50"
                >
                  Save as Draft
                </button>
              )}

              {allowSaveNew && mode === 'create' && (onSaveAndNew || onSave) && (
                <button
                  type="button"
                  disabled={busy || disabled}
                  onClick={() => {
                    if (onSaveAndNew) void onSaveAndNew();
                    else if (onSave) void (onSave as (m: string) => void)('save_new');
                  }}
                  className="velora-btn-secondary cursor-pointer"
                >
                  Save &amp; New
                </button>
              )}

              {onSave && (
                <button
                  type="button"
                  disabled={busy || disabled}
                  onClick={() => void (onSave as (m: string) => void)('save')}
                  className="velora-btn-primary cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>
                    {busy
                      ? 'Saving...'
                      : saveLabel || (mode === 'create' ? 'Save Record' : 'Update Record')}
                  </span>
                </button>
              )}
            </div>
          ) : (
            <button
              type="button"
              onClick={onClose}
              className="velora-btn-secondary"
            >
              Close
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
