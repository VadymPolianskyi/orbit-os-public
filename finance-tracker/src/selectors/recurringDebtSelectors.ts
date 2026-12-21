import type { Category, MonthlyEntry, SpendingTemplate } from '../types';
import { lessonMonth } from './lessonSelectors';

/**
 * A recurring template in the "Dívidas" category (Terreno, a family loan, the
 * fatura being paid down…) lives on the Dívidas page, not under Pagamentos →
 * Recorrentes: it's money owed, read against how much of it is gone, not a
 * fixed bill like condomínio. Matched by name as well as the seed id, since a
 * restored backup or a hand-made category may carry a different id.
 */
export function isDebtCategory(cat: Pick<Category, 'id' | 'name'>): boolean {
  return cat.id === 'cat-dividas' || /d[ií]vida/i.test(cat.name);
}

export function debtCategoryIds(categories: Category[]): Set<string> {
  return new Set(categories.filter(isDebtCategory).map((c) => c.id));
}

const ALL_MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);

/** Months (1-12) of `year` the template actually generates an entry for. */
export function templateBilledMonths(t: SpendingTemplate, year: number): number[] {
  if (t.recurringYears.length > 0 && !t.recurringYears.includes(year)) return [];
  const months = t.recurringMonthsByYear?.[year] ?? t.recurringMonths;
  const active = months.length === 0 ? ALL_MONTHS : months;
  const skipped = t.skippedMonths?.[year] ?? [];
  return active.filter((m) => !skipped.includes(m));
}

export function templateMonthAmount(t: Pick<SpendingTemplate, 'monthlyAmounts' | 'plannedAmount' | 'lessons'>, year: number, month: number): number {
  // Paid per lesson: counted from the calendar, the rate and that month's skipped/extra lessons.
  if (t.lessons && t.lessons.people.length > 0) return lessonMonth(t.lessons, year, month).total;
  return t.monthlyAmounts?.[year]?.[month] ?? t.plannedAmount;
}

/** What the template bills across the whole of `year`. */
export function templateYearlyCost(t: SpendingTemplate, year: number): number {
  return templateBilledMonths(t, year).reduce((s, m) => s + templateMonthAmount(t, year, m), 0);
}

/** Real money out for an entry — a partial payment counts what was paid so far. */
const paidOf = (e: MonthlyEntry) => (e.isPaid ? (e.actualAmount ?? e.plannedAmount) : (e.actualAmount ?? 0));

export interface RecurringDebtRow {
  template: SpendingTemplate;
  yearly: number;
  paid: number; // paid so far in `year`, from the entries the template generated
  remaining: number; // yearly − paid, never negative
  /** Paid in `template.currency` this year (entries that carry a foreign amount). */
  nativePaid: number;
  /** The selected month's bill, when the template bills that month. */
  thisMonth: { planned: number; paid: number; isPaid: boolean } | null;
}

export interface RecurringDebtsSummary {
  rows: RecurringDebtRow[];
  yearly: number;
  paid: number;
  remaining: number;
  thisMonthPlanned: number;
  thisMonthPaid: number;
}

/**
 * The year's view of the recurring debt payments: what they bill, how much of
 * that is already paid and what's left. Planned amounts come from the
 * generated entry when one exists (it may have been edited for that month) and
 * from the template otherwise, so months not yet generated still count.
 */
export function recurringDebtsSummary(
  templates: SpendingTemplate[],
  entries: MonthlyEntry[],
  year: number,
  month: number
): RecurringDebtsSummary {
  const byTemplate = new Map<string, MonthlyEntry[]>();
  for (const e of entries) {
    if (!e.templateId || e.year !== year) continue;
    const list = byTemplate.get(e.templateId);
    if (list) list.push(e);
    else byTemplate.set(e.templateId, [e]);
  }

  const rows = templates.map((t): RecurringDebtRow => {
    const own = byTemplate.get(t.id) ?? [];
    const billed = templateBilledMonths(t, year);
    const entryFor = (m: number) => own.find((e) => e.month === m);
    const yearly = billed.reduce((s, m) => s + (entryFor(m)?.plannedAmount ?? templateMonthAmount(t, year, m)), 0);
    const paid = own.reduce((s, e) => s + paidOf(e), 0);
    const nativePaid = t.currency
      ? own.reduce((s, e) => s + (e.currency === t.currency ? (e.nativePaidAmount ?? 0) : 0), 0)
      : 0;
    const cur = entryFor(month);
    const thisMonth = cur
      ? { planned: cur.plannedAmount, paid: paidOf(cur), isPaid: cur.isPaid }
      : billed.includes(month)
        ? { planned: templateMonthAmount(t, year, month), paid: 0, isPaid: false }
        : null;
    return { template: t, yearly, paid, nativePaid, remaining: Math.max(0, yearly - paid), thisMonth };
  });

  return {
    rows,
    yearly: rows.reduce((s, r) => s + r.yearly, 0),
    paid: rows.reduce((s, r) => s + r.paid, 0),
    remaining: rows.reduce((s, r) => s + r.remaining, 0),
    thisMonthPlanned: rows.reduce((s, r) => s + (r.thisMonth?.planned ?? 0), 0),
    thisMonthPaid: rows.reduce((s, r) => s + (r.thisMonth?.paid ?? 0), 0),
  };
}

/**
 * A payment made once or a few times (IPVA cotas 2026), not every month. The template's
 * own `oneTime` wins; otherwise: limited to given years and to a few given months of them.
 */
export function isOneTimeTemplate(t: Pick<SpendingTemplate, 'oneTime' | 'recurringYears' | 'recurringMonths' | 'recurringMonthsByYear'>): boolean {
  if (t.oneTime !== undefined) return t.oneTime;
  if (t.recurringYears.length === 0) return false;
  const monthsPerYear = t.recurringYears.map((y) => (t.recurringMonthsByYear?.[y] ?? t.recurringMonths).length);
  return monthsPerYear.every((n) => n > 0 && n <= 4);
}
