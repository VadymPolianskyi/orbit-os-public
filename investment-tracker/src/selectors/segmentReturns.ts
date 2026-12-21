import type { AssetDef, Transaction } from '../types';
import { signedQuantity } from './portfolioSelectors';
import { closeOnOrBefore, type DailyCloses } from '../utils/priceHistoryFeeds';

export interface IndexPoint {
  date: string;
  /** Chain-linked index, 100 at the first day the segment could be priced. */
  value: number;
}

const DAY = 86_400_000;
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/**
 * Price-return index of a group of holdings, so "my crypto" can be compared to
 * Bitcoin on equal terms.
 *
 * It is chain-linked day by day over what was held at the START of each day:
 *   factor(d) = Σ qty(d-1)·price(d) / Σ qty(d-1)·price(d-1)
 * Quantities come from replaying the transaction log, so a deposit or a buy
 * changes what is held from the next day on but never shows up as a gain, and a
 * sale never shows up as a loss. Comparing portfolio *value* to an index (what
 * this chart used to do) mixes the two: a month of contributions read as growth.
 *
 * Income is included (total return), because the indices it is compared with
 * are: the Ibovespa reinvests dividends, and FIIs pay out most of their return
 * as monthly distributions that a price-only line would simply drop.
 *   - `Dividend` rows paying out a segment member count as cash, when that cash
 *     is in the segment's own currency (`currency`); it is treated as reinvested.
 *   - `Interest` / `Staking Reward` units on a member count at that day's price.
 * Both enter the numerator on the day received: factor(d) = (Σ qty(d-1)·p(d) + income(d)) / Σ qty(d-1)·p(d-1).
 *
 * A holding with no price on either side of a day is left out of that day's
 * factor rather than guessed at (dead coins, unlisted funds) — see `unpriced`.
 *
 * `prices` is keyed by asset symbol; `segmentSymbols` picks the members.
 */
export function segmentIndex(
  transactions: Transaction[],
  assets: AssetDef[],
  segmentSymbols: Set<string>,
  prices: Record<string, DailyCloses>,
  from: string,
  to: string,
  /** Currency the segment's prices are in; only dividends paid in it are counted. */
  currency: 'USD' | 'BRL' = 'USD'
): IndexPoint[] {
  const symbolOf = new Map(assets.map((a) => [a.id, a.symbol]));
  // Income by day: cash (dividends) and units (staking / interest), per member symbol.
  const cashIncome = new Map<string, number>();
  const unitIncome = new Map<string, { symbol: string; units: number }[]>();
  for (const t of transactions) {
    if (t.date < from) continue;
    if (t.transactionType === 'Dividend' && t.sourceAssetId) {
      const payer = symbolOf.get(t.sourceAssetId);
      if (payer && segmentSymbols.has(payer) && symbolOf.get(t.assetId) === currency) {
        cashIncome.set(t.date, (cashIncome.get(t.date) ?? 0) + t.amount);
      }
    } else if (t.transactionType === 'Interest' || t.transactionType === 'Staking Reward') {
      const sym = symbolOf.get(t.assetId);
      if (sym && segmentSymbols.has(sym)) unitIncome.set(t.date, [...(unitIncome.get(t.date) ?? []), { symbol: sym, units: t.amount }]);
    }
  }
  const txs = transactions
    .filter((t) => segmentSymbols.has(symbolOf.get(t.assetId) ?? ''))
    .sort((a, b) => a.date.localeCompare(b.date));

  const qty = new Map<string, number>();
  let next = 0;
  const apply = (upToInclusive: string) => {
    while (next < txs.length && txs[next].date <= upToInclusive) {
      const t = txs[next++];
      const s = symbolOf.get(t.assetId)!;
      qty.set(s, (qty.get(s) ?? 0) + signedQuantity(t));
    }
  };
  apply(iso(Date.parse(from) - DAY)); // everything before the window opens

  const out: IndexPoint[] = [];
  let index = 100;
  for (let t = Date.parse(from); t <= Date.parse(to); t += DAY) {
    const day = iso(t);
    const prev = iso(t - DAY);
    let before = 0;
    let after = 0;
    for (const [symbol, q] of qty) {
      if (q <= 1e-9) continue;
      const closes = prices[symbol];
      if (!closes) continue;
      const p0 = closeOnOrBefore(closes, prev);
      const p1 = closeOnOrBefore(closes, day);
      if (p0 === null || p1 === null) continue;
      before += q * p0;
      after += q * p1;
    }
    if (before > 0) {
      after += cashIncome.get(day) ?? 0;
      for (const u of unitIncome.get(day) ?? []) {
        const closes = prices[u.symbol];
        const px = closes ? closeOnOrBefore(closes, day) : null;
        if (px !== null) after += u.units * px;
      }
    }
    if (before > 0 && after > 0) {
      index *= after / before;
      out.push({ date: day, value: index });
    }
    apply(day);
  }
  return out;
}

/** Members still held, or traded since `from`, that no price series covers — they are missing from the index. */
export function unpricedSymbols(
  transactions: Transaction[],
  assets: AssetDef[],
  segmentSymbols: Set<string>,
  prices: Record<string, DailyCloses>,
  from: string
): string[] {
  const symbolOf = new Map(assets.map((a) => [a.id, a.symbol]));
  const qty = new Map<string, number>();
  const touched = new Set<string>();
  for (const t of transactions) {
    const sym = symbolOf.get(t.assetId);
    if (!sym || !segmentSymbols.has(sym)) continue;
    qty.set(sym, (qty.get(sym) ?? 0) + signedQuantity(t));
    if (t.date >= from) touched.add(sym);
  }
  for (const [sym, q] of qty) if (q > 1e-9) touched.add(sym);
  return [...touched].filter((s) => !prices[s]).sort();
}
