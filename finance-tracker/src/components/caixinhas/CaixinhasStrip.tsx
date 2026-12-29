import { Link } from 'react-router-dom';
import { PiggyBank, Plus } from 'lucide-react';
import { useCaixinhaStore } from '../../store/caixinhaStore';
import { formatBRL } from '../../utils/formatters';
import { caixinhaTotals, takeTitle } from '../../selectors/caixinhaSelectors';
import { useCaixinhaPlan } from '../../hooks/useCaixinhaFlow';
import { useCaixinhaActions } from './useCaixinhaActions';
import { t } from '../../i18n';

/** Dashboard: open caixinhas at a glance, fullest first — balance, what the next fatura takes, one-tap Guardar; click one for its detail. Paying happens in «A pagar». Hidden when there are none. */
export function CaixinhasStrip() {
  const caixinhas = useCaixinhaStore((s) => s.caixinhas);
  const { plan } = useCaixinhaPlan();
  const actions = useCaixinhaActions();
  // Fullest first; equal balances keep the order they were created in (the sort is stable).
  const open = caixinhas
    .filter((c) => !c.closedAt)
    .map((c) => ({ c, balance: caixinhaTotals(c).balance }))
    .sort((a, b) => b.balance - a.balance);
  if (open.length === 0) return null;

  return (
    <div className="mt-5 bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-4 shadow-sm">
      <div className="flex items-center justify-between mb-3">
        <h3 className="flex items-center gap-1.5 text-sm font-semibold text-slate-700 dark:text-slate-200">
          <PiggyBank size={15} className="text-sky-500" />{t('caixinha.stripTitle')}
        </h3>
        <Link to="/payments?tab=caixinhas" className="text-xs text-sky-600 dark:text-sky-400 hover:underline">{t('caixinha.manage')}</Link>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
        {open.map(({ c, balance }) => {
          const next = plan.takes.get(c.id)?.[0];
          return (
            <div
              key={c.id}
              role="button"
              tabIndex={0}
              aria-label={t('caixinha.openAria', { name: c.name })}
              onClick={() => actions.open(c)}
              onKeyDown={(e) => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); actions.open(c); } }}
              className="rounded-xl border border-slate-100 dark:border-slate-800 p-3 cursor-pointer hover:border-sky-200 hover:dark:border-sky-400/30 hover:bg-slate-50/60 hover:dark:bg-slate-800/30 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-medium text-slate-700 dark:text-slate-200 truncate">
                  <span className="inline-block w-2 h-2 rounded-full mr-1.5 align-middle" style={{ background: c.color }} />{c.name}
                </span>
                <span className="text-sm font-bold tabular-nums text-slate-800 dark:text-slate-100">{formatBRL(balance)}</span>
              </div>
              <div className="flex items-center justify-between gap-2 mt-2">
                <span className={`text-[11px] truncate ${next ? 'text-sky-700 dark:text-sky-300 font-medium' : 'text-slate-400 dark:text-slate-500'}`}>
                  {next ? t('caixinha.takeFromHere', { title: takeTitle(next), amount: formatBRL(next.amount) }) : t('caixinha.nothingReserved')}
                </span>
                <div className="flex items-center gap-1.5 shrink-0" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
                  <button onClick={() => actions.deposit(c)} className="inline-flex items-center gap-1 text-xs font-medium px-2.5 py-1 rounded-lg border border-sky-200 dark:border-sky-400/30 text-sky-700 dark:text-sky-300 hover:bg-sky-50 hover:dark:bg-sky-400/10">
                    <Plus size={12} />{t('caixinha.deposit')}
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
      {actions.modals}
    </div>
  );
}
