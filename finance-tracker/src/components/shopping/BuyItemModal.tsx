import { useMemo, useRef, useState } from 'react';
import { Modal } from '../shared/Modal';
import { AmountInput } from '../shared/AmountInput';
import { QuickExpenseForm } from '../dashboard/QuickExpenseForm';
import { useFinancialStore } from '../../store/financialStore';
import { useShoppingStore } from '../../store/shoppingStore';
import { entryMatchCandidates, STRONG_MATCH } from '../../selectors/shoppingSelectors';
import { formatBRL } from '../../utils/formatters';
import { getTodayISO } from '../../utils/dateUtils';
import type { ShoppingItem } from '../../types';
import { INPUT, LABEL, signedPct } from './shoppingUi';
import { EntryPicker, type LinkChoice } from './EntryPicker';
import { t } from '../../i18n';

interface Props {
  item: ShoppingItem;
  onClose: () => void;
}

/**
 * Closing an item: what it really cost and when, then which lançamento paid
 * for it. The best match is pre-selected only when it's a strong one; with no
 * candidates at all, "registrar novo gasto avulso" is — the usual case when you
 * just came back from the store.
 */
export function BuyItemModal({ item, onClose }: Props) {
  const entries = useFinancialStore((s) => s.entries);
  const markBought = useShoppingStore((s) => s.markBought);
  const today = getTodayISO();
  const [amount, setAmount] = useState(item.estimate);
  const [date, setDate] = useState(today);
  const [creating, setCreating] = useState(false);
  const savedRef = useRef(false);

  const initialChoice = useMemo<LinkChoice>(() => {
    const c = entryMatchCandidates(item, entries, item.estimate, today);
    if (c[0] && c[0].score >= STRONG_MATCH) return { type: 'entry', id: c[0].entry.id };
    return c.length === 0 ? { type: 'new' } : { type: 'none' };
    // Only on open: re-picking while the user edits the price would fight them.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [choice, setChoice] = useState<LinkChoice>(initialChoice);

  const diff = item.estimate > 0 && amount > 0 ? (amount - item.estimate) / item.estimate : null;

  function confirm() {
    if (amount <= 0 || !date) return;
    if (choice.type === 'new') {
      setCreating(true);
      return;
    }
    markBought(item.id, { amount, date, entryId: choice.type === 'entry' ? choice.id : undefined });
    onClose();
  }

  if (creating) {
    return (
      <QuickExpenseForm
        initial={{ name: item.name, categoryId: item.categoryId, subcategoryId: item.subcategoryId, amount, date }}
        onSaved={(entryId) => {
          savedRef.current = true;
          markBought(item.id, { amount, date, entryId });
        }}
        onClose={() => (savedRef.current ? onClose() : setCreating(false))}
      />
    );
  }

  const primary = choice.type === 'entry' ? t('bshop.boughtLinked') : choice.type === 'new' ? t('bshop.continue') : t('bshop.markAsBought');

  return (
    <Modal title={t('bshop.boughtTitle', { name: item.name })} onClose={onClose}>
      <div className="space-y-5">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={LABEL}>{t('bshop.cost')}</label>
            <AmountInput value={amount} onChange={setAmount} className="w-full" autoFocus />
            <p className="text-xs text-slate-400 dark:text-slate-500 mt-1">
              {t('bshop.estimatedCap', { amount: formatBRL(item.estimate) })}
              {diff !== null && Math.abs(diff) >= 0.005 && (
                <span className={diff > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'}> · {signedPct(diff)}</span>
              )}
            </p>
          </div>
          <div>
            <label className={LABEL} htmlFor="buy-date">{t('bshop.when')}</label>
            <input id="buy-date" type="date" max={today} className={INPUT} value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
        </div>

        <div>
          <div className="text-sm font-semibold text-slate-700 dark:text-slate-200">{t('bshop.linkEntry')}</div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-2">
            {t('bshop.linkHint')}
          </p>
          <EntryPicker item={item} price={amount} date={date} value={choice} onChange={setChoice} />
        </div>

        <div className="flex gap-3">
          <button type="button" onClick={onClose} className="flex-1 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 rounded-xl py-2.5 text-sm font-medium hover:bg-slate-50 hover:dark:bg-slate-800 transition-colors">
            {t('common.cancel')}
          </button>
          <button type="button" onClick={confirm} disabled={amount <= 0 || !date} className="flex-1 bg-emerald-600 text-white rounded-xl py-2.5 text-sm font-medium hover:bg-emerald-700 disabled:opacity-50 transition-colors">
            {primary}
          </button>
        </div>
      </div>
    </Modal>
  );
}
