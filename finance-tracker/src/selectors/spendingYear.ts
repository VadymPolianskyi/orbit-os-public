import type { CreditCard, MonthlyEntry } from '../types';
import { categorySpend, entryKind, purchasePlanIds, type YearMonth } from './categorySpend';
import { walletRemainders } from './walletSelectors';
import { faturaCardOf, faturaCharges, faturaKnownTotal } from './caixinhaSelectors';

/**
 * The data behind Orçamento's "Para onde vai o dinheiro": each category's spending month by
 * month, by what the money was for (`categorySpend`, the same rule as Insights → Categorias:
 * a card purchase counts in its own category). One thing is stricter here: the payment of a
 * card's fatura counts only the part its logged charges don't explain. In full, the same
 * purchases counted twice and "Dívidas" looked like the biggest expense of every month.
 */

export interface SpendingRow {
  categoryId: string;
  /** 12 values, centavos, on the year's basis. */
  monthly: number[];
  /** 12 values, centavos: what was planned, plus avulsos. Shown for months with nothing spent yet. */
  plannedMonthly: number[];
  total: number;
  /** 0–1 of the year. */
  share: number;
  /** Per month, over `averageMonths`. */
  average: number;
}

export interface SpendingYear {
  /** 'planned' only when the year has no real spending yet (a future year). */
  basis: 'real' | 'planned';
  /** Every category with an entry in the year, biggest first; one may total 0. */
  rows: SpendingRow[];
  months: number[];
  total: number;
  average: number;
  /** Month indexes (0–11) the averages are taken over: finished months with spending. */
  averageMonths: number[];
}

const zeros = () => Array<number>(12).fill(0);
const sum = (list: number[]) => list.reduce((a, b) => a + b, 0);
const meanOver = (monthly: number[], idx: number[]) => (idx.length ? sum(idx.map((i) => monthly[i])) / idx.length : 0);

export function spendingYear(entries: MonthlyEntry[], year: number, today: YearMonth, cards: CreditCard[] = []): SpendingYear {
  const plans = purchasePlanIds(entries);
  const walletLeft = walletRemainders(entries);
  const byCat = new Map<string, { real: number[]; planned: number[] }>();
  for (const e of entries) {
    if (e.year !== year) continue;
    const cur = byCat.get(e.categoryId) ?? { real: zeros(), planned: zeros() };
    byCat.set(e.categoryId, cur);
    const kind = entryKind(e, plans);
    const cardId = kind === 'planejado' ? faturaCardOf(e, cards) : undefined;
    const itemised = cardId ? faturaKnownTotal(faturaCharges(cardId, e.year, e.month, entries, cards)) : 0;
    const real = Math.max(0, categorySpend(e, plans, today, walletLeft) - itemised);
    cur.real[e.month - 1] += real;
    if (kind === 'avulso') cur.planned[e.month - 1] += real;
    else if (kind !== 'fatura' && kind !== 'parcela') cur.planned[e.month - 1] += Math.max(0, e.plannedAmount - itemised);
  }

  const cats = [...byCat.entries()];
  const basis = cats.some(([, c]) => sum(c.real) > 0) ? 'real' : 'planned';
  const months = zeros().map((_, i) => sum(cats.map(([, c]) => c[basis][i])));
  const total = sum(months);

  // A month still running (or a card charge already counted in it) would pull the average down.
  const withSpending = months.flatMap((v, i) => (v > 0 ? [i] : []));
  const finished = withSpending.filter((i) => year * 12 + i + 1 < today.year * 12 + today.month);
  const averageMonths = finished.length > 0 ? finished : withSpending;

  const rows = cats
    .map(([categoryId, c]) => {
      const catTotal = sum(c[basis]);
      return {
        categoryId,
        monthly: c[basis],
        plannedMonthly: c.planned,
        total: catTotal,
        share: total > 0 ? catTotal / total : 0,
        average: meanOver(c[basis], averageMonths),
      };
    })
    .sort((a, b) => b.total - a.total);

  return { basis, rows, months, total, average: meanOver(months, averageMonths), averageMonths };
}

export interface PeakMonth {
  /** 1–12 */
  month: number;
  total: number;
  /** Above the average month. */
  above: number;
  /** The category that went furthest above its own average that month. */
  driver: { categoryId: string; above: number } | null;
}

/** The most expensive month, and what made it so. Null when there is nothing to compare it with. */
export function peakMonth(y: SpendingYear): PeakMonth | null {
  if (y.averageMonths.length < 2) return null;
  const i = y.averageMonths.reduce((best, m) => (y.months[m] > y.months[best] ? m : best));
  const above = y.months[i] - y.average;
  if (above <= 0) return null;
  const drivers = y.rows.map((r) => ({ categoryId: r.categoryId, above: r.monthly[i] - r.average }));
  const driver = drivers.reduce((a, b) => (b.above > a.above ? b : a));
  return { month: i + 1, total: y.months[i], above, driver: driver.above > 0 ? driver : null };
}

export interface RisingCategory {
  categoryId: string;
  /** Centavos a month more than before. */
  increase: number;
  before: number;
  now: number;
}

const WINDOW = 3;

/** The category whose monthly spending grew most: the last 3 finished months against the 3 before. */
export function risingCategory(y: SpendingYear): RisingCategory | null {
  if (y.basis !== 'real' || y.averageMonths.length < WINDOW * 2) return null;
  const last = y.averageMonths.slice(-WINDOW);
  const prior = y.averageMonths.slice(-WINDOW * 2, -WINDOW);
  let best: RisingCategory | null = null;
  for (const r of y.rows) {
    const before = meanOver(r.monthly, prior);
    const now = meanOver(r.monthly, last);
    if (now - before > (best?.increase ?? 0)) best = { categoryId: r.categoryId, increase: now - before, before, now };
  }
  return best;
}
