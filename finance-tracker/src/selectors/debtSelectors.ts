import type { Debt, MonthlyEntry } from '../types';
import { addMonths } from './goalProgressSelectors';

/** Months of payment history the "typical monthly payment" is averaged over. */
export const PAYMENT_WINDOW_MONTHS = 6;

export interface DebtProgress {
  debtId: string;
  /** Unit of every amount below: the debt's currency (BRL when unset), minor units. */
  currency: string;
  total: number;
  paid: number; // centavos — openingPaid plus everything actually paid from its sources
  remaining: number; // centavos, never negative
  pct: number;
  settled: boolean;
  /** Average paid per month over the trailing window — what the payoff estimate runs on. */
  monthlyPayment: number;
  /** Still-unpaid installments already scheduled, which beat any average. */
  scheduledRemaining: number;
  monthsToPayoff: number | null;
  payoffMonth: string | null; // 'YYYY-MM'
  /** Where the estimate came from, so the UI never implies more precision than it has. */
  payoffBasis: 'schedule' | 'pace' | null;
  /**
   * Foreign debt only: payments that carry no foreign amount, so their reais
   * were converted at `rateToBRL` — an estimate, flagged in the UI.
   */
  estimatedPayments: number;
  /** Reais per unit of the debt's currency (1 for BRL; 0 when no rate is known). */
  rateToBRL: number;
}

function monthKey(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, '0')}`;
}

/**
 * Every lançamento that counts as paying this debt down, deduped — a plan's
 * entries usually sit in the debt's category too, and counting them twice
 * would show a debt half paid off that isn't.
 *
 * Via the *category*, a card charge (`creditCardId`) is excluded: buying
 * something on the card is new debt, not a payment, and the money only really
 * leaves when the fatura is paid. The card's *bill* (`linkedCreditCardId`) is
 * kept for exactly that reason — paying the fatura is how a rotativo goes down.
 *
 * An explicitly *linked plan* overrides that: most parcelamentos are charged to
 * a card, and a debt the user deliberately pointed at one would otherwise sit
 * at 0% forever. The only way to double-count is to link a plan *and* point the
 * debt's category at that same card's fatura — don't configure both.
 */
export function debtPaymentEntries(debt: Debt, entries: MonthlyEntry[]): MonthlyEntry[] {
  const planIds = new Set(debt.installmentPlanIds ?? []);
  const byId = new Map<string, MonthlyEntry>();

  for (const e of entries) {
    if (!e.isPaid) continue;
    const fromPlan = !!e.installmentPlanId && planIds.has(e.installmentPlanId);
    const fromCategory =
      !e.creditCardId &&
      !!debt.categoryId &&
      e.categoryId === debt.categoryId &&
      (!debt.subcategoryId || e.subcategoryId === debt.subcategoryId);
    if (fromPlan || fromCategory) byId.set(e.id, e);
  }
  return [...byId.values()];
}

const paidAmount = (e: MonthlyEntry) => e.actualAmount ?? e.plannedAmount;

/**
 * Reais per unit of a foreign debt's currency: today's quote, else the rate the
 * user actually paid at (reais ÷ foreign amount over its own payments), else 0.
 */
export function debtRateToBRL(debt: Debt, entries: MonthlyEntry[], rates: Record<string, number> = {}): number {
  if (!debt.currency) return 1;
  const live = rates[debt.currency];
  if (live && live > 0) return live;
  let brl = 0;
  let native = 0;
  for (const e of debtPaymentEntries(debt, entries)) {
    if (e.currency === debt.currency && e.nativePaidAmount) {
      brl += paidAmount(e);
      native += e.nativePaidAmount;
    }
  }
  return native > 0 ? brl / native : 0;
}

/**
 * How far along a debt is, and when it clears at the current rate.
 *
 * Payoff prefers what's already *scheduled* — unpaid installments of a linked
 * plan have real dates, so there's nothing to estimate. Only an open-ended
 * debt (a rotativo, a loan being paid ad hoc) falls back to the trailing
 * average, and that's flagged via `payoffBasis` so the UI can hedge the wording
 * instead of presenting a guess as a date.
 */
export function debtProgress(
  debt: Debt,
  entries: MonthlyEntry[],
  today: { year: number; month: number },
  rates: Record<string, number> = {}
): DebtProgress {
  const payments = debtPaymentEntries(debt, entries);
  const rateToBRL = debtRateToBRL(debt, entries, rates);
  // A debt owed in dollars is paid down by dollars: an entry's foreign amount
  // when it has one, otherwise its reais at the rate above (flagged as estimated).
  const hasNative = (e: MonthlyEntry, native: number | undefined) => e.currency === debt.currency && native !== undefined;
  const inDebtUnit = (e: MonthlyEntry, native: number | undefined, brl: number): number => {
    if (!debt.currency) return brl;
    if (hasNative(e, native)) return native!;
    return rateToBRL > 0 ? Math.round(brl / rateToBRL) : 0;
  };
  const amountOf = (e: MonthlyEntry) => inDebtUnit(e, e.nativePaidAmount, paidAmount(e));
  const paid = (debt.openingPaid ?? 0) + payments.reduce((s, e) => s + amountOf(e), 0);
  const total = debt.totalAmount;
  const remaining = Math.max(0, total - paid);
  const settled = total > 0 && paid >= total;

  // Trailing pace, over calendar months — a month with no payment is part of
  // the real rate, same reasoning as the savings pace.
  const windowStart = addMonths(monthKey(today.year, today.month), -(PAYMENT_WINDOW_MONTHS - 1));
  const current = monthKey(today.year, today.month);
  const windowTotal = payments
    .filter((e) => {
      const key = monthKey(e.year, e.month);
      return key >= windowStart && key <= current;
    })
    .reduce((s, e) => s + amountOf(e), 0);
  const monthlyPayment = Math.round(windowTotal / PAYMENT_WINDOW_MONTHS);

  // Installments already on the board but not yet paid.
  const planIds = new Set(debt.installmentPlanIds ?? []);
  const scheduled = entries.filter(
    (e) => !e.isPaid && !!e.installmentPlanId && planIds.has(e.installmentPlanId)
  );
  const scheduledRemaining = scheduled.reduce((s, e) => s + inDebtUnit(e, e.nativePlannedAmount, e.plannedAmount), 0);

  let monthsToPayoff: number | null = null;
  let payoffBasis: DebtProgress['payoffBasis'] = null;

  if (!settled && remaining > 0) {
    const lastScheduled = scheduled
      .map((e) => monthKey(e.year, e.month))
      .sort()
      .pop();
    // A plan covering the whole remainder has an exact end date; anything it
    // doesn't cover still needs the average, so only trust it when it does.
    if (lastScheduled && scheduledRemaining >= remaining) {
      const [y, m] = lastScheduled.split('-').map(Number);
      monthsToPayoff = (y - today.year) * 12 + (m - today.month);
      payoffBasis = 'schedule';
    } else if (monthlyPayment > 0) {
      monthsToPayoff = Math.ceil(remaining / monthlyPayment);
      payoffBasis = 'pace';
    }
  }

  return {
    debtId: debt.id,
    currency: debt.currency ?? 'BRL',
    total,
    paid,
    remaining,
    pct: total > 0 ? Math.round((paid / total) * 100) : 0,
    settled,
    monthlyPayment,
    scheduledRemaining,
    monthsToPayoff,
    payoffMonth: monthsToPayoff === null ? null : addMonths(current, monthsToPayoff),
    payoffBasis,
    estimatedPayments: debt.currency ? payments.filter((e) => !hasNative(e, e.nativePaidAmount)).length : 0,
    rateToBRL,
  };
}

export interface DebtsSummary {
  totalOwed: number;
  totalPaid: number;
  totalRemaining: number;
  monthlyPayment: number;
}

/**
 * Everything owed across every debt — the headline of the Dívidas page, in
 * reais. A foreign debt is converted at today's rate (see debtRateToBRL), so
 * its share of the headline moves with the exchange rate, as the debt does.
 */
export function debtsSummary(
  debts: Debt[],
  entries: MonthlyEntry[],
  today: { year: number; month: number },
  rates: Record<string, number> = {}
): DebtsSummary {
  return debts
    .map((d) => debtProgress(d, entries, today, rates))
    .reduce(
      (acc, p) => {
        const brl = (x: number) => Math.round(x * p.rateToBRL);
        return {
          totalOwed: acc.totalOwed + brl(p.total),
          totalPaid: acc.totalPaid + brl(p.paid),
          totalRemaining: acc.totalRemaining + brl(p.remaining),
          monthlyPayment: acc.monthlyPayment + brl(p.monthlyPayment),
        };
      },
      { totalOwed: 0, totalPaid: 0, totalRemaining: 0, monthlyPayment: 0 }
    );
}
