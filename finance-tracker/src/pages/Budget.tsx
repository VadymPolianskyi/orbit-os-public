import { useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { MonthDetail } from '../components/budget/MonthDetail';
import { YearSummaryTable } from '../components/budget/YearSummaryTable';
import { useCategoryStore } from '../store/categoryStore';
import { useFinancialStore } from '../store/financialStore';
import { getCurrentYearMonth, yearRange, monthsInYear } from '../utils/dateUtils';
import { t } from '../i18n';
import { lazyChart } from '../shell/lazyChart';

const MonthlySpendingByCategoryChart = lazyChart(() => import('../components/insights/MonthlySpendingByCategoryChart'), 'MonthlySpendingByCategoryChart', 320);

export function Budget() {
  const { year: cy } = getCurrentYearMonth();
  const [year, setYear] = useState(cy);
  const [filterCategoryIds, setFilterCategoryIds] = useState<string[]>([]);
  const years = yearRange(2024);
  const { categories } = useCategoryStore();
  const { getEntriesForYear } = useFinancialStore();
  const monthRefs = useRef<Record<number, HTMLDivElement | null>>({});

  function scrollToMonth(month: number) {
    monthRefs.current[month]?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function toggleCategory(id: string) {
    setFilterCategoryIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  return (
    <div>
      <div className="flex items-center justify-between flex-wrap gap-3 mb-5">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100">{t('bbudget.title')}</h1>
          <p className="text-slate-500 dark:text-slate-400 text-sm mt-0.5">{t('bbudget.subtitle')}</p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => setYear((y) => Math.max(years[0], y - 1))} className="p-2 hover:bg-white hover:dark:bg-slate-900 hover:shadow-sm border border-transparent hover:border-slate-200 hover:dark:border-slate-700 rounded-xl transition-all">
            <ChevronLeft size={16} className="text-slate-500 dark:text-slate-400" />
          </button>
          <select value={year} onChange={(e) => setYear(Number(e.target.value))} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-blue-500">
            {years.map((y) => <option key={y} value={y}>{y}</option>)}
          </select>
          <button onClick={() => setYear((y) => Math.min(years[years.length - 1], y + 1))} className="p-2 hover:bg-white hover:dark:bg-slate-900 hover:shadow-sm border border-transparent hover:border-slate-200 hover:dark:border-slate-700 rounded-xl transition-all">
            <ChevronRight size={16} className="text-slate-500 dark:text-slate-400" />
          </button>
        </div>
      </div>

      {/* Category filter chips */}
      {/* On a phone the chips are one row that scrolls sideways: wrapped, they filled the whole
          first screen. */}
      <div className="flex flex-nowrap overflow-x-auto sm:flex-wrap gap-1.5 mb-5 -mx-3 px-3 sm:mx-0 sm:px-0">
        <button
          onClick={() => setFilterCategoryIds([])}
          className={`shrink-0 whitespace-nowrap text-xs px-3 py-1.5 rounded-full border font-medium transition-colors ${
            filterCategoryIds.length === 0
              ? 'bg-slate-800 text-white border-slate-800'
              : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 hover:dark:bg-slate-800/50'
          }`}
        >
          {t('bbudget.all')}
        </button>
        {categories.map((cat) => {
          const active = filterCategoryIds.includes(cat.id);
          return (
            <button
              key={cat.id}
              onClick={() => toggleCategory(cat.id)}
              className={`shrink-0 whitespace-nowrap text-xs px-3 py-1.5 rounded-full border font-medium transition-colors ${active ? 'text-white border-transparent' : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 hover:bg-slate-50 hover:dark:bg-slate-800/50'}`}
              style={active ? { backgroundColor: cat.color } : { color: cat.color }}
            >
              {cat.icon} {cat.name}
            </button>
          );
        })}
      </div>

      {/* Where the money actually goes, month by month. Real spending only
          (isPaid) — this answers "where did the money go", not "where was it
          planned to go" — and card faturas are dropped so their charges aren't
          counted twice against the bill entry that settles them. */}
      {/* Hidden on phones: twelve stacked bars in 360px say little, and the months below are
          what you open the page for there. */}
      <div className="hidden md:block">
        <MonthlySpendingByCategoryChart
          entries={getEntriesForYear(year).filter((e) => e.isPaid && !e.linkedCreditCardId)}
          categories={categories}
          year={year}
        />
      </div>

      {/* Year overview */}
      <YearSummaryTable year={year} onMonthClick={scrollToMonth} />

      {/* Month accordions */}
      <div className="space-y-2">
        {monthsInYear().map((month) => (
          <div key={`${year}-${month}`} ref={(el) => { monthRefs.current[month] = el; }}>
            <MonthDetail
              year={year}
              month={month}
              defaultOpen={month === getCurrentYearMonth().month && year === getCurrentYearMonth().year}
              filterCategoryIds={filterCategoryIds}
            />
          </div>
        ))}
      </div>
    </div>
  );
}
