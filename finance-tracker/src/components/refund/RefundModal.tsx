import { useState } from 'react';
import { Undo2 } from 'lucide-react';
import type { MonthlyEntry } from '../../types';
import { Modal } from '../shared/Modal';
import { AmountInput } from '../shared/AmountInput';
import { useFinancialStore } from '../../store/financialStore';
import { useCreditCardStore } from '../../store/creditCardStore';
import { refundableAmount, refundableSince, refundedAmount } from '../../selectors/refundSelectors';
import { faturaMonthFor, ymIndex } from '../../selectors/caixinhaSelectors';
import { formatBRL, monthNameFull } from '../../utils/formatters';
import { getTodayISO } from '../../utils/dateUtils';
import { personName } from '../../sync/people';
import { t, getLang } from '../../i18n';

const FIELD =
  'w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-emerald-500';
const LABEL = 'block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1';

const day = (iso: string) => iso.slice(0, 10).split('-').reverse().join('/');
const monthOf = (p: { year: number; month: number }) => {
  const name = monthNameFull(p.month);
  return `${getLang() === 'pt' ? name.toLowerCase() : name}/${p.year}`;
};

/**
 * Estornar a purchase, or change an estorno already recorded (pass the estorno itself).
 * Says where the money goes before saving: back to the account, to a wallet, or as limit
 * and credit on the card's fatura.
 */
export function RefundModal({ entry, onClose }: { entry: MonthlyEntry; onClose: () => void }) {
  const entries = useFinancialStore((s) => s.entries);
  const refundEntry = useFinancialStore((s) => s.refundEntry);
  const updateRefund = useFinancialStore((s) => s.updateRefund);
  const deleteEntry = useFinancialStore((s) => s.deleteEntry);
  const cards = useCreditCardStore((s) => s.cards);

  const refund = entry.refundOf ? entry : undefined;
  const purchase = refund ? entries.find((e) => e.id === refund.refundOf) : entries.find((e) => e.id === entry.id) ?? entry;
  const current = refund ? -refund.plannedAmount : 0;
  // An estorno whose purchase is gone can still be corrected, with nothing to compare it to.
  const max = purchase ? refundableAmount(purchase, entries) + current : Infinity;
  const already = purchase ? refundedAmount(purchase.id, entries) - current : 0;
  const since = purchase ? refundableSince(purchase) : undefined;
  const today = getTodayISO();

  const [amount, setAmount] = useState(refund ? current : max);
  const [date, setDate] = useState(refund?.paidDate ?? (since && since > today ? since : today));
  const [comment, setComment] = useState(refund?.comment ?? '');

  const tooMuch = amount > max;
  const tooEarly = !!since && !!date && date < since;
  const valid = amount > 0 && !tooMuch && !!date && !tooEarly;

  const source = purchase ?? entry;
  const card = source.creditCardId ? cards.find((c) => c.id === source.creditCardId) : undefined;
  function whereItGoes(): string {
    const value = formatBRL(amount);
    if (source.creditCardId) {
      const fatura = faturaMonthFor(card, date);
      const cancels = !!source.purchaseInstallmentPlanId && entries.some((e) =>
        e.installmentPlanId === source.purchaseInstallmentPlanId && ymIndex(e.year, e.month) >= ymIndex(fatura.year, fatura.month));
      return t(cancels ? 'refund.toCardParcelas' : 'refund.toCard', { amount: value, card: card?.name ?? t('bspend.card'), month: monthOf(fatura) });
    }
    if (source.paidFromWallet) return t('refund.toWallet', { amount: value, name: personName(source.paidFromWallet).split(' ')[0], date: day(date) });
    const [year, month] = date.split('-').map(Number);
    return t('refund.toAccount', { amount: value, date: day(date), month: monthOf({ year, month }) });
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!valid) return;
    if (refund) updateRefund(refund.id, { amount, date, comment });
    else refundEntry(entry.id, { amount, date, comment });
    onClose();
  }

  return (
    <Modal title={t(refund ? 'refund.editTitle' : 'refund.title')} onClose={onClose} size="sm">
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="rounded-xl bg-slate-50 dark:bg-slate-800/50 px-3 py-2">
          <div className="text-sm font-medium text-slate-800 dark:text-slate-100 break-words">{source.name}</div>
          {purchase && since && (
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {t('refund.bought', { amount: formatBRL(purchase.actualAmount ?? purchase.plannedAmount), date: day(since) })}
              {already > 0 && ` · ${t('refund.already', { amount: formatBRL(already) })}`}
            </div>
          )}
        </div>

        <div>
          <span className={LABEL}>{t('refund.amount')} *</span>
          <AmountInput value={amount} onChange={setAmount} className="w-full" aria-label={t('refund.amount')} />
          {tooMuch ? (
            <p role="alert" className="text-xs text-red-600 dark:text-red-400 mt-1">{t('refund.tooMuch', { amount: formatBRL(max) })}</p>
          ) : amount !== max && max !== Infinity && (
            <button type="button" onClick={() => setAmount(max)} className="text-xs text-emerald-700 dark:text-emerald-400 hover:underline mt-1">
              {t('refund.all', { amount: formatBRL(max) })}
            </button>
          )}
        </div>

        <label className="block">
          <span className={LABEL}>{t('refund.date')} *</span>
          <input type="date" value={date} min={since} onChange={(e) => setDate(e.target.value)} className={FIELD} />
          {tooEarly && <span role="alert" className="block text-xs text-red-600 dark:text-red-400 mt-1">{t('refund.tooEarly', { date: day(since) })}</span>}
        </label>

        <label className="block">
          <span className={LABEL}>{t('refund.note')}</span>
          <input type="text" value={comment} onChange={(e) => setComment(e.target.value)} placeholder={t('refund.notePh')} className={FIELD} />
        </label>

        {valid && (
          <p className="rounded-lg bg-emerald-50 dark:bg-emerald-400/10 text-emerald-800 dark:text-emerald-300 px-3 py-2 text-xs">{whereItGoes()}</p>
        )}

        <div className="flex gap-2 pt-1">
          {refund ? (
            <button
              type="button"
              onClick={() => { deleteEntry(refund.id); onClose(); }}
              className="flex-1 border border-red-200 dark:border-red-400/30 text-red-600 dark:text-red-400 rounded-xl py-2.5 text-sm font-medium hover:bg-red-50 hover:dark:bg-red-400/10 transition-colors"
            >
              {t('refund.remove')}
            </button>
          ) : (
            <button
              type="button"
              onClick={onClose}
              className="flex-1 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-xl py-2.5 text-sm font-medium hover:bg-slate-50 hover:dark:bg-slate-800/50 transition-colors"
            >
              {t('common.cancel')}
            </button>
          )}
          <button
            type="submit"
            disabled={!valid}
            className="flex-1 inline-flex items-center justify-center gap-1.5 bg-emerald-600 text-white rounded-xl py-2.5 text-sm font-medium hover:bg-emerald-700 disabled:opacity-50 transition-colors"
          >
            {refund ? t('common.save') : <><Undo2 size={14} />{t('refund.save')}</>}
          </button>
        </div>
      </form>
    </Modal>
  );
}
