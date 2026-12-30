import { useFinanceBillsStore } from '../../store/financeBillsStore';
import type { HobbyCost } from '../../types';
import { Chip } from './ui';
import { t } from '../../i18n';

const reasonOf = (error: string) => (error === 'category' || error === 'days' || error === 'period' ? error : 'invalid');

/** Whether Finança has this cost, and what it says about it. Nothing for a cost that isn't there. */
export function BillStatus({ cost }: { cost: HobbyCost }) {
  const { bills, connected } = useFinanceBillsStore();
  if (!cost.bill) return null;
  const { id, pending, error } = cost.bill;
  if (pending) return <Chip tone="amber">{t(connected ? 'hobbies.bill.sending' : 'hobbies.bill.waiting')}</Chip>;
  if (error) return <Chip tone="rose">{t('hobbies.bill.refused', { reason: t(`hobbies.bill.error.${reasonOf(error)}`) })}</Chip>;
  const live = bills.find((b) => b.id === id);
  if (live) return <Chip tone="green">{t(live.paidThisMonth ? 'hobbies.bill.paid' : 'hobbies.bill.in')}</Chip>;
  return connected ? <Chip tone="rose">{t('hobbies.bill.gone')}</Chip> : <Chip>{t('hobbies.bill.in')}</Chip>;
}
