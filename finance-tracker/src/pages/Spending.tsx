import { useCallback, useState } from 'react';
import { useOpenFromQuery } from '../hooks/useOpenFromQuery';
import { ChevronLeft, ChevronRight, Receipt, Trash2, Pencil, X, Search } from 'lucide-react';
import { useFinancialStore } from '../store/financialStore';
import { useCategoryStore } from '../store/categoryStore';
import { useCreditCardStore } from '../store/creditCardStore';
import { useInstallmentStore } from '../store/installmentStore';
import { useTheme } from '../hooks/useTheme';
import { paymentMethodColors } from '../components/insights/paymentMethodColors';
import { RecurringSuggestions } from '../components/dashboard/RecurringSuggestions';
import { walletLabel } from '../store/foreignWalletStore';
import { isForeignWalletId } from '../selectors/walletSelectors';
import { QuickExpenseForm } from '../components/dashboard/QuickExpenseForm';
import {
  quickExpenseEntries,
  groupQuickExpensesByName,
  groupQuickExpensesByCategory,
  groupQuickExpensesBySubcategory,
  groupQuickExpensesByDay,
  paymentMethodSplit,
  paymentMethodByMonth,
  installmentsDueInMonth,
} from '../selectors/quickExpenseSelectors';
import { entryNameTrend } from '../selectors/entryTrendSelectors';
import { formatBRL, monthNameFull } from '../utils/formatters';
import { getCurrentYearMonth, yearRange, formatDayHeader } from '../utils/dateUtils';
import { normalizeName } from '../utils/normalizeName';
import type { MonthlyEntry } from '../types';
import { ConfirmDeleteEntry } from '../components/budget/ConfirmDeleteEntry';
import { RefundButton } from '../components/refund/RefundButton';
import { RefundBadge } from '../components/refund/RefundBadge';
import { AddedByBadge } from '../components/shared/AddedByBadge';
import { AddedByFilter } from '../components/shared/AddedByFilter';
import { filterByAddedBy } from '../utils/addedBy';
import { newestFirst } from '../utils/entryTime';
import { t } from '../i18n';
import { AvulsoBudgetStrip } from '../components/dashboard/AvulsoBudgetStrip';
import { SpendingFigureModal } from '../components/dashboard/SpendingFigureModal';
import { figureSections, type SpendingFigure } from '../selectors/spendingFigures';
import { avulsoBudget, monthResto } from '../selectors/monthSelectors';
import { coveredByRefunds } from '../selectors/caixinhaSelectors';
import { useResolvedSavings } from '../hooks/useResolvedSavings';
import { useCaixinhaFlow } from '../hooks/useCaixinhaFlow';
import { lazyChart, lazyModal } from '../shell/lazyChart';

const TrendModal = lazyModal(() => import('../components/budget/TrendModal'), 'TrendModal');
const PaymentMethodChart = lazyChart(() => import('../components/insights/PaymentMethodChart'), 'PaymentMethodChart', 320);
const MonthlySpendingByCategoryChart = lazyChart(() => import('../components/insights/MonthlySpendingByCategoryChart'), 'MonthlySpendingByCategoryChart', 320);
const DailySpendingChart = lazyChart(() => import('../components/insights/DailySpendingChart'), 'DailySpendingChart', 320);
const AvulsoFlowSection = lazyChart(() => import('../components/flow/AvulsoFlowSection'), 'AvulsoFlowSection', 500);

export function Spending() {
  const { year: cy, month: cm } = getCurrentYearMonth();
  const [year, setYear] = useState(cy);
  const [month, setMonth] = useState(cm);
  // "Transações" is the principal view — land there by default; "Análise" is
  // the deeper-dive tab.
  const [tab, setTab] = useState<'transactions' | 'analysis'>('transactions');
  const [showQuickExpense, setShowQuickExpense] = useState(false);
  useOpenFromQuery(useCallback(() => setShowQuickExpense(true), []));
  const [editingEntry, setEditingEntry] = useState<MonthlyEntry | null>(null);
  const [pendingDelete, setPendingDelete] = useState<MonthlyEntry | null>(null);
  const [trendGroup, setTrendGroup] = useState<{ name: string; categoryId: string } | null>(null);
  /** The summary figure whose transactions are open in the popup. */
  const [openFigure, setOpenFigure] = useState<SpendingFigure | null>(null);
  const [filterCategoryId, setFilterCategoryId] = useState<string | null>(null);
  const [filterAddedBy, setFilterAddedBy] = useState<string | null>(null);
  // Free-text search over name + comment. While it's non-empty the list
  // searches every month, not just the selected one — "uber" should find all
  // Uber rides, not only this month's.
  const [search, setSearch] = useState('');
  const years = yearRange(2024);

  const { entries: allEntries, deleteEntry } = useFinancialStore();
  const monthConfigs = useFinancialStore((st) => st.monthConfigs);
  const resolvedSavings = useResolvedSavings();
  const caixinhaFlow = useCaixinhaFlow();
  const { categories, getCategoryById, subcategories } = useCategoryStore();
  const { cards, getCardById } = useCreditCardStore();
  const plans = useInstallmentStore((st) => st.plans);
  const { theme } = useTheme();
  const methodColors = paymentMethodColors(theme === 'dark');

  // Single (year, month) navigator, shared by every section on this page —
  // "Gastos avulsos por mês" below is the one exception that stays year-wide
  // (it exists to show the shape of spending across the whole year).
  function prevMonth() {
    if (month === 1) { setMonth(12); setYear((y) => Math.max(years[0], y - 1)); }
    else setMonth((m) => m - 1);
  }
  function nextMonth() {
    if (month === 12) { setMonth(1); setYear((y) => Math.min(years[years.length - 1], y + 1)); }
    else setMonth((m) => m + 1);
  }

  const yearEntries = allEntries.filter((e) => e.year === year);
  const quickThisYear = quickExpenseEntries(yearEntries);

  const monthEntries = yearEntries.filter((e) => e.month === month);
  const quickThisMonth = quickExpenseEntries(monthEntries);
  const monthConfig = monthConfigs.find((c) => c.year === year && c.month === month);
  const monthSavings = resolvedSavings.filter((x) => x.year === year && x.month === month);
  const flow = caixinhaFlow(year, month);
  const resto = monthResto(monthConfig, monthEntries, monthSavings, flow.net);
  const budget = avulsoBudget(monthConfig, resto);
  const totalMonth = quickThisMonth.reduce((s, e) => s + (e.actualAmount ?? e.plannedAmount), 0);
  const byCategory = groupQuickExpensesByCategory(monthEntries);
  const bySubcategory = groupQuickExpensesBySubcategory(monthEntries);
  const byName = groupQuickExpensesByName(monthEntries);
  const maxCategoryTotal = Math.max(1, ...byCategory.map((c) => c.total));
  // How this month's avulsos were paid, and what earlier parcelado purchases
  // put on this month's faturas (bought before, paid now).
  const split = paymentMethodSplit(monthEntries);
  const covered = coveredByRefunds(allEntries, cards);
  const dueParcels = installmentsDueInMonth(allEntries, year, month, covered);
  const pctOf = (v: number) => (split.total > 0 ? Math.max(0, Math.min(100, Math.round((v / split.total) * 100))) : 0);

  const subcategoryName = (id?: string) =>
    id ? (subcategories.find((s) => s.id === id)?.name ?? t('bspend.noSub')) : t('bspend.noSub');

  const searchWords = normalizeName(search).split(' ').filter(Boolean);
  const searching = searchWords.length > 0;
  const listSource = searching
    ? quickExpenseEntries(allEntries).filter((e) => {
        const haystack = normalizeName(`${e.name} ${e.comment ?? ''}`);
        return searchWords.every((w) => haystack.includes(w));
      })
    : quickThisMonth;
  const recent = newestFirst(listSource, (e) => ({ date: e.paidDate ?? '', time: e.paidTime }));

  const categoryRecent = filterCategoryId
    ? recent.filter((e) => e.categoryId === filterCategoryId)
    : recent;
  const visibleRecent = filterByAddedBy(categoryRecent, filterAddedBy);
  const visibleTotal = visibleRecent.reduce((sum, e) => sum + (e.actualAmount ?? e.plannedAmount), 0);

  const dayGroups = groupQuickExpensesByDay(visibleRecent);

  const visibleByName = filterCategoryId
    ? byName.filter((g) => g.categoryId === filterCategoryId)
    : byName;

  const trendCategory = trendGroup ? getCategoryById(trendGroup.categoryId) : undefined;
  const activeFilterCat = filterCategoryId ? getCategoryById(filterCategoryId) : undefined;

  const figureTitle: Record<SpendingFigure, string> = {
    available: t('bspend.budget.available'),
    spent: t('bspend.budget.spent'),
    free: t('bspend.budget.stillFree'),
    over: t('bspend.budget.overLabel'),
    untracked: t('bspend.budget.untracked'),
    total: t('bspend.title'),
    cash: t('bspend.cash'),
    credit: t('bspend.onCard'),
    due: t('bspend.parcels'),
  };

  return (
    <div>
      <div className="relative md:sticky md:top-[var(--bar,0px)] z-20 -mx-3 -mt-3 px-3 pt-3 sm:-mx-6 sm:-mt-6 sm:px-6 sm:pt-6 lg:-mx-8 lg:-mt-8 lg:px-8 lg:pt-8 pb-4 mb-2 bg-slate-50/90 dark:bg-slate-800/90 backdrop-blur-sm flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100">{t('bspend.title')}</h1>
          <p className="text-slate-500 dark:text-slate-400 text-sm mt-0.5">
            {t('bspend.subtitle')}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-2 py-1">
            <button onClick={prevMonth} className="p-1 hover:bg-slate-100 hover:dark:bg-slate-800 rounded-lg transition-colors">
              <ChevronLeft size={16} className="text-slate-500 dark:text-slate-400" />
            </button>
            <span className="text-sm font-medium text-slate-700 dark:text-slate-200 min-w-[112px] text-center">
              {monthNameFull(month)}/{year}
            </span>
            <button onClick={nextMonth} className="p-1 hover:bg-slate-100 hover:dark:bg-slate-800 rounded-lg transition-colors">
              <ChevronRight size={16} className="text-slate-500 dark:text-slate-400" />
            </button>
          </div>
          <button
            onClick={() => setShowQuickExpense(true)}
            className="flex items-center gap-2 bg-emerald-600 text-white px-4 py-2 rounded-xl text-sm font-medium hover:bg-emerald-700 transition-colors"
          >
            <Receipt size={15} />
            {t('bspend.log')}
          </button>
        </div>
      </div>

      {quickThisYear.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-10 text-center text-slate-400 dark:text-slate-500 text-sm">
          {t('bspend.noneYear', { year })}
        </div>
      ) : (
        <>
          {(monthConfig?.plannedSalary || monthConfig?.actualSalary !== undefined) && (
            <AvulsoBudgetStrip b={budget} monthLabel={`${monthNameFull(month)}/${year}`} onOpen={setOpenFigure} />
          )}
          {/* Summary — scoped to the selected month, so it moves with the nav above */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-5">
            <FigureCard figure="total" onOpen={setOpenFigure}>
              <div className="text-xs text-slate-400 dark:text-slate-500 mb-1">{t('bspend.totalIn', { month: `${monthNameFull(month)}/${year}` })}</div>
              <div className="text-lg font-bold text-amber-600 dark:text-amber-400">{formatBRL(totalMonth)}</div>
              {split.total > 0 && (
                <div
                  className="mt-2 h-1.5 rounded-full overflow-hidden flex bg-slate-100 dark:bg-slate-800"
                  title={t('bspend.splitTitle', { cash: pctOf(split.cash.total), card: pctOf(split.credit.total) })}
                >
                  {(['cash', 'card', 'installments'] as const).map((k) => (
                    <div key={k} style={{ width: `${(split[k].total / split.total) * 100}%`, backgroundColor: methodColors[k] }} />
                  ))}
                </div>
              )}
              <div className="text-xs text-slate-400 dark:text-slate-500 mt-1.5">
                {t('bspend.entries', { count: quickThisMonth.length })}
              </div>
            </FigureCard>
            <FigureCard figure="cash" onOpen={setOpenFigure}>
              <div className="text-xs text-slate-400 dark:text-slate-500 mb-1 flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full" style={{ backgroundColor: methodColors.cash }} />
                {t('bspend.cash')}
              </div>
              <div className="text-lg font-bold text-slate-700 dark:text-slate-200">{formatBRL(split.cash.total)}</div>
              <div className="text-xs text-slate-400 dark:text-slate-500 mt-1">
                {t('bspend.cashSub', { pct: pctOf(split.cash.total), entries: t('bspend.entries', { count: split.cash.count }) })}
              </div>
            </FigureCard>
            <FigureCard figure="credit" onOpen={setOpenFigure}>
              <div className="text-xs text-slate-400 dark:text-slate-500 mb-1 flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full" style={{ backgroundColor: methodColors.card }} />
                {t('bspend.onCard')}
              </div>
              <div className="text-lg font-bold text-slate-700 dark:text-slate-200">{formatBRL(split.credit.total)}</div>
              <div className="text-xs text-slate-400 dark:text-slate-500 mt-1">
                {t('bspend.cardSub', { pct: pctOf(split.credit.total), count: split.card.count })}
                {split.installments.count > 0 && (
                  <>
                    {' · '}
                    <span style={{ color: methodColors.installments }}>
                      {t('bspend.inInstallments', { amount: formatBRL(split.installments.total), count: split.installments.count })}
                    </span>
                  </>
                )}
              </div>
            </FigureCard>
            <FigureCard
              figure="due"
              onOpen={setOpenFigure}
              title={t('bspend.parcelsTitle')}
            >
              <div className="text-xs text-slate-400 dark:text-slate-500 mb-1 flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full" style={{ backgroundColor: methodColors.installments }} />
                {t('bspend.parcels')}
              </div>
              <div className="text-lg font-bold text-slate-700 dark:text-slate-200">{formatBRL(dueParcels.total)}</div>
              <div className="text-xs text-slate-400 dark:text-slate-500 mt-1">
                {t('bspend.parcelCount', { count: dueParcels.count })}
                {dueParcels.fromPurchases > 0 && dueParcels.fromPurchases < dueParcels.total &&
                  t('bspend.fromPurchases', { amount: formatBRL(dueParcels.fromPurchases) })}
              </div>
            </FigureCard>
          </div>

          {/* Tabs */}
          <div className="flex rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden w-fit mb-5">
            {(['transactions', 'analysis'] as const).map((id) => (
              <button
                key={id}
                onClick={() => setTab(id)}
                className={`px-4 py-1.5 text-xs font-medium transition-colors ${
                  tab === id
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 hover:dark:bg-slate-800/50'
                }`}
              >
                {id === 'transactions' ? t('bspend.transactions') : t('bspend.analysis')}
              </button>
            ))}
          </div>

          {tab === 'transactions' ? (
            <>
              <RecurringSuggestions />

              {/* Transações do mês */}
              <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl overflow-hidden shadow-sm">
                {/* Wraps on a phone: search, "Adicionado por" and the count don't fit one 375px line, and the
                    card is overflow-hidden, so on one line they were cut off. */}
                <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200">{t('bspend.transactions')}</h3>
                    {activeFilterCat && (
                      <span
                        className="flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full cursor-pointer"
                        style={{ backgroundColor: activeFilterCat.color + '18', color: activeFilterCat.color }}
                        onClick={() => setFilterCategoryId(null)}
                        title={t('bspend.clearFilter')}
                      >
                        {activeFilterCat.icon} {activeFilterCat.name}
                        <X size={10} />
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-2 w-full sm:w-auto">
                    <div className="relative w-full sm:w-auto">
                      <Search size={12} className="absolute left-2 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                      <input
                        type="search"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder={t('bspend.searchPh')}
                        aria-label={t('bspend.searchAria')}
                        className="w-full sm:w-48 border border-slate-200 dark:border-slate-700 rounded-lg pl-7 pr-2 py-1 text-xs text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                    <AddedByFilter entries={categoryRecent} value={filterAddedBy} onChange={setFilterAddedBy} />
                    <span className="text-xs text-slate-400 dark:text-slate-500">
                      {t('bspend.entries', { count: visibleRecent.length })}
                      {searching && t('bspend.inTotal', { amount: formatBRL(visibleTotal) })}
                    </span>
                  </div>
                </div>
                {visibleRecent.length === 0 ? (
                  <div className="px-4 py-8 text-center text-slate-400 dark:text-slate-500 text-sm">
                    {searching ? t('bspend.noneFound', { q: search.trim() }) : t('bspend.noneMonth', { month: `${monthNameFull(month)}/${year}` })}
                  </div>
                ) : (
                  dayGroups.map((day) => (
                    <div key={day.date}>
                      <div className="flex items-center justify-between px-4 py-2 bg-slate-50/70 dark:bg-slate-800/40 border-b border-slate-100 dark:border-slate-800">
                        <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 capitalize">
                          {formatDayHeader(day.date)}
                        </span>
                        <span className="text-xs font-medium text-slate-400 dark:text-slate-500">{formatBRL(day.total)}</span>
                      </div>
                      <div className="divide-y divide-slate-50 dark:divide-slate-800/60">
                        {day.entries.map((e) => {
                          const cat = getCategoryById(e.categoryId);
                          return (
                            <div key={e.id} className="flex items-center gap-3 px-4 py-2.5 group">
                              <span className="text-sm flex-shrink-0">{cat?.icon}</span>
                              <div className="flex-1 min-w-0">
                                <div className="text-sm text-slate-700 dark:text-slate-200 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 min-w-0">
                                  <span className="truncate max-w-full">{e.name}</span>
                                  <AddedByBadge personId={e.addedBy} size="xs" />
                                  <RefundBadge entry={e} />
                                  {/* A card charge is real spending but not cash out
                                      yet, so it's excluded from Resto — label it so
                                      the row's absence from that total makes sense. */}
                                  {e.creditCardId && (
                                    <span
                                      className="flex-shrink-0 text-[10px] font-medium px-1.5 py-0.5 rounded bg-violet-50 text-violet-600 dark:bg-violet-400/10 dark:text-violet-400"
                                      title={t('bspend.cardBadgeTitle')}
                                    >
                                      💳 {getCardById(e.creditCardId)?.name ?? t('bspend.card')}
                                    </span>
                                  )}
                                  {e.paidFromWallet && (
                                    <span className="flex-shrink-0 text-[10px] font-medium px-1.5 py-0.5 rounded bg-pink-50 text-pink-600 dark:bg-pink-400/10 dark:text-pink-400">
                                      {isForeignWalletId(e.paidFromWallet) ? `💳 ${walletLabel(e.paidFromWallet)}` : `👛 ${t('bspend.walletBadge', { name: walletLabel(e.paidFromWallet) })}`}
                                    </span>
                                  )}
                                  {e.purchaseInstallmentPlanId && (() => {
                                    const plan = plans.find((p) => p.id === e.purchaseInstallmentPlanId);
                                    if (!plan) return null;
                                    return (
                                      <span
                                        className="flex-shrink-0 text-[10px] font-medium px-1.5 py-0.5 rounded bg-pink-50 text-pink-600 dark:bg-pink-400/10 dark:text-pink-400"
                                        title={t('bspend.planTitle', { n: plan.numberOfMonths, amount: formatBRL(plan.monthlyAmount), month: `${monthNameFull(plan.startMonth).toLowerCase()}/${plan.startYear}` })}
                                      >
                                        {plan.numberOfMonths}× {formatBRL(plan.monthlyAmount)}
                                      </span>
                                    );
                                  })()}
                                </div>
                                {(e.paidTime || e.subcategoryId) && (
                                  <div className="text-xs text-slate-400 dark:text-slate-500 truncate tabular-nums">
                                    {[e.paidTime, e.subcategoryId && subcategoryName(e.subcategoryId)].filter(Boolean).join(' · ')}
                                  </div>
                                )}
                              </div>
                              <span className={`text-sm font-medium flex-shrink-0 ${e.refundOf ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}>{formatBRL(e.actualAmount ?? e.plannedAmount)}</span>
                              <div className="flex gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity flex-shrink-0">
                                <RefundButton entry={e} className="p-1 rounded" />
                                <button
                                  onClick={() => setEditingEntry(e)}
                                  className="p-1 text-slate-300 dark:text-slate-600 hover:text-blue-500 hover:dark:text-blue-400 hover:bg-blue-50 hover:dark:bg-blue-400/10 rounded transition-colors"
                                  title={t('common.edit')}
                                >
                                  <Pencil size={13} />
                                </button>
                                <button
                                  onClick={() => setPendingDelete(e)}
                                  className="p-1 text-slate-300 dark:text-slate-600 hover:text-red-500 hover:dark:text-red-400 hover:bg-red-50 hover:dark:bg-red-400/10 rounded transition-colors"
                                  title={t('common.delete')}
                                >
                                  <Trash2 size={13} />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </>
          ) : (
            <>
              {/* Where the avulsos went: flow, sunburst and calendar. */}
              <AvulsoFlowSection year={year} month={month} filterCategoryId={filterCategoryId} />

              {/* Month-by-month trend, split by category — the one view on this
                  page that stays year-wide on purpose, to show the shape of
                  spending across the whole year rather than a single month. */}
              <MonthlySpendingByCategoryChart
                entries={filterCategoryId ? quickThisYear.filter((e) => e.categoryId === filterCategoryId) : quickThisYear}
                categories={activeFilterCat ? [activeFilterCat] : categories}
                year={year}
                title={`${t('bspend.byMonth')}${activeFilterCat ? ` · ${activeFilterCat.name}` : ''}`}
                emptyLabel={t('bspend.noneYearShort', { year })}
              />

              <PaymentMethodChart
                rows={paymentMethodByMonth(
                  filterCategoryId ? quickThisYear.filter((e) => e.categoryId === filterCategoryId) : quickThisYear,
                  year,
                )}
                year={year}
                month={month}
                title={`${t('bspend.cashVsCard')}${activeFilterCat ? ` · ${activeFilterCat.name}` : ''}`}
              />

              {/* Everything below is scoped to the month selected in the header nav. */}
              <DailySpendingChart
                entries={filterCategoryId ? quickThisMonth.filter((e) => e.categoryId === filterCategoryId) : quickThisMonth}
                categories={activeFilterCat ? [activeFilterCat] : categories}
                year={year}
                month={month}
                title={`${t('bspend.perDay', { month: monthNameFull(month) })}${activeFilterCat ? ` · ${activeFilterCat.name}` : ''}`}
                emptyLabel={t('bspend.noneMonthShort', { month: `${monthNameFull(month)}/${year}` })}
              />

              {/* Por categoria */}
              <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-4 shadow-sm mb-5">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200">{t('bspend.byCategory')}</h3>
                  <p className="text-xs text-slate-400 dark:text-slate-500">{t('bspend.byCategoryHint')}</p>
                </div>
                {byCategory.length === 0 ? (
                  <div className="flex items-center justify-center h-16 text-slate-400 dark:text-slate-500 text-sm">
                    {t('bspend.noneMonthShort', { month: `${monthNameFull(month)}/${year}` })}
                  </div>
                ) : (
                  <div className="space-y-3">
                    {byCategory.map(({ categoryId, total, count }) => {
                      const cat = getCategoryById(categoryId);
                      const pct = Math.max(0, Math.round((total / maxCategoryTotal) * 100));
                      const isActive = filterCategoryId === categoryId;
                      const subs = bySubcategory
                        .filter((s) => s.categoryId === categoryId)
                        .sort((a, b) => b.total - a.total);
                      const maxSubTotal = Math.max(1, ...subs.map((s) => s.total));
                      const showSubBreakdown = subs.length > 1;
                      return (
                        <div key={categoryId}>
                          <div
                            onClick={() => setFilterCategoryId(isActive ? null : categoryId)}
                            className={`flex items-center gap-3 rounded-xl px-2 py-1.5 cursor-pointer transition-colors ${
                              isActive
                                ? 'bg-slate-100 dark:bg-slate-800'
                                : 'hover:bg-slate-50 hover:dark:bg-slate-800/50'
                            }`}
                          >
                            <span className="text-sm w-6 flex-shrink-0">{cat?.icon}</span>
                            <span className="text-sm text-slate-600 dark:text-slate-300 w-32 flex-shrink-0 truncate">{cat?.name ?? t('bspend.other')}</span>
                            <div className="flex-1 h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                              <div
                                className="h-full rounded-full transition-all"
                                style={{ width: `${pct}%`, backgroundColor: cat?.color ?? '#94a3b8', opacity: isActive ? 1 : 0.7 }}
                              />
                            </div>
                            <span className="text-sm font-medium text-slate-700 dark:text-slate-200 w-24 text-right flex-shrink-0">{formatBRL(total)}</span>
                            <span className="text-xs text-slate-400 dark:text-slate-500 w-16 text-right flex-shrink-0">{count}×</span>
                            {isActive && (
                              <span className="w-4 h-4 flex-shrink-0 flex items-center justify-center">
                                <X size={12} className="text-slate-400 dark:text-slate-500" />
                              </span>
                            )}
                          </div>
                          {showSubBreakdown && (
                            <div className="pl-11 pr-2 mt-1 space-y-1">
                              {subs.map((s) => {
                                const subPct = Math.max(0, Math.round((s.total / maxSubTotal) * 100));
                                return (
                                  <div key={s.subcategoryId ?? 'none'} className="flex items-center gap-3 py-0.5">
                                    <span className="text-xs text-slate-400 dark:text-slate-500 w-28 flex-shrink-0 truncate">
                                      {subcategoryName(s.subcategoryId)}
                                    </span>
                                    <div className="flex-1 h-1.5 rounded-full bg-slate-50 dark:bg-slate-800/60 overflow-hidden">
                                      <div
                                        className="h-full rounded-full"
                                        style={{ width: `${subPct}%`, backgroundColor: cat?.color ?? '#94a3b8', opacity: 0.4 }}
                                      />
                                    </div>
                                    <span className="text-xs text-slate-500 dark:text-slate-400 w-20 text-right flex-shrink-0">{formatBRL(s.total)}</span>
                                    <span className="text-[10px] text-slate-400 dark:text-slate-500 w-10 text-right flex-shrink-0">{s.count}×</span>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Por gasto */}
              <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl overflow-hidden shadow-sm">
                <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800">
                  <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200">{t('bspend.byExpense')}</h3>
                  <p className="text-xs text-slate-400 dark:text-slate-500 mt-0.5">{t('bspend.byExpenseHint')}</p>
                </div>
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-50 dark:border-slate-800/60 bg-slate-50/50 dark:bg-slate-800/50">
                      <th className="text-left px-4 py-2 text-xs text-slate-400 dark:text-slate-500 font-medium">{t('bspend.name')}</th>
                      <th className="text-left px-4 py-2 text-xs text-slate-400 dark:text-slate-500 font-medium">{t('bspend.category')}</th>
                      <th className="text-right px-4 py-2 text-xs text-slate-400 dark:text-slate-500 font-medium">{t('bspend.qty')}</th>
                      <th className="text-right px-4 py-2 text-xs text-slate-400 dark:text-slate-500 font-medium">{t('bspend.avg')}</th>
                      <th className="text-right px-4 py-2 text-xs text-slate-400 dark:text-slate-500 font-medium">{t('bspend.total')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleByName.map((g) => {
                      const cat = getCategoryById(g.categoryId);
                      return (
                        <tr
                          key={g.key}
                          onClick={() => setTrendGroup({ name: g.name, categoryId: g.categoryId })}
                          className="border-b border-slate-50 dark:border-slate-800/60 hover:bg-slate-50/60 hover:dark:bg-slate-800/60 cursor-pointer transition-colors"
                        >
                          <td className="px-4 py-2 font-medium text-slate-700 dark:text-slate-200">{g.name}</td>
                          <td className="px-4 py-2 text-slate-500 dark:text-slate-400">
                            <div>{cat?.icon} {cat?.name ?? t('bspend.other')}</div>
                            {g.subcategoryId && (
                              <div className="text-xs text-slate-400 dark:text-slate-500">{subcategoryName(g.subcategoryId)}</div>
                            )}
                          </td>
                          <td className="px-4 py-2 text-right text-slate-500 dark:text-slate-400">{g.count}</td>
                          <td className="px-4 py-2 text-right text-slate-500 dark:text-slate-400">{formatBRL(g.average)}</td>
                          <td className="px-4 py-2 text-right font-semibold text-amber-600 dark:text-amber-400">{formatBRL(g.total)}</td>
                        </tr>
                      );
                    })}
                    {visibleByName.length === 0 && (
                      <tr>
                        <td colSpan={5} className="px-4 py-6 text-center text-slate-400 dark:text-slate-500 text-sm">
                          {t('bspend.noneInCat')}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </>
      )}

      {showQuickExpense && <QuickExpenseForm onClose={() => setShowQuickExpense(false)} />}
      {editingEntry && <QuickExpenseForm entry={editingEntry} onClose={() => setEditingEntry(null)} />}
      {pendingDelete && (
        <ConfirmDeleteEntry
          entry={pendingDelete}
          onConfirm={() => { deleteEntry(pendingDelete.id); setPendingDelete(null); }}
          onCancel={() => setPendingDelete(null)}
        />
      )}
      {openFigure && (
        <SpendingFigureModal
          title={figureTitle[openFigure]}
          monthLabel={`${monthNameFull(month)}/${year}`}
          sections={figureSections(openFigure, {
            entries: allEntries, year, month, config: monthConfig, savings: monthSavings, flow, resto, budget, covered,
          })}
          onClose={() => setOpenFigure(null)}
        />
      )}
      {trendGroup && (
        <TrendModal
          title={trendGroup.name}
          icon={trendCategory?.icon}
          points={entryNameTrend(allEntries, trendGroup.name, trendGroup.categoryId)}
          onClose={() => setTrendGroup(null)}
        />
      )}
    </div>
  );
}

/** A summary card that opens the transactions behind its number. */
function FigureCard({ figure, onOpen, title, children }: { figure: SpendingFigure; onOpen: (f: SpendingFigure) => void; title?: string; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={() => onOpen(figure)}
      title={title}
      className="flex flex-col items-stretch justify-start text-left bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-4 shadow-sm hover:border-slate-300 hover:dark:border-slate-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 transition-colors"
    >
      {children}
    </button>
  );
}
