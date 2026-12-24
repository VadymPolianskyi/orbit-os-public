import type { Category, CategoryLimit, CreditCard, MonthlyEntry, ShoppingItem, Subcategory } from '../types';
import { spendCounter, type YearMonth } from './categorySpend';

// Plano por categoria: limits per category and subcategory, and how each month keeps to them.
// What counts as spending is spendCounter's by-purpose rule (Insights → Categorias), so a card
// purchase counts in its own category and nothing counts twice.
// mcp-server/financePlan.js is a port of this file: keep them in step.

export const ymKey = (m: YearMonth) => `${m.year}-${String(m.month).padStart(2, '0')}`;
const fromIndex = (i: number): YearMonth => ({ year: Math.floor(i / 12), month: (i % 12) + 1 });
const indexOf = (m: YearMonth) => m.year * 12 + m.month - 1;
export const shiftMonth = (m: YearMonth, by: number) => fromIndex(indexOf(m) + by);

/** A limit is nearly used from here on. */
const NEAR = 0.85;
const AVERAGE_MONTHS = 3;

export interface LimitChange {
  categoryId: string;
  subcategoryId?: string;
  month: string; // 'YYYY-MM'
  amount: number | null;
  onlyMonth?: boolean;
  note?: string;
}

const sameTarget = (l: CategoryLimit, categoryId: string, subcategoryId?: string) =>
  l.categoryId === categoryId && (l.subcategoryId ?? undefined) === (subcategoryId ?? undefined);

export const limitId = (c: Pick<LimitChange, 'categoryId' | 'subcategoryId' | 'month' | 'onlyMonth'>) =>
  `limit-${c.onlyMonth ? 'only' : 'from'}-${c.month}-${c.categoryId}${c.subcategoryId ? `-${c.subcategoryId}` : ''}`;

/** The row in force in `month`: that month's own one, else the latest that started by then. */
export function limitFor(limits: CategoryLimit[], categoryId: string, subcategoryId: string | undefined, month: string): CategoryLimit | undefined {
  let standing: CategoryLimit | undefined;
  for (const l of limits) {
    if (!sameTarget(l, categoryId, subcategoryId)) continue;
    if (l.onlyMonth) {
      if (l.from === month) return l;
    } else if (l.from <= month && (!standing || l.from > standing.from)) standing = l;
  }
  return standing;
}

/** The first later month with another amount already planned: what is set now stops there. */
export function nextLimitChange(limits: CategoryLimit[], categoryId: string, subcategoryId: string | undefined, month: string): CategoryLimit | undefined {
  return limits
    .filter((l) => !l.onlyMonth && l.from > month && sameTarget(l, categoryId, subcategoryId))
    .sort((a, b) => a.from.localeCompare(b.from))[0];
}

/** Sets (or with a null amount, ends) a limit; later months that have their own keep it. */
export function withLimit(limits: CategoryLimit[], change: LimitChange): CategoryLimit[] {
  const { categoryId, subcategoryId, month, amount, onlyMonth, note } = change;
  // "From this month on" also replaces this month's own exception.
  const rest = limits.filter((l) => !(sameTarget(l, categoryId, subcategoryId) && l.from === month && (!onlyMonth || l.onlyMonth)));
  // Nothing to end: no need for a row that says "no limit".
  if (amount === null && (limitFor(rest, categoryId, subcategoryId, month)?.amount ?? null) === null) return rest;
  const row: CategoryLimit = { id: limitId(change), categoryId, from: month, amount };
  if (subcategoryId) row.subcategoryId = subcategoryId;
  if (onlyMonth) row.onlyMonth = true;
  if (note?.trim()) row.note = note.trim();
  return [...rest, row];
}

// ── The month against its limits ──────────────────────────────────────────

export interface Usage {
  /** Really spent so far. */
  spent: number;
  /** Planned on the board and not paid yet. */
  toPay: number;
}

const usageKey = (categoryId: string, subcategoryId?: string) => (subcategoryId ? `${categoryId}/${subcategoryId}` : categoryId);

/** Spent and still-to-pay of a month, per category and per category/subcategory. */
export function monthUsage(entries: MonthlyEntry[], { year, month }: YearMonth, today: YearMonth, cards: CreditCard[]): Map<string, Usage> {
  const counter = spendCounter(entries, today, cards);
  const out = new Map<string, Usage>();
  for (const e of entries) {
    if (e.year !== year || e.month !== month) continue;
    const spent = counter.spend(e);
    const plan = e.isPaid ? 0 : counter.plan(e);
    const toPay = Math.max(0, plan - Math.max(0, spent));
    if (!spent && !toPay) continue;
    for (const key of new Set([usageKey(e.categoryId), usageKey(e.categoryId, e.subcategoryId)])) {
      const u = out.get(key) ?? { spent: 0, toPay: 0 };
      out.set(key, { spent: u.spent + spent, toPay: u.toPay + toPay });
    }
  }
  return out;
}

export type LimitStatus = 'none' | 'ok' | 'near' | 'over';

export interface PlanLine extends Usage {
  categoryId: string;
  subcategoryId?: string;
  row?: CategoryLimit;
  /** undefined = no limit. */
  limit?: number;
  used: number;
  /** limit − used; negative = over. undefined without a limit. */
  left?: number;
  status: LimitStatus;
  /** Monthly average of the last finished months. */
  average: number;
  /** Open items of the shopping list filed here: not counted, only shown. */
  shopping: number;
  shoppingCount: number;
}

export interface PlanCategory extends PlanLine {
  subs: PlanLine[];
  /** What the subcategories' limits add up to. */
  subsLimit: number;
}

export interface CategoryPlan {
  /** Every category, in the categories' order. */
  rows: PlanCategory[];
  /** Sum of the limits; a category with limits only on its subcategories counts those. */
  limit: number;
  /** Used within what has a limit: spent + toPay. */
  used: number;
  spent: number;
  toPay: number;
  /** Used where there is no limit. */
  outside: number;
  /** What the month costs if every limit is used up: limits (or more, where passed) + outside. */
  ifAllUsed: number;
}

export interface PlanInput {
  limits: CategoryLimit[];
  entries: MonthlyEntry[];
  categories: Category[];
  subcategories: Subcategory[];
  cards: CreditCard[];
  items?: ShoppingItem[];
  month: YearMonth;
  today: YearMonth;
}

function statusOf(limit: number | undefined, used: number): LimitStatus {
  if (limit === undefined) return 'none';
  if (used > limit) return 'over';
  return limit > 0 && used >= limit * NEAR ? 'near' : 'ok';
}

export function categoryPlan({ limits, entries, categories, subcategories, cards, items = [], month, today }: PlanInput): CategoryPlan {
  const key = ymKey(month);
  const usage = monthUsage(entries, month, today, cards);

  // Finished months before both this one and today's, that have anything logged.
  const last = Math.min(indexOf(month), indexOf(today));
  const past = Array.from({ length: AVERAGE_MONTHS }, (_, i) => fromIndex(last - 1 - i))
    .filter((m) => entries.some((e) => e.year === m.year && e.month === m.month))
    .map((m) => monthUsage(entries, m, today, cards));

  const isOver = indexOf(month) < indexOf(today);
  const open = isOver ? [] : items.filter((i) => i.status === 'open');

  const line = (categoryId: string, subcategoryId?: string): PlanLine => {
    const u = usage.get(usageKey(categoryId, subcategoryId)) ?? { spent: 0, toPay: 0 };
    const row = limitFor(limits, categoryId, subcategoryId, key);
    const limit = row?.amount ?? undefined;
    const used = u.spent + u.toPay;
    const wanted = open.filter((i) => i.categoryId === categoryId && (!subcategoryId || i.subcategoryId === subcategoryId));
    return {
      ...u,
      categoryId,
      subcategoryId,
      row: limit === undefined ? undefined : row,
      limit,
      used,
      left: limit === undefined ? undefined : limit - used,
      status: statusOf(limit, used),
      average: past.length ? Math.round(past.reduce((n, m) => n + (m.get(usageKey(categoryId, subcategoryId))?.spent ?? 0), 0) / past.length) : 0,
      shopping: wanted.reduce((n, i) => n + i.estimate, 0),
      shoppingCount: wanted.length,
    };
  };

  const rows = categories.map((c): PlanCategory => {
    const subs = subcategories.filter((s) => s.categoryId === c.id).map((s) => line(c.id, s.id));
    return { ...line(c.id), subs, subsLimit: subs.reduce((n, s) => n + (s.limit ?? 0), 0) };
  });

  const total = { limit: 0, used: 0, spent: 0, toPay: 0, outside: 0, ifAllUsed: 0 };
  for (const r of rows) {
    const limited = r.limit !== undefined ? [r] : r.subs.filter((s) => s.limit !== undefined);
    const used = limited.reduce((n, l) => n + l.used, 0);
    total.limit += limited.reduce((n, l) => n + l.limit!, 0);
    total.used += used;
    total.spent += limited.reduce((n, l) => n + l.spent, 0);
    total.toPay += limited.reduce((n, l) => n + l.toPay, 0);
    total.outside += r.used - used;
    total.ifAllUsed += limited.reduce((n, l) => n + Math.max(l.limit!, l.used), 0) + r.used - used;
  }
  // Spending whose category no longer exists still leaves the pocket.
  const known = new Set(categories.map((c) => c.id));
  for (const [k, u] of usage) {
    if (k.includes('/') || known.has(k)) continue;
    total.outside += u.spent + u.toPay;
    total.ifAllUsed += u.spent + u.toPay;
  }
  return { rows, ...total };
}

export const totalStatus = (plan: CategoryPlan): LimitStatus => statusOf(plan.limit, plan.used);

/**
 * The figures of a category's own line. Without a limit of its own it stands for the
 * subcategories that have one (as in the totals), so 'left' is about the same money.
 */
export function categorySummary(row: PlanCategory): PlanLine {
  const limited = row.subs.filter((s) => s.limit !== undefined);
  if (row.limit !== undefined || limited.length === 0) return row;
  const spent = limited.reduce((n, s) => n + s.spent, 0);
  const toPay = limited.reduce((n, s) => n + s.toPay, 0);
  const used = spent + toPay;
  return { ...row, spent, toPay, used, limit: row.subsLimit, left: row.subsLimit - used, status: statusOf(row.subsLimit, used) };
}

const RANK: Record<LimitStatus, number> = { over: 0, near: 1, ok: 2, none: 3 };
const share = (l: PlanLine) => (l.limit ? l.used / l.limit : l.used > 0 ? 1 : 0);

/** Every line with a limit, the ones that need attention first. */
export function limitedLines(plan: CategoryPlan): PlanLine[] {
  return plan.rows
    .flatMap((r) => [r as PlanLine, ...r.subs])
    .filter((l) => l.limit !== undefined)
    .sort((a, b) => RANK[a.status] - RANK[b.status] || share(b) - share(a));
}

export interface LimitImpact {
  categoryId: string;
  subcategoryId?: string;
  limit: number;
  /** Left once `amount` is in; negative = it passes the limit. */
  left: number;
}

/** What adding `amount` to a month does to the limits it falls under: the subcategory's, then the category's. */
export function limitImpact(p: {
  limits: CategoryLimit[];
  entries: MonthlyEntry[]; // without the entry being edited
  cards: CreditCard[];
  month: YearMonth;
  today: YearMonth;
  categoryId: string;
  subcategoryId?: string;
  amount: number;
}): LimitImpact[] {
  const targets = [...(p.subcategoryId ? [p.subcategoryId] : []), undefined]
    .map((sub) => ({ sub, limit: limitFor(p.limits, p.categoryId, sub, ymKey(p.month))?.amount }))
    .filter((x): x is { sub: string | undefined; limit: number } => typeof x.limit === 'number');
  if (targets.length === 0) return [];
  const usage = monthUsage(p.entries, p.month, p.today, p.cards);
  return targets.map(({ sub, limit }) => {
    const u = usage.get(usageKey(p.categoryId, sub));
    return { categoryId: p.categoryId, subcategoryId: sub, limit, left: limit - (u ? u.spent + u.toPay : 0) - p.amount };
  });
}
