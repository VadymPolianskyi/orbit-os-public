import type { MonthlyEntry, ShoppingItem, ShoppingPriority } from '../types';
import { t } from '../i18n';
import { normalizeName } from '../utils/normalizeName';
import { entryKind, purchasePlanIds, type EntryKind } from './categorySpend';
import { isWalletReturn } from './walletSelectors';

// Lista de compras — pure derivations. Nothing here is ever counted into Resto
// or any money-out total: an open item is an intention, and a bought one is
// paid by the lançamento it links to (see § Lista de compras in CLAUDE.md).

export const PRIORITIES: ShoppingPriority[] = ['urgent', 'need', 'want'];
export const PRIORITY_LABEL: Record<ShoppingPriority, string> = { urgent: 'Urgente', need: 'Precisa', want: 'Desejo' };
const PRIORITY_RANK: Record<ShoppingPriority, number> = { urgent: 0, need: 1, want: 2 };
/** How much one real of each priority weighs when ranking where the need is. */
export const PRIORITY_WEIGHT: Record<ShoppingPriority, number> = { urgent: 3, need: 2, want: 1 };
/** "Recently bought" window for the balance read. */
export const RECENT_DAYS = 90;

const DAY_MS = 86_400_000;
function isoToUTC(iso: string): number {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return Date.UTC(y, (m ?? 1) - 1, d ?? 1);
}
/** Whole days from `a` to `b` (positive when b is later). */
export function daysBetween(a: string, b: string): number {
  return Math.round((isoToUTC(b) - isoToUTC(a)) / DAY_MS);
}

/** Best first: priority, then the one waiting longest. */
export function compareOpenItems(a: ShoppingItem, b: ShoppingItem): number {
  return PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] || a.createdAt.localeCompare(b.createdAt) || a.name.localeCompare(b.name);
}

// ── Summary cards ────────────────────────────────────────────────────────────

export interface ShoppingSummary {
  openCount: number;
  openEstimate: number;
  urgentCount: number;
  urgentEstimate: number;
  boughtThisMonth: { count: number; actual: number; estimate: number };
  /** Mean signed error of the last 10 bought items, (real − estimado) ÷ estimado. null = nothing to measure. */
  estimateError: number | null;
  estimateSample: number;
}

export function shoppingSummary(items: ShoppingItem[], today: string): ShoppingSummary {
  const open = items.filter((i) => i.status === 'open');
  const urgent = open.filter((i) => i.priority === 'urgent');
  const ym = today.slice(0, 7);
  const bought = items.filter((i) => i.status === 'bought');
  const thisMonth = bought.filter((i) => i.boughtDate?.slice(0, 7) === ym);
  const measured = bought
    .filter((i) => i.estimate > 0 && i.actualAmount !== undefined)
    .sort((a, b) => (b.boughtDate ?? '').localeCompare(a.boughtDate ?? ''))
    .slice(0, 10);
  const sum = (xs: ShoppingItem[], f: (i: ShoppingItem) => number) => xs.reduce((n, i) => n + f(i), 0);
  return {
    openCount: open.length,
    openEstimate: sum(open, (i) => i.estimate),
    urgentCount: urgent.length,
    urgentEstimate: sum(urgent, (i) => i.estimate),
    boughtThisMonth: {
      count: thisMonth.length,
      actual: sum(thisMonth, (i) => i.actualAmount ?? i.estimate),
      estimate: sum(thisMonth, (i) => i.estimate),
    },
    estimateError: measured.length ? sum(measured, (i) => (i.actualAmount! - i.estimate) / i.estimate) / measured.length : null,
    estimateSample: measured.length,
  };
}

// ── Where the need is ────────────────────────────────────────────────────────

export interface CategoryNeed {
  categoryId: string;
  openCount: number;
  openEstimate: number;
  byPriority: Record<ShoppingPriority, number>; // open estimate per priority
  countByPriority: Record<ShoppingPriority, number>;
  /** Open estimate weighted by priority — the sort key. */
  weightedNeed: number;
  recentBoughtCount: number;
  recentBoughtAmount: number;
  /**
   * Has urgent/need items waiting, nothing bought from it in RECENT_DAYS, while
   * other categories did get purchases — the one to buy from next.
   */
  neglected: boolean;
}

const emptyPriorities = (): Record<ShoppingPriority, number> => ({ urgent: 0, need: 0, want: 0 });

/** Per-category need, biggest weighted need first. Categories with only bought history come last. */
export function needByCategory(items: ShoppingItem[], today: string): CategoryNeed[] {
  const rows = new Map<string, CategoryNeed>();
  const row = (categoryId: string) => {
    let r = rows.get(categoryId);
    if (!r) {
      r = {
        categoryId, openCount: 0, openEstimate: 0, byPriority: emptyPriorities(), countByPriority: emptyPriorities(),
        weightedNeed: 0, recentBoughtCount: 0, recentBoughtAmount: 0, neglected: false,
      };
      rows.set(categoryId, r);
    }
    return r;
  };
  for (const i of items) {
    if (i.status === 'open') {
      const r = row(i.categoryId);
      r.openCount++;
      r.openEstimate += i.estimate;
      r.byPriority[i.priority] += i.estimate;
      r.countByPriority[i.priority]++;
      r.weightedNeed += i.estimate * PRIORITY_WEIGHT[i.priority];
    } else if (i.status === 'bought' && i.boughtDate) {
      const age = daysBetween(i.boughtDate, today);
      if (age >= 0 && age <= RECENT_DAYS) {
        const r = row(i.categoryId);
        r.recentBoughtCount++;
        r.recentBoughtAmount += i.actualAmount ?? i.estimate;
      }
    }
  }
  const all = [...rows.values()];
  const anyRecent = all.some((r) => r.recentBoughtCount > 0);
  for (const r of all) {
    const pressing = r.countByPriority.urgent + r.countByPriority.need > 0;
    r.neglected = anyRecent && pressing && r.recentBoughtCount === 0;
  }
  return all.sort(
    (a, b) =>
      Number(b.openCount > 0) - Number(a.openCount > 0) ||
      b.weightedNeed - a.weightedNeed ||
      b.recentBoughtAmount - a.recentBoughtAmount
  );
}

// ── "Montar compra" ──────────────────────────────────────────────────────────

export interface BasketPlan {
  picks: ShoppingItem[];
  total: number;
  leftover: number;
  /** Open items that didn't make it (excluded by hand or out of budget). */
  rest: ShoppingItem[];
}

/**
 * Fills a budget with open items, spread across categories. Works in rounds:
 * each round, every category offers its best item that still fits (priority,
 * then oldest); those offers are taken urgent-first, then neglected categories
 * first, then by weighted need. One category therefore gets at most one item
 * per round — that's what keeps a big category from eating the whole budget
 * while another has things it urgently needs.
 */
export function planBasket(items: ShoppingItem[], budget: number, today: string, excluded: ReadonlySet<string> = new Set()): BasketPlan {
  const open = items.filter((i) => i.status === 'open');
  const candidates = open.filter((i) => !excluded.has(i.id));
  const order = needByCategory(items, today);
  const catRank = new Map(order.map((r, idx) => [r.categoryId, { idx, neglected: r.neglected }]));

  const queues = new Map<string, ShoppingItem[]>();
  for (const i of [...candidates].sort(compareOpenItems)) {
    const q = queues.get(i.categoryId) ?? [];
    q.push(i);
    queues.set(i.categoryId, q);
  }

  const picks: ShoppingItem[] = [];
  let remaining = Math.max(0, budget);
  for (;;) {
    const offers: ShoppingItem[] = [];
    for (const q of queues.values()) {
      const offer = q.find((i) => i.estimate <= remaining);
      if (offer) offers.push(offer);
    }
    if (offers.length === 0) break;
    offers.sort((a, b) => {
      const ra = catRank.get(a.categoryId);
      const rb = catRank.get(b.categoryId);
      return (
        PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] ||
        Number(rb?.neglected ?? false) - Number(ra?.neglected ?? false) ||
        (ra?.idx ?? 0) - (rb?.idx ?? 0)
      );
    });
    let took = false;
    for (const offer of offers) {
      if (offer.estimate > remaining) continue;
      picks.push(offer);
      remaining -= offer.estimate;
      const q = queues.get(offer.categoryId)!;
      q.splice(q.indexOf(offer), 1);
      took = true;
    }
    if (!took) break;
  }
  const picked = new Set(picks.map((p) => p.id));
  const total = picks.reduce((n, i) => n + i.estimate, 0);
  return { picks, total, leftover: Math.max(0, budget) - total, rest: open.filter((i) => !picked.has(i.id)).sort(compareOpenItems) };
}

// ── Linking a bought item to a lançamento ───────────────────────────────────

export const MATCH_DAYS_BEFORE = 45;
export const MATCH_DAYS_AFTER = 15;
/** Score at which the best candidate is pre-selected in the buy modal. */
export const STRONG_MATCH = 6;

export interface EntryMatch {
  entry: MonthlyEntry;
  kind: EntryKind;
  date: string; // ISO — paidDate, else the due day (or day 1) of its month
  amount: number;
  score: number;
  reasons: string[];
}

/** The date a lançamento happened: when it was paid, else its due day, else day 1 of its month. */
export function entryDate(e: MonthlyEntry): string {
  if (e.paidDate) return e.paidDate.slice(0, 10);
  const day = Math.min(28, Math.max(1, e.dueDayOfMonth ?? 1));
  return `${e.year}-${String(e.month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function entryAmount(e: MonthlyEntry): number {
  return e.actualAmount ?? e.plannedAmount;
}

function tokens(name: string): string[] {
  return normalizeName(name).split(/[^a-z0-9]+/).filter((t) => t.length >= 3);
}

/**
 * Can this lançamento have paid for a shopping-list item at all? Not a card
 * fatura (pays for many things) or a parcela (its purchase avulso is the one to
 * link), and not a recurring bill or tax guia — rent and internet are never
 * what bought the vacuum cleaner. One-off planned entries stay: planning
 * "Comprar aspirador" on the board is exactly the planned-spending case.
 */
function canPayForItem(e: MonthlyEntry, kind: EntryKind, recurring: Set<string>): boolean {
  if (kind === 'fatura' || kind === 'parcela') return false;
  if (e.templateId || e.isTaxPrediction || e.refundOf || isWalletReturn(e)) return false;
  // A planned entry typed by hand every month (no template) is still a bill.
  // Avulsos stay eligible even when they repeat: a Mercado trip can pay for list items.
  return !!e.isQuickExpense || !recurring.has(recurringKey(e));
}

/** Planned entries are a recurring bill when the same name+category sits in this many months. */
export const RECURRING_MONTHS = 3;
const recurringKey = (e: MonthlyEntry) => `${e.categoryId}::${normalizeName(e.name)}`;

function recurringPlannedNames(entries: MonthlyEntry[]): Set<string> {
  const months = new Map<string, Set<number>>();
  for (const e of entries) {
    if (e.isQuickExpense) continue;
    const key = recurringKey(e);
    const set = months.get(key) ?? new Set<number>();
    set.add(e.year * 12 + e.month);
    months.set(key, set);
  }
  return new Set([...months].filter(([, s]) => s.size >= RECURRING_MONTHS).map(([k]) => k));
}

/** Lançamentos that probably paid for this item, best first (top `limit`). */
export function entryMatchCandidates(
  item: Pick<ShoppingItem, 'name' | 'categoryId' | 'subcategoryId'>,
  entries: MonthlyEntry[],
  price: number,
  date: string,
  limit = 5
): EntryMatch[] {
  const plans = purchasePlanIds(entries);
  const recurring = recurringPlannedNames(entries);
  const itemTokens = tokens(item.name);
  const itemNorm = normalizeName(item.name);
  const out: EntryMatch[] = [];

  for (const e of entries) {
    const kind = entryKind(e, plans);
    if (!canPayForItem(e, kind, recurring)) continue;
    const d = entryDate(e);
    const offset = daysBetween(date, d);
    if (offset < -MATCH_DAYS_BEFORE || offset > MATCH_DAYS_AFTER) continue;

    let score = 0;
    const reasons: string[] = [];
    if (e.categoryId === item.categoryId) {
      score += 3;
      if (item.subcategoryId && e.subcategoryId === item.subcategoryId) {
        score += 1;
        reasons.push(t('sel.sameSubcategory'));
      } else reasons.push(t('sel.sameCategory'));
    }

    const entryNorm = normalizeName(e.name);
    const entryTokens = new Set(tokens(e.name));
    const shared = itemTokens.filter((t) => entryTokens.has(t)).length;
    if (itemNorm && (entryNorm === itemNorm || entryNorm.includes(itemNorm))) {
      score += 5;
      reasons.push(t('sel.sameName'));
    } else if (shared > 0) {
      score += (4 * shared) / Math.max(itemTokens.length, 1);
      reasons.push(t('sel.similarName'));
    }

    const amount = entryAmount(e);
    if (price > 0) {
      const rel = Math.abs(amount - price) / price;
      if (rel <= 0.01) {
        score += 3;
        reasons.push(t('sel.sameAmount'));
      } else if (rel <= 0.15) {
        score += 2;
        reasons.push(t('sel.matchClose'));
      } else if (amount > price && amount <= price * 3) {
        score += 0.5;
        reasons.push(t('sel.matchBigger'));
      }
    }

    const dist = Math.abs(offset);
    if (dist <= 3) score += 2;
    else if (dist <= 10) score += 1;
    reasons.push(dist === 0 ? t('sel.sameDay') : t('sel.daysApart', { count: dist }));

    // Something beyond the date has to agree, or every lançamento of the month would qualify.
    if (score - (dist <= 3 ? 2 : dist <= 10 ? 1 : 0) < 2) continue;
    out.push({ entry: e, kind, date: d, amount, score, reasons });
  }

  return out.sort((a, b) => b.score - a.score || Math.abs(daysBetween(date, a.date)) - Math.abs(daysBetween(date, b.date))).slice(0, limit);
}

/** Free-text search over any lançamento (the "Buscar outro lançamento" fallback). Newest first. */
export function searchEntries(entries: MonthlyEntry[], query: string, limit = 30): EntryMatch[] {
  const plans = purchasePlanIds(entries);
  const words = normalizeName(query).split(/\s+/).filter(Boolean);
  return entries
    .map((e) => ({ e, kind: entryKind(e, plans) }))
    .filter(({ e, kind }) => {
      if (kind === 'fatura' || kind === 'parcela' || e.refundOf || isWalletReturn(e)) return false;
      const hay = normalizeName(`${e.name} ${e.comment ?? ''}`);
      return words.every((w) => hay.includes(w));
    })
    .map(({ e, kind }) => ({ entry: e, kind, date: entryDate(e), amount: entryAmount(e), score: 0, reasons: [] }))
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, limit);
}

/** Item ids per linked entry id — "this lançamento also pays for N other items". */
export function itemsByEntry(items: ShoppingItem[]): Map<string, ShoppingItem[]> {
  const map = new Map<string, ShoppingItem[]>();
  for (const i of items) {
    if (!i.linkedEntryId) continue;
    const list = map.get(i.linkedEntryId) ?? [];
    list.push(i);
    map.set(i.linkedEntryId, list);
  }
  return map;
}
