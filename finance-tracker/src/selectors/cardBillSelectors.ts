import type { CreditCard, InstallmentPlan, MonthlyEntry } from '../types';
import { cardFaturas, cardRefunds, faturaCharges, faturaKnownTotal, faturaMonthFor, ymIndex, type YM } from './caixinhaSelectors';

/**
 * One card's fatura for one month, read for the Cartões tab. Every number is
 * read, never written.
 *
 * - `billed`: what the fatura lançamento says — what was paid once paid, else the plan.
 * - `advancedOut`: part of that payment that was paid adiantado for later faturas
 *   (`advancedTo`), so it isn't this fatura's charges.
 * - `creditIn`: discount this fatura got from an earlier one paid adiantado; its
 *   plan was lowered by it, but the charges in it are still whole.
 * - `covers` = billed − advancedOut + creditIn: what this month's charges really add up to.
 * - `unlogged` = covers − tracked (charges the app knows), never below zero.
 */
export interface FaturaSummary {
  year: number;
  month: number;
  bill: MonthlyEntry | undefined;
  charges: MonthlyEntry[];
  /** The charges minus the estornos credited here. Negative = credit left over. */
  tracked: number;
  /** Estornos credited in this fatura (≥ 0). */
  refunded: number;
  billed: number;
  advancedOut: number;
  /** Where `advancedOut` went. */
  advancedTo: { entry: MonthlyEntry | undefined; amount: number }[];
  creditIn: number;
  /** Where `creditIn` came from. */
  creditFrom: { entry: MonthlyEntry | undefined; amount: number }[];
  covers: number;
  unlogged: number;
  /** Paid above the plan with nothing recorded as adiantado: maybe it was. */
  overPlan: number;
}

const sum = (xs: { amount: number }[]) => xs.reduce((s, x) => s + x.amount, 0);

export function faturaSummary(cardId: string, year: number, month: number, entries: MonthlyEntry[], cards: CreditCard[]): FaturaSummary {
  const byId = new Map(entries.map((e) => [e.id, e]));
  const known = faturaCharges(cardId, year, month, entries, cards);
  const charges = known.filter((c) => c.kind !== 'estorno').map((c) => c.entry);
  const refunded = -faturaKnownTotal(known.filter((c) => c.kind === 'estorno'));
  const bill = cardFaturas(cardId, entries, cards).find((f) => f.year === year && f.month === month)
    ?? entries.find((e) => e.year === year && e.month === month && e.linkedCreditCardId === cardId);
  const tracked = faturaKnownTotal(known);
  const billed = bill ? (bill.isPaid || (bill.actualAmount ?? 0) > 0 ? bill.actualAmount ?? bill.plannedAmount : bill.plannedAmount) : 0;
  const advancedTo = (bill?.advancedTo ?? []).map((a) => ({ entry: byId.get(a.entryId), amount: a.amount }));
  const creditFrom = (bill?.advanceCredits ?? []).map((c) => ({ entry: byId.get(c.fromEntryId), amount: c.amount }));
  const advancedOut = sum(advancedTo);
  const creditIn = sum(creditFrom);
  const covers = Math.max(0, billed - advancedOut + creditIn);
  const original = bill ? bill.plannedAmount + creditIn : 0;
  const overPlan = bill?.isPaid && advancedOut === 0 ? Math.max(0, billed - original) : 0;
  return {
    year, month, bill, charges, tracked, refunded, billed, advancedOut, advancedTo, creditIn, creditFrom, covers,
    unlogged: Math.max(0, covers - Math.max(0, tracked)), overPlan,
  };
}

/** The fatura to look at now: the first unpaid one from this month on, else this month's. */
export function currentFatura(cardId: string, entries: MonthlyEntry[], cards: CreditCard[], today: YM): MonthlyEntry | undefined {
  const t = ymIndex(today.year, today.month);
  const list = cardFaturas(cardId, entries, cards);
  return list.find((f) => ymIndex(f.year, f.month) >= t && !f.isPaid)
    ?? list.find((f) => f.year === today.year && f.month === today.month);
}

export interface PlanProgress {
  plan: InstallmentPlan;
  /** Parcelas paid — ticked, or in a fatura that was paid. */
  paid: number;
  total: number;
  /** Still to pay, in parcelas' amounts. */
  remaining: number;
  /** The next parcela still to pay, if any. */
  next?: MonthlyEntry;
  done: boolean;
}

/**
 * How far each plan on a card has gone. A card parcela is never ticked by hand:
 * it is paid when the fatura it sits in is paid, so that is what counts.
 */
export function planProgress(cardId: string, plans: InstallmentPlan[], entries: MonthlyEntry[], cards: CreditCard[]): PlanProgress[] {
  const paidFatura = new Set(cardFaturas(cardId, entries, cards).filter((f) => f.isPaid).map((f) => ymIndex(f.year, f.month)));
  const { covered } = cardRefunds(cardId, entries, cards);
  const owed = (e: MonthlyEntry) => Math.max(0, e.plannedAmount - (covered.get(e.id) ?? 0));
  return plans
    .filter((p) => p.creditCardId === cardId)
    .map((plan) => {
      let parcelas = entries
        .filter((e) => e.installmentPlanId === plan.id)
        .sort((a, b) => ymIndex(a.year, a.month) - ymIndex(b.year, b.month));
      // Parcelas deleted from the budget: fall back to the plan's own schedule.
      if (parcelas.length === 0) {
        const start = ymIndex(plan.startYear, plan.startMonth);
        parcelas = Array.from({ length: plan.numberOfMonths }, (_, i) => ({
          id: `${plan.id}:${i}`, year: Math.floor((start + i) / 12), month: ((start + i) % 12) + 1,
          categoryId: plan.categoryId, name: plan.name, plannedAmount: plan.monthlyAmount, isPaid: false,
          creditCardId: cardId, installmentPlanId: plan.id,
        }));
      }
      // A parcela its purchase's estorno cancelled is settled too.
      const isPaid = (e: MonthlyEntry) => e.isPaid || paidFatura.has(ymIndex(e.year, e.month)) || owed(e) === 0;
      const open = parcelas.filter((e) => !isPaid(e));
      const total = parcelas.length;
      return {
        plan, total,
        paid: total - open.length,
        remaining: open.reduce((s, e) => s + owed(e), 0),
        next: open[0],
        done: open.length === 0,
      };
    })
    // Running ones first, the most still owed on top; finished ones last.
    .sort((a, b) => Number(a.done) - Number(b.done) || b.remaining - a.remaining);
}

export interface LimitUsage {
  limit: number;
  /** Charges known to the app on faturas not paid yet — every coming parcela included. */
  used: number;
  available: number;
  /** used ÷ limit, 0–1+ (above 1 = over the limit). */
  share: number;
  /** The first fatura counted (the open one, or a closed one still unpaid). */
  from: YM;
}

/**
 * How much of a card's limit is taken, as far as the app knows: a parcelado
 * purchase holds the limit for every parcela still to come, and a fatura frees
 * it once paid. Counts the open fatura onward, plus the closed one before it
 * while that is still unpaid. Only what is lançado here — an unlogged charge
 * uses limit the app can't see. An estorno gives its limit back at once. null when the card has no limit.
 */
export function limitUsage(card: CreditCard, entries: MonthlyEntry[], cards: CreditCard[], todayISO: string): LimitUsage | null {
  if (!card.creditLimit) return null;
  const open = faturaMonthFor(card, todayISO);
  let start = ymIndex(open.year, open.month);
  const prev = start - 1;
  const prevFatura = cardFaturas(card.id, entries, cards).find((f) => ymIndex(f.year, f.month) === prev);
  if (prevFatura && !prevFatura.isPaid) start = prev;
  let last = start;
  for (const e of entries) {
    if (e.creditCardId === card.id) last = Math.max(last, ymIndex(e.year, e.month) + 2);
  }
  for (const i of cardRefunds(card.id, entries, cards).credits.keys()) last = Math.max(last, i);
  let used = 0;
  for (let i = start; i <= last; i++) {
    const y = Math.floor(i / 12);
    const m = (i % 12) + 1;
    used += faturaCharges(card.id, y, m, entries, cards).reduce((s, c) => s + c.amount, 0);
  }
  return {
    limit: card.creditLimit, used, available: card.creditLimit - used, share: used / card.creditLimit,
    from: { year: Math.floor(start / 12), month: (start % 12) + 1 },
  };
}
