import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { LimitForm } from '../components/plan/LimitForm';
import { PlanOverview } from '../components/plan/PlanOverview';
import { PlanTable, type LimitTarget } from '../components/plan/PlanTable';
import { useCaixinhaFlow } from '../hooks/useCaixinhaFlow';
import { useCategoryPlan } from '../hooks/useCategoryPlan';
import { useResolvedSavings } from '../hooks/useResolvedSavings';
import { limitedLines, shiftMonth, ymKey } from '../selectors/categoryPlan';
import { monthResto } from '../selectors/monthSelectors';
import { useFinancialStore } from '../store/financialStore';
import { useTemplateStore } from '../store/templateStore';
import { getCurrentYearMonth } from '../utils/dateUtils';
import { monthNameFull } from '../utils/formatters';
import { parseYearMonth } from '../utils/yearMonthParam';
import { t } from '../i18n';

/**
 * Plano por categoria: how much to spend at most on each category (or subcategory), and what
 * is left of it once what was spent and what is planned on the board are in.
 */
export function CategoryPlan() {
  const [params, setParams] = useSearchParams();
  const month = parseYearMonth(params.get('ym'));
  const { year, month: m } = month;
  const today = getCurrentYearMonth();
  const key = ymKey(month);
  const isPast = key < ymKey(today);
  const show = (x: typeof month) => setParams(ymKey(x) === ymKey(today) ? {} : { ym: ymKey(x) }, { replace: true });

  const { getEntriesForMonth, getMonthConfig, generateFromTemplates, generateTaxEntries } = useFinancialStore();
  const [form, setForm] = useState<LimitTarget | null>(null);

  // Like the Dashboard and the Orçamento: a month opened for the first time gets its bills.
  useEffect(() => {
    generateFromTemplates(year, m, useTemplateStore.getState().getTemplatesForMonth(year, m));
    generateTaxEntries(year, m);
  }, [year, m, generateFromTemplates, generateTaxEntries]);

  const plan = useCategoryPlan(year, m);
  const savings = useResolvedSavings().filter((s) => s.year === year && s.month === m);
  const caixinhaFlow = useCaixinhaFlow();
  const resto = monthResto(getMonthConfig(year, m), getEntriesForMonth(year, m), savings, caixinhaFlow(year, m).net);
  const saving = resto.actualSalary !== undefined ? resto.paidOrPlannedSavings : resto.plannedSavings;
  const incomeLeft = resto.effectiveSalary - plan.ifAllUsed - saving;

  const next = shiftMonth(today, 1);
  const chip = (x: typeof month, text: string) => (
    <button
      type="button"
      onClick={() => show(x)}
      aria-pressed={ymKey(x) === key}
      className={`rounded-full border px-3 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
        ymKey(x) === key
          ? 'border-blue-500 bg-blue-50 text-blue-700 dark:border-blue-400 dark:bg-blue-400/10 dark:text-blue-300'
          : 'border-slate-200 text-slate-600 hover:bg-white dark:border-slate-700 dark:text-slate-300 hover:dark:bg-slate-900'
      }`}
    >
      {text}
    </button>
  );
  const nav = 'p-1 hover:bg-slate-100 hover:dark:bg-slate-800 rounded-lg transition-colors text-slate-500 dark:text-slate-400';

  return (
    <div>
      <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100 mb-3">{t('limits.title')}</h1>

      <div className="flex items-center flex-wrap gap-2 mb-4">
        <div className="flex items-center gap-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-2 py-1">
          <button type="button" onClick={() => show(shiftMonth(month, -1))} aria-label={t('limits.prev')} className={nav}><ChevronLeft size={16} /></button>
          <span className="text-sm font-medium text-slate-700 dark:text-slate-200 min-w-[112px] text-center">{monthNameFull(m)}/{year}</span>
          <button type="button" onClick={() => show(shiftMonth(month, 1))} aria-label={t('limits.next')} className={nav}><ChevronRight size={16} /></button>
        </div>
        {chip(today, t('limits.thisMonth'))}
        {chip(next, t('limits.nextMonth'))}
      </div>

      {isPast && <p className="mb-4 text-xs text-slate-500 dark:text-slate-400">{t('limits.pastNote')}</p>}

      {limitedLines(plan).length > 0
        ? <PlanOverview plan={plan} incomeLeft={resto.effectiveSalary > 0 ? incomeLeft : undefined} />
        : !isPast && <p className="mb-4 text-sm text-slate-500 dark:text-slate-400">{t('limits.empty')}</p>}

      <PlanTable key={key} plan={plan} month={month} readOnly={isPast} onOptions={setForm} />

      {form && <LimitForm month={month} plan={plan} target={form} onClose={() => setForm(null)} />}
    </div>
  );
}
