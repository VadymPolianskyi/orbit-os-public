import { useId } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { useDialog } from './useDialog';
import { t } from '../../i18n';

interface Props {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  size?: 'sm' | 'md' | 'lg';
  footer?: React.ReactNode; // pinned below the scrolling body — keeps the action buttons in reach of a long form
}

const WIDTHS = { sm: 'sm:max-w-sm', md: 'sm:max-w-lg', lg: 'sm:max-w-2xl' };

/**
 * A dialog: centred on desktop, a bottom sheet on phones. Portalled to <body> so one opened from
 * inside a sticky/positioned panel isn't trapped in that panel's stacking context.
 */
export function Modal({ title, onClose, children, size = 'md', footer }: Props) {
  const panelRef = useDialog(onClose);
  const titleId = useId();

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-black/45 backdrop-blur-sm animate-fade-in"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={`bg-white dark:bg-slate-900 w-full ${WIDTHS[size]} max-h-[92dvh] sm:max-h-[90vh] flex flex-col rounded-t-2xl sm:rounded-2xl shadow-2xl outline-none animate-sheet-in sm:animate-dialog-in`}
      >
        <div className="flex items-center justify-between px-5 sm:px-6 py-4 border-b border-slate-100 dark:border-slate-800">
          <h2 id={titleId} className="text-base font-semibold text-slate-800 dark:text-slate-100">
            {title}
          </h2>
          <button
            onClick={onClose}
            aria-label={t('common.close')}
            className="text-slate-500 dark:text-slate-450 hover:text-slate-700 hover:dark:text-slate-200 p-1.5 -mr-1.5 rounded-lg hover:bg-slate-100 hover:dark:bg-slate-800 transition-colors"
          >
            <X size={18} />
          </button>
        </div>
        <div className="overflow-y-auto p-5 sm:p-6">{children}</div>
        {footer && <div className="border-t border-slate-100 dark:border-slate-800 px-5 sm:px-6 pt-3 pb-safe"><div className="pb-3">{footer}</div></div>}
      </div>
    </div>,
    document.body
  );
}
