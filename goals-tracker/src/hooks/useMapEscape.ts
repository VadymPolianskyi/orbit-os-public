import { useEffect, useRef } from 'react';

const BUSY = '[role="dialog"], [role="alertdialog"], [role="menu"]';

/** Esc steps back on the map — unless something else owns the key: a dialog, a menu, a text field. */
export function useMapEscape(onEscape: () => void) {
  const latest = useRef(onEscape);
  useEffect(() => {
    latest.current = onEscape;
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || document.querySelector(BUSY)) return;
      if ((e.target as HTMLElement | null)?.closest?.('input, textarea, select')) return;
      latest.current();
    };
    // Capturing, so an open dialog is still there to be seen: it closes itself on the way back up.
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, []);
}
