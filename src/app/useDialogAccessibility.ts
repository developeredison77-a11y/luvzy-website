import { useEffect, useRef } from 'react';

/** Focuses the open modal, keeps Tab inside it, closes on Escape and gives focus back when it closes. */
export function useDialogAccessibility(open: boolean, onClose: () => void) {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (!open) return;
    // The newest dialog is last in the document (portals append to the body), so a dialog opened over another one wins.
    const dialog = Array.from(document.querySelectorAll<HTMLElement>('[role="dialog"][aria-modal="true"]')).pop() ?? null;
    const active = document.activeElement;
    // A dialog that already placed focus inside itself (the call screens) keeps it, and restores focus itself.
    const focusedInside = active instanceof HTMLElement && dialog?.contains(active) === true;
    const previous = active instanceof HTMLElement && !focusedInside ? active : null;
    const focusable = () => dialog?.querySelectorAll<HTMLElement>('button:not([disabled]),a[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])');
    if (!focusedInside) (focusable()?.[0] ?? dialog)?.focus();
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { closeRef.current(); return; }
      if (event.key !== 'Tab') return;
      const items = focusable();
      if (!items?.length) { event.preventDefault(); dialog?.focus(); return; }
      const first = items[0], last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', handleKey);
    return () => { document.removeEventListener('keydown', handleKey); previous?.focus(); };
  }, [open]);
}
