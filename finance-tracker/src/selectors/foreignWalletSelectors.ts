import type { MonthlyEntry } from '../types';
import type { ForeignWallet } from '../types/foreignWallet';

export type ForeignRowKind = 'spend' | 'interest' | 'payment' | 'topUp';

export interface ForeignRow {
  id: string;
  date: string; // 'YYYY-MM-DD'
  time?: string;
  kind: ForeignRowKind;
  name: string;
  /** Effect on the balance, in the wallet's currency: money in is positive. */
  delta: number;
  /** The lançamento behind it; a top-up has none. */
  entry?: MonthlyEntry;
}

const dateOf = (e: MonthlyEntry) => e.paidDate?.slice(0, 10) ?? `${e.year}-${String(e.month).padStart(2, '0')}-01`;

/** Everything that moved the card since its opening date (what came before is in openingBalance), oldest first. */
export function foreignRows(wallet: ForeignWallet, entries: MonthlyEntry[]): ForeignRow[] {
  const rows: ForeignRow[] = wallet.topUps.map((x) => ({ id: x.id, date: x.date, kind: 'topUp', name: x.note ?? '', delta: x.amount }));
  for (const e of entries) {
    if (!e.isPaid) continue; // a bill planned on the card, not charged yet
    const native = e.nativePaidAmount ?? 0;
    const base = { id: e.id, date: dateOf(e), time: e.paidTime, name: e.name, entry: e };
    if (e.walletTransferTo === wallet.id) rows.push({ ...base, kind: 'payment', delta: native });
    else if (e.paidFromWallet === wallet.id) rows.push({ ...base, kind: e.cardInterest ? 'interest' : 'spend', delta: -native });
  }
  return rows
    .filter((r) => r.date >= wallet.openingDate)
    .sort((a, b) => a.date.localeCompare(b.date) || (a.time ?? '').localeCompare(b.time ?? '') || a.id.localeCompare(b.id));
}

const sumOf = (rows: ForeignRow[], kinds: ForeignRowKind[]) =>
  rows.filter((r) => kinds.includes(r.kind)).reduce((s, r) => s + Math.abs(r.delta), 0);

/** Whole days from one ISO date to another (UTC, so no clock change can lose one). */
function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

/**
 * Interest building up since the last interest charge (or the opening date) until `today`:
 * what was owed at the end of each day × the monthly rate as a daily one (× 12 ÷ 365).
 * An estimate: the bank's grace period, fees and rounding are not known here.
 */
export function accruedInterest(wallet: ForeignWallet, rows: ForeignRow[], today: string): number {
  if (!wallet.monthlyRate) return 0;
  const lastCharge = rows.filter((r) => r.kind === 'interest' && r.date <= today).at(-1);
  const start = lastCharge?.date ?? wallet.openingDate;
  if (start >= today) return 0;
  let from = start;
  const daily = (wallet.monthlyRate / 100) * (12 / 365);
  let balance = wallet.openingBalance + rows.filter((r) => r.date <= start).reduce((s, r) => s + r.delta, 0);
  let total = 0;
  const step = (to: string) => {
    total += Math.max(0, -balance) * daily * daysBetween(from, to);
    from = to;
  };
  for (const r of rows) {
    if (r.date <= start) continue;
    if (r.date > today) break;
    step(r.date);
    balance += r.delta;
  }
  step(today);
  return Math.round(total);
}

export interface ForeignWalletSummary {
  rows: ForeignRow[];
  /** Negative = owed. */
  balance: number;
  owed: number;
  /** Credit still free (limit + balance); undefined with no limit set. */
  available?: number;
  /** Interest already charged, all time. */
  interestCharged: number;
  /** Interest estimated since the last charge, not charged yet. */
  interestAccrued: number;
  /** What a month costs at today's debt. */
  interestPerMonth: number;
}

export function foreignWalletSummary(wallet: ForeignWallet, entries: MonthlyEntry[], today: string): ForeignWalletSummary {
  const rows = foreignRows(wallet, entries);
  const balance = wallet.openingBalance + rows.reduce((s, r) => s + r.delta, 0);
  const owed = Math.max(0, -balance);
  return {
    rows, balance, owed,
    available: wallet.creditLimit === undefined ? undefined : wallet.creditLimit + balance,
    interestCharged: sumOf(rows, ['interest']),
    interestAccrued: accruedInterest(wallet, rows, today),
    interestPerMonth: Math.round((owed * (wallet.monthlyRate ?? 0)) / 100),
  };
}

export interface ForeignMonth {
  rows: ForeignRow[]; // newest first
  spent: number;
  interest: number;
  paid: number;
}

export function foreignWalletMonth(rows: ForeignRow[], year: number, month: number): ForeignMonth {
  const key = `${year}-${String(month).padStart(2, '0')}`;
  const mine = rows.filter((r) => r.date.slice(0, 7) === key);
  return {
    rows: [...mine].reverse(),
    spent: mine.filter((r) => r.kind === 'spend').reduce((s, r) => s - r.delta, 0),
    interest: sumOf(mine, ['interest']),
    paid: sumOf(mine, ['payment', 'topUp']),
  };
}
