import type { FlowBasis } from '../../selectors/moneyFlowSelectors';
import { t } from '../../i18n';

export type FlowScope = 'month' | 'all' | number; // number = a year

interface Props {
  scope: FlowScope;
  onScope: (s: FlowScope) => void;
  years: number[];
  monthLabel: string;
  basis?: FlowBasis;
  onBasis?: (b: FlowBasis) => void;
}

const seg = (on: boolean) =>
  `px-3 py-1.5 text-xs font-medium rounded-lg transition-all ${
    on
      ? 'bg-white dark:bg-slate-700 text-slate-800 dark:text-slate-100 shadow-sm'
      : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 hover:dark:text-slate-200'
  }`;

/** Mês | Ano ▾ | Tudo, plus an optional Real | Planejado switch. */
export function FlowPeriodPicker({ scope, onScope, years, monthLabel, basis, onBasis }: Props) {
  const isYear = typeof scope === 'number';
  const thisYear = new Date().getFullYear();
  const yearValue = isYear ? scope : years.includes(thisYear) ? thisYear : years[years.length - 1];
  return (
    <div className="flex items-center gap-2 flex-wrap">
      <div className="flex items-center gap-0.5 bg-slate-100 dark:bg-slate-800 rounded-xl p-1">
        <button type="button" className={seg(scope === 'month')} onClick={() => onScope('month')}>
          {monthLabel}
        </button>
        <div className={`${seg(isYear)} relative flex items-center gap-1 pr-1`}>
          <button type="button" onClick={() => onScope(yearValue)} className="font-medium">
            {t('flow.year')}
          </button>
          <select
            aria-label={t('flow.year')}
            value={yearValue}
            onChange={(e) => onScope(Number(e.target.value))}
            className="bg-transparent text-xs font-semibold outline-none cursor-pointer dark:text-slate-100 dark:bg-transparent"
          >
            {years.map((y) => (
              <option key={y} value={y} className="dark:bg-slate-800">
                {y}
              </option>
            ))}
          </select>
        </div>
        <button type="button" className={seg(scope === 'all')} onClick={() => onScope('all')}>
          {t('flow.all')}
        </button>
      </div>
      {basis && onBasis && (
        <div className="flex items-center gap-0.5 bg-slate-100 dark:bg-slate-800 rounded-xl p-1">
          <button type="button" className={seg(basis === 'real')} onClick={() => onBasis('real')}>
            {t('dash.real')}
          </button>
          <button type="button" className={seg(basis === 'planned')} onClick={() => onBasis('planned')}>
            {t('budgetA.md.planned')}
          </button>
        </div>
      )}
    </div>
  );
}
