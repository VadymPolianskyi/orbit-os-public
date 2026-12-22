import { useImperativeHandle, useRef, useState, type ReactNode, type Ref } from 'react';
import { Check, ChevronDown, X } from 'lucide-react';
import { useFinancialStore } from '../../store/financialStore';
import { useCategoryStore } from '../../store/categoryStore';
import { useResolvedSavings } from '../../hooks/useResolvedSavings';
import { useCaixinhaFlow } from '../../hooks/useCaixinhaFlow';
import { monthResto, plannedBoardEntries } from '../../selectors/monthSelectors';
import { budgetYearTotals, type BudgetMonthRow } from '../../selectors/budgetYear';
import type { SpendingYear } from '../../selectors/spendingYear';
import { formatBRL, monthNameFull } from '../../utils/formatters';
import { getCurrentYearMonth, monthsInYear } from '../../utils/dateUtils';
import { MonthDetail } from './MonthDetail';
import { t } from '../../i18n';

// One grid for the header, the year line and every month, so the figures read down a column.
const COLS = 'grid items-center gap-x-3 grid-cols-[minmax(0,1fr)_auto_1.25rem] sm:grid-cols-[minmax(6rem,1fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_4.5rem_1.25rem] xl:grid-cols-[minmax(7rem,1fr)_minmax(0,1fr)_minmax(0,1.7fr)_minmax(0,1fr)_minmax(0,1fr)_4.5rem_1.25rem] px-3 sm:px-5';
const SUB = 'block text-[11px] font-normal text-slate-500 dark:text-slate-400';
const MUTED = 'text-slate-500 dark:text-slate-400';
const NONE = <span className="text-slate-300 dark:text-slate-600">—</span>;

export interface MonthListHandle {
  /** Opens a month and scrolls to it. */
  openMonth: (month: number) => void;
}

interface Props {
  ref?: Ref<MonthListHandle>;
  year: number;
  spending: SpendingYear;
  filterCategoryIds: string[];
  onToggleCategory: (id: string) => void;
  onClearFilter: () => void;
}

/**
 * The months of the year, one row each: salary, spent, saved, left over, bills paid. A row
 * opens in place into the month's lançamentos (MonthDetail). It replaced a year table and a
 * separate list of month accordions that showed the same figures twice.
 */
export function MonthList({ ref, year, spending, filterCategoryIds, onToggleCategory, onClearFilter }: Props) {
  const { getEntriesForMonth, getMonthConfig } = useFinancialStore();
  const { categories } = useCategoryStore();
  const resolvedSavings = useResolvedSavings();
  const caixinhaFlow = useCaixinhaFlow();
  const today = getCurrentYearMonth();
  const [open, setOpen] = useState<Set<number>>(() => new Set(year === today.year ? [today.month] : []));
  const refs = useRef<Record<number, HTMLDivElement | null>>({});

  useImperativeHandle(ref, () => ({
    openMonth(month) {
      setOpen((prev) => new Set(prev).add(month));
      requestAnimationFrame(() => refs.current[month]?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    },
  }));

  function toggle(month: number) {
    setOpen((prev) => {
      const next = new Set(prev);
      if (!next.delete(month)) next.add(month);
      return next;
    });
  }

  const filtered = filterCategoryIds.length > 0;
  const rows: BudgetMonthRow[] = monthsInYear().map((month) => {
    const entries = getEntriesForMonth(year, month);
    const savings = resolvedSavings.filter((s) => s.year === year && s.month === month);
    const board = plannedBoardEntries(entries).filter((e) => !filtered || filterCategoryIds.includes(e.categoryId));
    return {
      month,
      ...monthResto(getMonthConfig(year, month), entries, savings, caixinhaFlow(year, month).net),
      paidCount: board.filter((e) => e.isPaid).length,
      entryCount: board.length,
    };
  });
  const totals = budgetYearTotals(rows);

  // With a filter on, "Gasto" is those categories only, the same figure as the panel above.
  const picked = spending.rows.filter((r) => filterCategoryIds.includes(r.categoryId));
  const pickedIn = (month: number) => {
    const real = spending.basis === 'real' ? picked.reduce((s, r) => s + r.monthly[month - 1], 0) : 0;
    return { real, planned: picked.reduce((s, r) => s + r.plannedMonthly[month - 1], 0) };
  };
  const pickedYear = monthsInYear().map(pickedIn).reduce((a, b) => ({ real: a.real + b.real, planned: a.planned + b.planned }), { real: 0, planned: 0 });

  function cells(r: Omit<typeof totals, 'resto'> & { resto: number | undefined }, pick: { real: number; planned: number }) {
    return {
      salary: <SalaryCell planned={r.plannedSalary} actual={r.actualSalary} />,
      spent: filtered
        ? <SpentCell spent={pick.real} planned={pick.planned} quickSpent={0} />
        : <SpentCell spent={r.spent} planned={r.planned} quickSpent={r.quickSpent} />,
      savings: <SavingsCell planned={r.plannedSavings} paid={r.paidSavings} />,
      resto: r.resto === undefined ? NONE : (
        <span className={`font-semibold ${r.resto >= 0 ? 'text-violet-600 dark:text-violet-400' : 'text-red-500 dark:text-red-400'}`}>
          {r.resto >= 0 ? '+' : ''}{formatBRL(r.resto)}
        </span>
      ),
      paid: <PaidCell paid={r.paidCount} total={r.entryCount} />,
    };
  }

  return (
    <section className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl shadow-sm overflow-hidden">
      <div className="flex items-center justify-between gap-x-4 gap-y-2 flex-wrap px-3 sm:px-5 py-3">
        <h2 className="text-base font-semibold text-slate-800 dark:text-slate-100">{t('budgetA.list.title', { year })}</h2>
        <div className="flex items-center gap-2 flex-wrap text-xs">
          {filtered && (
            <>
              <span className={MUTED}>{t('budgetA.list.showing')}</span>
              {filterCategoryIds.map((id) => {
                const cat = categories.find((c) => c.id === id);
                const name = cat?.name ?? t('budgetA.md.other');
                return (
                  <button
                    key={id}
                    onClick={() => onToggleCategory(id)}
                    aria-label={t('budgetA.list.remove', { name })}
                    className="flex items-center gap-1 pl-2.5 pr-2 py-1 rounded-full bg-blue-50 dark:bg-blue-400/10 text-blue-700 dark:text-blue-300 font-medium hover:bg-blue-100 hover:dark:bg-blue-400/20"
                  >
                    {cat?.icon} {name} <X size={12} />
                  </button>
                );
              })}
              <button onClick={onClearFilter} className="font-medium text-blue-600 dark:text-blue-400 hover:underline">{t('budgetA.list.clear')}</button>
            </>
          )}
          {open.size > 1 && (
            <button onClick={() => setOpen(new Set())} className={`${MUTED} hover:underline`}>{t('budgetA.list.closeAll')}</button>
          )}
        </div>
      </div>

      <div className={`${COLS} hidden sm:grid py-2 text-right text-xs font-medium ${MUTED} border-y border-slate-100 dark:border-slate-800`}>
        <span className="text-left">{t('budgetA.year.month')}</span>
        <span>{t('budgetA.year.salary')}</span>
        <span>{t('budgetA.list.spent')}</span>
        <span>{t('budgetA.year.savings')}</span>
        <span>{t('budgetA.year.resto')}</span>
        <span>{t('budgetA.year.paid')}</span>
        <span />
      </div>

      <div className="bg-slate-50 dark:bg-slate-800/50 border-t sm:border-t-0 border-slate-100 dark:border-slate-800">
        <Row label={<span className="font-semibold text-slate-800 dark:text-slate-100">{t('budgetA.list.year')}</span>} dimmed={filtered} {...cells(totals, pickedYear)} />
      </div>

      {rows.map((r) => {
        const isOpen = open.has(r.month);
        const isCurrent = year === today.year && r.month === today.month;
        const isPast = year * 12 + r.month < today.year * 12 + today.month;
        const unpaid = r.entryCount - r.paidCount;
        return (
          <div key={r.month} ref={(el) => { refs.current[r.month] = el; }} className="border-t border-slate-100 dark:border-slate-800 scroll-mt-[var(--bar,0px)]">
            <button
              onClick={() => toggle(r.month)}
              aria-expanded={isOpen}
              className={`w-full transition-colors ${isCurrent ? 'bg-blue-50/60 dark:bg-blue-400/10 hover:bg-blue-50 hover:dark:bg-blue-400/20' : isOpen ? 'bg-slate-50 dark:bg-slate-800/40' : 'hover:bg-slate-50 hover:dark:bg-slate-800/40'}`}
            >
              <Row
                label={
                  <>
                    <span className={`font-medium ${isCurrent ? 'text-blue-700 dark:text-blue-400' : 'text-slate-800 dark:text-slate-100'}`}>{monthNameFull(r.month)}</span>
                    {isCurrent && <span className="block text-[11px] text-blue-600 dark:text-blue-400">{t('budgetA.list.inProgress')}</span>}
                    {isPast && unpaid > 0 && <span className="block text-[11px] text-amber-600 dark:text-amber-400">{t('budgetA.list.unpaid', { count: unpaid })}</span>}
                  </>
                }
                dimmed={filtered}
                chevron={<ChevronDown size={16} className={`text-slate-400 dark:text-slate-500 transition-transform ${isOpen ? 'rotate-180' : ''}`} />}
                {...cells({ ...r, spent: r.paid + r.quickSpent, resto: r.hasSalary ? r.resto : undefined }, pickedIn(r.month))}
              />
            </button>
            {isOpen && (
              <div className="border-t border-slate-100 dark:border-slate-800">
                <MonthDetail year={year} month={r.month} filterCategoryIds={filterCategoryIds} />
              </div>
            )}
          </div>
        );
      })}
    </section>
  );
}

/** `dimmed`: a category filter is on, and these columns are still the whole month's. */
function Row({ label, salary, spent, savings, resto, paid, chevron, dimmed }: {
  label: ReactNode;
  salary: ReactNode;
  spent: ReactNode;
  savings: ReactNode;
  resto: ReactNode;
  paid: ReactNode;
  chevron?: ReactNode;
  dimmed: boolean;
}) {
  const whole = dimmed ? 'opacity-40' : '';
  return (
    <span className={`${COLS} py-2.5 text-sm text-right tabular-nums leading-tight`}>
      <span className="text-left min-w-0">{label}</span>
      <span className={`hidden sm:block ${whole}`}>{salary}</span>
      <span>{spent}</span>
      <span className={`hidden sm:block ${whole}`}>{savings}</span>
      <span className={`hidden sm:block ${whole}`}>{resto}</span>
      <span className="hidden sm:block">{paid}</span>
      <span className="row-span-2 sm:row-span-1">{chevron}</span>
      {/* Phone: the left over goes under the spending. */}
      <span className={`sm:hidden col-start-2 mt-1 ${whole}`}>{resto}</span>
    </span>
  );
}

function SalaryCell({ planned, actual }: { planned: number; actual: number | undefined }) {
  if (actual === undefined) return planned > 0 ? <span className={MUTED}>{formatBRL(planned)}</span> : NONE;
  return (
    <>
      <span className="font-medium text-emerald-600 dark:text-emerald-400">{formatBRL(actual)}</span>
      {planned > 0 && planned !== actual && <span className={SUB}>{t('budgetA.list.plan', { amount: formatBRL(planned) })}</span>}
    </>
  );
}

function SpentCell({ spent, planned, quickSpent }: { spent: number; planned: number; quickSpent: number }) {
  if (spent === 0) return planned > 0 ? <span className={MUTED}>{formatBRL(planned)}</span> : NONE;
  return (
    <>
      <span className="font-medium text-slate-800 dark:text-slate-100">{formatBRL(spent)}</span>
      {/* One line on a wide screen; on a phone only the plan, the avulsos are inside the month. */}
      <span className="block xl:flex xl:justify-end xl:gap-2.5">
        {planned > 0 && planned !== spent && <span className={SUB}>{t('budgetA.list.plan', { amount: formatBRL(planned) })}</span>}
        {quickSpent > 0 && <span className={`${SUB} max-sm:hidden`}>{t('budgetA.list.oneOff', { amount: formatBRL(quickSpent) })}</span>}
      </span>
    </>
  );
}

function SavingsCell({ planned, paid }: { planned: number; paid: number }) {
  if (paid === 0) return planned > 0 ? <span className={MUTED}>{formatBRL(planned)}</span> : NONE;
  return (
    <>
      <span className="font-medium text-blue-600 dark:text-blue-400">{formatBRL(paid)}</span>
      {planned > 0 && planned !== paid && <span className={SUB}>{t('budgetA.list.plan', { amount: formatBRL(planned) })}</span>}
    </>
  );
}

function PaidCell({ paid, total }: { paid: number; total: number }) {
  if (total === 0) return NONE;
  return (
    <span className={`inline-flex items-center gap-1 text-xs ${paid === total ? 'text-emerald-600 dark:text-emerald-400' : MUTED}`}>
      {paid === total && <Check size={12} />}
      {paid}/{total}
    </span>
  );
}
