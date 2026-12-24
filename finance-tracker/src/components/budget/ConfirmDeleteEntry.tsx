import type { MonthlyEntry } from '../../types';
import { formatBRL, monthName } from '../../utils/formatters';
import { ConfirmDialog } from '../shared/ConfirmDialog';
import { useFinancialStore } from '../../store/financialStore';
import { refundedAmount } from '../../selectors/refundSelectors';
import { t } from '../../i18n';

interface Props {
  entry: MonthlyEntry;
  onConfirm: () => void;
  onCancel: () => void;
}

// Shared confirm step for every "delete this lançamento" button (Dashboard list,
// budget table, Gastos avulsos, category entries modal) — same message everywhere.
export function ConfirmDeleteEntry({ entry, onConfirm, onCancel }: Props) {
  const refunded = useFinancialStore((s) => refundedAmount(entry.id, s.entries));
  const paid = entry.actualAmount ?? 0;
  return (
    <ConfirmDialog
      title={t('budgetA.del.title')}
      message={
        <>
          <p>
            <strong>{entry.name}</strong> ({formatBRL(entry.plannedAmount)}, {monthName(entry.month)} {entry.year}){' '}
            {t('budgetA.del.willDelete')}
            {paid > 0 && <>{t('budgetA.del.withPayment')} <strong>{formatBRL(paid)}</strong></>}.
          </p>
          {entry.templateId && (
            <p className="mt-2">{t('budgetA.del.template')}</p>
          )}
          {entry.purchaseInstallmentPlanId && (
            <p className="mt-2">{t('budgetA.del.purchase')}</p>
          )}
          {refunded > 0 && (
            <p className="mt-2">{t('refund.delWith', { amount: formatBRL(refunded) })}</p>
          )}
          {entry.installmentPlanId && (
            <p className="mt-2">{t('budgetA.del.installment')}</p>
          )}
        </>
      }
      onConfirm={onConfirm}
      onCancel={onCancel}
    />
  );
}
