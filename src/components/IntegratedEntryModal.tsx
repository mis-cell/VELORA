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
        className={`w-full bg-white dark:bg-[#1A1824] flex flex-col overflow-hidden ${
          isFullScreen
            ? 'h-full w-full rounded-none border-0 shadow-none'
            : `${maxWidthClass} my-auto rounded-2xl shadow-2xl border border-[#EBDCE2] dark:border-[#2D293E] max-h-[94vh]`
        }`}
      >
        {/* Header */}
        <div className="px-4 sm:px-6 py-2.5 border-b border-[#EBDCE2] dark:border-[#2D293E] flex items-center justify-between shrink-0 bg-[#FAF0F3]/60 dark:bg-[#171520]/80">
          <div>
            <div className="flex items-center gap-2">
              <span
                className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${
                  mode === 'create'
                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                    : mode === 'edit'
                    ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                    : 'bg-stone-100 text-stone-800 dark:bg-stone-800 dark:text-stone-300'
                }`}
              >
                {mode === 'create' ? 'New Entry' : mode === 'edit' ? 'Edit Record' : 'Read-Only View'}
              </span>
              <h2 className="text-base font-bold text-[#1F1926] dark:text-white">{title}</h2>
            </div>
            {subtitle && (
              <p className="text-xs text-[#6E5F73] dark:text-[#A99BB0] mt-0.5">{subtitle}</p>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setIsFullScreen((prev) => !prev)}
              className="p-1.5 rounded-lg text-[#8E7E94] hover:text-[#1F1926] dark:hover:text-white hover:bg-white dark:hover:bg-[#252134] transition-colors cursor-pointer"
              title={isFullScreen ? 'Exit full screen' : 'Expand to full screen'}
              aria-label={isFullScreen ? 'Exit full screen' : 'Expand to full screen'}
            >
              {isFullScreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={handleRequestClose}
              className="p-1.5 rounded-lg text-[#8E7E94] hover:text-[#1F1926] dark:hover:text-white hover:bg-white dark:hover:bg-[#252134] transition-colors cursor-pointer"
              title="Close form and return to dashboard"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Unsaved Changes Confirmation Banner */}
        {showDiscardAlert && (
          <div className="px-5 sm:px-7 py-3 bg-amber-50 dark:bg-amber-950/50 border-b border-amber-200 dark:border-amber-900 flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-2 text-xs font-semibold text-amber-900 dark:text-amber-200">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>You have unsaved changes. Discard them and return to dashboard?</span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setShowDiscardAlert(false)}
                className="px-2.5 py-1 rounded-md border border-amber-300 dark:border-amber-800 text-xs font-medium text-amber-900 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-900/40"
              >
                Keep Editing
              </button>
              <button
                type="button"
                onClick={onClose}
                className="px-2.5 py-1 rounded-md bg-[#B91C1C] hover:bg-red-800 text-white text-xs font-semibold"
              >
                Discard &amp; Close
              </button>
            </div>
          </div>
        )}

        {/* Form Body */}
        <div className="flex-1 overflow-y-auto p-3 sm:px-5 sm:py-3.5 space-y-3">{children}</div>

        {/* Footer Actions */}
        <div className="px-4 sm:px-6 py-2.5 border-t border-[#EBDCE2] dark:border-[#2D293E] bg-[#FDF8F9] dark:bg-[#161420] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2">
            {mode !== 'view' && onReset && (
              <button
                type="button"
                disabled={busy}
                onClick={onReset}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#DFCED6] dark:border-[#352F47] text-xs font-medium text-[#6E5F73] dark:text-[#A99BB0] hover:bg-white dark:hover:bg-[#252134] disabled:opacity-50"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleRequestClose}
              className="px-3.5 py-1.5 rounded-lg border border-[#DFCED6] dark:border-[#352F47] text-xs font-medium text-[#3B3042] dark:text-[#E7D7DF] hover:bg-white dark:hover:bg-[#252134]"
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
                  className="px-3 py-1.5 rounded-lg border border-[#DFCED6] dark:border-[#352F47] text-xs font-medium text-[#3B3042] dark:text-[#E7D7DF] hover:bg-white dark:hover:bg-[#252134] disabled:opacity-50"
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
                  className="px-3 py-1.5 rounded-lg border border-[#189AB4] text-[#189AB4] hover:bg-[#189AB4]/10 text-xs font-semibold disabled:opacity-50"
                >
                  Save &amp; New
                </button>
              )}

              {onSave && (
                <button
                  type="button"
                  disabled={busy || disabled}
                  onClick={() => void (onSave as (m: string) => void)('save')}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-[#E6324B] hover:bg-[#C81E45] text-white text-xs font-semibold shadow-xs disabled:opacity-50 cursor-pointer"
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
              className="px-4 py-1.5 rounded-lg bg-[#189AB4] hover:bg-[#0E7490] text-white text-xs font-semibold"
            >
              Close
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
