import type { AssetClass, AssetDef, Snapshot, Transaction } from '../types';
import { assetHoldings, CURRENCY_SYMBOLS, debtByCounterparty, signedQuantity } from './portfolioSelectors';
import { LAND_TOTAL_BRL } from '../utils/land';

/**
 * Bumped whenever the reconstruction method changes. Rows are tagged with it,
 * and the auto-rebuild treats a gap day without a current-version row as still
 * missing — so a better method replaces an older one's output by itself.
 *
 * v2: deposits made during the gap count. v1 pinned a class it couldn't price
 *     to its boundary total, which froze it — a R$6k deposit in August simply
 *     never appeared on the chart.
 */
export const REBUILD_VERSION = 2;
const ID_PREFIX = `rebuilt-v${REBUILD_VERSION}-`;

export function isCurrentRebuildRow(s: Snapshot): boolean {
  return !!s.estimated && s.id.startsWith(ID_PREFIX);
}

/** Prices available for one day. Supplied by the caller so this stays pure. */
export interface DayPricing {
  /** USD per unit of a foreign currency, e.g. `{ BRL: 0.1936 }`. USD is always 1. */
  fx: Record<string, number>;
  /** USD price per unit by symbol, from real history (crypto, US tickers). */
  market: Record<string, number>;
}

export type ClassTotals = Partial<Record<AssetClass, number>>;

/** Every ISO day strictly after `from` and strictly before `to`. */
export function daysBetween(from: string, to: string): string[] {
  const out: string[] = [];
  for (let t = Date.parse(from) + 86_400_000; t < Date.parse(to); t += 86_400_000) {
    out.push(new Date(t).toISOString().slice(0, 10));
  }
  return out;
}

/**
 * Values the portfolio on one day: holdings replayed from the transaction log
 * up to `date`, priced with whatever `pricing` covers.
 *
 * A holding nothing can price (B3 above all) is valued **at cost**, not left
 * out. Leaving it out made a B3 purchase look like a loss: the BRL that paid
 * for it leaves the cash balance, which IS priced, while the shares it bought
 * vanish. At cost, the two legs cancel and buying something is value-neutral,
 * as it should be. The level error this introduces for holdings that existed
 * before the gap is absorbed by `calibrate()`.
 *
 * `Debt` is a positive magnitude, matching the imported history and
 * `valueOverTime`, which sums every class present on a date.
 */
export function valuePortfolioOn(
  transactions: Transaction[],
  assets: AssetDef[],
  wallets: { id: string; name: string }[],
  date: string,
  pricing: DayPricing
): ClassTotals {
  const upToDate = transactions.filter((t) => t.date <= date);
  const totals: ClassTotals = {};

  for (const h of assetHoldings(upToDate, assets)) {
    if (h.assetClass === 'Debt') continue; // netted per counterparty below
    if (Math.abs(h.quantity) < 1e-9) continue;

    let value: number;
    if (h.symbol === 'USD') {
      value = h.quantity;
    } else if (h.assetClass === 'Land' && pricing.fx.BRL) {
      // The plot's USD price is its fixed BRL contract price at that day's rate.
      value = h.quantity * LAND_TOTAL_BRL * pricing.fx.BRL;
    } else if (CURRENCY_SYMBOLS.has(h.symbol) && pricing.fx[h.symbol]) {
      value = h.quantity * pricing.fx[h.symbol];
    } else if (pricing.market[h.symbol] !== undefined) {
      value = h.quantity * pricing.market[h.symbol];
    } else {
      value = Math.max(h.costBasis, 0);
    }
    totals[h.assetClass] = (totals[h.assetClass] ?? 0) + value;
  }

  const debt = debtByCounterparty(upToDate, wallets).reduce((s, d) => s + d.outstandingUSD, 0);
  if (Math.abs(debt) > 0.01) totals.Debt = debt;
  return totals;
}

/**
 * Net money that moved into each class after `after`, up to and including
 * `upTo`, in USD at transaction time — deposits and purchases in, withdrawals,
 * sales and fees out. A buy settled from the same class (stock bought with the
 * wallet's own BRL, a coin bought with a stablecoin) nets to zero, so only
 * money genuinely crossing into or out of a class moves it.
 */
export function classFlows(transactions: Transaction[], after: string, upTo: string): ClassTotals {
  const out: ClassTotals = {};
  for (const t of transactions) {
    if (t.date <= after || t.date > upTo || t.assetClass === 'Debt') continue;
    out[t.assetClass] = (out[t.assetClass] ?? 0) + signedQuantity(t) * t.rate;
  }
  return out;
}

// Beyond this ratio between the rebuilt and the measured boundary value, the
// rebuild's own valuation of a class isn't trusted to describe how it moved.
// The first attempt at this produced 3.7x and wrote it anyway.
export const MAX_TRUSTED_RATIO = 1.5;

export interface Calibration {
  /**
   * Trusted classes: value = rebuilt + offset. The offset is fixed at the
   * boundary, so the line starts exactly where the measured one stops, and
   * from there moves with real prices and real deposits — a deposit adds its
   * own amount, not a scaled one. (v1 multiplied instead, so with a 1.38x
   * factor every dollar deposited showed as $1.38.)
   */
  offset: Partial<Record<AssetClass, number>>;
  /**
   * Untrusted classes: value = measured boundary value + net flows since. No
   * price movement, but every deposit, purchase and withdrawal shows when it
   * happened.
   */
  carried: Partial<Record<AssetClass, number>>;
}

export function calibrate(measured: ClassTotals, rebuilt: ClassTotals): Calibration {
  const offset: Partial<Record<AssetClass, number>> = {};
  const carried: Partial<Record<AssetClass, number>> = {};
  const classes = new Set([...Object.keys(measured), ...Object.keys(rebuilt)] as AssetClass[]);

  for (const c of classes) {
    if (c === 'Debt') continue; // exact from the transaction log
    const m = measured[c] ?? 0;
    const r = rebuilt[c] ?? 0;
    if (Math.abs(m) < 0.01 && Math.abs(r) < 0.01) continue;
    const ratio = Math.abs(m) < 0.01 ? Number.POSITIVE_INFINITY : r / m;
    if (r > 0 && ratio <= MAX_TRUSTED_RATIO && ratio >= 1 / MAX_TRUSTED_RATIO) offset[c] = m - r;
    else carried[c] = m;
  }
  return { offset, carried };
}

export function applyCalibration(rebuilt: ClassTotals, flows: ClassTotals, calibration: Calibration): ClassTotals {
  const out: ClassTotals = {};
  const classes = new Set([
    ...Object.keys(rebuilt),
    ...Object.keys(calibration.carried),
  ] as AssetClass[]);

  for (const c of classes) {
    let value: number;
    if (c === 'Debt') value = rebuilt.Debt ?? 0;
    else if (calibration.carried[c] !== undefined) value = calibration.carried[c]! + (flows[c] ?? 0);
    else value = (rebuilt[c] ?? 0) + (calibration.offset[c] ?? 0);
    // A class can't be worth less than nothing; a negative here means the
    // boundary value and the flows disagree, and a stacked chart can't draw it.
    out[c] = Math.max(value, 0);
  }
  return out;
}

/** Turns one calibrated day into the `Snapshot` rows the store holds. */
export function toSnapshots(date: string, totals: ClassTotals): Snapshot[] {
  return Object.entries(totals)
    .filter(([, v]) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) > 0.01)
    .map(([assetClass, value]) => ({
      id: `${ID_PREFIX}${date}-${assetClass}`,
      date,
      assetClass: assetClass as AssetClass,
      totalValueUSD: value as number,
      estimated: true as const,
    }));
}

/**
 * Whether the SHARED history already went through the full rebuild: current-version rebuilt
 * rows on at least half the days of the `windowDays` before `today`. The full rebuild's
 * "done" flag lives in each browser's localStorage, but the snapshots are synced, so without
 * this a browser that never ran it (a new device, the other person) replays the last year
 * and overwrites everyone's history. On 2026-12-16 that history lost Cash after April.
 * The gap rebuild writes rebuilt rows only for a short gap, far below half a year.
 */
export function sharedHistoryRebuilt(snapshots: Snapshot[], today: string, windowDays: number): boolean {
  const from = new Date(Date.parse(today) - windowDays * 86_400_000).toISOString().slice(0, 10);
  const days = new Set(
    snapshots.filter((s) => isCurrentRebuildRow(s) && s.date >= from && s.date < today).map((s) => s.date)
  );
  return days.size >= windowDays / 2;
}

/**
 * The days a rebuild should fill: inside the longest stretch of MEASURED data
 * that's missing, and not already covered by a current-version rebuilt row.
 * Empty means there's nothing to do.
 */
export function daysNeedingRebuild(snapshots: Snapshot[]): { from: string; to: string; days: string[] } | null {
  const measuredDates = [...new Set(snapshots.filter((s) => !s.estimated).map((s) => s.date))].sort();
  let best: { from: string; to: string; days: string[] } | null = null;
  for (let i = 1; i < measuredDates.length; i++) {
    const days = daysBetween(measuredDates[i - 1], measuredDates[i]);
    if (days.length > 7 && (!best || days.length > best.days.length)) {
      best = { from: measuredDates[i - 1], to: measuredDates[i], days };
    }
  }
  if (!best) return null;
  const covered = new Set(snapshots.filter(isCurrentRebuildRow).map((s) => s.date));
  return best.days.every((d) => covered.has(d)) ? null : best;
}
