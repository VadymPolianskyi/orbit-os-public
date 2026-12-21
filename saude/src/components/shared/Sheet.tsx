import { useEffect, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { btnDanger, btnPrimary, btnSecondary } from './styles';
import { t as tr } from '../../i18n';

/** Modal: a bottom sheet on phones, a centered dialog from 640px. Esc / backdrop closes. */
export function Sheet({ open, onClose, title, children, wide = false }: { open: boolean; onClose: () => void; title?: ReactNode; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    ref.current?.focus();
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center">
      <div className="absolute inset-0 bg-slate-900/40 dark:bg-black/60 backdrop-blur-[2px] animate-fade-in" onClick={onClose} />
      <div
        ref={ref}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        className={`relative w-full ${wide ? 'sm:max-w-2xl' : 'sm:max-w-md'} max-h-[90vh] overflow-y-auto scrollbar-thin rounded-t-3xl sm:rounded-3xl bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 shadow-2xl p-5 sm:p-6 animate-sheet-in sm:animate-dialog-in outline-none`}
      >
        <div className="flex items-start gap-3 mb-4">
          <div className="flex-1 text-lg font-semibold text-slate-800 dark:text-slate-100">{title}</div>
          <button onClick={onClose} aria-label={tr('common.close')} className="p-1.5 -m-1 rounded-lg text-slate-400 hover:text-slate-700 hover:dark:text-slate-200 hover:bg-slate-100 hover:dark:bg-slate-800">
            <X size={18} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Confirm({ open, onClose, onConfirm, title, body, confirmLabel, cancelLabel, danger = false }: { open: boolean; onClose: () => void; onConfirm: () => void; title: ReactNode; body?: ReactNode; confirmLabel: string; cancelLabel: string; danger?: boolean }) {
  return (
    <Sheet open={open} onClose={onClose} title={title}>
      {body && <div className="text-sm text-slate-600 dark:text-slate-300 space-y-2 mb-5">{body}</div>}
      <div className="flex gap-2 justify-end">
        <button onClick={onClose} className={btnSecondary}>
          {cancelLabel}
        </button>
        <button
          onClick={() => {
            onConfirm();
            onClose();
          }}
          className={danger ? btnDanger : btnPrimary}
        >
          {confirmLabel}
        </button>
      </div>
    </Sheet>
  );
}
