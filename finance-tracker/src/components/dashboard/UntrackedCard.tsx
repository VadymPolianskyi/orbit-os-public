import { useState } from 'react';
import { HelpCircle } from 'lucide-react';
import { formatBRL } from '../../utils/formatters';
import { AmountInput } from '../shared/AmountInput';
import { useFinancialStore } from '../../store/financialStore';
import { untrackedOf, type MonthResto } from '../../selectors/monthSelectors';
import type { MonthConfig } from '../../types';
import { t } from '../../i18n';

interface Props {
  config: MonthConfig | undefined;
  resto: MonthResto;
}

/**
 * A finished month's positive Resto that nobody logged: "Não rastreado". The person can
 * say how much of it really stayed in the account; the rest shows as its own bucket in
 * the money-flow charts (monthSelectors.untrackedOf).
 */
export function UntrackedCard({ config, resto }: Props) {
  const setMonthConfig = useFinancialStore((s) => s.setMonthConfig);
  const [editing, setEditing] = useState(false);
  const [kept, setKept] = useState(config?.keptLeftover ?? 0);
  if (!config) return null;
  const untracked = untrackedOf(config, resto);
  const keptNow = Math.min(Math.max(0, config.keptLeftover ?? 0), Math.max(0, resto.realResto));
  if (untracked <= 0 && keptNow <= 0) return null;

  function save() {
    if (!config) return;
    setMonthConfig(config.year, config.month, { keptLeftover: kept > 0 ? kept : undefined });
    setEditing(false);
  }

  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm px-5 py-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
            <HelpCircle size={15} className="text-slate-500 dark:text-slate-400" />
            {t('untracked.title')}
          </h3>
          <p className="text-xs text-slate-400 dark:text-slate-500 mt-1 max-w-xl">{t('untracked.hint')}</p>
        </div>
        <div className="text-right">
          <div className="text-lg font-bold tabular-nums text-slate-700 dark:text-slate-200">{formatBRL(untracked)}</div>
          {keptNow > 0 && (
            <div className="text-xs text-emerald-600 dark:text-emerald-400">{t('untracked.keptShort', { amount: formatBRL(keptNow) })}</div>
          )}
        </div>
      </div>
      {editing ? (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <label className="text-xs text-slate-500 dark:text-slate-400">{t('untracked.keptLabel')}</label>
          <AmountInput
            value={kept}
            onChange={setKept}
            aria-label={t('untracked.keptLabel')}
            className="w-36 px-2 py-1 text-sm rounded-lg border border-slate-200 dark:border-slate-700 dark:text-slate-100 dark:bg-slate-800"
          />
          <button onClick={save} className="px-3 py-1 text-xs font-medium rounded-lg bg-emerald-600 text-white hover:bg-emerald-700">
            {t('untracked.save')}
          </button>
          <button onClick={() => setEditing(false)} className="px-3 py-1 text-xs rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800">
            {t('untracked.cancel')}
          </button>
        </div>
      ) : (
        <button onClick={() => { setKept(config.keptLeftover ?? 0); setEditing(true); }} className="mt-2 text-xs text-blue-600 dark:text-blue-400 hover:underline">
          {t('untracked.editKept')}
        </button>
      )}
    </div>
  );
}
