import { useState } from 'react';
import type { MonthlyEntry } from '../../types';
import type { ForeignWallet } from '../../types/foreignWallet';
import { AmountInput } from '../shared/AmountInput';
import { payWithForeignCard } from '../../store/foreignWalletActions';
import { useFxRates } from '../../hooks/useFxRates';
import { CURRENCY_SYMBOLS, isBRLCorrection, suggestedBRL } from '../../utils/fxRates';
import { getTodayISO } from '../../utils/dateUtils';
import { t } from '../../i18n';
import { INPUT, LABEL } from './styles';

/** The rest of PayModal when a bill is paid with a card in another currency: always the whole bill. */
export function PayWithForeignCard({ entry, wallet, onClose }: { entry: MonthlyEntry; wallet: ForeignWallet; onClose: () => void }) {
  const { rates } = useFxRates();
  const rate = rates[wallet.currency] ?? 0;
  const symbol = CURRENCY_SYMBOLS[wallet.currency];
  const [typedNative, setTypedNative] = useState<number | null>(entry.nativePlannedAmount ?? null);
  const native = typedNative ?? (rate > 0 ? Math.round(entry.plannedAmount / rate) : 0);
  const [typedBRL, setTypedBRL] = useState<number | null>(null);
  const brl = typedBRL ?? suggestedBRL(native, rate, { brlEdited: false, currentBRL: 0 }) ?? entry.plannedAmount;
  const today = getTodayISO();
  const [date, setDate] = useState(today);
  const ok = native > 0 && brl > 0 && date >= wallet.openingDate && date <= today;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className={LABEL}>{t('fxw.amountIn', { currency: symbol })}</label>
          <AmountInput value={native} onChange={setTypedNative} currency={wallet.currency} placeholder={`${symbol} 0,00`} aria-label={t('fxw.amountIn', { currency: symbol })} className="w-full" autoFocus />
        </div>
        <div>
          <label className={LABEL}>{t('fxw.amountBRL')}</label>
          <AmountInput
            value={brl}
            onChange={(v) => { if (v === 0) setTypedBRL(null); else if (typedBRL !== null || isBRLCorrection(v, native, rate)) setTypedBRL(v); }}
            aria-label={t('fxw.amountBRL')}
            className="w-full"
          />
        </div>
      </div>
      <div>
        <label className={LABEL}>{t('wallet.date')}</label>
        <input type="date" value={date} min={wallet.openingDate} max={today} onChange={(e) => setDate(e.target.value)} aria-label={t('wallet.date')} className={INPUT} />
      </div>
      <p className="text-xs text-slate-400 dark:text-slate-500">{t('fxw.payHint', { name: wallet.name })}</p>
      <div className="flex gap-2">
        <button type="button" onClick={onClose} className="flex-1 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-xl py-2.5 text-sm font-medium hover:bg-slate-50 hover:dark:bg-slate-800/50">{t('common.cancel')}</button>
        <button
          type="button"
          disabled={!ok}
          onClick={() => { payWithForeignCard(entry.id, wallet, { native, brl, date }); onClose(); }}
          className="flex-1 rounded-xl py-2.5 text-sm font-medium bg-cyan-700 text-white hover:bg-cyan-800 disabled:opacity-50"
        >
          {t('budgetA.pay.confirmPaid')}
        </button>
      </div>
    </div>
  );
}
