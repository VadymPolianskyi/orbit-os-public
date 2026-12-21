import { useId } from 'react';
import { createPortal } from 'react-dom';
import { useDialog } from './useDialog';
import { t } from '../../i18n';

interface Props {
  message: React.ReactNode;
  confirmLabel?: string;
  onCancel: () => void;
  onConfirm: () => void;
}

export function ConfirmDialog({ message, confirmLabel = t('common.delete'), onCancel, onConfirm }: Props) {
  const panelRef = useDialog(onCancel);
  const messageId = useId();

  // Portalled to <body> — see Modal.
  return createPortal(
    <div
      className="fixed inset-0 z-[55] flex items-end sm:items-center justify-center sm:p-4 bg-black/45 backdrop-blur-sm animate-fade-in"
      onMouseDown={(e) => e.target === e.currentTarget && onCancel()}
    >
      <div
        ref={panelRef}
        role="alertdialog"
        aria-modal="true"
        aria-describedby={messageId}
        tabIndex={-1}
        className="bg-white dark:bg-slate-900 rounded-t-2xl sm:rounded-2xl shadow-2xl w-full sm:max-w-sm p-6 pb-safe space-y-4 outline-none animate-sheet-in sm:animate-dialog-in"
      >
        <p id={messageId} className="text-sm text-slate-700 dark:text-slate-200">
          {message}
        </p>
        <div className="flex gap-2">
          {/* Cancel takes the initial focus: a stray Enter must never delete something. */}
          <button
            autoFocus
            onClick={onCancel}
            className="flex-1 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-xl py-2.5 text-sm font-medium hover:bg-slate-50 hover:dark:bg-slate-800/50 transition-colors"
          >
            {t('common.cancel')}
          </button>
          <button onClick={onConfirm} className="flex-1 bg-rose-500 hover:bg-rose-600 text-white rounded-xl py-2.5 text-sm font-medium transition-colors">
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
