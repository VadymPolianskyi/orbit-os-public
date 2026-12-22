import { Fragment, useEffect, useState } from 'react';
import { Plus, ChevronDown, ChevronUp, Pencil, ArrowUpDown, CreditCard as CardIcon } from 'lucide-react';
import { useFinancialStore } from '../../store/financialStore';
import { useTemplateStore } from '../../store/templateStore';
import { useCategoryStore } from '../../store/categoryStore';
import { useResolvedSavings } from '../../hooks/useResolvedSavings';
import { useCreditCardStore } from '../../store/creditCardStore';
import { splitBoardByCard } from '../../selectors/cardBoardSelectors';
import { useCaixinhaPlan } from '../../hooks/useCaixinhaFlow';
import { EntryTableRow } from './EntryTableRow';
import { EntryForm } from './EntryForm';
import { SalaryModal } from '../dashboard/SalaryModal';
import { formatBRL, monthNameFull } from '../../utils/formatters';
import { totalPlanned, totalPaid, monthResto } from '../../selectors/monthSelectors';
import { categoryTrend, hasPastTrend } from '../../selectors/entryTrendSelectors';
import { getCurrentYearMonth } from '../../utils/dateUtils';
import type { MonthlyEntry, Category } from '../../types';
import { t, locale } from '../../i18n';
import { lazyModal } from '../../shell/lazyChart';

const TrendModal = lazyModal(() => import('./TrendModal'), 'TrendModal');

type SortKey = 'dueDay' | 'amount' | 'name' | 'status';

interface Props {
  year: number;
  month: number;
  defaultOpen?: boolean;
  filterCategoryIds?: string[];
}

export function MonthDetail({ year, month, defaultOpen = false, filterCategoryIds = [] }: Props) {
  const [open, setOpen] = useState(defaultOpen);
  const [showForm, setShowForm] = useState(false);
  const [showSalary, setShowSalary] = useState(false);
  const [sortKey, setSortKey] = useState<SortKey>('dueDay');
  const [sortAsc, setSortAsc] = useState(true);
  // Collapsed category groups (by categoryId)
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(new Set());
  // Card groups start closed (the opposite of categories): open one to see what's on that fatura.
  const [openCards, setOpenCards] = useState<Set<string>>(new Set());
  function toggleCard(key: string) {
    setOpenCards((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  const { entries: rawEntries, getEntriesForMonth, generateFromTemplates, generateTaxEntries, addEntry, getMonthConfig } = useFinancialStore();
  const { getTemplatesForMonth } = useTemplateStore();
  const { categories } = useCategoryStore();
  const resolvedSavings = useResolvedSavings();
  const { getCardById } = useCreditCardStore();
  const { year: cy, month: cm } = getCurrentYearMonth();
  const [trendCategory, setTrendCategory] = useState<Category | null>(null);

  const allEntries = getEntriesForMonth(year, month);
  // Ad-hoc "Registrar gasto" spending is tracked separately (see the Gastos
  // avulsos page) so it doesn't clutter this categorized planning board —
  // still counted in Resto below via monthResto's quickSpent, just not listed here.
  const boardEntries = allEntries.filter((e) => !e.isQuickExpense);
  const entries = filterCategoryIds.length > 0
    ? boardEntries.filter((e) => filterCategoryIds.includes(e.categoryId))
    : boardEntries;
  const config = getMonthConfig(year, month);
  const monthlySavings = resolvedSavings.filter((s) => s.year === year && s.month === month);
  const { plan: caixinhaPlan, flow: caixinhaFlow } = useCaixinhaPlan();
  // What a caixinha already holds for each unpaid fatura/lançamento: shown on its row as a hint.
  const fromCaixinha = (id: string) => caixinhaPlan.coverByEntry.get(id)?.total ?? 0;
  const r = monthResto(config, allEntries, monthlySavings, caixinhaFlow(year, month).net);

  useEffect(() => {
    if (open) {
      generateFromTemplates(year, month, getTemplatesForMonth(year, month));
      generateTaxEntries(year, month);
    }
  }, [open, year, month, generateFromTemplates, generateTaxEntries, getTemplatesForMonth]);

  const plannedSalary = config?.plannedSalary ?? 0;
  const actualSalary = config?.actualSalary;
  const effectiveSalary = actualSalary ?? plannedSalary;

  const plannedSavingsTotal = monthlySavings.reduce((s, x) => s + x.plannedAmount, 0);
  const paidSavingsTotal = monthlySavings.filter((x) => x.isPaid).reduce((s, x) => s + (x.actualAmount ?? x.plannedAmount), 0);
  const planned = totalPlanned(entries);
  const paid = totalPaid(entries);
  const paidCount = entries.filter((e) => e.isPaid).length;

  const isFuture = year > cy || (year === cy && month > cm);
  const isCurrent = year === cy && month === cm;
  const statusBadge = isFuture
    ? { label: t('budgetA.md.planned'), cls: 'bg-violet-50 dark:bg-violet-400/10 text-violet-500 dark:text-violet-400 border-violet-100 dark:border-violet-400/20' }
    : isCurrent
    ? { label: t('budgetA.md.inProgress'), cls: 'bg-blue-50 dark:bg-blue-400/10 text-blue-600 dark:text-blue-400 border-blue-100' }
    : paidCount === entries.length && entries.length > 0
    ? { label: t('budgetA.md.done'), cls: 'bg-emerald-50 dark:bg-emerald-400/10 text-emerald-600 dark:text-emerald-400 border-emerald-100 dark:border-emerald-400/20' }
    : { label: t('budgetA.md.past'), cls: 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700' };

  // Sort comparator applied within each group
  function sortEntries(list: MonthlyEntry[]): MonthlyEntry[] {
    const sorted = [...list].sort((a, b) => {
      let cmp = 0;
      if (sortKey === 'dueDay') cmp = (a.dueDayOfMonth ?? 99) - (b.dueDayOfMonth ?? 99);
      else if (sortKey === 'amount') cmp = a.plannedAmount - b.plannedAmount;
      else if (sortKey === 'name') cmp = a.name.localeCompare(b.name, locale());
      else if (sortKey === 'status') cmp = Number(a.isPaid) - Number(b.isPaid);
      return sortAsc ? cmp : -cmp;
    });
    // Paid always at bottom regardless of sort
    return [...sorted.filter((e) => !e.isPaid), ...sorted.filter((e) => e.isPaid)];
  }

  // Build category groups preserving categories order, then uncategorised last
  function buildGroups(list: MonthlyEntry[]): { category: Category; entries: MonthlyEntry[] }[] {
    const grouped = new Map<string, MonthlyEntry[]>();
    for (const e of list) {
      const key = e.categoryId;
      if (!grouped.has(key)) grouped.set(key, []);
      grouped.get(key)!.push(e);
    }
    const result: { category: Category; entries: MonthlyEntry[] }[] = [];
    // Follow the categories order
    for (const cat of categories) {
      const grpEntries = grouped.get(cat.id);
      if (grpEntries && grpEntries.length > 0) {
        result.push({ category: cat, entries: sortEntries(grpEntries) });
      }
    }
    // Any entries whose category doesn't exist in the store
    for (const [catId, grpEntries] of grouped.entries()) {
      if (!categories.find((c) => c.id === catId)) {
        result.push({ category: { id: catId, name: t('budgetA.md.other'), color: '#6b7280', icon: '📦' }, entries: sortEntries(grpEntries) });
      }
    }
    return result;
  }

  function toggleGroup(catId: string) {
    setCollapsedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(catId)) next.delete(catId);
      else next.add(catId);
      return next;
    });
  }

  function toggleSort(key: SortKey) {
    if (sortKey === key) setSortAsc((v) => !v);
    else { setSortKey(key); setSortAsc(true); }
  }

  function sortIcon(key: SortKey) {
    if (sortKey !== key) return <ArrowUpDown size={11} className="text-slate-300 dark:text-slate-600" />;
    return <span className="text-blue-500 dark:text-blue-400 text-xs">{sortAsc ? '↑' : '↓'}</span>;
  }

  // Card activity (each card's fatura + what was charged to it) is grouped
  // under the card, so it doesn't mix with the month's own planned payments.
  const split = splitBoardByCard(entries);
  const groups = buildGroups(split.normal);
  const cardGroups = split.cards.map((g) => {
    const card = getCardById(g.cardId);
    const billPlanned = g.bills.reduce((s, e) => s + e.plannedAmount, 0);
    const billPaid = g.bills.filter((e) => e.isPaid).reduce((s, e) => s + (e.actualAmount ?? e.plannedAmount), 0);
    const charged = g.charges.reduce((s, e) => s + e.plannedAmount, 0);
    return {
      ...g,
      key: `card:${g.cardId}`,
      name: card?.name ?? t('budgetA.md.card'),
      color: card?.color ?? '#8b5cf6',
      bills: sortEntries(g.bills),
      chargeGroups: buildGroups(g.charges),
      billPlanned,
      billPaid,
      charged,
      parcelas: g.charges.filter((e) => e.installmentPlanId).length,
    };
  });
  // Ad-hoc card purchases live in Gastos avulsos; only point at them here.
  const quickOnCard = (cardId: string) =>
    allEntries.filter((e) => e.isQuickExpense && e.creditCardId === cardId && !e.purchaseInstallmentPlanId);

  // Category summary for chips (account payments only, not filtered by category chip)
  const catSummary = categories
    .map((cat) => {
      const catEntries = boardEntries.filter((e) => e.categoryId === cat.id && !e.creditCardId && !e.linkedCreditCardId);
      const catPlanned = catEntries.reduce((s, e) => s + e.plannedAmount, 0);
      const catPaid = catEntries.filter((e) => e.isPaid).reduce((s, e) => s + (e.actualAmount ?? e.plannedAmount), 0);
      return { category: cat, planned: catPlanned, paid: catPaid };
    })
    .filter((x) => x.planned > 0);

  return (
    <div className={`border rounded-2xl overflow-hidden ${isCurrent ? 'border-blue-200 dark:border-blue-500/30 shadow-sm' : 'border-slate-200 dark:border-slate-700'}`}>
      {/* Accordion header */}
      <button
        onClick={() => setOpen(!open)}
        className={`w-full flex items-center justify-between gap-2 px-3 sm:px-5 py-3.5 transition-colors ${isCurrent ? 'bg-blue-50/50 dark:bg-blue-400/10 hover:bg-blue-50 hover:dark:bg-blue-400/20' : 'bg-white dark:bg-slate-900 hover:bg-slate-50 hover:dark:bg-slate-800/50'}`}
      >
        <div className="flex items-center gap-3">
          <span className="font-semibold text-slate-800 dark:text-slate-100 text-sm sm:w-28 text-left">{monthNameFull(month)}</span>
          <span className={`text-xs font-medium px-2 py-0.5 rounded-full border ${statusBadge.cls}`}>{statusBadge.label}</span>
          {filterCategoryIds.length > 0 && <span className="text-xs text-slate-400 dark:text-slate-500">{t('budgetA.md.filtered')}</span>}
        </div>
        <div className="flex items-center gap-4 text-sm">
          {plannedSalary > 0 && (
            <span className="text-slate-500 dark:text-slate-400 hidden sm:inline">
              <span className="text-slate-400 dark:text-slate-500">{t('budgetA.md.salShort')}</span>{' '}
              <span className={actualSalary ? 'text-emerald-600 dark:text-emerald-400 font-medium' : 'text-slate-600 dark:text-slate-300'}>
                {formatBRL(actualSalary ?? plannedSalary)}
              </span>
              {!actualSalary && <span className="text-xs text-slate-400 dark:text-slate-500 ml-0.5">{t('budgetA.md.expShort')}</span>}
            </span>
          )}
          {allEntries.length > 0 && (
            <span className="text-slate-500 dark:text-slate-400 hidden md:inline">
              <span className="text-emerald-600 dark:text-emerald-400 font-medium">{formatBRL(paid)}</span>
              <span className="text-slate-400 dark:text-slate-500"> / </span>
              <span className="font-medium text-slate-700 dark:text-slate-200">{formatBRL(planned)}</span>
              <span className="text-xs text-slate-400 dark:text-slate-500 ml-1.5">{paidCount}/{entries.length}</span>
            </span>
          )}
          {plannedSalary > 0 && allEntries.length > 0 && (
            <span className={`font-semibold ${r.resto >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-500 dark:text-red-400'}`}>
              {r.resto >= 0 ? '+' : ''}{formatBRL(r.resto)}
            </span>
          )}
          {open ? <ChevronUp size={15} className="text-slate-400 dark:text-slate-500" /> : <ChevronDown size={15} className="text-slate-400 dark:text-slate-500" />}
        </div>
      </button>

      {open && (
        <div className="border-t border-slate-100 dark:border-slate-800 bg-slate-50/20 dark:bg-slate-800/20">
          {/* 4-number summary bar: Salário − Gastos − Poupança = Resto */}
          {(() => {
            const salaryReceived = actualSalary !== undefined;
            const spendingPaid = r.paid;
            const spendingPlanned = r.planned;
            const effectiveSavings = salaryReceived ? paidSavingsTotal : plannedSavingsTotal;
            const resto = r.resto;
            const isProjected = !salaryReceived;
            const paidCount = boardEntries.filter((e) => e.isPaid).length;

            return (
              <div className="bg-white dark:bg-slate-900 border-b border-slate-100 dark:border-slate-800">
                <div className="grid grid-cols-2 md:grid-cols-4 gap-y-3 md:gap-y-0 md:divide-x divide-slate-100 dark:divide-slate-800">
                  {/* Salário */}
                  <div
                    className="px-4 py-3 cursor-pointer hover:bg-slate-50 hover:dark:bg-slate-800/50 transition-colors group"
                    onClick={() => setShowSalary(true)}
                    title={t('budgetA.md.editSalary')}
                  >
                    <div className="text-xs text-slate-400 dark:text-slate-500 uppercase tracking-wide mb-1">{t('budgetA.year.salary')}</div>
                    {plannedSalary > 0 ? (
                      <>
                        <div className={`text-base font-bold leading-tight ${salaryReceived ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-700 dark:text-slate-200'}`}>
                          {formatBRL(actualSalary ?? plannedSalary)}
                        </div>
                        <div className="text-xs mt-0.5">
                          {salaryReceived
                            ? <span className="text-emerald-500 dark:text-emerald-400">{t('budgetA.md.received')}</span>
                            : <span className="text-slate-400 dark:text-slate-500 group-hover:text-blue-400">{t('budgetA.md.expected')}</span>}
                        </div>
                      </>
                    ) : (
                      <div className="text-xs text-blue-400 mt-1 group-hover:underline">{t('budgetA.md.set')}</div>
                    )}
                  </div>

                  {/* Gastos */}
                  <div className="px-4 py-3">
                    <div className="text-xs text-slate-400 dark:text-slate-500 uppercase tracking-wide mb-1.5">{t('budgetA.year.spending')}</div>
                    <div className="space-y-1">
                      <div className="flex items-baseline justify-between gap-1">
                        <span className="text-xs text-slate-400 dark:text-slate-500 flex-shrink-0">{t('dash.planShort')}</span>
                        <span className="text-sm font-bold text-slate-700 dark:text-slate-200 tabular-nums">{formatBRL(spendingPlanned)}</span>
                      </div>
                      <div className="flex items-baseline justify-between gap-1">
                        <span className="text-xs text-slate-400 dark:text-slate-500 flex-shrink-0">{t('dash.real')}</span>
                        <span className={`text-sm font-bold tabular-nums ${spendingPaid > 0 ? 'text-red-500 dark:text-red-400' : 'text-slate-300 dark:text-slate-600'}`}>{formatBRL(spendingPaid)}</span>
                      </div>
                    </div>
                    <div className="text-xs text-slate-400 dark:text-slate-500 mt-1.5">{t('dash.paidCount', { paid: paidCount, total: boardEntries.length })}</div>
                    {r.quickSpent > 0 && (
                      <div className="text-xs text-amber-500 dark:text-amber-400 mt-0.5">+ {formatBRL(r.quickSpent)} {t('budgetA.year.adhocOne')}</div>
                    )}
                  </div>

                  {/* Poupança */}
                  <div className="px-4 py-3">
                    <div className="text-xs text-slate-400 dark:text-slate-500 uppercase tracking-wide mb-1">{t('budgetA.year.savings')}</div>
                    <div className={`text-base font-bold leading-tight ${plannedSavingsTotal > 0 ? (salaryReceived ? 'text-blue-600 dark:text-blue-400' : 'text-slate-700 dark:text-slate-200') : 'text-slate-300 dark:text-slate-600'}`}>
                      {plannedSavingsTotal > 0 ? formatBRL(effectiveSavings) : '—'}
                    </div>
                    {plannedSavingsTotal > 0 && (
                      <div className="text-xs text-slate-400 dark:text-slate-500 mt-0.5">{isProjected ? t('budgetA.md.plannedLower') : t('budgetA.md.saved')}</div>
                    )}
                  </div>

                  {/* Resto */}
                  <div className={`px-4 py-3 ${
                    effectiveSalary > 0
                      ? resto >= 0 ? (isProjected ? 'bg-violet-50/70 dark:bg-violet-400/10' : 'bg-emerald-50/70 dark:bg-emerald-400/10') : 'bg-red-50/70 dark:bg-red-400/10'
                      : ''
                  }`}>
                    <div className={`text-xs uppercase tracking-wide mb-1 ${
                      effectiveSalary > 0 ? (resto >= 0 ? (isProjected ? 'text-violet-400' : 'text-emerald-500 dark:text-emerald-400') : 'text-red-400') : 'text-slate-400 dark:text-slate-500'
                    }`}>
                      {isProjected ? t('budgetA.md.restoExp') : t('budgetA.year.resto')}
                    </div>
                    <div className={`text-base font-bold leading-tight ${
                      effectiveSalary > 0
                        ? resto >= 0 ? (isProjected ? 'text-violet-700 dark:text-violet-400' : 'text-emerald-700 dark:text-emerald-400') : 'text-red-600 dark:text-red-400'
                        : 'text-slate-300 dark:text-slate-600'
                    }`}>
                      {effectiveSalary > 0 ? <>{resto >= 0 ? '+' : ''}{formatBRL(resto)}</> : '—'}
                    </div>
                    {effectiveSalary > 0 && (
                      <div className={`text-xs mt-0.5 ${isProjected ? 'text-violet-400' : 'text-emerald-500 dark:text-emerald-400'}`}>
                        {isProjected ? t('budgetA.md.projected') : t('budgetA.md.available')}
                      </div>
                    )}
                  </div>
                </div>

                {/* Equation row — just the currently-effective one (real once salary is
                    registered, planned otherwise); the stat boxes above already show
                    both planned and paid, so a second equation row here would just
                    repeat the same numbers in a different format */}
                <div className="px-4 py-1.5 border-t border-slate-50 dark:border-slate-800/60 text-xs text-slate-400 dark:text-slate-500 space-y-0.5">
                  {effectiveSalary > 0 && allEntries.length > 0 ? (
                    salaryReceived ? (
                      <div className="flex items-center gap-1 flex-wrap">
                        <span className="text-emerald-500 dark:text-emerald-400 font-medium">{t('budgetA.md.realColon')}</span>
                        <span className="text-emerald-600 dark:text-emerald-400 font-medium">{formatBRL(actualSalary!)}</span>
                        <span>−</span>
                        {/* r.paidOrPlanned/r.paidOrPlannedSavings (not the stat boxes'
                            paid-only spendingPaid/paidSavingsTotal) so this breakdown
                            actually adds up to `resto` — resto is forward-looking
                            (unpaid planned items still count at their estimate),
                            while the stat boxes above intentionally show only what's
                            physically been paid so far. */}
                        <span className="text-red-500 dark:text-red-400 font-medium">{formatBRL(r.paidOrPlanned)}</span>
                        {r.quickSpent > 0 && <><span>−</span><span className="text-amber-500 dark:text-amber-400 font-medium">{formatBRL(r.quickSpent)}</span></>}
                        {r.paidOrPlannedSavings > 0 && <><span>−</span><span className="text-blue-500 dark:text-blue-400 font-medium">{formatBRL(r.paidOrPlannedSavings)}</span></>}
                        <span>=</span>
                        <span className={`font-medium ${resto >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-500 dark:text-red-400'}`}>
                          {resto >= 0 ? '+' : ''}{formatBRL(resto)}
                        </span>
                      </div>
                    ) : (
                      <div className="flex items-center gap-1 flex-wrap">
                        <span>{t('budgetA.md.expColon')}</span>
                        <span className="text-slate-600 dark:text-slate-300">{formatBRL(plannedSalary)}</span>
                        <span>−</span>
                        <span className="text-slate-600 dark:text-slate-300">{formatBRL(spendingPlanned)}</span>
                        {r.quickSpent > 0 && <><span>−</span><span className="text-amber-500 dark:text-amber-400 font-medium">{formatBRL(r.quickSpent)}</span></>}
                        {plannedSavingsTotal > 0 && <><span>−</span><span className="text-slate-600 dark:text-slate-300">{formatBRL(plannedSavingsTotal)}</span></>}
                        <span>=</span>
                        <span className={`font-medium ${resto >= 0 ? 'text-violet-600 dark:text-violet-400' : 'text-red-500 dark:text-red-400'}`}>
                          {resto >= 0 ? '+' : ''}{formatBRL(resto)}
                        </span>
                      </div>
                    )
                  ) : <span />}
                  {!salaryReceived && plannedSalary > 0 && (
                    <button onClick={() => setShowSalary(true)} className="text-blue-400 hover:text-blue-600 hover:dark:text-blue-400 flex items-center gap-1 hover:underline mt-0.5">
                      <Pencil size={10} /> {t('budgetA.md.logReceipt')}
                    </button>
                  )}
                  {!plannedSalary && (
                    <button onClick={() => setShowSalary(true)} className="text-blue-400 hover:text-blue-600 hover:dark:text-blue-400 flex items-center gap-1 hover:underline">
                      <Pencil size={10} /> {t('dash.setSalary')}
                    </button>
                  )}
                </div>
              </div>
            );
          })()}

          {/* Category summary chips */}
          {catSummary.length > 0 && (
            <div className="flex flex-wrap gap-1.5 px-5 py-2 bg-white dark:bg-slate-900 border-b border-slate-50 dark:border-slate-800/60">
              {catSummary.map(({ category, planned: cp, paid: catPaid }) => (
                <span
                  key={category.id}
                  className="text-xs px-2 py-0.5 rounded-full font-medium cursor-pointer"
                  style={{ backgroundColor: category.color + '18', color: category.color }}
                  title={t('budgetA.md.paidTitle', { amount: formatBRL(catPaid) })}
                  onClick={() => toggleGroup(category.id)}
                >
                  {category.icon} {category.name}: {formatBRL(cp)}
                </span>
              ))}
            </div>
          )}

          {/* Table */}
          {entries.length === 0 ? (
            <div className="px-5 py-8 text-center text-slate-400 dark:text-slate-500 text-sm">
              {filterCategoryIds.length > 0 ? t('budgetA.md.noneInCategory') : t('budgetA.md.nonePlanned')}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/80">
                    <th className="w-8 pl-4" />
                    <th className="px-2 py-2 text-left">
                      <button onClick={() => toggleSort('name')} className="flex items-center gap-1 text-xs font-medium text-slate-400 dark:text-slate-500 uppercase tracking-wide hover:text-slate-600 hover:dark:text-slate-300 transition-colors">
                        {t('budgetA.md.colName')} {sortIcon('name')}
                      </button>
                    </th>
                    <th className="px-2 py-2 text-left text-xs font-medium text-slate-400 dark:text-slate-500 uppercase tracking-wide">{t('budgetA.form.subcategory')}</th>
                    <th className="px-2 py-2 w-14">
                      <button onClick={() => toggleSort('dueDay')} className="flex items-center gap-1 text-xs font-medium text-slate-400 dark:text-slate-500 uppercase tracking-wide hover:text-slate-600 hover:dark:text-slate-300 transition-colors mx-auto">
                        {t('budgetA.md.colDue')} {sortIcon('dueDay')}
                      </button>
                    </th>
                    <th className="px-2 py-2 w-28">
                      <button onClick={() => toggleSort('amount')} className="flex items-center gap-1 text-xs font-medium text-slate-400 dark:text-slate-500 uppercase tracking-wide hover:text-slate-600 hover:dark:text-slate-300 transition-colors ml-auto">
                        {t('budgetA.md.colPlanned')} {sortIcon('amount')}
                      </button>
                    </th>
                    <th className="px-2 py-2 text-right text-xs font-medium text-slate-400 dark:text-slate-500 uppercase tracking-wide w-28">{t('budgetA.year.paid')}</th>
                    <th className="w-16" />
                  </tr>
                </thead>
                <tbody>
                  {groups.map(({ category, entries: groupEntries }) => {
                    const isCollapsed = collapsedGroups.has(category.id);
                    const groupPlanned = groupEntries.reduce((s, e) => s + e.plannedAmount, 0);
                    const groupPaid = groupEntries.filter((e) => e.isPaid).reduce((s, e) => s + (e.actualAmount ?? e.plannedAmount), 0);
                    const groupPaidCount = groupEntries.filter((e) => e.isPaid).length;

                    const catTrendPoints = categoryTrend(rawEntries, category.id);
                    const hasCatTrend = hasPastTrend(catTrendPoints);

                    return (
                      <Fragment key={category.id}>
                        {/* Category group header */}
                        <tr
                          onClick={() => toggleGroup(category.id)}
                          className="cursor-pointer select-none border-b border-slate-100 dark:border-slate-800 hover:bg-slate-50 hover:dark:bg-slate-800/50 transition-colors"
                          style={{ backgroundColor: category.color + '08' }}
                        >
                          <td colSpan={5} className="px-4 py-2">
                            <div className="flex items-center gap-2">
                              <span className="text-base">{category.icon}</span>
                              <span
                                onClick={hasCatTrend ? (e) => { e.stopPropagation(); setTrendCategory(category); } : undefined}
                                title={hasCatTrend ? t('budgetA.md.categoryHistory') : undefined}
                                className={`text-xs font-semibold uppercase tracking-wide ${hasCatTrend ? 'cursor-pointer hover:underline decoration-dotted' : ''}`}
                                style={{ color: category.color }}
                              >
                                {category.name}
                              </span>
                              <span className="text-xs text-slate-400 dark:text-slate-500">
                                {t('dash.paidCount', { paid: groupPaidCount, total: groupEntries.length })}
                              </span>
                              <span className="ml-auto text-xs text-slate-500 dark:text-slate-400 font-medium pr-2">
                                {formatBRL(groupPlanned)}
                              </span>
                              {isCollapsed
                                ? <ChevronDown size={13} className="text-slate-400 dark:text-slate-500 flex-shrink-0" />
                                : <ChevronUp size={13} className="text-slate-400 dark:text-slate-500 flex-shrink-0" />
                              }
                            </div>
                          </td>
                          <td className="px-2 py-2 text-right text-xs font-semibold text-emerald-600 dark:text-emerald-400 w-28">
                            {groupPaid > 0 ? formatBRL(groupPaid) : '—'}
                          </td>
                          <td />
                        </tr>
                        {/* Entry rows — hidden when group is collapsed */}
                        {!isCollapsed && groupEntries.map((e) => (
                          <EntryTableRow key={e.id} entry={e} fromCaixinha={fromCaixinha(e.id)} />
                        ))}
                      </Fragment>
                    );
                  })}
                  {cardGroups.map((cg) => {
                    const isOpen = openCards.has(cg.key);
                    const quick = quickOnCard(cg.cardId);
                    const quickTotal = quick.reduce((s, e) => s + (e.actualAmount ?? e.plannedAmount), 0);
                    return (
                      <Fragment key={cg.key}>
                        <tr
                          onClick={() => toggleCard(cg.key)}
                          className="cursor-pointer select-none border-b border-slate-100 dark:border-slate-800 hover:bg-slate-50 hover:dark:bg-slate-800/50 transition-colors"
                          style={{ backgroundColor: cg.color + '10' }}
                        >
                          <td colSpan={5} className="px-4 py-2">
                            <div className="flex items-center gap-2">
                              <CardIcon size={15} style={{ color: cg.color }} className="flex-shrink-0" />
                              <span className="text-xs font-semibold uppercase tracking-wide" style={{ color: cg.color }}>
                                {cg.name}
                              </span>
                              <span className="text-xs text-slate-400 dark:text-slate-500">
                                {cg.bills.length > 0 ? t('budgetA.row.bill') : t('budgetA.md.noBill')}
                                {cg.charges.length > 0 && ` · ${t('budgetA.md.onCard', { amount: formatBRL(cg.charged) })}`}
                                {cg.parcelas > 0 && ` · ${t('budgetA.md.parcelas', { count: cg.parcelas })}`}
                              </span>
                              <span className="ml-auto text-xs text-slate-500 dark:text-slate-400 font-medium pr-2">
                                {cg.bills.length > 0 ? formatBRL(cg.billPlanned) : formatBRL(cg.charged)}
                              </span>
                              {isOpen
                                ? <ChevronUp size={13} className="text-slate-400 dark:text-slate-500 flex-shrink-0" />
                                : <ChevronDown size={13} className="text-slate-400 dark:text-slate-500 flex-shrink-0" />}
                            </div>
                          </td>
                          <td className="px-2 py-2 text-right text-xs font-semibold text-emerald-600 dark:text-emerald-400 w-28">
                            {cg.billPaid > 0 ? formatBRL(cg.billPaid) : '—'}
                          </td>
                          <td />
                        </tr>
                        {isOpen && (
                          <>
                            {cg.bills.map((e) => <EntryTableRow key={e.id} entry={e} fromCaixinha={fromCaixinha(e.id)} />)}
                            {cg.chargeGroups.map(({ category, entries: chargeEntries }) => (
                              <Fragment key={`${cg.key}:${category.id}`}>
                                <tr className="border-b border-slate-50 dark:border-slate-800/60">
                                  <td colSpan={7} className="pl-10 pr-4 py-1.5">
                                    <div className="flex items-center gap-2">
                                      <span className="text-sm">{category.icon}</span>
                                      <span className="text-[11px] font-semibold uppercase tracking-wide" style={{ color: category.color }}>
                                        {category.name}
                                      </span>
                                      <span className="ml-auto text-xs text-slate-400 dark:text-slate-500 pr-16">
                                        {formatBRL(chargeEntries.reduce((s, e) => s + e.plannedAmount, 0))}
                                      </span>
                                    </div>
                                  </td>
                                </tr>
                                {chargeEntries.map((e) => <EntryTableRow key={e.id} entry={e} fromCaixinha={fromCaixinha(e.id)} />)}
                              </Fragment>
                            ))}
                            {cg.bills.length === 0 && cg.charges.length > 0 && (
                              <tr className="border-b border-slate-50 dark:border-slate-800/60">
                                <td colSpan={7} className="pl-10 pr-4 py-1.5 text-xs text-slate-400 dark:text-slate-500">
                                  {t('budgetA.md.noBillHint')}
                                </td>
                              </tr>
                            )}
                            {quick.length > 0 && (
                              <tr className="border-b border-slate-50 dark:border-slate-800/60">
                                <td colSpan={7} className="pl-10 pr-4 py-1.5 text-xs text-amber-600 dark:text-amber-400">
                                  + {t('budgetA.md.quickOnCard', { amount: formatBRL(quickTotal), count: quick.length })}
                                </td>
                              </tr>
                            )}
                          </>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="border-t border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/50">
                    <td colSpan={4} className="px-4 py-2 text-xs text-slate-400 dark:text-slate-500">
                      {t('dash.paidCount', { paid: paidCount, total: entries.length })}
                    </td>
                    <td className="px-2 py-2 text-right text-xs font-semibold text-slate-700 dark:text-slate-200">{formatBRL(planned)}</td>
                    <td className="px-2 py-2 text-right text-xs font-semibold text-emerald-600 dark:text-emerald-400">{paid > 0 ? formatBRL(paid) : '—'}</td>
                    <td />
                  </tr>
                </tfoot>
              </table>
            </div>
          )}

          <div className="px-5 py-3">
            <button
              onClick={() => setShowForm(true)}
              className="flex items-center gap-2 text-sm bg-blue-600 text-white hover:bg-blue-700 font-semibold px-4 py-2.5 rounded-xl shadow-sm shadow-blue-600/20 transition-colors"
            >
              <Plus size={16} />
              {t('budgetA.md.addExpense')}
            </button>
          </div>
        </div>
      )}

      {showForm && (
        <EntryForm
          year={year}
          month={month}
          onSave={(data: Omit<MonthlyEntry, 'id'>) => addEntry(data)}
          onClose={() => setShowForm(false)}
        />
      )}
      {showSalary && <SalaryModal year={year} month={month} onClose={() => setShowSalary(false)} />}
      {trendCategory && (
        <TrendModal
          title={trendCategory.name}
          icon={trendCategory.icon}
          points={categoryTrend(rawEntries, trendCategory.id)}
          onClose={() => setTrendCategory(null)}
        />
      )}
    </div>
  );
}
