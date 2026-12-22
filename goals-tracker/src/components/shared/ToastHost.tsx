import { createPortal } from 'react-dom';
import { Check, X } from 'lucide-react';
import { useToastStore } from '../../store/toastStore';
import { t as tr } from '../../i18n';

/** Transient messages, top-centre: the bottom belongs to the roadmap panel and the phone tab bar. Undo lives here. */
export function ToastHost() {
  const toasts = useToastStore((s) => s.toasts);
  const dismiss = useToastStore((s) => s.dismiss);

  return createPortal(
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-x-0 top-16 md:top-4 z-[60] flex flex-col items-center gap-2 px-4 pointer-events-none"
    >
      {toasts.map((t) => (
        <div
          key={t.id}
          className="pointer-events-auto flex items-center gap-3 max-w-md w-full sm:w-auto pl-4 pr-2 py-2.5 rounded-xl bg-slate-900 dark:bg-slate-100 text-slate-100 dark:text-slate-900 text-sm border border-slate-700 dark:border-slate-300 animate-toast-in"
        >
          {t.tone === 'success' && <Check size={15} className="text-green-400 dark:text-green-600 flex-shrink-0" />}
          <span className="flex-1 min-w-0">{t.message}</span>
          {t.action && (
            <button
              onClick={() => {
                t.action!.onClick();
                dismiss(t.id);
              }}
              className="px-2.5 py-1 rounded-lg font-semibold text-violet-300 dark:text-violet-600 hover:bg-white/10 dark:hover:bg-black/10 transition-colors"
            >
              {t.action.label}
            </button>
          )}
          <button onClick={() => dismiss(t.id)} aria-label={tr('shared.dismiss')} className="p-1.5 rounded-lg text-slate-400 dark:text-slate-500 hover:bg-white/10 dark:hover:bg-black/10 transition-colors">
            <X size={14} />
          </button>
        </div>
      ))}
    </div>,
    document.body
  );
}
