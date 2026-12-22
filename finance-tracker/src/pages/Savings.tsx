import { Fragment, useState } from 'react';
import { Plus, Target, Wallet, Trash2, ChevronLeft, ChevronRight, ArrowDownUp, EyeOff, Eye, Flag, X } from 'lucide-react';
import { useSavingsStore, netOfMovements } from '../store/savingsStore';
import { useFinancialStore } from '../store/financialStore';
import { useInvestmentSavingsStore } from '../store/investmentSavingsStore';
import { totalPlanned } from '../selectors/monthSelectors';
import { GoalForm } from '../components/savings/GoalForm';
import { GoalProgressCard } from '../components/savings/GoalProgressCard';
import { GoalDetailModal } from '../components/savings/GoalDetailModal';
import { TargetForm } from '../components/savings/TargetForm';
import { SavingMovementsModal } from '../components/savings/SavingMovementsModal';
import { goalProgress, goalWalletTotals, walletMonthFlow, walletMonthActual } from '../selectors/goalProgressSelectors';
import { savingCellStatus, savingFillPct, type SavingStatus } from '../selectors/savingStatusSelectors';
import { AmountInput } from '../components/shared/AmountInput';
import { EmptyState } from '../components/shared/EmptyState';
import { ConfirmDialog } from '../components/shared/ConfirmDialog';
import { FloatingActions } from '../components/shared/FloatingActions';
import { formatBRL, monthName } from '../utils/formatters';
import { getCurrentYearMonth, yearRange, monthsInYear } from '../utils/dateUtils';
import { useFxRates } from '../hooks/useFxRates';
import { CURRENCY_SYMBOLS } from '../utils/fxRates';
import type { SavingGoal, SavingsTarget } from '../types';
import { t, type TKey } from '../i18n';

// Shared cell classes for the month × wallet grid. Sticky cells must be opaque —
// a translucent one lets the row scrolling underneath show straight through — and
// every border lives on a cell because the table is `border-separate` (see the
// comment on the scroll container below).
const STICKY_COL = 'sticky left-0';
const HEAD_CELL =
  'sticky top-0 z-20 bg-white dark:bg-slate-900 border-b border-slate-100 dark:border-slate-800';
const BODY_CELL = 'border-b border-slate-50 dark:border-slate-800/60';
const FOOT_CELL =
  'sticky bottom-0 z-20 bg-slate-50 dark:bg-slate-800 border-t-2 border-slate-200 dark:border-slate-700';

// Each wallet cell is a load bar: the plan is the empty track, and what really
// happened (sync or log — never a hand tick) fills it. Fills stay soft so the
// numbers on top remain readable; the 2px `bar` edge carries the level.
const SAVING_TONE: Record<SavingStatus, { border: string; fill: string; bar: string; text: string; label: TKey }> = {
  empty: {
    border: 'border-slate-100 dark:border-slate-800',
    fill: '', bar: '', text: 'text-slate-400 dark:text-slate-500',
    label: 'savings.tone.empty',
  },
  planned: {
    border: 'border-dashed border-slate-300 dark:border-slate-600',
    fill: '', bar: '', text: 'text-slate-400 dark:text-slate-500',
    label: 'savings.tone.planned',
  },
  partial: {
    border: 'border-amber-300/70 dark:border-amber-500/40',
    fill: 'bg-amber-400/20 dark:bg-amber-400/15', bar: 'bg-amber-500 dark:bg-amber-400',
    text: 'text-amber-700 dark:text-amber-300',
    label: 'savings.tone.partial',
  },
  done: {
    border: 'border-emerald-300/70 dark:border-emerald-500/40',
    fill: 'bg-emerald-400/20 dark:bg-emerald-400/15', bar: 'bg-emerald-500 dark:bg-emerald-400',
    text: 'text-emerald-700 dark:text-emerald-300',
    label: 'savings.tone.done',
  },
  unplanned: {
    border: 'border-emerald-300/70 dark:border-emerald-500/40',
    fill: 'bg-emerald-400/20 dark:bg-emerald-400/15', bar: 'bg-emerald-500 dark:bg-emerald-400',
    text: 'text-emerald-700 dark:text-emerald-300',
    label: 'savings.tone.unplanned',
  },
  missed: {
    border: 'border-red-300/70 dark:border-red-500/40',
    fill: 'bg-red-400/15 dark:bg-red-400/10', bar: 'bg-red-500 dark:bg-red-400',
    text: 'text-red-600 dark:text-red-300',
    label: 'savings.tone.missed',
  },
  withdrawn: {
    border: 'border-red-400/80 dark:border-red-500/60',
    fill: 'bg-red-500/20 dark:bg-red-500/20', bar: 'bg-red-600 dark:bg-red-400',
    text: 'text-red-600 dark:text-red-300',
    label: 'savings.tone.withdrawn',
  },
};
const LEGEND: { status: SavingStatus; fill: number }[] = [
  { status: 'planned', fill: 0 },
  { status: 'partial', fill: 50 },
  { status: 'done', fill: 100 },
  { status: 'missed', fill: 100 },
  { status: 'withdrawn', fill: 100 },
];

export function Savings() {
  const today = getCurrentYearMonth();
  const { year: cy } = today;
  const [year, setYear] = useState(cy);
  const [showForm, setShowForm] = useState(false);
  const [editingGoal, setEditingGoal] = useState<SavingGoal | undefined>();
  const [pendingDelete, setPendingDelete] = useState<SavingGoal | null>(null);
  const [detailGoalId, setDetailGoalId] = useState<string | null>(null);
  const [movementsFor, setMovementsFor] = useState<{ goalId: string; month: number } | null>(null);
  const [showTargetForm, setShowTargetForm] = useState(false);
  const [editingTarget, setEditingTarget] = useState<SavingsTarget | undefined>();
  const [pendingTargetDelete, setPendingTargetDelete] = useState<SavingsTarget | null>(null);

  const {
    goals, monthlySavings, targets, statsStart, setStatsStart,
    addGoal, updateGoal, deleteGoal, setSaving, setGoalHiddenInYear,
    addTarget, updateTarget, deleteTarget,
  } = useSavingsStore();
  const { entries, monthConfigs } = useFinancialStore();
  const { rates: fxRates } = useFxRates();
  const years = yearRange(2024);

  // Per-goal: planned vs actual for selected year. Actual is what the sync or
  // the log says happened (monthActual), never a hand-ticked plan.
  function getGoalYearStats(goalId: string) {
    const savs = monthlySavings.filter((s) => s.year === year && s.goalId === goalId && inPeriod(s.month));
    const planned = savs.reduce((sum, s) => sum + s.plannedAmount, 0);
    const goal = goals.find((g) => g.id === goalId);
    const actual = goal ? periodMonths.reduce((sum, m) => sum + (monthActual(goal, m).realized ?? 0), 0) : 0;
    // Where the year is heading: a month counts what really happened once
    // anything was recorded or the month is over (nothing recorded = 0 saved),
    // and its plan only while it's still ahead and untouched.
    const expected = goal
      ? periodMonths.reduce((sum, m) => {
          const { entry, realized } = monthActual(goal, m);
          if (realized !== null) return sum + realized;
          return sum + (monthIsOver(m) ? 0 : entry?.plannedAmount ?? 0);
        }, 0)
      : 0;
    return { planned, actual, expected };
  }

  // Budget context per month (salary, spending, free cash before savings)
  function getMonthBudget(month: number) {
    const config = monthConfigs.find((c) => c.year === year && c.month === month);
    const monthEntries = entries.filter((e) => e.year === year && e.month === month);
    const salary = config?.actualSalary ?? config?.plannedSalary ?? 0;
    const spending = totalPlanned(monthEntries);
    return { salary, spending, resto: salary - spending };
  }

  // Year-level totals across all goals
  // The savings period (savingsStore.statsStart): every statistic on this page
  // ignores months before it. The grid still shows them, dimmed, below a divider.
  const periodKey = (month: number) => `${year}-${String(month).padStart(2, '0')}`;
  const inPeriod = (month: number) => !statsStart || periodKey(month) >= statsStart;
  const periodMonths = monthsInYear().filter(inPeriod);
  const periodLabel = statsStart
    ? `${monthName(Number(statsStart.slice(5))).toLowerCase()}/${statsStart.slice(0, 4)}`
    : null;
  // Only worth saying on the cards when the period actually cuts into this year.
  const periodCutsYear = !!statsStart && periodMonths.length < 12;

  const allYearSavings = monthlySavings.filter((s) => s.year === year && inPeriod(s.month));
  const totalYearPlanned = allYearSavings.reduce((sum, s) => sum + s.plannedAmount, 0);
  // What actually went into investments, synced from the Investment app.
  // Read-only here — this page plans, that app records.
  const syncedMonths = useInvestmentSavingsStore((s) => s.months);
  const syncedWallets = useInvestmentSavingsStore((s) => s.wallets);
  const walletName = (id: string) => syncedWallets.find((w) => w.id === id)?.name ?? id;
  /** Name of a local savings wallet (a grid column), as opposed to an Investment-app one. */
  const savingsWalletName = (id: string) => goals.find((g) => g.id === id)?.name ?? id;
  const syncedFor = (month: number) => syncedMonths[`${year}-${String(month).padStart(2, '0')}`];
  const syncedYear = periodMonths
    .map(syncedFor)
    .filter((m): m is NonNullable<typeof m> => !!m);
  const hasSyncedData = syncedYear.length > 0;

  // Two honest readings of "what did I actually save", and they can differ by a
  // lot in a year with big withdrawals — money put in, versus money put in that
  // stayed in. Neither is wrong, so it's a switch rather than a silent choice.
  const [basis, setBasis] = useState<'deposits' | 'net'>('deposits');
  const amountOf = (m: { depositsBRL: number; netBRL: number }) => (basis === 'deposits' ? m.depositsBRL : m.netBRL);
  const totalYearInvested = syncedYear.reduce((sum, m) => sum + amountOf(m), 0);
  const totalYearWithdrawn = syncedYear.reduce((sum, m) => sum + m.withdrawalsBRL, 0);
  const investedPct = totalYearPlanned > 0 ? Math.round((totalYearInvested / totalYearPlanned) * 100) : 0;

  // Where the year's money actually landed, largest first — the "and where did
  // it go" half of the question, which the plan alone can't answer.
  const destinationsThisYear = (() => {
    const totals = new Map<string, number>();
    for (const m of syncedYear) {
      for (const d of m.byDestination) {
        const key = `${d.wallet} · ${d.assetClass}`;
        totals.set(key, (totals.get(key) ?? 0) + amountOf(d));
      }
    }
    return [...totals.entries()]
      .filter(([, v]) => Math.abs(v) > 0)
      .sort((a, b) => b[1] - a[1]);
  })();

  // For a goal linked to one or more Investment-app wallets: what actually
  // landed in them in one month (summed across wallets and across asset classes
  // — most caixinhas only ever hold one, but a wallet isn't restricted to it),
  // and the transactions behind it. Always net — the cell shows the month's real
  // result; the deposits/net toggle only applies to the year summary above.
  function investedForGoalMonth(goal: SavingGoal, month: number) {
    // The month's own log re-prices a foreign transfer at the reais really paid.
    const log = monthlySavings.find((s) => s.year === year && s.month === month && s.goalId === goal.id)?.movements;
    return walletMonthFlow(syncedFor(month), goal.linkedWalletIds ?? [], log);
  }

  /**
   * What really happened in one wallet × month, from exactly one source: the
   * Investment sync for a connected wallet (when it has anything that month),
   * otherwise the movement log here. `realized: null` = nothing happened.
   */
  function monthActual(goal: SavingGoal, month: number) {
    const entry = monthlySavings.find((s) => s.year === year && s.month === month && s.goalId === goal.id);
    return { entry, movements: entry?.movements ?? [], ...walletMonthActual(goal, entry, syncedFor(month)) };
  }

  // Year totals across all wallets (hidden ones too). Below the sync helpers
  // they read, which are consts and so not usable before this point.
  const yearActuals = goals.flatMap((g) => periodMonths.map((m) => monthActual(g, m)));
  const totalYearActual = yearActuals.reduce((sum, a) => sum + (a.realized ?? 0), 0);
  const yearPct = totalYearPlanned > 0 ? Math.min(100, Math.round((totalYearActual / totalYearPlanned) * 100)) : 0;
  // Money taken back out of savings this year. `totalYearActual` already nets it
  // off, which is correct but invisible — this is what makes a resgate legible
  // instead of just a number that quietly went down.
  const totalYearWithdrawnFromSavings = yearActuals.reduce((sum, a) => sum + a.withdrawn, 0);

  const monthIsOver = (month: number) => year < cy || (year === cy && month < today.month);

  // Wallets with nothing going on this year can be hidden from the grid, per
  // year — a view setting only; their rows still count in every total.
  const visibleGoals = goals.filter((g) => !g.hiddenYears?.includes(year));
  const hiddenGoals = goals.filter((g) => g.hiddenYears?.includes(year));

  return (
    <div>
      <div className="flex items-center justify-between flex-wrap gap-3 mb-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100">{t('budgetA.year.savings')}</h1>
          <p className="text-slate-500 dark:text-slate-400 text-sm mt-0.5">{t('savings.page.subtitle')}</p>
        </div>
        <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
          <div className="flex items-center gap-1">
            <button onClick={() => setYear((y) => Math.max(years[0], y - 1))} className="p-2 hover:bg-white hover:dark:bg-slate-900 rounded-xl border border-transparent hover:border-slate-200 hover:dark:border-slate-700 transition-all">
              <ChevronLeft size={16} className="text-slate-500 dark:text-slate-400" />
            </button>
            <select value={year} onChange={(e) => setYear(Number(e.target.value))} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-sm font-medium focus:outline-none">
              {years.map((y) => <option key={y} value={y}>{y}</option>)}
            </select>
            <button onClick={() => setYear((y) => Math.min(years[years.length - 1], y + 1))} className="p-2 hover:bg-white hover:dark:bg-slate-900 rounded-xl border border-transparent hover:border-slate-200 hover:dark:border-slate-700 transition-all">
              <ChevronRight size={16} className="text-slate-500 dark:text-slate-400" />
            </button>
          </div>
          <button
            onClick={() => { setEditingGoal(undefined); setShowForm(true); }}
            title={t('savings.page.walletTitle')}
            className="flex items-center gap-2 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 px-3 py-2 rounded-xl text-sm font-medium hover:bg-white hover:dark:bg-slate-900 transition-colors"
          >
            <Plus size={15} />
            {t('savings.page.newWallet')}
          </button>
          <button
            onClick={() => { setEditingTarget(undefined); setShowTargetForm(true); }}
            title={t('savings.page.goalTitle')}
            className="flex items-center gap-2 bg-blue-600 text-white px-4 py-2 rounded-xl text-sm font-medium hover:bg-blue-700 transition-colors"
          >
            <Target size={15} />
            {t('savings.newGoal')}
          </button>
        </div>
      </div>

      {goals.length === 0 ? (
        <EmptyState
          icon="🏦"
          title={t('savings.page.emptyTitle')}
          description={t('savings.page.emptyDesc')}
        />
      ) : (
        <>
          {/* Year totals summary */}
          {(totalYearPlanned > 0 || hasSyncedData) && (
            <div className={`grid grid-cols-1 ${hasSyncedData ? 'sm:grid-cols-3' : 'sm:grid-cols-2'} gap-3 sm:gap-4 mb-6`}>
              <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-4 shadow-sm">
                <div className="text-xs text-slate-500 dark:text-slate-400 mb-1">{t('savings.page.plannedYear', { year })}</div>
                <div className="text-xl font-bold text-slate-700 dark:text-slate-200">{formatBRL(totalYearPlanned)}</div>
                <div className="text-xs text-slate-400 dark:text-slate-500 mt-0.5">
                  {periodCutsYear
                    ? periodMonths.length === 0 ? t('savings.page.beforePeriod', { since: periodLabel ?? '' }) : t('savings.page.since', { since: periodLabel ?? '' })
                    : t('savings.page.allGoals')}
                </div>
              </div>
              <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-4 shadow-sm">
                <div className="text-xs text-slate-500 dark:text-slate-400 mb-1">{t('savings.page.actual')}</div>
                <div className="text-xl font-bold text-emerald-600 dark:text-emerald-400">{formatBRL(totalYearActual)}</div>
                <div className="flex items-center gap-2 mt-1.5">
                  <div className="flex-1 h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                    <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${yearPct}%` }} />
                  </div>
                  <span className="text-xs text-slate-400 dark:text-slate-500 flex-shrink-0">{yearPct}%</span>
                </div>
                {totalYearWithdrawnFromSavings > 0 && (
                  <div className="text-xs text-red-500 dark:text-red-400 mt-1">
                    {t('savings.page.alreadyDeducted', { amount: formatBRL(totalYearWithdrawnFromSavings) })}
                  </div>
                )}
              </div>
              {hasSyncedData && (
                <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-4 shadow-sm">
                  <div className="text-xs text-slate-500 dark:text-slate-400 mb-1 flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5">
                      <ArrowDownUp size={11} className="text-violet-500 dark:text-violet-400" />
                      {t('savings.page.investedReally')}
                    </span>
                    <span className="flex items-center gap-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg p-0.5">
                      {(['deposits', 'net'] as const).map((b) => (
                        <button
                          key={b}
                          onClick={() => setBasis(b)}
                          title={b === 'deposits' ? t('savings.page.onlyIn') : t('savings.page.inMinusOut')}
                          className={`px-1.5 py-0.5 rounded-md text-[10px] font-medium transition-colors ${
                            basis === b
                              ? 'bg-white dark:bg-slate-700 text-slate-700 dark:text-slate-100 shadow-sm'
                              : 'text-slate-400 dark:text-slate-500'
                          }`}
                        >
                          {b === 'deposits' ? t('savings.page.depositsBtn') : t('savings.page.netBtn')}
                        </button>
                      ))}
                    </span>
                  </div>
                  <div className={`text-xl font-bold ${totalYearInvested >= 0 ? 'text-violet-600 dark:text-violet-400' : 'text-red-500 dark:text-red-400'}`}>
                    {formatBRL(totalYearInvested)}
                  </div>
                  <div className="text-xs text-slate-400 dark:text-slate-500 mt-0.5">
                    {totalYearPlanned > 0
                      ? `${t('savings.page.pctOfPlan', { pct: investedPct })} · ${totalYearInvested >= totalYearPlanned ? '+' : ''}${formatBRL(totalYearInvested - totalYearPlanned)}`
                      : t('savings.page.fromInvestments')}
                    {basis === 'deposits' && totalYearWithdrawn > 0 && ` · ${t('savings.page.withdrawn', { amount: formatBRL(totalYearWithdrawn) })}`}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Where the money actually landed — straight from the Investment app,
              so nothing has to be recorded by hand in two places. */}
          {destinationsThisYear.length > 0 && (
            <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-4 mb-6">
              <div className="text-xs text-slate-500 dark:text-slate-400 mb-2.5">
                {t('savings.page.whereWent', { year })} <span className="text-slate-400 dark:text-slate-500">· {t('savings.page.syncedFrom')}</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {destinationsThisYear.map(([label, value]) => (
                  <span
                    key={label}
                    className="inline-flex items-center gap-1.5 text-xs bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-700 rounded-lg px-2.5 py-1.5"
                  >
                    <span className="text-slate-500 dark:text-slate-400">{label}</span>
                    <span className={`font-semibold ${value >= 0 ? 'text-slate-700 dark:text-slate-200' : 'text-red-500 dark:text-red-400'}`}>
                      {formatBRL(value)}
                    </span>
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Progress toward each goal's target — all-time, independent of the
              year selector above (a 50k goal doesn't restart every January).
              Only real goals appear here; a savings wallet on its own is just a
              bucket in the grid below until some goal counts it. */}
          <div className="flex items-baseline justify-between gap-3 mb-3">
            <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-200">{t('savings.page.progress')}</h2>
            {targets.length > 0 && (
              <span className="text-xs text-slate-400 dark:text-slate-500">
                {periodLabel
                  ? t('savings.page.accSince', { since: periodLabel })
                  : t('savings.page.accAllTime')}
              </span>
            )}
          </div>
          {targets.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 border border-dashed border-slate-200 dark:border-slate-700 rounded-2xl p-6 text-center mb-6">
              <p className="text-sm text-slate-500 dark:text-slate-400">{t('savings.page.noGoals')}</p>
              <p className="text-xs text-slate-400 dark:text-slate-500 mt-1 max-w-md mx-auto">
                {t('savings.page.noGoalsHint')}
              </p>
              <button
                onClick={() => { setEditingTarget(undefined); setShowTargetForm(true); }}
                className="inline-flex items-center gap-2 bg-blue-600 text-white px-4 py-2 rounded-xl text-sm font-medium hover:bg-blue-700 transition-colors mt-3"
              >
                <Target size={15} />
                {t('savings.page.firstGoal')}
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 mb-6">
              {targets.map((target) => {
                const stats = target.walletIds
                  .map(getGoalYearStats)
                  .reduce((acc, s) => ({ planned: acc.planned + s.planned, actual: acc.actual + s.actual }), { planned: 0, actual: 0 });
                return (
                  <GoalProgressCard
                    key={target.id}
                    goal={target}
                    progress={goalProgress(target, goals, syncedMonths, monthlySavings, today, fxRates, statsStart)}
                    walletName={savingsWalletName}
                    year={year}
                    yearPlanned={stats.planned}
                    yearActual={stats.actual}
                    onOpen={() => setDetailGoalId(target.id)}
                    onEdit={() => { setEditingTarget(target); setShowTargetForm(true); }}
                    onDelete={() => setPendingTargetDelete(target)}
                  />
                );
              })}
            </div>
          )}

          {/* Month × Goal grid */}
          <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl overflow-hidden">
            {/* A bounded 2D scroll container, not just `overflow-x-auto`: a sticky
                header anchors to its nearest scrolling ancestor, and a wrapper that
                only ever scrolls sideways gives `top-0` nothing to stick against —
                the header would scroll away with the page. Capping the height moves
                the vertical scroll in here, where both axes can pin. The table is
                `border-separate` for the same reason: with collapsed borders the
                lines belong to the table grid, not the cells, so a sticky row leaves
                its own border behind. Every border below therefore sits on a cell. */}
            {hiddenGoals.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 px-4 py-2 border-b border-slate-100 dark:border-slate-800 text-xs">
                <span className="text-slate-400 dark:text-slate-500 mr-1">
                  <EyeOff size={11} className="inline -mt-0.5 mr-1" />
                  {t('savings.page.hiddenIn', { year })}
                </span>
                {hiddenGoals.map((g) => (
                  <button
                    key={g.id}
                    onClick={() => setGoalHiddenInYear(g.id, year, false)}
                    title={t('savings.page.showIn', { name: g.name, year })}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2 py-0.5 text-slate-600 dark:text-slate-300 hover:bg-slate-50 hover:dark:bg-slate-800 transition-colors"
                  >
                    <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: g.color }} />
                    {g.name}
                    <Eye size={11} className="text-slate-400 dark:text-slate-500" />
                  </button>
                ))}
              </div>
            )}
            <div className="isolate overflow-auto max-h-[70vh]">
              <table className="w-full text-sm border-separate border-spacing-0">
                <thead>
                  <tr>
                    <th className={`text-left px-4 py-3 text-slate-500 dark:text-slate-400 font-medium w-20 ${HEAD_CELL} ${STICKY_COL} z-30 border-r border-slate-100 dark:border-slate-800`}>{t('budgetA.year.month')}</th>
                    {/* Budget context columns */}
                    <th className={`text-right px-3 py-3 text-slate-400 dark:text-slate-500 font-normal text-xs w-28 ${HEAD_CELL}`}>{t('budgetA.year.salary')}</th>
                    <th className={`text-right px-3 py-3 text-slate-400 dark:text-slate-500 font-normal text-xs w-28 ${HEAD_CELL}`}>{t('savings.page.colSpending')}</th>
                    <th className={`text-right px-3 py-3 text-slate-400 dark:text-slate-500 font-normal text-xs w-28 ${HEAD_CELL}`}>{t('savings.page.colSavings')}</th>
                    <th className={`text-right px-3 py-3 text-violet-500 dark:text-violet-400 font-normal text-xs w-28 ${HEAD_CELL}`} title={t('savings.page.colActualTitle')}>
                      {t('savings.tone.done')}
                    </th>
                    <th className={`text-right px-3 py-3 text-slate-400 dark:text-slate-500 font-normal text-xs w-28 border-r border-slate-100 dark:border-slate-800 ${HEAD_CELL}`}>
                      💰 {t('dash.left')}
                    </th>
                    {/* One column per savings wallet. The header is also where a
                        wallet is edited — including which Investment-app wallets
                        it's connected to — since the cards above are goals now. */}
                    {visibleGoals.map((g) => {
                      const linked = g.linkedWalletIds ?? [];
                      return (
                        <th key={g.id} className={`text-center px-3 py-3 font-medium min-w-[140px] group/col ${HEAD_CELL}`}>
                          <div className="flex items-center justify-center gap-1">
                            <button
                              onClick={() => { setEditingGoal(g); setShowForm(true); }}
                              title={linked.length > 0 ? t('savings.page.connectedTo', { names: linked.map(walletName).join(' · ') }) : t('savings.editWallet')}
                              className="truncate hover:underline decoration-dotted"
                              style={{ color: g.color }}
                            >
                              {g.name}
                            </button>
                            {g.currency && g.currency !== 'BRL' && (
                              <span
                                className="text-[9px] font-semibold text-slate-400 dark:text-slate-500 border border-slate-200 dark:border-slate-700 rounded px-1 flex-shrink-0"
                                title={t('savings.page.heldIn', { currency: g.currency })}
                              >
                                {g.currency}
                              </span>
                            )}
                            {linked.length > 0 && (
                              <ArrowDownUp size={10} className="text-violet-500 dark:text-violet-400 flex-shrink-0" />
                            )}
                            <button
                              onClick={() => setGoalHiddenInYear(g.id, year, true)}
                              title={t('savings.page.hideIn', { year })}
                              className="p-0.5 text-slate-300 dark:text-slate-600 hover:text-slate-600 hover:dark:text-slate-300 opacity-0 group-hover/col:opacity-100 transition-all flex-shrink-0"
                            >
                              <EyeOff size={11} />
                            </button>
                            <button
                              onClick={() => setPendingDelete(g)}
                              title={t('savings.page.deleteWallet')}
                              className="p-0.5 text-slate-300 dark:text-slate-600 hover:text-red-500 hover:dark:text-red-400 opacity-0 group-hover/col:opacity-100 transition-all flex-shrink-0"
                            >
                              <Trash2 size={11} />
                            </button>
                          </div>
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody>
                  {monthsInYear().map((month) => {
                    const monthSavings = monthlySavings.filter(
                      (s) => s.year === year && s.month === month
                    );
                    const { salary, spending } = getMonthBudget(month);
                    const monthSavingsTotal = monthSavings.reduce((sum, s) => sum + s.plannedAmount, 0);
                    const sobra = salary - spending - monthSavingsTotal;
                    const hasConfig = salary > 0 || spending > 0;
                    const before = !inPeriod(month);
                    const periodStartsHere = !!statsStart && periodKey(month) === statsStart;
                    return (
                      <Fragment key={month}>
                      {periodStartsHere && (
                        <tr>
                          {/* The boundary between the previous period and the
                              current one. The label is pinned left so it stays
                              readable while the wallet columns scroll sideways. */}
                          <td colSpan={6 + visibleGoals.length} className="p-0 border-t-2 border-dashed border-violet-400/70 dark:border-violet-500/60">
                            <div className="sticky left-0 inline-flex items-center gap-2 px-4 py-1 text-[11px] text-violet-600 dark:text-violet-300 bg-violet-50 dark:bg-violet-500/10 rounded-br-lg">
                              <Flag size={11} />
                              <span className="font-medium">{t('savings.page.periodSince', { since: periodLabel ?? '' })}</span>
                              <span className="text-violet-400 dark:text-violet-400/70">· {t('savings.page.periodNote')}</span>
                              <button
                                onClick={() => setStatsStart(null)}
                                title={t('savings.page.removeCut')}
                                className="ml-1 p-0.5 rounded hover:bg-violet-100 hover:dark:bg-violet-500/20"
                              >
                                <X size={11} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      )}
                      {/* Months before the period stay visible but dimmed —
                          every cell except the pinned month label, which must stay
                          opaque or the scrolled columns would show through it. */}
                      <tr className={`group/row hover:bg-slate-50/50 hover:dark:bg-slate-800/50 transition-colors ${before ? '[&>td:not(:first-child)]:opacity-45' : ''}`}>
                        {/* Pinned left: the only label saying which row you're on
                            once the wallet columns scroll sideways. Opaque, so it
                            repeats the row's hover tint rather than letting the
                            cells underneath show through. */}
                        <td className={`px-4 py-2.5 text-slate-600 dark:text-slate-300 font-medium ${BODY_CELL} ${STICKY_COL} z-10 bg-white dark:bg-slate-900 border-r border-slate-100 dark:border-slate-800 group-hover/row:bg-slate-50 group-hover/row:dark:bg-slate-800`}>
                          <div className="flex items-center justify-between gap-1">
                            <span className={before ? 'text-slate-400 dark:text-slate-500' : ''}>{monthName(month)}</span>
                            {!periodStartsHere && (
                              <button
                                onClick={() => setStatsStart(periodKey(month))}
                                title={t('savings.page.startHere', { month: `${monthName(month).toLowerCase()}/${year}` })}
                                className="p-0.5 rounded text-slate-300 dark:text-slate-600 hover:text-violet-500 hover:dark:text-violet-400 opacity-0 group-hover/row:opacity-100 transition-opacity"
                              >
                                <Flag size={11} />
                              </button>
                            )}
                          </div>
                        </td>
                        {/* Budget context cells */}
                        <td className={`px-3 py-2.5 text-right text-xs text-slate-400 dark:text-slate-500 ${BODY_CELL}`}>
                          {hasConfig ? formatBRL(salary) : '—'}
                        </td>
                        <td className={`px-3 py-2.5 text-right text-xs text-slate-400 dark:text-slate-500 ${BODY_CELL}`}>
                          {hasConfig ? formatBRL(spending) : '—'}
                        </td>
                        <td className={`px-3 py-2.5 text-right text-xs text-blue-500 dark:text-blue-400 font-medium ${BODY_CELL}`}>
                          {monthSavingsTotal !== 0 ? formatBRL(monthSavingsTotal) : '—'}
                        </td>
                        {/* The sum of the wallet cells to the right — every wallet,
                            hidden ones too — read the same way each cell is
                            (monthActual: sync for a connected wallet, else the log;
                            always net). Not the Investment app's month total: that
                            covers wallets no savings wallet points at, counts
                            deposits only by default, and prices foreign transfers at
                            its own estimate, so it disagreed with the cells. */}
                        {(() => {
                          const parts = goals
                            .map((goal) => ({ goal, realized: monthActual(goal, month).realized }))
                            .filter((p): p is { goal: SavingGoal; realized: number } => p.realized !== null);
                          const value = parts.reduce((sum, p) => sum + p.realized, 0);
                          return (
                            <td
                              className={`px-3 py-2.5 text-right text-xs font-medium ${BODY_CELL} ${
                                parts.length === 0 ? 'text-slate-300 dark:text-slate-600'
                                : value >= 0 ? 'text-violet-600 dark:text-violet-400'
                                : 'text-red-500 dark:text-red-400'
                              }`}
                              title={parts.length > 0 ? parts.map((p) => `${p.goal.name}: ${formatBRL(p.realized)}`).join('\n') : undefined}
                            >
                              {parts.length > 0 ? formatBRL(value) : '—'}
                            </td>
                          );
                        })()}
                        <td className={`px-3 py-2.5 text-right text-xs font-semibold border-r border-slate-100 dark:border-slate-800 ${BODY_CELL} ${
                          !hasConfig ? 'text-slate-300 dark:text-slate-600'
                          : sobra >= 0 ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-red-500 dark:text-red-400'
                        }`}>
                          {!hasConfig ? '—' : formatBRL(sobra)}
                        </td>
                        {/* Wallet cells: each one is a load bar. The plan is the
                            only input; the fill behind it is how much of that plan
                            really happened (see SAVING_TONE / savingFillPct). */}
                        {visibleGoals.map((goal) => {
                          const g = goal; // the cell reads wallet fields (currency, …) below
                          const { entry, movements, invested, fromSync, realized } = monthActual(goal, month);
                          const linkedWallets = goal.linkedWalletIds ?? [];
                          const logged = movements.length > 0;
                          const openLog = () => setMovementsFor({ goalId: goal.id, month });
                          const planned = entry?.plannedAmount ?? 0;
                          const status = savingCellStatus(planned, realized, monthIsOver(month));
                          const fill = savingFillPct(planned, realized, status);
                          const tone = SAVING_TONE[status];

                          // The month's real result, one number, with how many
                          // transactions make it up; the detail is in the log modal.
                          // A connected wallet reads the Investment sync (same rule as
                          // goal progress), falling back to its own log otherwise.
                          let resultLabel: string | null = null;
                          let count: number | null = null;
                          let source = '';
                          if (fromSync) {
                            resultLabel = formatBRL(invested.net);
                            count = invested.transactions?.length ?? null;
                            source = `${t('savings.investmentsApp')} · ${linkedWallets.map(walletName).join(' · ')}`;
                          } else if (logged) {
                            // A foreign wallet reads in its own currency here: that's
                            // what's actually sitting in it. The BRL figure is what left
                            // the account that month — see the modal.
                            const nativeNet = movements.reduce(
                              (sum, m) => sum + (m.type === 'withdrawal' ? -1 : 1) * (m.nativeAmount ?? 0),
                              0
                            );
                            const foreign = g.currency && g.currency !== 'BRL' && nativeNet !== 0;
                            resultLabel = foreign
                              ? `${CURRENCY_SYMBOLS[g.currency!]} ${(nativeNet / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                              : formatBRL(realized ?? 0);
                            count = movements.length;
                            source = foreign ? t('savings.page.leftAccount', { amount: formatBRL(realized ?? 0) }) : t('savings.loggedHere');
                          }
                          // The share only says something when it isn't implied by the
                          // colour — part of the plan, or beyond it.
                          const pct = planned > 0 && realized !== null && realized > 0 && realized !== planned
                            ? Math.round((realized / planned) * 100)
                            : null;
                          const title = [
                            t(tone.label),
                            planned !== 0 ? t('savings.page.plannedAmt', { amount: formatBRL(planned) }) : null,
                            realized !== null ? t('savings.page.actualAmt', { amount: formatBRL(realized) }) : null,
                            source || null,
                          ].filter(Boolean).join(' · ');

                          return (
                            <td key={goal.id} className={`px-2 py-1.5 group/cell ${BODY_CELL}`}>
                              <div
                                title={title}
                                className={`relative overflow-hidden rounded-lg border ${tone.border}`}
                              >
                                {/* The load: a soft fill behind the text, plus a crisp
                                    2px edge at the bottom so the level reads at a glance
                                    even where the fill is faint. */}
                                <div
                                  className={`absolute inset-y-0 left-0 ${tone.fill} transition-[width] duration-500`}
                                  style={{ width: `${fill}%` }}
                                />
                                <div
                                  className={`absolute bottom-0 left-0 h-0.5 ${tone.bar} transition-[width] duration-500`}
                                  style={{ width: `${fill}%` }}
                                />
                                <div className="relative">
                                  <AmountInput
                                    value={planned}
                                    onChange={(v) => setSaving(year, month, goal.id, { plannedAmount: v })}
                                    className="w-full text-center text-xs font-medium !bg-transparent dark:!bg-transparent !border-0 !py-1 !px-2 focus:!ring-1 focus:!ring-inset focus:placeholder:!text-transparent"
                                    placeholder="R$ 0"
                                    allowNegative
                                  />
                                  <button
                                    onClick={openLog}
                                    className={`w-full h-4 [@media(pointer:coarse)]:h-7 mb-1 px-1 flex items-center justify-center gap-1 text-[10px] tabular-nums whitespace-nowrap overflow-hidden ${tone.text}`}
                                  >
                                    {resultLabel !== null ? (
                                      <>
                                        <span className="inline-flex items-center gap-0.5 opacity-70">
                                          <ArrowDownUp size={8} />
                                          {count ?? ''}
                                        </span>
                                        <span className="font-semibold">{resultLabel}</span>
                                        {pct !== null && <span className="opacity-70">· {pct}%</span>}
                                      </>
                                    ) : status === 'missed' ? (
                                      <span className="font-medium">{t('savings.page.nothingSaved')}</span>
                                    ) : (
                                      <span className="text-slate-400 dark:text-slate-500 hover:text-blue-500 hover:dark:text-blue-400 opacity-0 group-hover/cell:opacity-100 transition-opacity">
                                        {t('savings.page.log')}
                                      </span>
                                    )}
                                  </button>
                                </div>
                              </div>
                            </td>
                          );
                        })}
                      </tr>
                      </Fragment>
                    );
                  })}
                </tbody>
                <tfoot>
                  {/* Pinned to the bottom of the box for the same reason the header
                      is pinned to the top: the year total is what you compare a
                      column against, and it was always one scroll away. */}
                  <tr>
                    <td className={`px-4 py-2.5 text-sm font-semibold text-slate-700 dark:text-slate-200 ${FOOT_CELL} ${STICKY_COL} z-30 border-r border-slate-100 dark:border-slate-800`}>{t('budgetA.year.total')}</td>
                    <td className={`px-3 py-2.5 text-xs text-slate-300 dark:text-slate-600 text-right ${FOOT_CELL}`}>—</td>
                    <td className={`px-3 py-2.5 text-xs text-slate-300 dark:text-slate-600 text-right ${FOOT_CELL}`}>—</td>
                    <td className={`px-3 py-2.5 text-xs text-slate-300 dark:text-slate-600 text-right ${FOOT_CELL}`}>—</td>
                    <td className={`px-3 py-2.5 text-xs font-bold text-right ${FOOT_CELL} ${totalYearActual >= 0 ? 'text-violet-600 dark:text-violet-400' : 'text-red-500 dark:text-red-400'}`}>
                      {formatBRL(totalYearActual)}
                    </td>
                    <td className={`px-3 py-2.5 border-r border-slate-100 dark:border-slate-800 ${FOOT_CELL}`}></td>
                    {visibleGoals.map((goal) => {
                      // Real where the month already happened, plan where it hasn't
                      // (see getGoalYearStats.expected) — the plan alone kept
                      // counting money that was never saved.
                      const { planned, expected } = getGoalYearStats(goal.id);
                      return (
                        <td key={goal.id} className={`px-3 py-2.5 text-center ${FOOT_CELL}`}>
                          <span
                            className="text-xs font-bold"
                            style={{ color: goal.color }}
                            title={t('savings.page.footTitle', { amount: formatBRL(planned) })}
                          >
                            {formatBRL(expected)}
                          </span>
                        </td>
                      );
                    })}
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-2 px-1 text-[11px] text-slate-400 dark:text-slate-500">
            {LEGEND.map(({ status, fill }) => {
              const tone = SAVING_TONE[status];
              return (
                <span key={status} className="inline-flex items-center gap-1.5">
                  <span className={`relative inline-block w-6 h-3 rounded overflow-hidden border ${tone.border}`}>
                    <span className={`absolute inset-y-0 left-0 ${tone.fill}`} style={{ width: `${fill}%` }} />
                    <span className={`absolute bottom-0 left-0 h-px ${tone.bar}`} style={{ width: `${fill}%` }} />
                  </span>
                  {t(tone.label)}
                </span>
              );
            })}
            <span>· {t('savings.page.legendNote')}</span>
          </div>
        </>
      )}

      {pendingDelete && (() => {
        // deleteGoal() also drops every MonthlySaving of the goal, across all years.
        const history = monthlySavings.filter((s) => s.goalId === pendingDelete.id);
        const saved = history.reduce((sum, s) => sum + (s.movements?.length ? netOfMovements(s.movements) : 0), 0);
        return (
          <ConfirmDialog
            title={t('savings.page.deleteWalletQ')}
            message={
              <>
                <p>
                  {t('savings.page.theWallet')} <strong>{pendingDelete.name}</strong> {t('savings.page.willDeleteHistory')}
                  {history.length > 0 && <> ({t('savings.page.monthsLogged', { count: history.length })}
                  {saved > 0 && <>, {t('savings.page.savedAmt', { amount: formatBRL(saved) })}</>})</>}{t('savings.page.allYears')}
                </p>
                <p className="mt-2">{t('savings.page.cannotUndo')}</p>
              </>
            }
            onConfirm={() => { deleteGoal(pendingDelete.id); setPendingDelete(null); }}
            onCancel={() => setPendingDelete(null)}
          />
        );
      })()}

      {detailGoalId && (() => {
        const target = targets.find((tg) => tg.id === detailGoalId);
        if (!target) return null;
        return (
          <GoalDetailModal
            goal={target}
            progress={goalProgress(target, goals, syncedMonths, monthlySavings, today, fxRates, statsStart)}
            walletTotals={goalWalletTotals(target, goals, syncedMonths, monthlySavings, fxRates, statsStart)}
            walletName={savingsWalletName}
            onClose={() => setDetailGoalId(null)}
          />
        );
      })()}

      {showTargetForm && (
        <TargetForm
          target={editingTarget}
          wallets={goals}
          onSave={(data) => {
            if (editingTarget) updateTarget(editingTarget.id, data);
            else addTarget(data);
          }}
          onClose={() => { setShowTargetForm(false); setEditingTarget(undefined); }}
        />
      )}

      {pendingTargetDelete && (
        <ConfirmDialog
          title={t('savings.page.deleteGoalQ')}
          message={
            <>
              <p>
                {t('savings.page.theGoal')} <strong>{pendingTargetDelete.name}</strong> {t('savings.page.willBeDeleted')}
              </p>
              <p className="mt-2">
                {t('savings.page.goalDeleteNote')}
              </p>
            </>
          }
          onConfirm={() => { deleteTarget(pendingTargetDelete.id); setPendingTargetDelete(null); }}
          onCancel={() => setPendingTargetDelete(null)}
        />
      )}

      <FloatingActions
        actions={[
          {
            label: t('savings.page.newWallet'),
            // Not Plus: the floating buttons are icon-only until hovered, so the
            // two need icons that tell them apart.
            icon: <Wallet size={15} />,
            onClick: () => { setEditingGoal(undefined); setShowForm(true); },
          },
          {
            label: t('savings.newGoal'),
            icon: <Target size={15} />,
            primary: true,
            onClick: () => { setEditingTarget(undefined); setShowTargetForm(true); },
          },
        ]}
      />

      {movementsFor && (() => {
        const goal = goals.find((g) => g.id === movementsFor.goalId);
        if (!goal) return null;
        return (
          <SavingMovementsModal
            goal={goal}
            year={year}
            month={movementsFor.month}
            synced={(goal.linkedWalletIds ?? []).length > 0 ? investedForGoalMonth(goal, movementsFor.month) : undefined}
            onClose={() => setMovementsFor(null)}
          />
        );
      })()}

      {showForm && (
        <GoalForm
          goal={editingGoal}
          onSave={(data) => {
            if (editingGoal) updateGoal(editingGoal.id, data);
            else addGoal(data);
          }}
          onClose={() => { setShowForm(false); setEditingGoal(undefined); }}
        />
      )}
    </div>
  );
}
