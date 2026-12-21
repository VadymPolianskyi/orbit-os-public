import { useSyncExternalStore } from 'react';
import { AmountInput } from '../shared/AmountInput';
import { useCaixinhaStore } from '../../store/caixinhaStore';
import { caixinhaTotals, isOpen } from '../../selectors/caixinhaSelectors';
import { caixinhaPaidFor } from './paidFrom';
import { getMe, personName, subscribeMe } from '../../sync/people';
import { walletPeople } from '../../selectors/walletSelectors';
import { formatBRL } from '../../utils/formatters';
import { t } from '../../i18n';

const SELECT = 'w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500';

/**
 * Editing a paid planned lançamento: where the money came from, after the fact. Either the
 * account (optionally partly out of caixinhas, e.g. forgotten when paying) or someone's wallet.
 */
export function PaidFromFields({ entryId, amount, wallet, setWallet, fromCaixinha, setFromCaixinha }: {
  entryId: string;
  amount: number;
  wallet: string;
  setWallet: (v: string) => void;
  fromCaixinha: Record<string, number>;
  setFromCaixinha: (v: Record<string, number>) => void;
}) {
  const me = useSyncExternalStore(subscribeMe, getMe);
  const wallets = walletPeople(me?.people.map((p) => p.id) ?? [], null);
  const caixinhas = useCaixinhaStore((s) => s.caixinhas);
  const already = caixinhaPaidFor(entryId, caixinhas);
  // Its own earlier payment is back in the balance while it is being edited.
  const rows = caixinhas
    .map((c) => ({ c, available: caixinhaTotals(c).balance + (already[c.id] ?? 0) }))
    .filter(({ c, available }) => already[c.id] || (isOpen(c) && available > 0));
  const total = Object.values(fromCaixinha).reduce((s, v) => s + v, 0);
  const over = rows.find((r) => (fromCaixinha[r.c.id] ?? 0) > r.available);

  return (
    <div className="space-y-3">
      <div>
        <label htmlFor="entry-paid-from" className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">{t('budgetA.pay.paidWith')}</label>
        <select id="entry-paid-from" value={wallet} onChange={(e) => setWallet(e.target.value)} className={SELECT}>
          <option value="">{t('budgetA.pay.myAccount')}</option>
          {wallets.map((p) => <option key={p} value={p}>👛 {t('dash.walletOf', { name: personName(p).split(' ')[0] })}</option>)}
        </select>
      </div>
      {!wallet && rows.length > 0 && (
        <div className="rounded-xl border border-sky-100 dark:border-sky-400/20 bg-sky-50/60 dark:bg-sky-400/10 px-3 py-2.5 space-y-2">
          <p className="text-sm font-medium text-slate-700 dark:text-slate-200">{t('budgetA.pay.payWithCaixinha')}</p>
          {rows.map(({ c, available }) => (
            <div key={c.id} className="flex items-center gap-2">
              <span className="text-xs text-slate-600 dark:text-slate-300 flex-1 min-w-0 truncate">
                <span className="inline-block w-2 h-2 rounded-full mr-1.5 align-middle" style={{ background: c.color }} />
                {c.name} <span className="text-slate-400 dark:text-slate-500">· {t('budgetA.pay.has', { amount: formatBRL(available) })}</span>
              </span>
              <AmountInput
                value={fromCaixinha[c.id] ?? 0}
                onChange={(v) => setFromCaixinha({ ...fromCaixinha, [c.id]: v })}
                className="w-32"
                showZero
                aria-label={t('budgetA.pay.fromCaixinhaNamed', { name: c.name })}
              />
            </div>
          ))}
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {t('budgetA.pay.fromCaixinha')} <span className="font-semibold text-slate-700 dark:text-slate-200">{formatBRL(total)}</span>
            {' '}· {t('budgetA.pay.fromAccountShort')} <span className="font-semibold text-slate-700 dark:text-slate-200">{formatBRL(Math.max(0, amount - total))}</span>
          </p>
          {over && <p className="text-xs text-red-500 dark:text-red-400">{t('budgetA.pay.caixinhaShort', { name: over.c.name, balance: formatBRL(over.available) })}</p>}
          {!over && total > amount && <p className="text-xs text-red-500 dark:text-red-400">{t('budgetA.pay.caixinhaOver')}</p>}
        </div>
      )}
    </div>
  );
}

