import { useEffect, useState } from 'react';
import { CheckCircle2, Link2, Unlink } from 'lucide-react';
import type { MonthlyEntry } from '../../types';
import type { ForeignWallet } from '../../types/foreignWallet';
import { Modal } from '../shared/Modal';
import { AmountInput } from '../shared/AmountInput';
import { PayModal } from '../budget/PayModal';
import { TemplateForm } from '../templates/TemplateForm';
import { useFinancialStore } from '../../store/financialStore';
import { useTemplateStore } from '../../store/templateStore';
import { canConnectToCard, connectToCard, disconnectFromCard } from '../../store/foreignWalletActions';
import { useFxRates } from '../../hooks/useFxRates';
import { CURRENCY_SYMBOLS } from '../../utils/fxRates';
import { formatBRL, formatCurrency } from '../../utils/formatters';
import { t } from '../../i18n';
import { INPUT, LABEL } from './styles';

/** Recurring payments charged to this card (SpendingTemplate.paidFromWallet), and whether the month's one is paid. */
export function ConnectedPayments({ wallet, year, month }: { wallet: ForeignWallet; year: number; month: number }) {
  const templates = useTemplateStore((s) => s.templates);
  const addTemplate = useTemplateStore((s) => s.addTemplate);
  const entries = useFinancialStore((s) => s.entries);
  const recordPayment = useFinancialStore((s) => s.recordPayment);
  const resetPayment = useFinancialStore((s) => s.resetPayment);
  const generateFromTemplates = useFinancialStore((s) => s.generateFromTemplates);
  const [connecting, setConnecting] = useState(false);
  const [creating, setCreating] = useState(false);
  const [paying, setPaying] = useState<MonthlyEntry | null>(null);
  const mine = templates.filter((x) => x.paidFromWallet === wallet.id);

  // The month's bills appear when it is opened, as on the Dashboard; only this card's here.
  useEffect(() => {
    generateFromTemplates(year, month, useTemplateStore.getState().getTemplatesForMonth(year, month).filter((x) => x.paidFromWallet === wallet.id));
  }, [year, month, templates, wallet.id, generateFromTemplates]);

  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm overflow-hidden">
      <div className="flex flex-wrap items-center gap-2 px-4 pt-3 pb-2">
        <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-200 mr-auto">{t('fxw.recurring')}</h2>
        <button onClick={() => setConnecting(true)} className="flex items-center gap-1.5 text-sm font-medium text-cyan-800 dark:text-cyan-300 hover:underline"><Link2 size={14} /> {t('fxw.connect')}</button>
      </div>
      {mine.length === 0 ? (
        <p className="px-4 pb-4 text-sm text-slate-400 dark:text-slate-500">{t('fxw.recurringEmpty')}</p>
      ) : (
        <ul className="divide-y divide-slate-100 dark:divide-slate-800">
          {mine.map((x) => {
            const entry = entries.find((e) => e.templateId === x.id && e.year === year && e.month === month);
            return (
              <li key={x.id} className="flex items-center gap-2 px-4 py-2">
                <div className="min-w-0 flex-1">
                  <div className="text-sm text-slate-700 dark:text-slate-200 truncate">{x.name}</div>
                  {x.dueDayOfMonth && <div className="text-xs text-slate-400 dark:text-slate-500">{t('budgetA.row.day', { day: x.dueDayOfMonth })}</div>}
                </div>
                <div className="text-right">
                  {x.nativePlannedAmount !== undefined && <div className="text-sm font-semibold tabular-nums text-slate-700 dark:text-slate-200">{formatCurrency(x.nativePlannedAmount, wallet.currency)}</div>}
                  <div className="text-xs tabular-nums text-slate-400 dark:text-slate-500">{formatBRL(x.plannedAmount)}</div>
                </div>
                {entry && (entry.isPaid
                  ? <span className="flex items-center gap-1 text-xs text-emerald-600 dark:text-emerald-400"><CheckCircle2 size={14} /> {t('fxw.monthPaid')}</span>
                  : <button onClick={() => setPaying(entry)} className="px-2.5 py-1 text-xs font-medium rounded-lg bg-cyan-700 text-white hover:bg-cyan-800">{t('fxw.markPaid')}</button>)}
                <button onClick={() => disconnectFromCard(x.id)} aria-label={t('fxw.disconnect', { name: x.name })} title={t('fxw.disconnect', { name: x.name })} className="p-1 text-slate-300 hover:text-red-500"><Unlink size={14} /></button>
              </li>
            );
          })}
        </ul>
      )}
      {connecting && <ConnectForm wallet={wallet} onNew={() => { setConnecting(false); setCreating(true); }} onClose={() => setConnecting(false)} />}
      {creating && <TemplateForm defaultWalletId={wallet.id} onSave={addTemplate} onClose={() => setCreating(false)} />}
      {paying && (
        <PayModal
          entry={paying}
          onConfirm={(amount, done, date, native) => recordPayment(paying.id, amount, done, date, native)}
          onReset={() => resetPayment(paying.id)}
          onClose={() => setPaying(null)}
        />
      )}
    </div>
  );
}

function ConnectForm({ wallet, onNew, onClose }: { wallet: ForeignWallet; onNew: () => void; onClose: () => void }) {
  const templates = useTemplateStore((s) => s.templates).filter((x) => canConnectToCard(x, wallet)).sort((a, b) => a.name.localeCompare(b.name));
  const { rates } = useFxRates();
  const rate = rates[wallet.currency] ?? 0;
  const symbol = CURRENCY_SYMBOLS[wallet.currency];
  const [id, setId] = useState('');
  const [typed, setTyped] = useState<number | null>(null);
  const chosen = templates.find((x) => x.id === id);
  const native = typed ?? chosen?.nativePlannedAmount ?? (chosen && rate > 0 ? Math.round(chosen.plannedAmount / rate) : 0);

  return (
    <Modal title={`${t('fxw.connect')} · ${wallet.name}`} onClose={onClose} size="sm">
      <div className="space-y-3">
        <div>
          <label className={LABEL}>{t('fxw.whichPayment')}</label>
          <select value={id} onChange={(e) => { setId(e.target.value); setTyped(null); }} aria-label={t('fxw.whichPayment')} className={INPUT}>
            <option value="">—</option>
            {templates.map((x) => <option key={x.id} value={x.id}>{`${x.name} · ${formatBRL(x.plannedAmount)}`}</option>)}
          </select>
          <button type="button" onClick={onNew} className="mt-1 text-sm text-cyan-800 dark:text-cyan-300 hover:underline">{t('fxw.newPayment')}</button>
        </div>
        {chosen && (
          <div>
            <label className={LABEL}>{t('fxw.amountIn', { currency: symbol })}</label>
            <AmountInput value={native} onChange={setTyped} currency={wallet.currency} placeholder={`${symbol} 0,00`} aria-label={t('fxw.amountIn', { currency: symbol })} className="w-full" />
          </div>
        )}
        <p className="text-xs text-slate-400 dark:text-slate-500">{t('fxw.connectHint')}</p>
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="px-3 py-2 text-sm rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800">{t('wallet.cancel')}</button>
          <button type="button" disabled={!chosen || native <= 0} onClick={() => { connectToCard(id, wallet, native); onClose(); }} className="px-3 py-2 text-sm font-medium rounded-lg bg-cyan-700 text-white hover:bg-cyan-800 disabled:opacity-40">{t('fxw.connectSave')}</button>
        </div>
      </div>
    </Modal>
  );
}
