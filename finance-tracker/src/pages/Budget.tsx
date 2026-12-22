import { useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { MonthList, type MonthListHandle } from '../components/budget/MonthList';
import { WhereMoneyGoes } from '../components/budget/WhereMoneyGoes';
import { spendingYear } from '../selectors/spendingYear';
import { useCategoryStore } from '../store/categoryStore';
import { useCreditCardStore } from '../store/creditCardStore';
import { useFinancialStore } from '../store/financialStore';
import { getCurrentYearMonth, yearRange } from '../utils/dateUtils';
import { t } from '../i18n';

export function Budget() {
  const { year: cy } = getCurrentYearMonth();
  const [year, setYear] = useState(cy);
  const [filterCategoryIds, setFilterCategoryIds] = useState<string[]>([]);
  const years = yearRange(2024);
  const { categories } = useCategoryStore();
  const entries = useFinancialStore((s) => s.entries);
  const cards = useCreditCardStore((s) => s.cards);
  const spending = useMemo(() => spendingYear(entries, year, getCurrentYearMonth(), cards), [entries, year, cards]);
  const listRef = useRef<MonthListHandle>(null);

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

      <WhereMoneyGoes
        key={`where-${year}`}
        data={spending}
        categories={categories}
        year={year}
        selectedIds={filterCategoryIds}
        onToggleCategory={toggleCategory}
        onOpenMonth={(month) => listRef.current?.openMonth(month)}
      />

      <MonthList
        key={`months-${year}`}
        ref={listRef}
        year={year}
        spending={spending}
        filterCategoryIds={filterCategoryIds}
        onToggleCategory={toggleCategory}
        onClearFilter={() => setFilterCategoryIds([])}
      />
    </div>
  );
}
