import type { MonthlyEntry, MonthConfig, MonthlySaving, EntryStatus } from '../types';
import { getTodayDay, getCurrentYearMonth } from '../utils/dateUtils';

/** True once (year, month) is entirely in the past — no more salary is coming. */
export function isMonthOver(year: number | undefined, month: number | undefined): boolean {
  if (year === undefined || month === undefined) return false;
  const now = getCurrentYearMonth();
  return year < now.year || (year === now.year && month < now.month);
}

/**
 * Entries that count toward spending totals. Credit-card charges
 * (`creditCardId` set) and their aggregated fatura (`linkedCreditCardId`
 * set) are excluded unconditionally — the actual money-out event is a
 * separate "main bank payment" entry that already covers every card's bill,
 * so anything card-linked is visibility/category-breakdown only and must
 * never be summed into Planejado/Pago/Resto (it would double-count against
 * that main payment). Card-linked rows still render normally in the budget
 * list — this only affects the aggregation functions below, not what's shown.
 */
export function countableEntries(entries: MonthlyEntry[]): MonthlyEntry[] {
  // A spend from someone's wallet (paidFromWallet) is the same: the money left the
  // account when it was sent to them (walletTransferTo), which already counts.
  return entries.filter((e) => !e.creditCardId && !e.linkedCreditCardId && !e.paidFromWallet);
}

// Ad-hoc "Registrar gasto" logging is tracked separately from the planned,
// categorized board (see selectors/quickExpenseSelectors.ts) so it doesn't
// clutter it — these are the entries that DO belong on the board.
export function plannedBoardEntries(entries: MonthlyEntry[]): MonthlyEntry[] {
  return countableEntries(entries).filter((e) => !e.isQuickExpense);
}

export function totalPlanned(entries: MonthlyEntry[]): number {
  return plannedBoardEntries(entries).reduce((sum, e) => sum + e.plannedAmount, 0);
}

export function totalPaid(entries: MonthlyEntry[]): number {
  return plannedBoardEntries(entries)
    .filter((e) => e.isPaid)
    .reduce((sum, e) => sum + (e.actualAmount ?? e.plannedAmount), 0);
}

export function totalUnpaid(entries: MonthlyEntry[]): number {
  return plannedBoardEntries(entries)
    .filter((e) => !e.isPaid)
    .reduce((sum, e) => sum + e.plannedAmount, 0);
}

// A forward-looking total for things like Resto: use what was actually paid
// once an item is paid, but fall back to its planned estimate while it's
// still unpaid — never $0. `totalPaid` alone silently drops unpaid entries,
// which made "Real Resto" look artificially larger than what will actually
// be left once every planned expense is eventually paid (it only ever
// subtracted whatever had been paid *so far*, not what's still owed).
export function totalRealizedOrPlanned(entries: MonthlyEntry[]): number {
  return totalPaid(entries) + totalUnpaid(entries);
}

// Same idea as totalRealizedOrPlanned, for savings goals (MonthlySaving has
// the identical plannedAmount/actualAmount/isPaid shape as MonthlyEntry).
export function savingsRealizedOrPlanned(savings: MonthlySaving[]): number {
  return savings.reduce((s, x) => s + (x.isPaid ? (x.actualAmount ?? x.plannedAmount) : x.plannedAmount), 0);
}

// Ad-hoc spending is already realized (always isPaid) — it's real money out,
// so it still counts toward Resto even though it's excluded from the board
// totals above.
export function quickSpentEntries(entries: MonthlyEntry[]): MonthlyEntry[] {
  return countableEntries(entries).filter((e) => e.isQuickExpense && e.isPaid);
}

export function quickSpentTotal(entries: MonthlyEntry[]): number {
  return quickSpentEntries(entries).reduce((sum, e) => sum + (e.actualAmount ?? e.plannedAmount), 0);
}

export function balance(config: MonthConfig | undefined, entries: MonthlyEntry[]): number {
  const salary = config?.actualSalary ?? config?.plannedSalary ?? 0;
  return salary - totalPlanned(entries);
}

export interface MonthResto {
  plannedSalary: number;
  actualSalary: number | undefined;
  /** Salary still expected to land this month — planned minus already received, while the month is still running. */
  salaryStillExpected: number;
  effectiveSalary: number;
  planned: number;
  paid: number; // only entries already marked paid — "money that's physically moved so far"
  paidOrPlanned: number; // paid amount where paid, planned estimate where not — the forward-looking total realResto actually needs
  quickSpent: number; // ad-hoc "Registrar gasto" spending — not on the board, but still real money out
  plannedSavings: number;
  paidSavings: number;
  paidOrPlannedSavings: number; // same idea as paidOrPlanned, for savings
  /**
   * Caixinhas de fatura this month (caixinhaSelectors.caixinhaFlowByMonth().net):
   * guardado − resgatado − fatura paid/pre-covered by a caixinha. Positive = money
   * set aside (out of Resto); negative = a fatura whose money left in an earlier month.
   */
  caixinhaNet: number;
  projectedResto: number; // effectiveSalary - planned - plannedSavings - quickSpent — used before salary is received
  realResto: number; // actualSalary - paidOrPlanned - paidOrPlannedSavings - quickSpent — used once salary is registered; a live forecast that starts equal to projectedResto and converges as each planned item is actually paid (which may differ slightly from its estimate)
  resto: number; // realResto once actualSalary is set, else projectedResto
  hasSalary: boolean;
}

/**
 * Single source of truth for "Resto" (money left over after spending +
 * savings) — previously duplicated with slightly different shapes in
 * the Orçamento list, MonthDetail, and DashboardSummary.
 */
export function monthResto(
  config: MonthConfig | undefined,
  entries: MonthlyEntry[],
  savings: MonthlySaving[],
  caixinhaNet = 0
): MonthResto {
  const planned = totalPlanned(entries);
  const paid = totalPaid(entries);
  const paidOrPlanned = totalRealizedOrPlanned(entries);
  const quickSpent = quickSpentTotal(entries);
  const plannedSalary = config?.plannedSalary ?? 0;
  const actualSalary = config?.actualSalary;

  // Salary can arrive in installments, so `actualSalary` is only what has
  // landed SO FAR (see MonthConfig.receipts). Treating that partial sum as the
  // month's whole income while still subtracting a full month of expenses and
  // savings is what made Resto go deeply negative the moment a first receipt
  // was registered: R$46.048,72 received against R$60.000 planned turned a
  // +R$12.294,51 forecast into −R$1.656,77, understated by exactly the
  // R$13.951,28 still to come.
  //
  // Income now gets the same forward-looking treatment expenses already get
  // (`totalRealizedOrPlanned`: actual where settled, planned estimate where
  // not) — received so far, plus whatever is still due this month. Once the
  // month is behind us there is nothing more coming, so what arrived is final
  // and a shortfall against plan is a real shortfall.
  const monthIsOver = isMonthOver(config?.year, config?.month);
  const salaryStillExpected =
    actualSalary === undefined || monthIsOver || config?.salaryComplete ? 0 : Math.max(0, plannedSalary - actualSalary);
  const effectiveSalary = (actualSalary ?? plannedSalary) + salaryStillExpected;

  const plannedSavings = savings.reduce((s, x) => s + x.plannedAmount, 0);
  const paidSavings = savings
    .filter((x) => x.isPaid)
    .reduce((s, x) => s + (x.actualAmount ?? x.plannedAmount), 0);
  const paidOrPlannedSavings = savingsRealizedOrPlanned(savings);

  const projectedResto = effectiveSalary - planned - plannedSavings - quickSpent - caixinhaNet;
  const realResto = effectiveSalary - paidOrPlanned - paidOrPlannedSavings - quickSpent - caixinhaNet;

  return {
    plannedSalary,
    actualSalary,
    salaryStillExpected,
    effectiveSalary,
    planned,
    paid,
    paidOrPlanned,
    quickSpent,
    plannedSavings,
    paidSavings,
    paidOrPlannedSavings,
    caixinhaNet,
    projectedResto,
    realResto,
    resto: actualSalary !== undefined ? realResto : projectedResto,
    hasSalary: plannedSalary > 0 || actualSalary !== undefined,
  };
}

export interface RestoBarParts {
  /** The month's money: salary received + still expected. */
  total: number;
  /** Paid board entries + ad-hoc spending. */
  spent: number;
  /** Really saved (savings + money put into caixinhas, net). */
  saved: number;
  /** Planned spending and savings still to happen. */
  due: number;
  /** Real Resto when positive. */
  left: number;
}

/** Splits the month's money for the Resto card's bar; the parts add up to `total` when Resto ≥ 0. */
export function restoBar(r: MonthResto): RestoBarParts {
  // Estornos of earlier months can outweigh this month's spending.
  const spent = Math.max(0, r.paid + r.quickSpent);
  const saved = Math.max(0, r.paidSavings + r.caixinhaNet);
  const left = Math.max(0, r.realResto);
  const due = Math.max(0, r.effectiveSalary - spent - saved - left);
  return { total: r.effectiveSalary, spent, saved, due, left };
}

/**
 * "Não rastreado": once a month is over, the positive real Resto nobody can explain — money
 * that left on things never logged — minus what the person said really stayed in the
 * account (`MonthConfig.keptLeftover`). 0 for a running month, a month with no salary
 * received, or a negative Resto.
 */
export function untrackedOf(config: MonthConfig | undefined, r: MonthResto): number {
  if (!config || !isMonthOver(config.year, config.month) || r.actualSalary === undefined) return 0;
  return Math.max(0, r.realResto - Math.max(0, config.keptLeftover ?? 0));
}

/** untrackedOf for every finished month with salary received, keyed `YYYY-MM`; zero months left out. */
export function untrackedByMonth(
  configs: MonthConfig[],
  entries: MonthlyEntry[],
  savings: MonthlySaving[],
  caixinhaNet: (year: number, month: number) => number = () => 0,
): Map<string, number> {
  const out = new Map<string, number>();
  for (const c of configs) {
    if (!isMonthOver(c.year, c.month) || c.actualSalary === undefined) continue;
    const r = monthResto(
      c,
      entries.filter((e) => e.year === c.year && e.month === c.month),
      savings.filter((x) => x.year === c.year && x.month === c.month),
      caixinhaNet(c.year, c.month),
    );
    const v = untrackedOf(c, r);
    if (v > 0) out.set(`${c.year}-${String(c.month).padStart(2, '0')}`, v);
  }
  return out;
}

export interface UnplannedBudgetPlan {
  totalAvailable: number; // resto before this month's ad-hoc spending is deducted — the whole unplanned "pot"
  spent: number; // ad-hoc spending already logged this month
  remaining: number; // what's left to still spend unplanned this month (== resto)
  daysRemaining: number; // days left in the month, counting today
  dailyBudget: number; // remaining split evenly over the days left
  weeklyBudget: number; // dailyBudget × 7
}

/**
 * Turns "Resto" into a day-by-day spending plan for ad-hoc/unplanned spending.
 * `daysRemaining` is only meaningful for the current month — callers viewing a
 * past/future month shouldn't call this.
 */
export function unplannedBudgetPlan(resto: MonthResto, daysRemaining: number): UnplannedBudgetPlan {
  const safeDays = Math.max(daysRemaining, 1);
  const dailyBudget = resto.resto / safeDays;
  return {
    totalAvailable: resto.resto + resto.quickSpent,
    spent: resto.quickSpent,
    remaining: resto.resto,
    daysRemaining,
    dailyBudget,
    weeklyBudget: dailyBudget * 7,
  };
}

export interface AvulsoBudget {
  /** What the month leaves for one-off spending: Resto before avulsos (salary − plan − savings − caixinhas). */
  available: number;
  /** Avulsos paid from the account (card avulsos arrive through the fatura, already in the plan). */
  spent: number;
  /** available − spent. Negative = one-offs went past what was left. */
  left: number;
  /** Month over: the part of `left` nobody logged (untrackedOf). */
  untracked: number;
  /** Month over: the part of `left` that stayed in the account (MonthConfig.keptLeftover). */
  kept: number;
  monthOver: boolean;
}

/** One-off spending against what the month left for it, and where the rest went. */
export function avulsoBudget(config: MonthConfig | undefined, r: MonthResto): AvulsoBudget {
  const monthOver = isMonthOver(config?.year, config?.month);
  const untracked = untrackedOf(config, r);
  const left = r.resto;
  return {
    available: r.resto + r.quickSpent,
    spent: r.quickSpent,
    left,
    untracked,
    kept: monthOver && r.actualSalary !== undefined ? Math.max(0, left - untracked) : 0,
    monthOver,
  };
}

export function entryStatus(entry: MonthlyEntry, currentYear: number, currentMonth: number): EntryStatus {
  if (entry.isPaid) return 'paid';
  const today = getTodayDay();
  const isCurrentMonth = entry.year === currentYear && entry.month === currentMonth;
  if (!isCurrentMonth) {
    const isPast = entry.year < currentYear || (entry.year === currentYear && entry.month < currentMonth);
    return isPast ? 'overdue' : 'future';
  }
  if (entry.dueDayOfMonth && entry.dueDayOfMonth < today) return 'overdue';
  return 'upcoming';
}

export function dueThisMonth(
  entries: MonthlyEntry[],
  year: number,
  month: number
): MonthlyEntry[] {
  return entries
    .filter((e) => e.year === year && e.month === month && !e.isPaid)
    .sort((a, b) => (a.dueDayOfMonth ?? 99) - (b.dueDayOfMonth ?? 99));
}

export function overdueEntries(entries: MonthlyEntry[], year: number, month: number): MonthlyEntry[] {
  const today = getTodayDay();
  return entries.filter(
    (e) =>
      e.year === year &&
      e.month === month &&
      !e.isPaid &&
      e.dueDayOfMonth !== undefined &&
      e.dueDayOfMonth < today
  );
}

export interface DailyExpectedVsActual {
  day: number;
  expected: number; // centavos — plannedAmount of planned-board entries paid this day
  actual: number; // centavos — actualAmount of those same entries
  avulso: number; // centavos — ad-hoc "Registrar gasto" spending paid this day
}

/**
 * Day-by-day expected-vs-actual for one month, keyed by when money actually
 * moved (`paidDate`) rather than when an entry was planned for. A planned
 * entry has no day-level date until it's paid (only an optional
 * `dueDayOfMonth`, which is just a reminder, not a commitment), so unpaid
 * entries simply don't appear here — this only ever plots what's already
 * settled, comparing what a paid entry was planned for against what it
 * actually cost, on the day it was paid. Ad-hoc spending has no "expected"
 * counterpart (it wasn't planned at all) so it only ever contributes to
 * `avulso`, tracked as its own series — same three-way split used
 * everywhere else in the app (see countableEntries/plannedBoardEntries above).
 */
export function dailyExpectedVsActual(entries: MonthlyEntry[], year: number, month: number): DailyExpectedVsActual[] {
  const monthEntries = countableEntries(entries.filter((e) => e.year === year && e.month === month));
  const numDays = new Date(year, month, 0).getDate();
  const data: DailyExpectedVsActual[] = Array.from({ length: numDays }, (_, i) => ({
    day: i + 1,
    expected: 0,
    actual: 0,
    avulso: 0,
  }));

  for (const e of monthEntries) {
    if (!e.isPaid || !e.paidDate) continue;
    const day = Number(e.paidDate.slice(8, 10));
    if (!Number.isFinite(day) || day < 1 || day > numDays) continue;
    const amount = e.actualAmount ?? e.plannedAmount;
    if (e.isQuickExpense) {
      data[day - 1].avulso += amount;
    } else {
      data[day - 1].expected += e.plannedAmount;
      data[day - 1].actual += amount;
    }
  }

  return data;
}
