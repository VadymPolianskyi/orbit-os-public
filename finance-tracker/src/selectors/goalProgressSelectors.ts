import type { MonthlySaving, SavingGoal, SavingMovement, SavingsTarget, SyncedMonthSavings, SyncedTransaction } from '../types';
import type { RatesToBRL, WalletCurrency } from '../utils/fxRates';

/**
 * How many calendar months the "current pace" is averaged over. Deliberately a
 * fixed window of *calendar* months rather than "months that had a
 * contribution": skipping a month is part of the real pace, and averaging only
 * the active months would quietly promise an ETA nobody is on track for.
 */
export const PACE_WINDOW_MONTHS = 6;

export interface GoalMonthPoint {
  month: string; // 'YYYY-MM'
  net: number; // centavos contributed that month (can be negative — money taken back out)
  cumulative: number; // centavos, running total from the first month with data
}

export interface GoalWalletTotal {
  /** A savings wallet (SavingGoal.id), not an Investment-app wallet. */
  walletId: string;
  contributed: number; // centavos, all-time net
  /** True when the figure came from the Investment sync rather than the hand-kept log. */
  fromInvestment: boolean;
  currency: WalletCurrency;
  /** Balance in the wallet's own currency (minor units); null for a BRL wallet. */
  nativeBalance: number | null;
  /** Reais per unit used to value it; null for BRL, or when no rate was available. */
  rate: number | null;
}

export interface GoalProgress {
  goalId: string;
  walletIds: string[];
  target: number; // centavos; 0 when the goal has no target set
  /** All-time net contributions into the goal's wallets — money in minus money back out. */
  contributed: number;
  remaining: number; // centavos, never negative
  pct: number | null; // null when there's no target to measure against
  reached: boolean;
  /** Average centavos per month over the last PACE_WINDOW_MONTHS calendar months. */
  monthlyPace: number;
  paceWindowTotal: number;
  /** Whole months at the current pace, or null when there's no target, nothing left, or no pace. */
  monthsToTarget: number | null;
  etaMonth: string | null; // 'YYYY-MM'
  history: GoalMonthPoint[]; // oldest → newest, only months that have data
}

function monthKey(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, '0')}`;
}

/** Whole months from `a` to `b` ('YYYY-MM' keys); negative when b is earlier. */
export function monthsBetween(a: string, b: string): number {
  const [ay, am] = a.split('-').map(Number);
  const [by, bm] = b.split('-').map(Number);
  return (by - ay) * 12 + (bm - am);
}

/** Adds `count` months to a 'YYYY-MM' key. */
export function addMonths(key: string, count: number): string {
  const [year, month] = key.split('-').map(Number);
  const zeroBased = year * 12 + (month - 1) + count;
  return monthKey(Math.floor(zeroBased / 12), (zeroBased % 12) + 1);
}

/** The live rate for a wallet's currency, or the last one its own log recorded. */
function rateForWallet(wallet: SavingGoal, savings: MonthlySaving[], rates: RatesToBRL): number | null {
  const currency = wallet.currency ?? 'BRL';
  if (currency === 'BRL') return 1;
  const live = rates[currency];
  if (typeof live === 'number' && live > 0) return live;
  // Offline, or an endpoint that didn't carry this currency: the most recent
  // rate the user actually transacted at beats refusing to show anything.
  const recorded = savings
    .filter((row) => row.goalId === wallet.id)
    .flatMap((row) => row.movements ?? [])
    .filter((m) => typeof m.rate === 'number' && m.rate > 0)
    .sort((a, b) => b.date.localeCompare(a.date))[0]?.rate;
  return recorded ?? null;
}

export interface WalletNetResult {
  /** Month ('YYYY-MM') → net in BRL centavos, already revalued where applicable. */
  byMonth: Map<string, number>;
  fromInvestment: boolean;
  /** Net in the wallet's own currency (minor units) — only meaningful for a foreign wallet. */
  nativeNet: number;
  /** Reais per unit used for the conversion, or null when nothing could revalue it. */
  rate: number | null;
}

/**
 * Per-month net contribution of ONE savings wallet, keyed 'YYYY-MM', in BRL.
 *
 * Each wallet is read from exactly one source, never both, so nothing is
 * double-counted: a wallet linked to Investment-app wallets takes its figures
 * from the sync (that's the authoritative record of what actually landed),
 * and one with no link falls back to its hand-kept movement log in the grid.
 *
 * **A foreign wallet is revalued at today's rate**, every month of it — so the
 * series still adds up to the headline balance, and R$5.200 that became
 * US$1.000 reads as whatever US$1.000 is worth now rather than staying frozen
 * at 5.200 forever. Each movement's own `amount` (the BRL that really left the
 * account that day) is left alone for the budget side; this is the "what is it
 * worth now" view, not the "what did it cost me" one. With no rate available
 * at all, it falls back to those historical BRL amounts rather than inventing
 * a number.
 */
function walletMonthlyNet(
  wallet: SavingGoal,
  months: Record<string, SyncedMonthSavings>,
  savings: MonthlySaving[],
  rates: RatesToBRL
): WalletNetResult {
  const byMonth = new Map<string, number>();
  const linked = new Set(wallet.linkedWalletIds ?? []);

  if (linked.size > 0) {
    const logByMonth = new Map<string, SavingMovement[]>();
    for (const row of savings) {
      if (row.goalId !== wallet.id || !row.movements?.length) continue;
      logByMonth.set(`${row.year}-${String(row.month).padStart(2, '0')}`, row.movements);
    }
    for (const key of Object.keys(months)) {
      // Same reading as the grid cell: Investment's BRL, except a foreign
      // transfer the log here records the real reais for (see walletMonthFlow).
      const { net } = walletMonthFlow(months[key], [...linked], logByMonth.get(key));
      if (net !== 0) byMonth.set(key, net);
    }
    // Otherwise the Investment app already reports in BRL at each
    // transaction's own historical rate, so no second conversion is applied.
    return { byMonth, fromInvestment: true, nativeNet: 0, rate: null };
  }

  const currency = wallet.currency ?? 'BRL';
  const rate = rateForWallet(wallet, savings, rates);
  const revalue = currency !== 'BRL' && rate !== null;
  let nativeNet = 0;

  for (const row of savings) {
    if (row.goalId !== wallet.id) continue;
    const key = `${row.year}-${String(row.month).padStart(2, '0')}`;

    if (row.movements?.length) {
      let brl = 0;
      let native = 0;
      for (const m of row.movements) {
        const sign = m.type === 'withdrawal' ? -1 : 1;
        brl += sign * m.amount;
        native += sign * (m.nativeAmount ?? 0);
      }
      nativeNet += native;
      const value = revalue ? Math.round(native * rate!) : brl;
      if (value !== 0) byMonth.set(key, value);
      continue;
    }

    // No itemized log — the ✓ toggle's snapshot, which is BRL by definition.
    const net = row.isPaid ? (row.actualAmount ?? row.plannedAmount) : 0;
    if (net !== 0) byMonth.set(key, net);
  }

  return { byMonth, fromInvestment: false, nativeNet, rate };
}

/**
 * All-time progress of one goal toward its target, plus how fast it's getting
 * there. A goal is funded by one or more savings wallets (see SavingsTarget);
 * this sums them.
 *
 * "Contributed" is net money set aside (deposits minus withdrawals) — not the
 * market value of whatever it was invested in, which this app never receives.
 * That's the right basis for a savings goal in two ways: it measures the thing
 * the user actually controls, and it keeps the ETA stable, since a market dip
 * shouldn't push a savings deadline out by a year. Market value stays the
 * Investment app's job.
 */
export function goalProgress(
  goal: SavingsTarget,
  wallets: SavingGoal[],
  months: Record<string, SyncedMonthSavings>,
  savings: MonthlySaving[],
  today: { year: number; month: number },
  /** Reais per unit, for revaluing wallets held in another currency. */
  rates: RatesToBRL = { BRL: 1 },
  /** 'YYYY-MM' the savings period starts at (savingsStore.statsStart); earlier months are ignored. */
  since: string | null = null
): GoalProgress {
  const walletIds = goal.walletIds;
  const target = goal.targetAmount;
  const members = wallets.filter((w) => walletIds.includes(w.id));

  const totals = new Map<string, number>();
  for (const wallet of members) {
    for (const [key, net] of walletMonthlyNet(wallet, months, savings, rates).byMonth) {
      if (since && key < since) continue;
      totals.set(key, (totals.get(key) ?? 0) + net);
    }
  }

  const history: GoalMonthPoint[] = [];
  let cumulative = 0;
  for (const key of [...totals.keys()].sort()) {
    const net = totals.get(key)!;
    if (net === 0) continue;
    cumulative += net;
    history.push({ month: key, net, cumulative });
  }

  const contributed = cumulative;
  const remaining = Math.max(0, target - contributed);

  // Pace window ends at the current month, so months where nothing was set
  // aside still count against the average — including a stale sync, which
  // genuinely means "nothing recorded lately".
  // A period that started inside the window shortens it — months before the
  // period aren't "nothing saved", they're out of scope.
  const todayKey = monthKey(today.year, today.month);
  let windowStart = addMonths(todayKey, -(PACE_WINDOW_MONTHS - 1));
  let windowMonths = PACE_WINDOW_MONTHS;
  if (since && since > windowStart) {
    windowStart = since;
    windowMonths = Math.max(1, monthsBetween(since, todayKey) + 1);
  }
  const paceWindowTotal = history
    .filter((p) => p.month >= windowStart && p.month <= todayKey)
    .reduce((sum, p) => sum + p.net, 0);
  const monthlyPace = Math.round(paceWindowTotal / windowMonths);

  const reached = target > 0 && contributed >= target;
  const monthsToTarget = target > 0 && remaining > 0 && monthlyPace > 0 ? Math.ceil(remaining / monthlyPace) : null;

  return {
    goalId: goal.id,
    walletIds,
    target,
    contributed,
    remaining,
    pct: target > 0 ? Math.round((contributed / target) * 100) : null,
    reached,
    monthlyPace,
    paceWindowTotal,
    monthsToTarget,
    etaMonth: monthsToTarget === null ? null : addMonths(monthKey(today.year, today.month), monthsToTarget),
    history,
  };
}

/** All-time net per member wallet — the "which wallet is carrying this goal" split. */
export function goalWalletTotals(
  goal: SavingsTarget,
  wallets: SavingGoal[],
  months: Record<string, SyncedMonthSavings>,
  savings: MonthlySaving[],
  rates: RatesToBRL = { BRL: 1 },
  since: string | null = null
): GoalWalletTotal[] {
  return wallets
    .filter((w) => goal.walletIds.includes(w.id))
    .map((wallet) => {
      const { byMonth, fromInvestment, nativeNet, rate } = walletMonthlyNet(wallet, months, savings, rates);
      const currency = wallet.currency ?? 'BRL';
      return {
        walletId: wallet.id,
        contributed: [...byMonth.entries()].reduce((sum, [key, v]) => (since && key < since ? sum : sum + v), 0),
        fromInvestment,
        currency,
        nativeBalance: currency === 'BRL' ? null : nativeNet,
        rate: currency === 'BRL' ? null : rate,
      };
    })
    .sort((a, b) => b.contributed - a.contributed);
}

export interface WalletFlowTransaction extends SyncedTransaction {
  wallet: string; // the Investment wallet's display name
  /** Foreign-currency only: true when `amountBRL` is the reais logged here for
   * this transfer, false when it's still Investment's rate estimate. */
  brlFromLog?: boolean;
}

export interface WalletMonthFlow {
  deposits: number; // centavos put into the linked Investment wallets that month
  withdrawn: number; // centavos taken back out (>= 0)
  net: number; // deposits − withdrawn
  /** What those figures are made of, oldest first. null when the synced copy
   * predates per-transaction detail. */
  transactions: WalletFlowTransaction[] | null;
}

/**
 * One month of a savings wallet's linked Investment wallets: what went in, what
 * came back out, and the transactions behind it. Withdrawals are derived as
 * deposits − net because the payload has no per-destination withdrawal total.
 *
 * **Foreign-currency transfers are re-priced from `log`** (that month's movements
 * in this app). Investment records US$1.002 landing in Wise but not the reais
 * that bought it, so its BRL figure is an estimate at whatever rate it knew that
 * day — R$5.231,99 for a transfer that really cost R$5.122,01. A logged movement
 * of the same type and native amount carries the real figure, so it replaces the
 * estimate. Each movement is used once; an unmatched transfer keeps the estimate
 * and is flagged `brlFromLog: false`.
 */
export function walletMonthFlow(
  synced: SyncedMonthSavings | undefined,
  investmentWalletIds: string[],
  log: SavingMovement[] = [],
): WalletMonthFlow {
  let deposits = 0;
  let net = 0;
  let transactions: WalletFlowTransaction[] | null = [];
  if (synced && investmentWalletIds.length > 0) {
    for (const d of synced.byDestination) {
      if (!investmentWalletIds.includes(d.walletId)) continue;
      deposits += d.depositsBRL;
      net += d.netBRL;
      if (!d.transactions) transactions = null;
      else if (transactions) transactions.push(...d.transactions.map((t) => ({ ...t, wallet: d.wallet })));
    }
  }
  if (transactions) {
    transactions.sort((a, b) => a.date.localeCompare(b.date));
    const unused = log.filter((m) => !m.forTxId && (m.nativeAmount ?? 0) > 0);
    transactions = transactions.map((t) => {
      // Reais typed on this very row win over any match by amount.
      const pinned = log.find((m) => m.forTxId === t.id);
      if (!pinned && (!t.currency || t.nativeAmount === undefined)) return t;
      const i = pinned ? -1 : unused.findIndex(
        (m) => m.type === t.type && Math.abs((m.nativeAmount ?? 0) - t.nativeAmount!) <= 1
      );
      if (!pinned && i === -1) return { ...t, brlFromLog: false };
      const match = pinned ?? unused.splice(i, 1)[0];
      const delta = match.amount - t.amountBRL;
      if (t.type === 'deposit') {
        deposits += delta;
        net += delta;
      } else {
        net -= delta;
      }
      return { ...t, amountBRL: match.amount, brlFromLog: true };
    });
  }
  return { deposits, withdrawn: Math.max(0, deposits - net), net, transactions };
}

export interface WalletMonthActual {
  invested: WalletMonthFlow;
  /** True when the figure came from the Investment sync, not the log here. */
  fromSync: boolean;
  /** Net centavos really saved that month; null = nothing happened. */
  realized: number | null;
  withdrawn: number;
}

/**
 * What really happened in one savings wallet × month, from exactly one source:
 * the Investment sync for a connected wallet (when it has anything that month),
 * otherwise this app's movement log. The Poupança grid and the Dashboard's
 * "Poupança este mês" card both read this, so they can't disagree — the card used
 * to read `actualAmount` (the log only) and showed R$0 for wallets whose money
 * arrived through the sync.
 */
export function walletMonthActual(
  goal: SavingGoal,
  entry: MonthlySaving | undefined,
  synced: SyncedMonthSavings | undefined,
): WalletMonthActual {
  const movements = entry?.movements ?? [];
  const invested = walletMonthFlow(synced, goal.linkedWalletIds ?? [], movements);
  const fromSync = (goal.linkedWalletIds ?? []).length > 0 && (invested.deposits !== 0 || invested.withdrawn !== 0);
  if (fromSync) return { invested, fromSync, realized: invested.net, withdrawn: invested.withdrawn };
  if (movements.length > 0) {
    let net = 0;
    let withdrawn = 0;
    for (const m of movements) {
      if (m.type === 'withdrawal') { net -= m.amount; withdrawn += m.amount; } else net += m.amount;
    }
    return { invested, fromSync, realized: net, withdrawn };
  }
  return { invested, fromSync, realized: null, withdrawn: 0 };
}

/**
 * Every MonthlySaving row with `actualAmount`/`isPaid` set from what really happened
 * (`walletMonthActual`: the Investment sync for a connected wallet, else the log here),
 * plus a plan-less row for a wallet × month that only the sync knows about.
 *
 * Everything that reads saved money through `actualAmount` (monthResto, the Dashboard's
 * Poupança card, the hub summary, the CSV report) gets its rows from here. Reading the
 * stored rows directly showed "Poupança real R$ 0,00" for a month whose money all went
 * through connected wallets: since savingsStore v4 the sync, not a tick, is their record.
 */
export function resolveMonthSavings(
  goals: SavingGoal[],
  monthlySavings: MonthlySaving[],
  syncedMonths: Record<string, SyncedMonthSavings>,
): MonthlySaving[] {
  const byId = new Map(goals.map((g) => [g.id, g]));
  const key = (y: number, m: number) => `${y}-${String(m).padStart(2, '0')}`;
  const seen = new Set<string>();
  const out: MonthlySaving[] = monthlySavings.map((row) => {
    seen.add(`${row.goalId}|${key(row.year, row.month)}`);
    const goal = byId.get(row.goalId);
    if (!goal) return row;
    const { realized } = walletMonthActual(goal, row, syncedMonths[key(row.year, row.month)]);
    return realized === null
      ? { ...row, actualAmount: undefined, isPaid: false }
      : { ...row, actualAmount: realized, isPaid: true };
  });
  for (const synced of Object.values(syncedMonths)) {
    const [y, m] = synced.month.split('-').map(Number);
    for (const goal of goals) {
      if (!(goal.linkedWalletIds ?? []).length || seen.has(`${goal.id}|${synced.month}`)) continue;
      const { realized } = walletMonthActual(goal, undefined, synced);
      if (realized === null) continue;
      out.push({ id: `synced:${goal.id}:${synced.month}`, year: y, month: m, goalId: goal.id, plannedAmount: 0, actualAmount: realized, isPaid: true });
    }
  }
  return out;
}

/** Net centavos really saved in one month across every wallet (sync + log). */
export function realizedSavings(resolved: MonthlySaving[], year: number, month: number): number {
  return resolved
    .filter((s) => s.year === year && s.month === month && s.isPaid)
    .reduce((sum, s) => sum + (s.actualAmount ?? 0), 0);
}
