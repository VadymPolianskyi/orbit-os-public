import type { MonthlyEntry } from '../../types';
import { useFinancialStore } from '../../store/financialStore';
import { refundedAmount } from '../../selectors/refundSelectors';
import { formatBRL } from '../../utils/formatters';
import { t } from '../../i18n';

const CHIP = 'flex-shrink-0 whitespace-nowrap text-[10px] font-medium px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 dark:bg-emerald-400/10 dark:text-emerald-400';

/** Marks an estorno, and a purchase that had one (in full or in part). */
export function RefundBadge({ entry }: { entry: MonthlyEntry }) {
  const back = useFinancialStore((s) => (entry.refundOf ? 0 : refundedAmount(entry.id, s.entries)));
  if (entry.refundOf) return <span className={CHIP}>↩ {t('refund.one')}</span>;
  if (back <= 0) return null;
  const all = back >= (entry.actualAmount ?? entry.plannedAmount);
  return <span className={CHIP}>↩ {all ? t('refund.badge') : t('refund.badgePart', { amount: formatBRL(back) })}</span>;
}
