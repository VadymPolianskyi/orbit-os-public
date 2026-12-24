import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { LimitForm } from '../components/plan/LimitForm';
import { PlanRow } from '../components/plan/PlanRow';
import { EmptyState } from '../components/shared/EmptyState';
import { useCaixinhaFlow } from '../hooks/useCaixinhaFlow';
import { useCategoryPlan } from '../hooks/useCategoryPlan';
import { useResolvedSavings } from '../hooks/useResolvedSavings';
import { limitedLines, shiftMonth, ymKey, type PlanCategory } from '../selectors/categoryPlan';
import { monthResto } from '../selectors/monthSelectors';
import { useCategoryStore } from '../store/categoryStore';
import { useFinancialStore } from '../store/financialStore';
import { useTemplateStore } from '../store/templateStore';
import { getCurrentYearMonth } from '../utils/dateUtils';
import { formatBRL, monthNameFull } from '../utils/formatters';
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

  const categories = useCategoryStore((s) => s.categories);
  const { getEntriesForMonth, getMonthConfig, generateFromTemplates, generateTaxEntries } = useFinancialStore();
  const [form, setForm] = useState<{ target?: { categoryId: string; subcategoryId?: string } } | null>(null);

  // Like the Dashboard and the Orçamento: a month opened for the first time gets its bills.
  useEffect(() => {
    generateFromTemplates(year, m, useTemplateStore.getState().getTemplatesForMonth(year, m));
    generateTaxEntries(year, m);
  }, [year, m, generateFromTemplates, generateTaxEntries]);

  const plan = useCategoryPlan(year, m);
  const lines = limitedLines(plan);
  const planned = plan.rows.filter((r) => r.limit !== undefined || r.subsLimit > 0);
  const rank = (r: PlanCategory) => lines.findIndex((l) => l.categoryId === r.categoryId);
  planned.sort((a, b) => rank(a) - rank(b));
  const rest = plan.rows.filter((r) => !planned.includes(r)).sort((a, b) => b.used - a.used || b.average - a.average);

  const savings = useResolvedSavings().filter((s) => s.year === year && s.month === m);
  const caixinhaFlow = useCaixinhaFlow();
  const resto = monthResto(getMonthConfig(year, m), getEntriesForMonth(year, m), savings, caixinhaFlow(year, m).net);
  const saving = resto.actualSalary !== undefined ? resto.paidOrPlannedSavings : resto.plannedSavings;
  const incomeLeft = resto.effectiveSalary - plan.ifAllUsed - saving;
  const left = plan.limit - plan.used;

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
  const newButton = !isPast && (
    <button
      type="button"
      onClick={() => setForm({})}
      className="flex items-center gap-2 bg-blue-600 text-white px-4 py-2 rounded-xl text-sm font-medium whitespace-nowrap hover:bg-blue-700 transition-colors"
    >
      <Plus size={15} /> {t('limits.new')}
    </button>
  );

  const list = (rows: PlanCategory[]) => (
    <ul className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl shadow-sm divide-y divide-slate-100 dark:divide-slate-800">
      {rows.map((r) => (
        <PlanRow
          key={`${key}-${r.categoryId}`}
          row={r}
          category={categories.find((c) => c.id === r.categoryId)!}
          month={month}
          onEdit={isPast ? undefined : (target) => setForm({ target })}
        />
      ))}
    </ul>
  );
  const heading = 'text-sm font-semibold text-slate-700 dark:text-slate-200 mb-2';

  return (
    <div>
      <div className="flex items-start justify-between flex-wrap gap-3 mb-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100">{t('limits.title')}</h1>
          <p className="text-slate-500 dark:text-slate-400 text-sm mt-0.5">{t('limits.subtitle')}</p>
        </div>
        {newButton}
      </div>

      <div className="flex items-center flex-wrap gap-2 mb-5">
        <div className="flex items-center gap-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-2 py-1">
          <button type="button" onClick={() => show(shiftMonth(month, -1))} aria-label={t('limits.prev')} className={nav}><ChevronLeft size={16} /></button>
          <span className="text-sm font-medium text-slate-700 dark:text-slate-200 min-w-[112px] text-center">{monthNameFull(m)}/{year}</span>
          <button type="button" onClick={() => show(shiftMonth(month, 1))} aria-label={t('limits.next')} className={nav}><ChevronRight size={16} /></button>
        </div>
        {chip(today, t('limits.thisMonth'))}
        {chip(next, t('limits.nextMonth'))}
      </div>

      {isPast && <p className="mb-4 text-xs text-slate-500 dark:text-slate-400">{t('limits.pastNote')}</p>}

      {planned.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl shadow-sm mb-6">
          <EmptyState icon="🎯" title={t('limits.emptyTitle')} description={isPast ? undefined : t('limits.emptyDesc')} action={newButton || undefined} />
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-6">
            <Card label={t('limits.cardLimit')} value={formatBRL(plan.limit)} hint={t('limits.cardLimitHint', { count: lines.length })} />
            <Card label={t('limits.cardUsed')} value={formatBRL(plan.used)} hint={t('limits.cardUsedHint')} />
            <Card
              label={left < 0 ? t('limits.cardOver') : t('limits.cardLeft')}
              value={formatBRL(Math.abs(left))}
              hint={plan.outside > 0 ? t('limits.cardOutside', { amount: formatBRL(plan.outside) }) : undefined}
              cls={left < 0 ? 'text-red-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400'}
            />
            <Card
              label={t('limits.cardIncome')}
              value={resto.effectiveSalary > 0 ? formatBRL(incomeLeft) : '—'}
              hint={resto.effectiveSalary > 0 ? t('limits.cardIncomeHint') : t('limits.noSalary')}
              cls={resto.effectiveSalary > 0 && incomeLeft < 0 ? 'text-red-600 dark:text-red-400' : undefined}
            />
          </div>
          <section className="mb-6">
            <h2 className={heading}>{t('limits.withPlan')}</h2>
            {list(planned)}
          </section>
        </>
      )}

      {rest.length > 0 && (
        <section>
          <h2 className={heading}>{t('limits.withoutPlan')}</h2>
          {list(rest)}
        </section>
      )}

      {form && <LimitForm month={month} plan={plan} target={form.target} onClose={() => setForm(null)} />}
    </div>
  );
}

function Card({ label, value, hint, cls = 'text-slate-800 dark:text-slate-100' }: { label: string; value: string; hint?: string; cls?: string }) {
  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-4 shadow-sm">
      <div className="text-xs text-slate-400 dark:text-slate-500 mb-1">{label}</div>
      <div className={`text-lg font-bold tabular-nums ${cls}`}>{value}</div>
      {hint && <div className="text-xs text-slate-400 dark:text-slate-500 mt-1">{hint}</div>}
    </div>
  );
}
