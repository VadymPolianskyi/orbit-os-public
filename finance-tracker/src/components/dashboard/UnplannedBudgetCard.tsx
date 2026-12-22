import { CalendarClock } from 'lucide-react';
import { formatBRL } from '../../utils/formatters';
import type { UnplannedBudgetPlan } from '../../selectors/monthSelectors';
import { t } from '../../i18n';

interface Props {
  plan: UnplannedBudgetPlan;
  hasSalary: boolean;
}

/**
 * Current-month-only card: takes "Resto" (what's left after planned spending +
 * savings, already net of ad-hoc spending so far) and turns it into a daily/weekly
 * spending plan for whatever's still unplanned this month.
 */
export function UnplannedBudgetCard({ plan, hasSalary }: Props) {
  if (!hasSalary) return null;

  const isOver = plan.remaining < 0;
  const pctSpent = plan.totalAvailable > 0
    ? Math.min(100, Math.round((plan.spent / plan.totalAvailable) * 100))
    : plan.spent > 0 ? 100 : 0;

  const amountCls = isOver ? 'text-red-600 dark:text-red-400' : 'text-amber-600 dark:text-amber-400';

  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm overflow-hidden">
      <div className="px-5 pt-4 flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5">
        <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
          <CalendarClock size={15} className="text-amber-500 dark:text-amber-400" />
          {t('dash.unplannedTitle')}
        </h3>
        <span className="text-xs text-slate-400 dark:text-slate-500">
          {t('dash.usedOf', { spent: formatBRL(plan.spent), total: formatBRL(plan.totalAvailable) })}
        </span>
      </div>

      <div className="px-5 pt-2 pb-1">
        <div className="h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
          <div
            className={`h-full rounded-full transition-all ${isOver ? 'bg-red-400' : 'bg-amber-400'}`}
            style={{ width: `${pctSpent}%` }}
          />
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-y-3 md:gap-y-0 md:divide-x divide-slate-100 dark:divide-slate-800">
        <div className="px-4 sm:px-5 py-3">
          <div className="text-xs text-slate-400 dark:text-slate-500 font-medium uppercase tracking-wide mb-1">
            {t('dash.stillHave')}
          </div>
          <div className={`text-lg font-bold tabular-nums ${amountCls}`}>
            {isOver ? '−' : ''}{formatBRL(Math.abs(plan.remaining))}
          </div>
          {isOver && <div className="text-xs text-red-400 mt-0.5">{t('dash.over')}</div>}
        </div>

        <div className="px-4 sm:px-5 py-3">
          <div className="text-xs text-slate-400 dark:text-slate-500 font-medium uppercase tracking-wide mb-1">
            {t('dash.perDay')}
          </div>
          <div className={`text-lg font-bold tabular-nums ${amountCls}`}>
            {isOver ? '−' : ''}{formatBRL(Math.abs(plan.dailyBudget))}
          </div>
        </div>

        <div className="px-4 sm:px-5 py-3">
          <div className="text-xs text-slate-400 dark:text-slate-500 font-medium uppercase tracking-wide mb-1">
            {t('dash.perWeek')}
          </div>
          <div className={`text-lg font-bold tabular-nums ${amountCls}`}>
            {isOver ? '−' : ''}{formatBRL(Math.abs(plan.weeklyBudget))}
          </div>
        </div>

        <div className="px-4 sm:px-5 py-3">
          <div className="text-xs text-slate-400 dark:text-slate-500 font-medium uppercase tracking-wide mb-1">
            {t('dash.untilNextMonth')}
          </div>
          <div className="text-lg font-bold tabular-nums text-slate-700 dark:text-slate-200">
            {t('dash.days', { count: plan.daysRemaining })}
          </div>
        </div>
      </div>
    </div>
  );
}
