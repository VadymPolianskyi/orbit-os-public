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
      <div role="tablist" aria-label={t('tx.switch')} className="relative z-30 mb-3 sm:mb-6 lg:mb-8 flex w-full sm:inline-flex sm:w-auto rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-1 shadow-sm">
        {opts.map(({ id, label, hint, Icon }) => (
          <button
            key={id}
            role="tab"
            aria-selected={view === id}
            title={hint}
            onClick={() => choose(id)}
            className={`flex flex-1 sm:flex-none items-center justify-center gap-2 whitespace-nowrap rounded-lg px-4 py-2 text-sm font-medium transition-colors ${
              view === id
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 hover:dark:bg-slate-800'
            }`}
          >
            <Icon size={15} className="shrink-0" />
            {label}
          </button>
        ))}
      </div>
      {view === 'avulsos' ? <Spending /> : <Ledger />}
    </div>
  );
}
