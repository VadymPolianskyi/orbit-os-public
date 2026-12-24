import type { MonthlyEntry, WalletEarning } from '../types';
import { newestFirst } from '../utils/entryTime';

/**
 * Wallets: money sent to a person (Joyce's own card) and what she spent from it.
 *
 * - A transfer (`walletTransferTo`) is an avulso paid from the account: it counts in Resto
 *   in the month it was sent, like any money out.
 * - A spend (`paidFromWallet`) never left the account, so it never counts in Resto
 *   (`countableEntries`). By purpose it counts in its own category, like a card purchase.
 * - By purpose, a transfer counts only what her logged spends do not explain: spends use up
 *   transfers oldest first (by date), and whatever is left of a transfer is "sem detalhe".
 *   So over time the money counts exactly once.
 */

export function isWalletTransfer(e: MonthlyEntry): boolean {
  return !!e.walletTransferTo;
}

export function isWalletSpend(e: MonthlyEntry): boolean {
  return !!e.paidFromWallet;
}

function amountOf(e: MonthlyEntry): number {
  return e.actualAmount ?? e.plannedAmount;
}

function dateOf(e: MonthlyEntry): string {
  return e.paidDate?.slice(0, 10) ?? `${e.year}-${String(e.month).padStart(2, '0')}-01`;
}

function byDate(a: MonthlyEntry, b: MonthlyEntry): number {
  return dateOf(a).localeCompare(dateOf(b)) || a.id.localeCompare(b.id);
}

/**
 * Transfer id → the part of it no logged spend explains (oldest transfers are used up
 * first). What `categorySpend` counts for a transfer.
 */
export function walletRemainders(entries: MonthlyEntry[]): Map<string, number> {
  const out = new Map<string, number>();
  const people = new Set<string>();
  for (const e of entries) if (e.walletTransferTo) people.add(e.walletTransferTo);
  for (const person of people) {
    const transfers = entries.filter((e) => e.walletTransferTo === person).sort(byDate);
    let spent = entries.filter((e) => e.paidFromWallet === person).reduce((s, e) => s + amountOf(e), 0);
    for (const tr of transfers) {
      const amount = amountOf(tr);
      const used = Math.min(amount, spent);
      spent -= used;
      out.set(tr.id, amount - used);
    }
  }
  return out;
}

export interface WalletSummary {
  person: string;
  /** Everything sent to them. */
  sent: number;
  /** Everything they logged as spent from it. */
  spent: number;
  /** What they earned on their own (clothes sold, her site…). */
  earned: number;
  /** sent + earned − spent: what they still have, as far as anyone knows. Negative = spent more than came in. */
  balance: number;
  transfers: MonthlyEntry[];
  spends: MonthlyEntry[];
  /** Newest first. */
  earnings: WalletEarning[];
}

export function walletSummary(entries: MonthlyEntry[], person: string, allEarnings: WalletEarning[] = []): WalletSummary {
  const earnings = allEarnings.filter((e) => e.person === person).sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
  const earned = earnings.reduce((s, e) => s + e.amount, 0);
  const when = (e: MonthlyEntry) => ({ date: dateOf(e), time: e.paidTime });
  const transfers = newestFirst(entries.filter((e) => e.walletTransferTo === person), when);
  const spends = newestFirst(entries.filter((e) => e.paidFromWallet === person), when);
  const sent = transfers.reduce((s, e) => s + amountOf(e), 0);
  const spent = spends.reduce((s, e) => s + amountOf(e), 0);
  return { person, sent, spent, earned, balance: sent + earned - spent, transfers, spends, earnings };
}

/** Wallet people: everyone the app knows except `self`; Joyce when nobody is known (sync off). */
export function walletPeople(peopleIds: string[], self: string | null): string[] {
  const others = peopleIds.filter((id) => id !== self && id !== 'vadym');
  return others.length > 0 ? others : ['joyce'];
}

/** Category every transfer to `person` is filed under, created on first use. */
export function walletCategoryId(person: string): string {
  return `cat-wallet-${person}`;
}

export interface WalletMonthStats {
  transfers: MonthlyEntry[];
  spends: MonthlyEntry[];
  sent: number;
  spent: number;
  /** Earned on their own this month, and the records. */
  earned: number;
  earnings: WalletEarning[];
  /** What was sent this month and no spend this month explains (never below 0). */
  unexplained: number;
  count: number;
  /** Spent ÷ days of the month so far (the whole month once it is over). */
  perDay: number;
  biggest?: MonthlyEntry;
  /** Category id → amount, largest first. */
  byCategory: [string, number][];
  /** Newest day first; each day's spends and their total. */
  byDay: { date: string; total: number; rows: MonthlyEntry[] }[];
}

/** One month of a wallet, for the Carteiras page: what came in, what went out and on what. */
export function walletMonthStats(summary: WalletSummary, year: number, month: number, today: string): WalletMonthStats {
  const inMonth = (e: MonthlyEntry) => e.year === year && e.month === month;
  const transfers = summary.transfers.filter(inMonth);
  const spends = summary.spends.filter(inMonth);
  const sent = transfers.reduce((s, e) => s + amountOf(e), 0);
  const spent = spends.reduce((s, e) => s + amountOf(e), 0);
  const key0 = `${year}-${String(month).padStart(2, '0')}`;
  const earnings = summary.earnings.filter((e) => e.date.slice(0, 7) === key0);
  const earned = earnings.reduce((s, e) => s + e.amount, 0);
  const key = `${year}-${String(month).padStart(2, '0')}`;
  const lastDay = new Date(year, month, 0).getDate();
  const days = today.slice(0, 7) === key ? Number(today.slice(8, 10)) : today.slice(0, 7) < key ? 0 : lastDay;
  const cats = new Map<string, number>();
  const daysMap = new Map<string, MonthlyEntry[]>();
  let biggest: MonthlyEntry | undefined;
  for (const e of spends) {
    cats.set(e.categoryId, (cats.get(e.categoryId) ?? 0) + amountOf(e));
    const d = dateOf(e);
    daysMap.set(d, [...(daysMap.get(d) ?? []), e]);
    if (!biggest || amountOf(e) > amountOf(biggest)) biggest = e;
  }
  return {
    transfers, spends, sent, spent, earned, earnings,
    unexplained: Math.max(0, sent - spent),
    count: spends.filter((e) => !e.refundOf).length,
    perDay: days > 0 ? Math.round(spent / days) : 0,
    biggest,
    byCategory: [...cats].sort((a, b) => b[1] - a[1]),
    byDay: [...daysMap].sort((a, b) => b[0].localeCompare(a[0]))
      .map(([date, rows]) => ({ date, rows, total: rows.reduce((s, e) => s + amountOf(e), 0) })),
  };
}

/**
 * What each wallet person still has from this month's transfers: sent this month minus
 * spent from it this month (never below 0), keyed by person. Household money, not spent:
 * Insights counts it as leftover (selectors/salaryFlow.ts).
 */
export function walletLeftInMonth(
  monthEntries: MonthlyEntry[],
  monthEarnings: WalletEarning[] = []
): Map<string, { left: number; inQuick: number; earnedLeft: number }> {
  const out = new Map<string, { left: number; inQuick: number; earnedLeft: number }>();
  const people = new Set([
    ...monthEntries.filter((e) => e.walletTransferTo).map((e) => e.walletTransferTo!),
    ...monthEarnings.map((e) => e.person),
  ]);
  for (const person of people) {
    const transfers = monthEntries.filter((e) => e.walletTransferTo === person);
    const sent = transfers.reduce((s, e) => s + amountOf(e), 0);
    const earned = monthEarnings.filter((e) => e.person === person).reduce((s, e) => s + e.amount, 0);
    const spent = monthEntries.filter((e) => e.paidFromWallet === person).reduce((s, e) => s + amountOf(e), 0);
    // Spends use up what was sent first, then what she earned.
    const left = Math.max(0, sent - spent);
    const earnedLeft = Math.max(0, earned - Math.max(0, spent - sent));
    if (left <= 0 && earnedLeft <= 0) continue;
    // How much of the transfers sit in one-off spending (the rest is on the board).
    const quick = transfers.filter((e) => e.isQuickExpense).reduce((s, e) => s + amountOf(e), 0);
    out.set(person, { left, inQuick: Math.min(left, Math.round((left * quick) / (sent || 1))), earnedLeft });
  }
  return out;
}
