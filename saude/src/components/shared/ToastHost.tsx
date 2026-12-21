import { CheckCircle2, AlertCircle, X } from 'lucide-react';
import { useToasts } from '../../store/toastStore';
import { t as tr } from '../../i18n';

export function ToastHost() {
  const toasts = useToasts((s) => s.toasts);
  const dismiss = useToasts((s) => s.dismiss);
  return (
    <div className="fixed bottom-24 md:bottom-6 left-1/2 -translate-x-1/2 z-[80] flex flex-col gap-2 w-[min(92vw,420px)]" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className="animate-toast-in flex items-center gap-3 rounded-2xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 px-4 py-3 shadow-xl text-sm">
          {t.tone === 'error' ? <AlertCircle size={17} className="text-red-400 dark:text-red-600 flex-shrink-0" /> : <CheckCircle2 size={17} className="text-teal-400 dark:text-teal-600 flex-shrink-0" />}
          <span className="flex-1">{t.text}</span>
          {t.action && (
            <button
              onClick={() => {
                t.action!.run();
                dismiss(t.id);
              }}
              className="font-semibold text-teal-300 dark:text-teal-700 hover:underline"
            >
              {t.action.label}
            </button>
          )}
          <button onClick={() => dismiss(t.id)} aria-label={tr('common.close')} className="opacity-60 hover:opacity-100">
            <X size={15} />
          </button>
        </div>
      ))}
    </div>
  );
}
