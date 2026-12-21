import type { Transaction, AssetClass } from '../types';

export interface TransactionFilters {
  assetClass?: AssetClass;
  walletId?: string;
  assetId?: string;
  transactionType?: string;
  /** Inclusive YYYY-MM-DD bounds. */
  dateFrom?: string;
  dateTo?: string;
  /** Free text, matched (accent/case-insensitive, every word) against `searchText(t)`. */
  query?: string;
}

function fold(s: string): string {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

/**
 * `searchText` supplies what the free-text query is matched against (e.g.
 * asset symbol + wallet name + note); without it the query only sees the note
 * and transaction type.
 */
export function filterTransactions(
  transactions: Transaction[],
  filters: TransactionFilters,
  searchText: (t: Transaction) => string = (t) => `${t.transactionType} ${t.note ?? ''}`
): Transaction[] {
  const words = filters.query ? fold(filters.query).split(/\s+/).filter(Boolean) : [];
  return transactions.filter((t) => {
    if (filters.dateFrom && t.date < filters.dateFrom) return false;
    if (filters.dateTo && t.date > filters.dateTo) return false;
    if (words.length > 0) {
      const haystack = fold(searchText(t));
      if (!words.every((w) => haystack.includes(w))) return false;
    }
    if (filters.assetClass && t.assetClass !== filters.assetClass) return false;
    if (filters.walletId && t.walletId !== filters.walletId) return false;
    if (filters.assetId && t.assetId !== filters.assetId) return false;
    if (filters.transactionType && t.transactionType !== filters.transactionType) return false;
    return true;
  });
}

export function transactionValue(t: Transaction): number {
  return t.amount * t.rate;
}

export type SortField = 'date' | 'amount' | 'value';

export function sortTransactions(transactions: Transaction[], field: SortField, dir: 'asc' | 'desc'): Transaction[] {
  const mul = dir === 'asc' ? 1 : -1;
  // Decorated with the incoming index so a same-date tie can fall back to
  // entry order — see `sortByEntryDesc` for why that matters.
  return transactions
    .map((t, i) => ({ t, i }))
    .sort((a, b) => {
      if (field === 'date') return mul * (a.t.date.localeCompare(b.t.date) || a.i - b.i);
      if (field === 'amount') return mul * (a.t.amount - b.t.amount);
      return mul * (transactionValue(a.t) - transactionValue(b.t));
    })
    .map((x) => x.t);
}

/**
 * Newest first, and within a single day **most recently entered first**.
 *
 * `Transaction.date` has no time component, so a plain date sort leaves every
 * transaction booked on the same day in whatever order the array already had.
 * The stores only ever append, so that order is entry order — oldest first —
 * which is backwards inside a list whose days run newest first. Deposit a
 * balance, buy PRIO3, then buy VILG11 in one sitting and the day reads
 * Deposit → PRIO3 → VILG11, under a heading that promises the opposite.
 *
 * The tie-break is the item's index in the list handed in, so **callers must
 * pass a list still in store order** (a filter of the store array, not
 * something already sorted). There is no `createdAt` on `Transaction` to use
 * instead; adding one would need a migration and still couldn't date the rows
 * that already exist, whereas append order already carries the answer for all
 * of them.
 */
export function sortByEntryDesc(transactions: Transaction[]): Transaction[] {
  return transactions
    .map((t, i) => ({ t, i }))
    .sort((a, b) => b.t.date.localeCompare(a.t.date) || b.i - a.i)
    .map((x) => x.t);
}

/**
 * Re-orders an already-sorted list so each auto-settled leg (the cash/stablecoin side of a Buy or Sell — see
 * TransactionForm's auto-settle) sits directly after the trade it belongs to, **trade first, legs after**: the
 * sale, then the money it produced. Plain sorting can't promise that — in a newest-first list the leg, entered a
 * moment after the trade, would land above it, and a different row of the same day can land between them. The
 * "trade" is the row with a note that isn't the app's own `Auto:` marker; the group takes the place of its first
 * member. Rows without a `linkGroupId` are left where they are.
 */
export function groupLinkedTransactions(sorted: Transaction[]): Transaction[] {
  const seen = new Set<string>();
  const out: Transaction[] = [];
  for (const t of sorted) {
    if (seen.has(t.id)) continue;
    if (!t.linkGroupId) {
      out.push(t);
      seen.add(t.id);
      continue;
    }
    const group = sorted.filter((s) => s.linkGroupId === t.linkGroupId);
    const main = group.find((s) => !s.note?.startsWith('Auto:')) ?? t;
    out.push(main, ...group.filter((s) => s.id !== main.id));
    group.forEach((s) => seen.add(s.id));
  }
  return out;
}

export interface TransactionMonthGroup {
  month: string; // YYYY-MM
  transactions: Transaction[];
}

/**
 * Chunks an already-date-sorted transaction list into consecutive per-month
 * runs — a straight sequential group-by, not a re-sort, so it only produces
 * a sensible result on a list already ordered by date (TransactionLog only
 * calls this when the table's own sort field is 'date'). Splits on every
 * month-key change rather than merging same-month runs that aren't adjacent,
 * which never happens on a genuinely date-sorted list anyway.
 */
export function groupTransactionsByMonth(transactions: Transaction[]): TransactionMonthGroup[] {
  const groups: TransactionMonthGroup[] = [];
  for (const t of transactions) {
    const month = t.date.slice(0, 7);
    const last = groups[groups.length - 1];
    if (last && last.month === month) last.transactions.push(t);
    else groups.push({ month, transactions: [t] });
  }
  return groups;
}

export interface MonthlyVolumePoint {
  month: string; // YYYY-MM
  inflow: number; // USD — Deposit only
  outflow: number; // USD — Withdraw only
}

/**
 * Cash actually moving in/out of a wallet, per month — Deposit and Withdraw
 * only. Buy/Sell are excluded on purpose: a Sell just converts a holding to
 * cash *within* the same wallet (often immediately followed by a Buy of
 * something else), so counting it as "outflow" made ordinary rebalancing
 * look like a wave of withdrawals that never actually happened. INCREASES/
 * DECREASES (used elsewhere for quantity/valuation math) intentionally
 * aren't reused here — this is a narrower, cash-movement-only question.
 */
export function monthlyVolume(transactions: Transaction[]): MonthlyVolumePoint[] {
  const byMonth = new Map<string, { inflow: number; outflow: number }>();
  for (const t of transactions) {
    if (t.transactionType !== 'Deposit' && t.transactionType !== 'Withdraw') continue;
    const month = t.date.slice(0, 7);
    const entry = byMonth.get(month) ?? { inflow: 0, outflow: 0 };
    const value = Math.abs(transactionValue(t));
    if (t.transactionType === 'Deposit') entry.inflow += value;
    else entry.outflow += value;
    byMonth.set(month, entry);
  }
  return [...byMonth.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, v]) => ({ month, ...v }));
}
