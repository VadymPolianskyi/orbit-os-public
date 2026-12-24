import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BarChart3, ChevronLeft, ChevronRight, Plus, Receipt } from 'lucide-react';
import { useFinancialStore } from '../store/financialStore';
import { useTemplateStore } from '../store/templateStore';
import { useResolvedSavings } from '../hooks/useResolvedSavings';
import { DashboardSummary } from '../components/dashboard/DashboardSummary';
import { UntrackedCard } from '../components/dashboard/UntrackedCard';
import { DueThisMonth } from '../components/dashboard/DueThisMonth';
import { SavingsProgress } from '../components/dashboard/SavingsProgress';
import { SalaryModal } from '../components/dashboard/SalaryModal';
import { QuickExpenseForm } from '../components/dashboard/QuickExpenseForm';
import { UnplannedBudgetCard } from '../components/dashboard/UnplannedBudgetCard';
import { EntryForm } from '../components/budget/EntryForm';
import { getCurrentYearMonth, daysRemainingInMonth } from '../utils/dateUtils';
import { monthNameFull } from '../utils/formatters';
import { monthResto, unplannedBudgetPlan, dailyExpectedVsActual } from '../selectors/monthSelectors';
import type { MonthlyEntry } from '../types';
import { useCaixinhaFlow } from '../hooks/useCaixinhaFlow';
import { CaixinhasStrip } from '../components/caixinhas/CaixinhasStrip';
import { PlanStrip } from '../components/plan/PlanStrip';
import { AdvisorStrip } from '../components/advisor/AdvisorStrip';
import { t } from '../i18n';
import { lazyChart } from '../shell/lazyChart';

const MoneyFlowSection = lazyChart(() => import('../components/flow/MoneyFlowSection'), 'MoneyFlowSection', 700);
const ExpectedVsActualChart = lazyChart(() => import('../components/dashboard/ExpectedVsActualChart'), 'ExpectedVsActualChart', 300);

export function Dashboard() {
  const { year: cy, month: cm } = getCurrentYearMonth();
  const [year, setYear] = useState(cy);
  const [month, setMonth] = useState(cm);
  const [showAdd, setShowAdd] = useState(false);
  const [showQuickExpense, setShowQuickExpense] = useState(false);
  const [showSalary, setShowSalary] = useState(false);
  const [showCharts, setShowCharts] = useState(false);

  const { getEntriesForMonth, getMonthConfig, addEntry, generateFromTemplates, generateTaxEntries } = useFinancialStore();
  const resolvedSavings = useResolvedSavings();

  // Generate this month's recurring + tax entries once per month viewed —
  // in an effect, not during render: writing to the store mid-render updated
  // every other subscribed component (ParentBridge, DueThisMonth, …) while
  // React was still rendering this one.
  useEffect(() => {
    generateFromTemplates(year, month, useTemplateStore.getState().getTemplatesForMonth(year, month));
    generateTaxEntries(year, month);
  }, [year, month, generateFromTemplates, generateTaxEntries]);

  const entries = getEntriesForMonth(year, month);
  const config = getMonthConfig(year, month);
  // Real results filled in from the Investment sync / log (see resolveMonthSavings).
  const monthlySavings = resolvedSavings.filter((s) => s.year === year && s.month === month);

  const plannedSavingsTotal = monthlySavings.reduce((s, x) => s + x.plannedAmount, 0);
  const paidSavingsTotal = monthlySavings
    .filter((x) => x.isPaid)
    .reduce((s, x) => s + (x.actualAmount ?? x.plannedAmount), 0);

  function prevMonth() {
    if (month === 1) { setMonth(12); setYear((y) => y - 1); }
    else setMonth((m) => m - 1);
  }

  function nextMonth() {
    if (month === 12) { setMonth(1); setYear((y) => y + 1); }
    else setMonth((m) => m + 1);
  }

  const isCurrentMonth = year === cy && month === cm;
  const isFuture = year > cy || (year === cy && month > cm);
  const isPast = year < cy || (year === cy && month < cm);

  const caixinhaFlow = useCaixinhaFlow();
  const resto = monthResto(config, entries, monthlySavings, caixinhaFlow(year, month).net);
  const unplannedPlan = isCurrentMonth
    ? unplannedBudgetPlan(resto, daysRemainingInMonth(year, month))
    : null;
  const expectedVsActual = dailyExpectedVsActual(entries, year, month);

  const statusBadge = isFuture
    ? { label: t('budgetA.md.planned'), cls: 'bg-violet-50 dark:bg-violet-400/10 text-violet-600 dark:text-violet-400 border-violet-100 dark:border-violet-400/20' }
    : isPast
    ? { label: t('budgetA.md.past'), cls: 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700' }
    : { label: t('dash.page.currentMonth'), cls: 'bg-emerald-50 dark:bg-emerald-400/10 text-emerald-600 dark:text-emerald-400 border-emerald-100 dark:border-emerald-400/20' };

  return (
    <div>
      <div className="relative md:sticky md:top-[var(--bar,0px)] z-20 -mx-3 -mt-3 px-3 pt-3 sm:-mx-6 sm:-mt-6 sm:px-6 sm:pt-6 lg:-mx-8 lg:-mt-8 lg:px-8 lg:pt-8 pb-4 mb-2 bg-slate-50/90 dark:bg-slate-800/90 backdrop-blur-sm border-b border-transparent flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3">
          <div>
            <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100">{monthNameFull(month)} {year}</h1>
            <p className="text-slate-400 dark:text-slate-500 text-sm mt-0.5">{t('dash.page.subtitle')}</p>
          </div>
          <span className={`text-xs font-medium px-2.5 py-1 rounded-full border ${statusBadge.cls}`}>
            {statusBadge.label}
          </span>
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <div className="flex items-center gap-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-2 py-1">
            <button onClick={prevMonth} className="p-1 hover:bg-slate-100 hover:dark:bg-slate-800 rounded-lg transition-colors">
              <ChevronLeft size={16} className="text-slate-500 dark:text-slate-400" />
            </button>
            <span className="text-sm font-medium text-slate-700 dark:text-slate-200 min-w-[36px] text-center">
              {month.toString().padStart(2, '0')}/{year}
            </span>
            <button onClick={nextMonth} className="p-1 hover:bg-slate-100 hover:dark:bg-slate-800 rounded-lg transition-colors">
              <ChevronRight size={16} className="text-slate-500 dark:text-slate-400" />
            </button>
          </div>
          {!isCurrentMonth && (
            <button onClick={() => { setYear(cy); setMonth(cm); }} className="text-xs text-blue-600 dark:text-blue-400 hover:underline px-2">
              {t('dash.today')}
            </button>
          )}
          <Link
            to="/spending"
            className="text-xs text-slate-400 dark:text-slate-500 hover:text-emerald-600 hover:dark:text-emerald-400 hover:underline hidden sm:inline"
          >
            {t('dash.page.seeAdhoc')}
          </Link>
          <button
            onClick={() => setShowQuickExpense(true)}
            title={t('dash.page.quickTitle')}
            className="flex-1 sm:flex-none justify-center whitespace-nowrap flex items-center gap-2 bg-emerald-600 text-white px-3 sm:px-4 py-2 rounded-xl text-sm font-medium hover:bg-emerald-700 transition-colors"
          >
            <Receipt size={15} />
            <span className="sm:hidden">{t('dash.register')}</span>
            <span className="hidden sm:inline">{t('dash.logExpense')}</span>
          </button>
          <button
            onClick={() => setShowAdd(true)}
            title={t('dash.page.planTitle')}
            className="flex-1 sm:flex-none justify-center whitespace-nowrap flex items-center gap-2 bg-blue-600 text-white px-3 sm:px-4 py-2 rounded-xl text-sm font-medium hover:bg-blue-700 transition-colors"
          >
            <Plus size={15} />
            {t('dash.page.expense')}
          </button>
        </div>
      </div>

      <DashboardSummary
        entries={entries}
        config={config}
        plannedSavingsTotal={plannedSavingsTotal}
        paidSavingsTotal={paidSavingsTotal}
        resto={resto}
        onEditSalary={() => setShowSalary(true)}
      />

      {isPast && (
        <div className="mt-5">
          <UntrackedCard key={`${year}-${month}`} config={config} resto={resto} />
        </div>
      )}

      {unplannedPlan && (
        <div className="mt-5">
          <UnplannedBudgetCard plan={unplannedPlan} hasSalary={resto.hasSalary} />
        </div>
      )}

      <PlanStrip year={year} month={month} className="mt-5" />

      {isCurrentMonth && <AdvisorStrip />}

      <CaixinhasStrip />

      {/* On a phone "A pagar" and Poupança come before the charts, which fold behind a button:
          stacked in 360px the charts were ~2.600px to scroll past before reaching what's due. */}
      <div className="flex flex-col">
        <div className="order-2 md:order-1">
          <button
            onClick={() => setShowCharts((v) => !v)}
            aria-expanded={showCharts}
            className="md:hidden mt-5 w-full flex items-center justify-center gap-2 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-3 text-sm font-medium text-slate-600 dark:text-slate-300"
          >
            <BarChart3 size={15} />
            {showCharts ? t('dash.page.hideCharts') : t('dash.page.showCharts')}
          </button>
          <div className={showCharts ? '' : 'hidden md:block'}>
            <MoneyFlowSection year={year} month={month} />

            <div className="mt-5 bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-sm">
              <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1">{t('dash.page.evaTitle')}</h3>
              <p className="text-xs text-slate-400 dark:text-slate-500 mb-3">
                {t('dash.page.evaHint')}
              </p>
              <ExpectedVsActualChart data={expectedVsActual} year={year} month={month} />
            </div>
          </div>
        </div>

        <div className="order-1 md:order-2 mt-5 grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="lg:col-span-2">
            <DueThisMonth key={`${year}-${month}`} year={year} month={month} />
          </div>
          <div>
            <SavingsProgress year={year} month={month} />
          </div>
        </div>
      </div>

      {showAdd && (
        <EntryForm
          year={year}
          month={month}
          onSave={(data: Omit<MonthlyEntry, 'id'>) => addEntry(data)}
          onClose={() => setShowAdd(false)}
        />
      )}
      {showQuickExpense && <QuickExpenseForm onClose={() => setShowQuickExpense(false)} />}
      {showSalary && <SalaryModal year={year} month={month} onClose={() => setShowSalary(false)} />}
    </div>
  );
}
