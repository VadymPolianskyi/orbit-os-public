import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle } from 'lucide-react';

interface Props {
  title: string;
  /** What will be lost — shown as the dialog body. */
  message: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
  /** A gentler alternative shown next to the destructive button (e.g. "only unlink"). */
  secondaryLabel?: string;
  onSecondary?: () => void;
  /** No destructive button: the action is not allowed, only the alternative (if any). */
  hideConfirm?: boolean;
}

/**
 * Confirmation step for destructive actions. Render it conditionally (e.g. while a
 * `pendingDelete` state is set); `onConfirm` should do the delete and clear that state.
 *
 * Portaled to <body> and stacked above `Modal` (z-[60] vs z-50) so it can be opened
 * from inside one (or from a table row) without inheriting its layout. Escape is
 * handled in the document's capture phase and stopped there, so it only cancels this
 * dialog and never also reaches the parent `Modal`'s window-level Escape handler.
 */
export function ConfirmDialog({
  title,
  message,
  confirmLabel = 'Excluir',
  cancelLabel = 'Cancelar',
  onConfirm,
  onCancel,
  secondaryLabel,
  onSecondary,
  hideConfirm,
}: Props) {
  const titleId = useId();
  const messageId = useId();
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      onCancel();
    }
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [onCancel]);

  // Focus the safe choice, so a stray Enter doesn't delete anything.
  useEffect(() => {
    cancelRef.current?.focus();
  }, []);

  return createPortal(
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm"
      // A portal still bubbles React events up the component tree — stop clicks here
      // so they never reach a clickable ancestor (e.g. a row) of whoever rendered us.
      onClick={(e) => {
        e.stopPropagation();
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={messageId}
        className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl w-full max-w-sm"
      >
        <div className="flex items-start gap-3 px-6 pt-5">
          <div className="flex-shrink-0 w-9 h-9 rounded-full bg-red-50 dark:bg-red-400/10 flex items-center justify-center">
            <AlertTriangle size={18} className="text-red-600 dark:text-red-400" />
          </div>
          <div className="min-w-0">
            <h2 id={titleId} className="text-base font-semibold text-slate-800 dark:text-slate-100">{title}</h2>
            <div id={messageId} className="mt-1 text-sm text-slate-600 dark:text-slate-300">{message}</div>
          </div>
        </div>
        <div className="flex flex-wrap justify-end gap-2 px-6 py-4">
          <button
            ref={cancelRef}
            onClick={onCancel}
            className="px-4 py-2 rounded-xl text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 hover:dark:bg-slate-800 transition-colors"
          >
            {cancelLabel}
          </button>
          {secondaryLabel && onSecondary && (
            <button
              onClick={onSecondary}
              className="px-4 py-2 rounded-xl text-sm font-medium bg-sky-600 text-white hover:bg-sky-700 transition-colors"
            >
              {secondaryLabel}
            </button>
          )}
          {!hideConfirm && (
            <button
              onClick={onConfirm}
              className="px-4 py-2 rounded-xl text-sm font-medium bg-red-600 text-white hover:bg-red-700 transition-colors"
            >
              {confirmLabel}
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
