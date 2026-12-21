// Per-asset insight math for the Asset Detail page: what this one asset has
// paid out (dividends / interest / staking), how the position was built up
// over time, and trade statistics. Pure functions over the transaction log —
// prices come in as arguments, so nothing here touches a feed.
import type { Transaction } from '../types';
import { costBasisAcquisitions } from './portfolioSelectors';

export type AssetIncomeKind = 'Dividend' | 'Interest' | 'Staking';

export interface AssetIncomeEvent {
  id: string;
  date: string;
  kind: AssetIncomeKind;
  /** USD on the day received (`amount × rate`). */
  valueUSD: number;
  transaction: Transaction;
}

/**
 * Everything this asset has paid. A dividend is attributed to its PAYER
 * (`sourceAssetId`) — the row itself sits on the cash it landed in, so a
 * GMAT3 dividend is a BRL row and must count for GMAT3, never as BRL
 * interest. Interest and staking rewards are attributed to the asset they
 * were paid in (cash interest on BRL, ATOM rewards on ATOM).
 */
export function assetIncomeEvents(transactions: Transaction[], assetId: string): AssetIncomeEvent[] {
  const out: AssetIncomeEvent[] = [];
  for (const t of transactions) {
    let kind: AssetIncomeKind | null = null;
    if (t.transactionType === 'Dividend') {
      if (t.sourceAssetId === assetId) kind = 'Dividend';
    } else if (t.assetId === assetId) {
      if (t.transactionType === 'Interest') kind = 'Interest';
      else if (t.transactionType === 'Staking Reward') kind = 'Staking';
    }
    if (!kind) continue;
    const value = t.amount * t.rate;
    out.push({ id: t.id, date: t.date, kind, valueUSD: Number.isFinite(value) ? value : 0, transaction: t });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

export interface AssetIncomeMonth {
  month: string; // YYYY-MM
  Dividend: number;
  Interest: number;
  Staking: number;
  total: number;
  cumulative: number;
}

function addMonth(month: string): string {
  const [y, m] = month.split('-').map(Number);
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
}

/**
 * One row per calendar month from the first payment through `until`'s month
 * (today, normally), zero-filled — a month that paid nothing is a real gap
 * and the chart should show it, same reasoning as `monthlyInterest`.
 */
export function assetIncomeByMonth(events: AssetIncomeEvent[], until?: string): AssetIncomeMonth[] {
  if (events.length === 0) return [];
  const byMonth = new Map<string, AssetIncomeMonth>();
  for (const e of events) {
    const key = e.date.slice(0, 7);
    const row = byMonth.get(key) ?? { month: key, Dividend: 0, Interest: 0, Staking: 0, total: 0, cumulative: 0 };
    row[e.kind] += e.valueUSD;
    row.total += e.valueUSD;
    byMonth.set(key, row);
  }
  const first = events[0].date.slice(0, 7);
  const lastEvent = events[events.length - 1].date.slice(0, 7);
  const last = until && until.slice(0, 7) > lastEvent ? until.slice(0, 7) : lastEvent;
  const rows: AssetIncomeMonth[] = [];
  let running = 0;
  for (let m = first; m <= last; m = addMonth(m)) {
    const row = byMonth.get(m) ?? { month: m, Dividend: 0, Interest: 0, Staking: 0, total: 0, cumulative: 0 };
    running += row.total;
    rows.push({ ...row, cumulative: running });
  }
  return rows;
}

export interface AssetIncomeSummary {
  total: number;
  count: number;
  /** Trailing twelve months, and the twelve before that. */
  ttm: number;
  prevTtm: number;
  /** Payments received in the trailing twelve months. */
  ttmCount: number;
  lastDate: string | null;
  lastValue: number;
  /**
   * Income per unit over the trailing twelve months (each payment ÷ units held
   * just before it), ÷ average cost / ÷ current price. Per unit, so selling
   * half the position mid-year doesn't double the apparent yield.
   */
  ttmPerUnit: number;
  yieldOnCost: number | null;
  currentYield: number | null;
  kinds: AssetIncomeKind[];
}

function minusMonths(iso: string, months: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const total = y * 12 + (m - 1) - months;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** Units held at the end of the last day strictly before `date` (falls back to that day itself for a same-day buy). */
export function unitsHeldBefore(position: PositionPoint[], date: string): number {
  let units = 0;
  for (const p of position) {
    if (p.date < date) units = p.quantity;
    else break;
  }
  if (units > 0) return units;
  return position.find((p) => p.date === date)?.quantity ?? 0;
}

export function assetIncomeSummary(
  events: AssetIncomeEvent[],
  today: string,
  position: PositionPoint[],
  avgCost: number,
  currentPrice: number,
): AssetIncomeSummary {
  const yearAgo = minusMonths(today, 12);
  const twoYearsAgo = minusMonths(today, 24);
  let total = 0;
  let ttm = 0;
  let prevTtm = 0;
  let ttmCount = 0;
  let ttmPerUnit = 0;
  const kinds = new Set<AssetIncomeKind>();
  for (const e of events) {
    total += e.valueUSD;
    kinds.add(e.kind);
    if (e.date > yearAgo && e.date <= today) {
      ttm += e.valueUSD;
      ttmCount++;
      const units = unitsHeldBefore(position, e.date);
      if (units > 0) ttmPerUnit += e.valueUSD / units;
    } else if (e.date > twoYearsAgo && e.date <= yearAgo) {
      prevTtm += e.valueUSD;
    }
  }
  const last = events.at(-1);
  return {
    total,
    count: events.length,
    ttm,
    prevTtm,
    ttmCount,
    lastDate: last?.date ?? null,
    lastValue: last?.valueUSD ?? 0,
    ttmPerUnit,
    yieldOnCost: avgCost > 0 && ttmPerUnit > 0 ? ttmPerUnit / avgCost : null,
    currentYield: currentPrice > 0 && ttmPerUnit > 0 ? ttmPerUnit / currentPrice : null,
    kinds: (['Dividend', 'Interest', 'Staking'] as AssetIncomeKind[]).filter((k) => kinds.has(k)),
  };
}

export interface PositionPoint {
  date: string;
  quantity: number;
  /** Running average acquisition price (USD) — the same rule as `costBasisAcquisitions`. */
  avgCost: number | null;
}

/**
 * Quantity held and running average cost after each day with activity —
 * replayed by `costBasisAcquisitions` itself, so the last point's avgCost is
 * the holdings table's avg buy price (running average, reset when the
 * position closes).
 */
export function positionHistory(assetTxns: Transaction[], assetClass: Transaction['assetClass']): PositionPoint[] {
  const points: PositionPoint[] = [];
  costBasisAcquisitions(assetTxns, assetClass, ({ t, quantity, avgCost }) => {
    const point = { date: t.date, quantity: Math.abs(quantity) < 1e-9 ? 0 : quantity, avgCost };
    if (points.at(-1)?.date === t.date) points[points.length - 1] = point;
    else points.push(point);
  });
  return points;
}

export interface TradeStats {
  firstDate: string | null;
  lastDate: string | null;
  buys: number;
  sells: number;
  boughtUSD: number;
  soldUSD: number;
  /** Sale proceeds minus the sold units at the running average cost when each was sold. */
  realizedPnL: number;
  /** Highest / lowest price actually paid on a Buy. */
  highBuy: number | null;
  lowBuy: number | null;
}

export function tradeStats(assetTxns: Transaction[], assetClass: Transaction['assetClass']): TradeStats {
  let firstDate: string | null = null;
  let lastDate: string | null = null;
  let buys = 0;
  let sells = 0;
  let boughtUSD = 0;
  let soldUSD = 0;
  let highBuy: number | null = null;
  let lowBuy: number | null = null;
  for (const t of assetTxns) {
    if (!firstDate || t.date < firstDate) firstDate = t.date;
    if (!lastDate || t.date > lastDate) lastDate = t.date;
    if (t.transactionType === 'Buy') {
      buys++;
      boughtUSD += t.amount * t.rate;
      if (t.rate > 0) {
        highBuy = highBuy === null ? t.rate : Math.max(highBuy, t.rate);
        lowBuy = lowBuy === null ? t.rate : Math.min(lowBuy, t.rate);
      }
    } else if (t.transactionType === 'Sell') {
      sells++;
      soldUSD += t.amount * t.rate;
    }
  }
  return {
    firstDate,
    lastDate,
    buys,
    sells,
    boughtUSD,
    soldUSD,
    realizedPnL: sells > 0 ? costBasisAcquisitions(assetTxns, assetClass).realizedPnL : 0,
    highBuy,
    lowBuy,
  };
}

/** "2y 3m", "5m", "12d" — how long since the first transaction. */
export function formatHoldingPeriod(fromISO: string, toISO: string): string {
  const [fy, fm, fd] = fromISO.split('-').map(Number);
  const [ty, tm, td] = toISO.split('-').map(Number);
  let months = (ty - fy) * 12 + (tm - fm) - (td < fd ? 1 : 0);
  if (months < 1) {
    const days = Math.max(0, Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / 86_400_000));
    return `${days}d`;
  }
  const years = Math.floor(months / 12);
  months -= years * 12;
  return years > 0 ? (months > 0 ? `${years}y ${months}m` : `${years}y`) : `${months}m`;
}
