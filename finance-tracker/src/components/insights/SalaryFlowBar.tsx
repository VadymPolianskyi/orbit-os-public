import { formatBRL } from '../../utils/formatters';
import type { MonthResto } from '../../selectors/monthSelectors';
import { t } from '../../i18n';

interface Segment {
  key: string;
  label: string;
  value: number; // centavos
  color: string;
}

/**
 * Visualizes "where the whole salary went" for one month as a single
 * proportional bar. Segment values are picked to always sum exactly to
 * `effectiveSalary`: once salary has landed, that's real paid-so-far +
 * still-due amounts (`paidOrPlanned...`, matching realResto's own math);
 * before that, it's the plan (matching projectedResto's own math). Mixing
 * the two would make the bar's segments not add up to its own total.
 */
export function SalaryFlowBar({ resto }: { resto: MonthResto }) {
  const usingReal = resto.actualSalary !== undefined;
  // A fatura a caixinha already paid/holds the money for (caixinhaNet < 0) left
  // the account in an earlier month, so it isn't this month's spending; money
  // guardado this month (caixinhaNet > 0) is its own slice.
  const spending = (usingReal ? resto.paidOrPlanned : resto.planned) + Math.min(0, resto.caixinhaNet);
  const caixinha = Math.max(0, resto.caixinhaNet);
  const savings = usingReal ? resto.paidOrPlannedSavings : resto.plannedSavings;
  const quick = resto.quickSpent;
  const leftover = resto.resto;

  if (!resto.hasSalary && spending === 0 && quick === 0) {
    return (
      <div className="flex items-center justify-center h-16 text-slate-400 dark:text-slate-500 text-sm">
        {t('insights.sfb.empty')}
      </div>
    );
  }

  const segments: Segment[] = [
    { key: 'spending', label: t('insights.sfb.planned'), value: spending, color: '#3b82f6' },
    { key: 'quick', label: t('dash.lineAvulso'), value: quick, color: '#f59e0b' },
    { key: 'savings', label: t('budgetA.year.savings'), value: savings, color: '#8b5cf6' },
    { key: 'caixinha', label: t('insights.sfb.caixinhas'), value: caixinha, color: '#0ea5e9' },
    { key: 'leftover', label: t('dash.left'), value: Math.max(0, leftover), color: '#10b981' },
  ].filter((s) => s.value > 0);

  const overspent = leftover < 0;
  // When overspent there's no "leftover" slice to make the bar sum to the
  // salary — scale against total outflow instead so the bar still fills up,
  // and call the overshoot out separately below.
  const scale = overspent ? spending + quick + savings + caixinha : resto.effectiveSalary || 1;
  const savingsRate = resto.effectiveSalary > 0 ? Math.round((savings / resto.effectiveSalary) * 100) : 0;

  return (
    <div>
      <div className="flex items-center justify-between mb-2">
        <span className="text-xs text-slate-400 dark:text-slate-500">
          {t('budgetA.year.salary')}: <span className="font-semibold text-slate-600 dark:text-slate-300">{formatBRL(resto.effectiveSalary)}</span>
        </span>
        {savings > 0 && (
          <span className="text-xs text-slate-400 dark:text-slate-500">
            {t('insights.sfb.rate')} <span className="font-semibold text-violet-600 dark:text-violet-400">{savingsRate}%</span>
          </span>
        )}
      </div>
      <div className="flex h-8 rounded-lg overflow-hidden bg-slate-100 dark:bg-slate-800">
        {segments.map((s) => (
          <div
            key={s.key}
            style={{ width: `${Math.min(100, (s.value / scale) * 100)}%`, backgroundColor: s.color }}
            className="h-full first:rounded-l-lg last:rounded-r-lg transition-all"
            title={`${s.label}: ${formatBRL(s.value)}`}
          />
        ))}
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1.5 mt-3">
        {segments.map((s) => (
          <span key={s.key} className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
            <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: s.color }} />
            {s.label}: <span className="font-medium text-slate-700 dark:text-slate-200">{formatBRL(s.value)}</span>
          </span>
        ))}
        {overspent && (
          <span className="flex items-center gap-1.5 text-xs font-medium text-red-600 dark:text-red-400">
            ⚠ {t('insights.sfb.over', { amount: formatBRL(-leftover) })}
          </span>
        )}
      </div>
    </div>
  );
}
