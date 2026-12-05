import { useEffect } from 'react';

type NavigableControl = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

function isElementVisible(el: HTMLElement): boolean {
  if (el.offsetParent === null && getComputedStyle(el).position !== 'fixed') {
    return false;
  }
  const style = getComputedStyle(el);
  if (style.display === 'none' || style.visibility === 'hidden') return false;
  return el.getClientRects().length > 0;
}

function getTopmostDialog(): HTMLElement | null {
  const dialogs = Array.from(document.querySelectorAll<HTMLElement>('[role="dialog"]')).filter(isElementVisible);
  if (dialogs.length === 0) return null;

  let top = dialogs[dialogs.length - 1];
  let topZ = -1;
  for (const dlg of dialogs) {
    const z = Number.parseInt(getComputedStyle(dlg).zIndex || '0', 10);
    const score = Number.isFinite(z) ? z : 0;
    if (score >= topZ) {
      topZ = score;
      top = dlg;
    }
  }
  return top;
}

function getNavigationRoot(target: HTMLElement): HTMLElement {
  const activeDialog = getTopmostDialog();
  if (activeDialog && activeDialog.contains(target)) {
    return activeDialog;
  }
  const form = target.closest('form');
  if (form && isElementVisible(form)) {
    return form;
  }
  const main = target.closest('main');
  if (main && isElementVisible(main)) {
    return main;
  }
  return document.body;
}

function getNavigableControls(root: HTMLElement): NavigableControl[] {
  const candidates = Array.from(root.querySelectorAll<NavigableControl>('input, select, textarea'));
  return candidates.filter((el) => {
    if (el.disabled) return false;
    if (el.closest('fieldset:disabled')) return false;
    if (el.closest('[aria-hidden="true"], .no-enter-nav')) return false;
    if (el.tabIndex < 0 || el.getAttribute('tabindex') === '-1') return false;

    if (el instanceof HTMLInputElement) {
      const type = (el.type || 'text').toLowerCase();
      if (['hidden', 'submit', 'button', 'reset', 'image', 'file'].includes(type)) {
        return false;
      }
      if (el.readOnly) return false;
    } else if (el instanceof HTMLTextAreaElement) {
      if (el.readOnly) return false;
    }

    return isElementVisible(el);
  });
}

/**
 * Centralized VELORA keyboard & mouse-wheel safety hook:
 * - Prevents mouse-wheel scrolling from mutating focused <input type="number"> values without blocking page scroll.
 * - Enter moves to next editable field; Shift+Enter moves to previous editable field.
 * - Prevents accidental form submissions on Enter in transaction/master inputs.
 * - Scopes Enter navigation strictly inside the topmost active modal when a dialog is open.
 */
export function useGlobalFormNavigation(): void {
  useEffect(() => {
    const handleWheel = (e: WheelEvent) => {
      const active = document.activeElement;
      if (active instanceof HTMLInputElement && active.type === 'number') {
        const target = e.target as HTMLElement | null;
        if (target === active || active.contains(target)) {
          active.blur();
        }
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      if (e.key !== 'Enter') return;
      if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;

      const target = e.target as HTMLElement | null;
      if (!target) return;

      // Preserve button/link click activation & multiline newlines in <textarea>
      if (
        target instanceof HTMLButtonElement ||
        target instanceof HTMLAnchorElement ||
        target instanceof HTMLTextAreaElement ||
        target.isContentEditable
      ) {
        return;
      }

      if (!(target instanceof HTMLInputElement || target instanceof HTMLSelectElement)) {
        return;
      }

      const inputType = target instanceof HTMLInputElement ? (target.type || 'text').toLowerCase() : 'select';
      if (['submit', 'button', 'reset', 'checkbox', 'radio'].includes(inputType)) {
        if (inputType === 'checkbox' || inputType === 'radio') {
          // Allow Enter on checkbox/radio to move to next field smoothly instead of submitting a form
        } else {
          return;
        }
      }

      // Allow explicitly marked search bars / auth submit inputs to retain native Enter behavior
      if (target.closest('[data-enter-custom="true"], [data-enter-submit-allowed="true"]')) {
        return;
      }

      e.preventDefault();

      const root = getNavigationRoot(target);
      const controls = getNavigableControls(root);
      const currentIdx = controls.indexOf(target);

      if (currentIdx === -1) {
        if (controls.length > 0) {
          const fallback = e.shiftKey ? controls[controls.length - 1] : controls[0];
          fallback.focus({ preventScroll: true });
          fallback.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
        }
        return;
      }

      const nextIdx = e.shiftKey
        ? currentIdx > 0
          ? currentIdx - 1
          : 0
        : currentIdx < controls.length - 1
        ? currentIdx + 1
        : currentIdx;

      if (nextIdx === currentIdx) {
        // On last (or first on Shift+Enter) editable field: stay in field, do not submit Save/Update
        return;
      }

      const nextControl = controls[nextIdx];
      nextControl.focus({ preventScroll: true });
      nextControl.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });

      if (nextControl instanceof HTMLInputElement && nextControl.type === 'number') {
        try {
          nextControl.select();
        } catch {
          // ignore select errors on unsupported input types
        }
      }
    };

    document.addEventListener('wheel', handleWheel, { capture: true, passive: true });
    document.addEventListener('keydown', handleKeyDown, { capture: false });

    return () => {
      document.removeEventListener('wheel', handleWheel, { capture: true });
      document.removeEventListener('keydown', handleKeyDown, { capture: false });
    };
  }, []);
}
