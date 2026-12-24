import { useState } from 'react';
import type { MonthlyEntry } from '../../types';
import { Modal } from '../shared/Modal';
import { AmountInput } from '../shared/AmountInput';
import { useFinancialStore } from '../../store/financialStore';
import { addWalletReturn, addWalletTransfer, updateWalletReturn } from '../../store/walletActions';
import { walletSummary } from '../../selectors/walletSelectors';
import { formatBRL } from '../../utils/formatters';
import { getTodayISO } from '../../utils/dateUtils';
import { personName } from '../../sync/people';
import { t } from '../../i18n';

const INPUT = 'w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500';
const LABEL = 'block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1';

/**
 * Money between the account and `person`'s wallet: sent to them, or (`back`) sent back.
 * Pass a return as `entry` to correct it.
 */
export function WalletMoveForm({ person, back = false, entry, onClose }: { person: string; back?: boolean; entry?: MonthlyEntry; onClose: () => void }) {
  const entries = useFinancialStore((s) => s.entries);
  const earnings = useFinancialStore((s) => s.walletEarnings);
  const current = entry ? -(entry.actualAmount ?? entry.plannedAmount) : 0;
  const [amount, setAmount] = useState(current);
  const [date, setDate] = useState(entry?.paidDate?.slice(0, 10) ?? getTodayISO());
  const [note, setNote] = useState(entry?.name ?? '');
  const first = personName(person).split(' ')[0];
  const owner = personName('vadym').split(' ')[0];
  // What the wallet holds as far as was logged, before this return. Only a hint: she may
  // have money nobody logged, so a larger amount can still be saved.
  const held = back ? walletSummary(entries, person, earnings).balance + current : 0;

  function save() {
    if (amount <= 0 || !date) return;
    if (entry) updateWalletReturn(entry, amount, date, note);
    else if (back) addWalletReturn(person, amount, date, note);
    else addWalletTransfer(person, amount, date, note);
    onClose();
  }

  return (
    <Modal title={entry ? t('wallet.editBack') : back ? t('wallet.sendBack', { name: owner }) : t('wallet.send', { name: first })} onClose={onClose} size="sm">
      <div className="space-y-3">
        <div>
          <label className={LABEL}>{t('wallet.amount')} *</label>
          <AmountInput value={amount} onChange={setAmount} autoFocus aria-label={t('wallet.amount')} className={INPUT} />
          {back && amount > held ? (
            <p role="status" className="text-xs text-amber-600 dark:text-amber-400 mt-1">{t('wallet.backOver', { name: first, amount: formatBRL(held) })}</p>
          ) : back && held > 0 && amount !== held && (
            <button type="button" onClick={() => setAmount(held)} className="text-xs text-pink-700 dark:text-pink-300 hover:underline mt-1">
              {t('wallet.backAll', { amount: formatBRL(held) })}
            </button>
          )}
        </div>
        <div>
          <label className={LABEL}>{t('wallet.date')}</label>
          <input type="date" value={date} max={getTodayISO()} onChange={(e) => setDate(e.target.value)} aria-label={t('wallet.date')} className={INPUT} />
        </div>
        <div>
          <label className={LABEL}>{t('wallet.note')}</label>
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder={t(back ? 'wallet.backNotePlaceholder' : 'wallet.notePlaceholder', { name: first })} aria-label={t('wallet.note')} className={INPUT} />
        </div>
        <p className="text-xs text-slate-400 dark:text-slate-500">{back ? t('wallet.backHint', { name: first }) : t('wallet.transferHint')}</p>
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="px-3 py-2 text-sm rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800">{t('wallet.cancel')}</button>
          <button type="button" onClick={save} disabled={amount <= 0 || !date} className="px-3 py-2 text-sm font-medium rounded-lg bg-pink-600 text-white hover:bg-pink-700 disabled:opacity-40">{t('wallet.save')}</button>
        </div>
      </div>
    </Modal>
  );
}
