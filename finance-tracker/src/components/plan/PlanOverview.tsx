import { totalStatus, type CategoryPlan } from '../../selectors/categoryPlan';
import { formatBRL, formatPercent } from '../../utils/formatters';
import { LimitBar } from './LimitBar';
import { STATUS_BAR, STATUS_TEXT } from './planUi';
import { t } from '../../i18n';

/** All the limits as one: how much of them is used, and what that leaves of the income. */
export function PlanOverview({ plan, incomeLeft }: { plan: CategoryPlan; incomeLeft?: number }) {
  const status = totalStatus(plan);
  const left = plan.limit - plan.used;
  const legend = [
    { cls: STATUS_BAR[status], text: t('limits.spent', { amount: formatBRL(plan.spent) }) },
    { cls: `${STATUS_BAR[status]} bg-stripes`, text: t('limits.toPay', { amount: formatBRL(plan.toPay) }) },
  ];
  return (
    <section aria-label={t('limits.general')} className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl shadow-sm p-4 sm:p-5 mb-5">
      <div className="flex items-end justify-between flex-wrap gap-x-4 gap-y-1">
        <div>
          <h2 className="text-xs text-slate-500 dark:text-slate-400">{t('limits.general')}</h2>
          <p className="tabular-nums">
            <span className="text-2xl font-bold text-slate-800 dark:text-slate-100">{formatBRL(plan.used)}</span>{' '}
            <span className="text-sm text-slate-500 dark:text-slate-400">{t('limits.of', { amount: formatBRL(plan.limit) })}</span>
          </p>
        </div>
        <p className={`text-lg font-bold tabular-nums ${STATUS_TEXT[status]}`}>
          {left < 0 ? t('limits.over', { amount: formatBRL(-left) }) : t('limits.left', { amount: formatBRL(left) })}
        </p>
      </div>
      <div className="flex items-center gap-3 mt-3">
        <LimitBar line={{ ...plan, status }} className="h-4 flex-1" />
        {plan.limit > 0 && <span className={`text-sm font-bold tabular-nums ${STATUS_TEXT[status]}`}>{formatPercent(plan.used, plan.limit)}</span>}
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 mt-2.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
        {legend.map((l) => (
          <span key={l.text} className="inline-flex items-center gap-1.5"><i className={`w-2.5 h-2.5 rounded-sm ${l.cls}`} />{l.text}</span>
        ))}
        {plan.outside > 0 && <span>{t('limits.outside', { amount: formatBRL(plan.outside) })}</span>}
        {incomeLeft !== undefined && (
          <span title={t('limits.incomeHint')} className={incomeLeft < 0 ? 'text-red-600 dark:text-red-400' : ''}>
            {incomeLeft < 0 ? t('limits.incomeShort', { amount: formatBRL(-incomeLeft) }) : t('limits.incomeLeft', { amount: formatBRL(incomeLeft) })}
          </span>
        )}
      </div>
    </section>
  );
}
