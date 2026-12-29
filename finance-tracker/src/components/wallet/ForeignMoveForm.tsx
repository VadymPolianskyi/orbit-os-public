import { useState } from 'react';
import type { MonthlyEntry } from '../../types';
import type { ForeignTopUp, ForeignWallet } from '../../types/foreignWallet';
import { Modal } from '../shared/Modal';
import { AmountInput } from '../shared/AmountInput';
import { useCategoryStore } from '../../store/categoryStore';
import { useForeignWalletStore } from '../../store/foreignWalletStore';
import { saveForeignMove, type ForeignMove } from '../../store/foreignWalletActions';
import { foreignWalletIdOf, walletCategoryId } from '../../selectors/walletSelectors';
import { useFxRates } from '../../hooks/useFxRates';
import { CURRENCY_SYMBOLS, isBRLCorrection, suggestedBRL } from '../../utils/fxRates';
import { getTodayISO } from '../../utils/dateUtils';
import { t, type TKey } from '../../i18n';
import { INPUT, LABEL } from './styles';

const TITLE: Record<ForeignMove['kind'], [TKey, TKey]> = {
  spend: ['fxw.addSpend', 'fxw.editSpend'],
  payment: ['fxw.addPayment', 'fxw.editPayment'],
  interest: ['fxw.addInterest', 'fxw.editInterest'],
};

/** The form for a lançamento that belongs to a card in another currency; every entry editor routes here. */
export function ForeignEntryForm({ entry, onClose }: { entry: MonthlyEntry; onClose: () => void }) {
  const wallet = useForeignWalletStore((s) => s.wallets.find((w) => w.id === foreignWalletIdOf(entry)));
  if (!wallet) return null;
  const kind = entry.walletTransferTo ? 'payment' : entry.cardInterest ? 'interest' : 'spend';
  return <ForeignMoveForm wallet={wallet} kind={kind} entry={entry} onClose={onClose} />;
}

/** A spend, a payment or interest on the card: the amount in its currency, and its worth in reais. */
export function ForeignMoveForm({ wallet, kind, entry, topUp: editedTopUp, suggestedNative = 0, onClose }: {
  wallet: ForeignWallet; kind: ForeignMove['kind']; entry?: MonthlyEntry;
  /** Editing money that came from elsewhere (kind `payment`). */
  topUp?: ForeignTopUp; suggestedNative?: number; onClose: () => void;
}) {
  const { categories, subcategories } = useCategoryStore();
  const { addTopUp, updateTopUp } = useForeignWalletStore();
  const { rates } = useFxRates();
  const rate = rates[wallet.currency] ?? 0;
  const [native, setNative] = useState(entry?.nativePaidAmount ?? editedTopUp?.amount ?? suggestedNative);
  // Untouched, the reais follow the quote (which may load after the form opened).
  const [typedBRL, setTypedBRL] = useState<number | null>(entry ? entry.actualAmount ?? entry.plannedAmount : null);
  const brl = typedBRL ?? suggestedBRL(native, rate, { brlEdited: false, currentBRL: 0 }) ?? 0;
  const [date, setDate] = useState(entry?.paidDate?.slice(0, 10) ?? editedTopUp?.date ?? getTodayISO());
  const [name, setName] = useState(entry?.name ?? editedTopUp?.note ?? '');
  const [categoryId, setCategoryId] = useState(entry?.categoryId ?? '');
  const [subcategoryId, setSubcategoryId] = useState(entry?.subcategoryId ?? '');
  const subs = subcategories.filter((s) => s.categoryId === categoryId);
  const [elsewhere, setElsewhere] = useState(!!editedTopUp);
  const symbol = CURRENCY_SYMBOLS[wallet.currency];
  const topUp = kind === 'payment' && elsewhere;
  const ok = native > 0 && !!date && date >= wallet.openingDate && (topUp || brl > 0)
    && (kind !== 'spend' || (name.trim().length > 0 && !!categoryId));

  function save() {
    if (!ok) return;
    if (topUp) {
      const data = { date, amount: native, ...(name.trim() ? { note: name.trim() } : {}) };
      if (editedTopUp) updateTopUp(wallet.id, editedTopUp.id, data);
      else addTopUp(wallet.id, data);
    } else {
      const fallback = kind === 'interest' ? `${wallet.name}: juros` : `→ ${wallet.name}`; // i18n-ignore
      saveForeignMove(wallet, { kind, native, brl, date, name: name.trim() || fallback, categoryId: categoryId || undefined, subcategoryId: subcategoryId || undefined }, entry?.id);
    }
    onClose();
  }

  return (
    <Modal title={`${t(TITLE[kind][entry || editedTopUp ? 1 : 0])} · ${wallet.name}`} onClose={onClose} size="sm">
      <div className="space-y-3">
        {kind === 'payment' && !entry && !editedTopUp && (
          <div>
            <label className={LABEL}>{t('fxw.source')}</label>
            <select value={elsewhere ? 'elsewhere' : 'account'} onChange={(e) => setElsewhere(e.target.value === 'elsewhere')} aria-label={t('fxw.source')} className={INPUT}>
              <option value="account">{t('fxw.fromAccount')}</option>
              <option value="elsewhere">{t('fxw.fromElsewhere')}</option>
            </select>
          </div>
        )}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={LABEL}>{t('fxw.amountIn', { currency: symbol })} *</label>
            <AmountInput value={native} onChange={setNative} autoFocus currency={wallet.currency} placeholder={`${symbol} 0,00`} aria-label={t('fxw.amountIn', { currency: symbol })} className="w-full" />
          </div>
          {!topUp && (
            <div>
              <label className={LABEL}>{t(kind === 'payment' ? 'fxw.paidBRL' : 'fxw.amountBRL')} *</label>
              <AmountInput
                value={brl}
                onChange={(v) => { if (v === 0) setTypedBRL(null); else if (typedBRL !== null || isBRLCorrection(v, native, rate)) setTypedBRL(v); }}
                aria-label={t(kind === 'payment' ? 'fxw.paidBRL' : 'fxw.amountBRL')}
                className="w-full"
              />
            </div>
          )}
        </div>
        {!topUp && (
          <p className="text-xs text-slate-400 dark:text-slate-500">
            {rate > 0 ? t('fxw.quote', { currency: symbol, rate: rate.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 4 }) }) : t('fxw.noRate')}
          </p>
        )}
        {kind === 'spend' && (
          <div>
            <label className={LABEL}>{t('fxw.category')} *</label>
            <select value={categoryId} onChange={(e) => { setCategoryId(e.target.value); setSubcategoryId(''); }} aria-label={t('fxw.category')} className={INPUT}>
              <option value="">—</option>
              {/* Wallet categories hold transfers, never purchases. */}
              {categories.filter((c) => !c.id.startsWith(walletCategoryId('')) || c.id === categoryId).map((c) => (
                <option key={c.id} value={c.id}>{`${c.icon ?? ''} ${c.name}`.trim()}</option>
              ))}
            </select>
          </div>
        )}
        {kind === 'spend' && subs.length > 0 && (
          <div>
            <label className={LABEL}>{t('btpl.subcategory')}</label>
            <select value={subcategoryId} onChange={(e) => setSubcategoryId(e.target.value)} aria-label={t('btpl.subcategory')} className={INPUT}>
              <option value="">{t('btpl.none')}</option>
              {subs.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>
        )}
        <div>
          <label className={LABEL}>{kind === 'spend' ? `${t('fxw.what')} *` : t('wallet.note')}</label>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder={kind === 'spend' ? t('fxw.whatPh') : ''} aria-label={kind === 'spend' ? t('fxw.what') : t('wallet.note')} className={INPUT} />
        </div>
        <div>
          <label className={LABEL}>{t('wallet.date')}</label>
          <input type="date" value={date} min={wallet.openingDate} max={getTodayISO()} onChange={(e) => setDate(e.target.value)} aria-label={t('wallet.date')} className={INPUT} />
        </div>
        <p className="text-xs text-slate-400 dark:text-slate-500">
          {t(kind === 'spend' ? 'fxw.spendHint' : kind === 'interest' ? 'fxw.interestFormHint' : topUp ? 'fxw.sourceElsewhereHint' : 'fxw.sourceAccountHint')}
        </p>
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="px-3 py-2 text-sm rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800">{t('wallet.cancel')}</button>
          <button type="button" onClick={save} disabled={!ok} className="px-3 py-2 text-sm font-medium rounded-lg bg-cyan-700 text-white hover:bg-cyan-800 disabled:opacity-40">{t('wallet.save')}</button>
        </div>
      </div>
    </Modal>
  );
}
