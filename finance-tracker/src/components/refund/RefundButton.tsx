import { useState } from 'react';
import { Undo2 } from 'lucide-react';
import type { MonthlyEntry } from '../../types';
import { useFinancialStore } from '../../store/financialStore';
import { canRefund } from '../../selectors/refundSelectors';
import { getTodayISO } from '../../utils/dateUtils';
import { RefundModal } from './RefundModal';
import { t } from '../../i18n';

/** "Estornar" among a row's actions. Renders nothing when there is nothing to give back. */
export function RefundButton({ entry, size = 13, className = 'p-1.5 rounded-lg' }: { entry: MonthlyEntry; size?: number; className?: string }) {
  const refundable = useFinancialStore((s) => canRefund(entry, s.entries, getTodayISO()));
  const [open, setOpen] = useState(false);
  if (!refundable) return null;
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        title={t('refund.actionTitle')}
        aria-label={t('refund.actionTitle')}
        className={`${className} text-slate-400 dark:text-slate-500 hover:text-emerald-600 hover:dark:text-emerald-400 hover:bg-emerald-50 hover:dark:bg-emerald-400/10 transition-colors`}
      >
        <Undo2 size={size} />
      </button>
      {open && <RefundModal entry={entry} onClose={() => setOpen(false)} />}
    </>
  );
}
