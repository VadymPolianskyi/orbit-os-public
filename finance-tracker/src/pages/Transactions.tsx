import { useSearchParams } from 'react-router-dom';
import { ListOrdered, Wallet } from 'lucide-react';
import { Spending } from './Spending';
import { Ledger } from './Ledger';
import { t } from '../i18n';

type View = 'avulsos' | 'all';
const KEY = 'finance:transactions-view';

/**
 * One page for money that moved: "Avulsos" (the one-offs you log by hand, with their
 * budget and analysis) or "Tudo" (the full extrato: avulsos, planned lançamentos,
 * caixinhas and Poupança). They used to be two menu items showing overlapping lists.
 * The view lives in the URL (?view=all) and the last one used is remembered.
 */
export function Transactions() {
  const [params, setParams] = useSearchParams();
  const fromUrl = params.get('view');
  const remembered = (typeof localStorage !== 'undefined' && localStorage.getItem(KEY)) as View | null;
  const view: View = fromUrl === 'all' || fromUrl === 'avulsos' ? fromUrl : remembered === 'all' ? 'all' : 'avulsos';

  const choose = (v: View) => {
    try { localStorage.setItem(KEY, v); } catch { /* private mode */ }
    setParams(v === 'avulsos' ? {} : { view: v }, { replace: true });
  };

  const opts: { id: View; label: string; hint: string; Icon: typeof Wallet }[] = [
    { id: 'avulsos', label: t('tx.viewAvulsos'), hint: t('tx.viewAvulsosHint'), Icon: Wallet },
    { id: 'all', label: t('tx.viewAll'), hint: t('tx.viewAllHint'), Icon: ListOrdered },
  ];

  return (
    <div>
      {/* The pages below pull their sticky header up by the page padding (-mt-3/6/8): the
          margin under the tabs matches it, so that header starts under the tabs, never over them. */}
      <div role="tablist" aria-label={t('tx.switch')} className="relative z-30 mb-6 sm:mb-9 lg:mb-11 grid grid-cols-2 gap-2 sm:gap-3">
        {opts.map(({ id, label, hint, Icon }) => {
          const on = view === id;
          return (
            <button
              key={id}
              role="tab"
              aria-selected={on}
              onClick={() => choose(id)}
              className={`flex items-center gap-3 rounded-2xl border-2 px-3 py-2.5 sm:px-4 sm:py-3 text-left transition-colors ${
                on
                  ? 'border-blue-600 bg-blue-50 dark:bg-blue-500/15 dark:border-blue-500'
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-slate-300 hover:dark:border-slate-600'
              }`}
            >
              <span className={`shrink-0 rounded-xl p-2 ${on ? 'bg-blue-600 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'}`}>
                <Icon size={18} />
              </span>
              <span className="min-w-0">
                <span className={`block text-sm sm:text-base font-semibold ${on ? 'text-blue-700 dark:text-blue-300' : 'text-slate-700 dark:text-slate-200'}`}>{label}</span>
                <span className="hidden sm:block text-xs text-slate-500 dark:text-slate-400 truncate">{hint}</span>
              </span>
            </button>
          );
        })}
      </div>
      {view === 'avulsos' ? <Spending /> : <Ledger />}
    </div>
  );
}
