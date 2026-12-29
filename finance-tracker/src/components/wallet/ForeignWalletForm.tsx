import { useState } from 'react';
import { Modal } from '../shared/Modal';
import { AmountInput } from '../shared/AmountInput';
import { ConfirmDialog } from '../shared/ConfirmDialog';
import { useFinancialStore } from '../../store/financialStore';
import { useTemplateStore } from '../../store/templateStore';
import { useForeignWalletStore } from '../../store/foreignWalletStore';
import { saveForeignWallet } from '../../store/foreignWalletActions';
import { foreignRows } from '../../selectors/foreignWalletSelectors';
import { CURRENCY_SYMBOLS, FOREIGN_CURRENCIES, type ForeignCurrency } from '../../utils/fxRates';
import { getTodayISO } from '../../utils/dateUtils';
import type { ForeignWallet } from '../../types/foreignWallet';
import { t } from '../../i18n';
import { INPUT, LABEL } from './styles';

/** "3,1" or "3.1" → 3.1; blank or nonsense → undefined. */
function parseRate(raw: string): number | undefined {
  const n = Number(raw.trim().replace(',', '.'));
  return raw.trim() && Number.isFinite(n) && n > 0 ? n : undefined;
}

export function ForeignWalletForm({ wallet, onSaved, onDeleted, onClose }: {
  wallet?: ForeignWallet; onSaved?: (id: string) => void; onDeleted?: () => void; onClose: () => void;
}) {
  const entries = useFinancialStore((s) => s.entries);
  const templates = useTemplateStore((s) => s.templates);
  const deleteWallet = useForeignWalletStore((s) => s.deleteWallet);
  const [name, setName] = useState(wallet?.name ?? '');
  const [currency, setCurrency] = useState<ForeignCurrency>(wallet?.currency ?? 'UAH');
  const [owes, setOwes] = useState((wallet?.openingBalance ?? -1) < 0);
  const [opening, setOpening] = useState(Math.abs(wallet?.openingBalance ?? 0));
  const [openingDate, setOpeningDate] = useState(wallet?.openingDate ?? getTodayISO());
  const [limit, setLimit] = useState(wallet?.creditLimit ?? 0);
  const [rate, setRate] = useState(wallet?.monthlyRate ? String(wallet.monthlyRate).replace('.', ',') : '');
  const [color, setColor] = useState(wallet?.color ?? '#0891b2');
  const [deleting, setDeleting] = useState(false);

  // Every movement, whatever its date: they are in this currency, and a later start would hide some.
  const all = wallet ? foreignRows({ ...wallet, openingDate: '' }, entries) : [];
  const before = all.filter((r) => r.date < openingDate).length;
  // Nor while a recurring payment, or an unpaid bill, is charged to it.
  const used = all.length > 0 || (!!wallet && [...templates, ...entries].some((x) => x.paidFromWallet === wallet.id));
  const ok = name.trim().length > 0 && !!openingDate;

  function save() {
    if (!ok) return;
    const id = saveForeignWallet({
      name: name.trim(), color, currency, openingDate,
      openingBalance: opening === 0 ? 0 : owes ? -opening : opening,
      creditLimit: limit > 0 ? limit : undefined,
      monthlyRate: parseRate(rate),
    }, wallet?.id);
    onSaved?.(id);
    onClose();
  }

  if (deleting && wallet) {
    return (
      <ConfirmDialog
        title={t('fxw.delete')}
        message={t('fxw.deleteMsg', { name: wallet.name })}
        confirmLabel={t('wallet.delete')}
        onConfirm={() => { deleteWallet(wallet.id); onDeleted?.(); onClose(); }}
        onCancel={() => setDeleting(false)}
      />
    );
  }

  return (
    <Modal title={wallet ? t('fxw.edit') : t('fxw.new')} onClose={onClose} size="sm">
      <div className="space-y-3">
        <div className="grid grid-cols-3 gap-3">
          <div className="col-span-2">
            <label className={LABEL}>{t('fxw.name')} *</label>
            <input value={name} autoFocus onChange={(e) => setName(e.target.value)} placeholder={t('fxw.namePh')} aria-label={t('fxw.name')} className={INPUT} />
          </div>
          <div>
            <label className={LABEL}>{t('fxw.currency')}</label>
            <select value={currency} disabled={used} onChange={(e) => setCurrency(e.target.value as ForeignCurrency)} aria-label={t('fxw.currency')} className={INPUT}>
              {FOREIGN_CURRENCIES.map((c) => <option key={c} value={c}>{CURRENCY_SYMBOLS[c]} {c}</option>)}
            </select>
          </div>
        </div>
        <fieldset>
          <legend className={LABEL}>{t('fxw.start')}</legend>
          <div className="grid grid-cols-2 gap-2">
            <select value={owes ? 'owe' : 'have'} onChange={(e) => setOwes(e.target.value === 'owe')} aria-label={t('fxw.start')} className={INPUT}>
              <option value="owe">{t('fxw.iOwe')}</option>
              <option value="have">{t('fxw.iHave')}</option>
            </select>
            <AmountInput value={opening} onChange={setOpening} currency={currency} placeholder={`${CURRENCY_SYMBOLS[currency]} 0,00`} aria-label={t('fxw.startAmount')} className="w-full min-w-0" />
            <input type="date" value={openingDate} max={getTodayISO()} onChange={(e) => setOpeningDate(e.target.value)} aria-label={t('fxw.startDate')} className={`${INPUT} col-span-2`} />
          </div>
          <p className="text-xs text-slate-400 dark:text-slate-500 mt-1">{t('fxw.startHint')}</p>
          {before > 0 && <p role="status" className="text-xs text-amber-600 dark:text-amber-400 mt-1">{t('fxw.startLater', { count: before })}</p>}
        </fieldset>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={LABEL}>{t('fxw.limit')}</label>
            <AmountInput value={limit} onChange={setLimit} currency={currency} placeholder={`${CURRENCY_SYMBOLS[currency]} 0,00`} aria-label={t('fxw.limit')} className="w-full" />
          </div>
          <div>
            <label className={LABEL}>{t('fxw.rate')}</label>
            <input value={rate} inputMode="decimal" onChange={(e) => setRate(e.target.value.replace(/[^0-9,.]/g, ''))} aria-label={t('fxw.rate')} className={INPUT} />
          </div>
        </div>
        <p className="text-xs text-slate-400 dark:text-slate-500">{t('fxw.rateHint')}</p>
        <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200">
          <input type="color" value={color} onChange={(e) => setColor(e.target.value)} className="h-8 w-10 rounded" /> {t('fxw.color')}
        </label>
        <div className="flex items-center gap-2 pt-1">
          {wallet && !used && (
            <button type="button" onClick={() => setDeleting(true)} className="mr-auto text-sm text-red-600 dark:text-red-400 hover:underline">{t('fxw.delete')}</button>
          )}
          <button type="button" onClick={onClose} className="ml-auto px-3 py-2 text-sm rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800">{t('wallet.cancel')}</button>
          <button type="button" onClick={save} disabled={!ok} className="px-3 py-2 text-sm font-medium rounded-lg bg-cyan-700 text-white hover:bg-cyan-800 disabled:opacity-40">{t('wallet.save')}</button>
        </div>
      </div>
    </Modal>
  );
}
