import type { Transaction, AssetDef, AssetClass, Snapshot, Wallet } from '../types';
import { ASSET_CLASSES } from '../types';
import { classifyAsset, INSTRUMENT_ORDER, INSTRUMENT_LABELS, type InstrumentType } from '../utils/assetCategories';

// Direction each transaction type moves an asset's held quantity.
// Comission is a fee paid *in* the asset (reduces holdings), matching the
// source spreadsheet's own usage.
export const INCREASES: Transaction['transactionType'][] = ['Deposit', 'Buy', 'Interest', 'Staking Reward', 'Dividend', 'Rebalance-In']; // i18n-ignore (stored value)
export const DECREASES: Transaction['transactionType'][] = ['Withdraw', 'Sell', 'Comission', 'Rebalance-Out'];

export function signedQuantity(t: Transaction): number {
  if (INCREASES.includes(t.transactionType)) return t.amount;
  if (DECREASES.includes(t.transactionType)) return -t.amount;
  return 0;
}

export interface AssetHolding {
  assetId: string;
  symbol: string;
  assetClass: AssetClass;
  quantity: number;
  avgBuyPrice: number; // USD
  currentPrice: number;
  currentValue: number; // USD
  costBasis: number; // USD
  gainLoss: number; // USD
  gainLossPct: number;
  hasPriceData: boolean; // false when currentPrice is a fallback to avgBuyPrice, not an explicit price
}

// Currency-denominated "assets" (cash sweeps, dedicated cash wallets, debt
// denominated in a currency) don't have a meaningful "buy price" that
// appreciates/depreciates the way a stock or coin does — 1 BRL is always
// worth 1 BRL. Treating them like a normal holding (avg buy price vs.
// current price) produces spurious gain/loss driven purely by FX-rate drift
// between transactions, not real gains or losses. For these, skip cost-basis
// math and value using the most recent FX rate observed for that asset.
export const CURRENCY_SYMBOLS = new Set(['USD', 'BRL', 'EUR', 'CHF', 'UAH', 'USDT']);

// Income types: received for holding the asset, never paid for. Excluded
// from invested capital everywhere (see `costBasisAcquisitions` and
// `gainLossByClass`).
export const INCOME_TYPES: Transaction['transactionType'][] = ['Interest', 'Dividend', 'Staking Reward']; // i18n-ignore (stored value)

// Which rows bring units in at a price, at zero cost, or neither.
//
// Paid: Buy; Crypto/Land `Deposit` (a fiat→crypto purchase, or a Land
// instalment of `paymentBRL / LAND_TOTAL_BRL` units at the whole plot's USD
// value — see `src/utils/land.ts`; Deposits into other classes are cash
// landing in a broker, not units bought); and a Rebalance-In whose
// Rebalance-Out is NOT in scope (a single-wallet view, where the transfer is
// the only cost record that wallet has).
//
// Income (Interest / Dividend / Staking Reward on the asset itself) adds
// units at zero cost, so it lowers the average instead of being charged at it.
//
// A Rebalance pair with BOTH legs in scope (the "All wallets" view) is a move
// between the user's own wallets and is skipped entirely: it changes neither
// units nor cost. Processing the Out leg on its own would empty the position
// for a moment and reset the average.
//
// Running average cost — not a lifetime average. Rows are replayed in date
// order (ties keep their order in `assetTxns`, i.e. entry order):
//   - a paid acquisition adds its units and `amount * rate`;
//   - any decrease (Sell, Withdraw, Comission, unpaired Rebalance-Out) removes
//     the same FRACTION of units and of cost, so the average is unchanged;
//   - when the position reaches zero, units and cost reset.
// The old rule divided every purchase ever made by every unit ever acquired,
// and charged that to what is held today. ETH reported −$264 unrealized on
// 0.295 ETH bought in Dec 2026 at ~$1,371, because the average still carried a
// 2021 purchase at $3,965 from a position closed out in 2024.
//
// Units brought in at no known cost (a Stock-class Deposit, i.e. shares
// transferred in) count toward the held quantity, not toward the pool: they are
// valued at the pool's average, as before.
export interface CostBasisResult {
  /** Units acquired over the whole history (paid + income). */
  boughtQty: number;
  /** USD paid over the whole history — "invested in total". */
  costBasis: number;
  /** Running average cost of the units held now (or of the last open position, when closed). */
  avgCost: number;
  /** Sum over Sells of proceeds − units × the running average at that moment. */
  realizedPnL: number;
}

export interface CostBasisStep {
  t: Transaction;
  /** Held quantity after this row (paired transfers excluded). */
  quantity: number;
  /** Running average after this row; null while nothing has a known cost. */
  avgCost: number | null;
}

const QTY_EPSILON = 1e-6;

export function costBasisAcquisitions(
  assetTxns: Transaction[],
  assetClass: AssetClass,
  onStep?: (step: CostBasisStep) => void,
): CostBasisResult {
  const outGroups = new Set<string>();
  const inGroups = new Set<string>();
  for (const t of assetTxns) {
    if (!t.linkGroupId) continue;
    if (t.transactionType === 'Rebalance-Out') outGroups.add(t.linkGroupId);
    if (t.transactionType === 'Rebalance-In') inGroups.add(t.linkGroupId);
  }
  const isPairedTransfer = (t: Transaction) =>
    !!t.linkGroupId &&
    (t.transactionType === 'Rebalance-In' || t.transactionType === 'Rebalance-Out') &&
    outGroups.has(t.linkGroupId) &&
    inGroups.has(t.linkGroupId);

  const ordered = assetTxns.map((t, i) => ({ t, i })).sort((a, b) => a.t.date.localeCompare(b.t.date) || a.i - b.i);

  let boughtQty = 0;
  let costBasis = 0;
  let realizedPnL = 0;
  let held = 0; // units held, paired transfers excluded
  let poolQty = 0; // held units with a known cost (paid or income)
  let poolCost = 0;
  let lastAvg = 0;

  for (const { t } of ordered) {
    if (!isPairedTransfer(t)) {
      const paid =
        t.transactionType === 'Buy' ||
        (t.transactionType === 'Deposit' && (assetClass === 'Crypto' || assetClass === 'Land')) ||
        t.transactionType === 'Rebalance-In';
      if (paid) {
        boughtQty += t.amount;
        costBasis += t.amount * t.rate;
        poolQty += t.amount;
        poolCost += t.amount * t.rate;
        held += t.amount;
      } else if (INCOME_TYPES.includes(t.transactionType)) {
        boughtQty += t.amount;
        poolQty += t.amount;
        held += t.amount;
      } else if (INCREASES.includes(t.transactionType)) {
        held += t.amount;
      } else if (DECREASES.includes(t.transactionType)) {
        const avg = poolQty > 0 ? poolCost / poolQty : lastAvg;
        if (t.transactionType === 'Sell' && avg > 0) realizedPnL += t.amount * (t.rate - avg);
        const fraction = held > 0 ? Math.min(1, t.amount / held) : 1;
        poolQty -= poolQty * fraction;
        poolCost -= poolCost * fraction;
        held -= t.amount;
      }
      if (poolQty > 0 && poolCost > 0) lastAvg = poolCost / poolQty;
      if (held <= QTY_EPSILON) {
        held = 0;
        poolQty = 0;
        poolCost = 0;
      }
    }
    onStep?.({ t, quantity: held, avgCost: poolQty > 0 && poolCost > 0 ? poolCost / poolQty : null });
  }

  const avgCost = poolQty > 0 ? poolCost / poolQty : lastAvg;
  return { boughtQty, costBasis, avgCost, realizedPnL };
}

// Cost basis / avg buy price (see `costBasisAcquisitions`) uses each
// transaction's `rate` directly — rate is always USD regardless of the currency it was
// originally quoted in (see Transaction.currency), so no currency filtering
// is needed here.
export function assetHoldings(transactions: Transaction[], assets: AssetDef[]): AssetHolding[] {
  return assets
    .map((asset) => {
      const assetTxns = transactions.filter((t) => t.assetId === asset.id);
      const quantity = assetTxns.reduce((s, t) => s + signedQuantity(t), 0);

      // Debt is deliberately excluded here even when its "asset" happens to be
      // a plain currency (a debt is denominated in BRL/USD, but its identity
      // is the counterparty/wallet, not the currency) — see
      // `debtByCounterparty`, which nets per-wallet and is the actual source
      // of truth for outstanding debt. Valuing it here too would (a) net
      // together unrelated debts that happen to share the same currency
      // asset instead of keeping them per-counterparty, and (b) reprice the
      // net using today's live FX rate via `applyLiveFxRates` instead of each
      // debt's own historical rate, both of which can wildly inflate the
      // number that then leaks into the portfolio-wide allocation pie/total.
      if (CURRENCY_SYMBOLS.has(asset.symbol) && asset.assetClass !== 'Debt') {
        const latestTxn = [...assetTxns].sort((a, b) => a.date.localeCompare(b.date)).at(-1);
        // 1 USD is definitionally worth $1 USD — never trust a stored rate for
        // it (a same-currency USD deposit/withdrawal has no reason to ever
        // carry a non-1 rate). For other currencies, a rate of exactly 0
        // means "never recorded" (e.g. TransactionForm's Rate field left at
        // its default), not "worth nothing" — fall back to 1 rather than
        // zeroing out the whole holding on one bad transaction.
        const currentPrice =
          asset.symbol === 'USD'
            ? 1
            : asset.currentPrice ?? (latestTxn && latestTxn.rate > 0 ? latestTxn.rate : 1);
        const currentValue = quantity * currentPrice;
        return {
          assetId: asset.id,
          symbol: asset.symbol,
          assetClass: asset.assetClass,
          quantity,
          avgBuyPrice: 0,
          currentPrice,
          currentValue,
          costBasis: 0,
          gainLoss: 0,
          gainLossPct: 0,
          hasPriceData: false,
        };
      }

      const avgBuyPrice = costBasisAcquisitions(assetTxns, asset.assetClass).avgCost;

      const hasPriceData = asset.currentPrice !== undefined && asset.currentPrice !== null && asset.currentPrice > 0;
      const currentPrice = asset.currentPrice ?? avgBuyPrice;
      const currentValue = quantity * currentPrice;
      const heldCostBasis = quantity > 0 ? quantity * avgBuyPrice : 0;
      const gainLoss = currentValue - heldCostBasis;
      const gainLossPct = heldCostBasis > 0 ? gainLoss / heldCostBasis : 0;

      return {
        assetId: asset.id,
        symbol: asset.symbol,
        assetClass: asset.assetClass,
        quantity,
        avgBuyPrice,
        currentPrice,
        currentValue,
        costBasis: heldCostBasis,
        gainLoss,
        gainLossPct,
        hasPriceData,
      };
    })
    // Filtering on value (not raw quantity) drops fully-closed positions
    // cleanly — floating-point drift after dozens of buy/sell transactions
    // can leave a quantity like 1e-8 that isn't truly "still held."
    //
    // The second clause rescues a holding that is genuinely held but has no
    // price yet: an airdrop has a zero cost basis, so with no manually-set
    // currentPrice its avg-cost fallback is 0 too, and value-only filtering
    // deleted the position here — before `applyLivePrices` ever got the chance
    // to price it. Requiring `currentPrice === 0` keeps this narrow to the
    // unpriced case; a real position that has merely shrunk to dust has a
    // non-zero price and is still dropped by the value test above.
    .filter((h) => Math.abs(h.currentValue) > 0.01 || (Math.abs(h.quantity) > 1e-6 && h.currentPrice === 0));
}

export function holdingsForClass(holdings: AssetHolding[], assetClass: AssetClass): AssetHolding[] {
  return holdings.filter((h) => h.assetClass === assetClass);
}

/**
 * Overrides currency-like holdings (BRL, EUR, CHF, UAH, USD, USDT — see
 * `CURRENCY_SYMBOLS`) with a live FX rate so they show a real current price
 * instead of always falling back to the last transaction's rate. Cost basis
 * and gain/loss are deliberately left untouched (always 0 for currencies —
 * 1 BRL is always worth 1 BRL, there's no P&L to compute).
 */
export function applyLiveFxRates(holdings: AssetHolding[], fxRates: Record<string, number>): AssetHolding[] {
  return holdings.map((h) => {
    // Debt is excluded here too (see the matching guard in `assetHoldings`) —
    // otherwise a Debt "holding" that already fell through to $0 there would
    // get repriced right back up using today's live rate.
    if (!CURRENCY_SYMBOLS.has(h.symbol) || h.assetClass === 'Debt') return h;
    const rate = fxRates[h.symbol];
    if (rate === undefined) return h;
    return { ...h, currentPrice: rate, currentValue: h.quantity * rate, hasPriceData: true };
  });
}

/**
 * Prices the Land plot from a live BRL rate: a holding's quantity is the
 * fraction of the plot owned, so its value is that fraction of the whole
 * plot's USD price today (see `src/utils/land.ts` for why the contract price
 * is the only honest mark here).
 *
 * Without this, Land has no `currentPrice` at all — `assetHoldings` falls back
 * to avg cost, the row reads "$0.00", and every figure built on it (class P&L,
 * the portfolio total, allocation) silently treats a real asset as worthless.
 * Kept out of `applyLiveFxRates` because that one deliberately never touches
 * cost basis or P&L — Land, like a stock, genuinely has both.
 */
export function applyLandValuation(holdings: AssetHolding[], plotValueUSD: number | null): AssetHolding[] {
  if (plotValueUSD === null || plotValueUSD <= 0) return holdings;
  return holdings.map((h) => {
    if (h.assetClass !== 'Land') return h;
    const currentValue = h.quantity * plotValueUSD;
    const gainLoss = h.costBasis > 0 ? currentValue - h.costBasis : 0;
    return {
      ...h,
      currentPrice: plotValueUSD,
      currentValue,
      gainLoss,
      gainLossPct: h.costBasis > 0 ? gainLoss / h.costBasis : 0,
      hasPriceData: true,
    };
  });
}

/**
 * Overrides holdings with a live market price (Gold spot via a keyless
 * metals API, stock/FII quotes via Yahoo Finance) — unlike currencies, these DO have
 * a meaningful avg-cost/gain-loss, so (unlike `applyLiveFxRates`) this
 * recomputes P&L from the live price. Safe to chain multiple times with
 * different price maps (crypto/metals/stocks) since each pass only touches
 * symbols present in its own map.
 */
export function applyLiveMarketPrices(holdings: AssetHolding[], prices: Record<string, number | null>): AssetHolding[] {
  return holdings.map((h) => {
    // Currency holdings are priced exclusively by `applyLiveFxRates` — never
    // by a market quote, even when one exists for that ticker. Several
    // currency codes are also real, unrelated tickers (Yahoo's "USD" is the
    // ProShares Ultra Semiconductors ETF, ~$88/share), so a USD cash sweep
    // sitting inside the Stock class would otherwise get silently repriced
    // from $1/unit to the ETF's price once the quote resolved — inflating the
    // whole portfolio by orders of magnitude a few seconds after load.
    if (CURRENCY_SYMBOLS.has(h.symbol)) return h;
    const price = prices[h.symbol];
    if (price === null || price === undefined) return h;
    const currentValue = h.quantity * price;
    const gainLoss = h.costBasis > 0 ? currentValue - h.costBasis : 0;
    const gainLossPct = h.costBasis > 0 ? gainLoss / h.costBasis : 0;
    return { ...h, currentPrice: price, currentValue, gainLoss, gainLossPct, hasPriceData: true };
  });
}

export interface ClassAllocation {
  assetClass: AssetClass;
  value: number;
}

export function allocationByClass(holdings: AssetHolding[]): ClassAllocation[] {
  return ASSET_CLASSES.map((assetClass) => ({
    assetClass,
    value: holdings.filter((h) => h.assetClass === assetClass).reduce((s, h) => s + h.currentValue, 0),
  })).filter((a) => a.value > 0);
}

export function totalPortfolioValue(holdings: AssetHolding[]): number {
  return holdings.reduce((s, h) => s + h.currentValue, 0);
}

// "Stable" mirrors the source spreadsheet's own split: Cash + Metals are the
// defensive/stable side, everything else counts as growth investment.
const STABLE_CLASSES: AssetClass[] = ['Cash', 'Metals'];

export function stableVsInvestment(holdings: AssetHolding[]): { stable: number; investment: number } {
  const stable = holdings.filter((h) => STABLE_CLASSES.includes(h.assetClass)).reduce((s, h) => s + h.currentValue, 0);
  const investment = holdings.filter((h) => !STABLE_CLASSES.includes(h.assetClass)).reduce((s, h) => s + h.currentValue, 0);
  return { stable, investment };
}

export interface ValueOverTimePoint {
  date: string;
  total: number;
}

export function valueOverTime(snapshots: Snapshot[], assetClass?: AssetClass): ValueOverTimePoint[] {
  const filtered = assetClass ? snapshots.filter((s) => s.assetClass === assetClass) : snapshots;
  const byDate = new Map<string, number>();
  for (const s of filtered) {
    byDate.set(s.date, (byDate.get(s.date) ?? 0) + s.totalValueUSD);
  }
  return [...byDate.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, total]) => ({ date, total }));
}

/**
 * Snapshot data is import-only (see snapshotStore.ts) — nothing writes a new
 * Snapshot row day to day, so a recorded series stops wherever the last
 * export/migration left it, sometimes weeks or months before today. Rather
 * than let a value-over-time chart look stale, append one more point for
 * today from a live-reconstructed total — the same trick AssetClassPage's
 * own per-class Trend chart already does inline; this is the shared version.
 * A no-op once the recorded series already reaches today.
 */
export function withLiveToday(series: ValueOverTimePoint[], today: string, liveTotal: number): ValueOverTimePoint[] {
  const last = series[series.length - 1];
  if (last && last.date >= today) return series;
  return [...series, { date: today, total: liveTotal }];
}

/** Same idea as withLiveToday, for the per-class stacked timeline. */
export function withLiveTodayStacked(
  series: StackedTimelinePoint[],
  today: string,
  liveTotalsByClass: Partial<Record<AssetClass, number>>
): StackedTimelinePoint[] {
  const last = series[series.length - 1];
  if (last && last.date >= today) return series;
  return [...series, { date: today, ...liveTotalsByClass }];
}

export interface AssetDistributionPoint {
  symbol: string;
  value: number;
  /** Only on the "Other" slice: how many assets were folded into it. */
  members?: number;
}

/** The `limit` biggest holdings, then everything else as one "Other" slice. */
export function distributionWithinClass(holdings: AssetHolding[], limit = 10): AssetDistributionPoint[] {
  const sorted = holdings
    .filter((h) => h.currentValue > 0)
    .map((h) => ({ symbol: h.symbol, value: h.currentValue }))
    .sort((a, b) => b.value - a.value);

  if (sorted.length <= limit) return sorted;

  const top = sorted.slice(0, limit);
  const otherValue = sorted.slice(limit).reduce((s, h) => s + h.value, 0);
  return [...top, { symbol: 'Other', value: otherValue, members: sorted.length - limit }];
}

export interface CurrencyExposure {
  currency: string;
  /** Units held in that currency, summed over every wallet. */
  quantity: number;
  value: number; // USD
  share: number; // 0..1 of the positive total
}

/**
 * Cash grouped by the currency it is held in, across every wallet — the
 * "how diversified is my cash" view on /cash's All tab. Holdings are already
 * one per asset and a Cash asset is a currency, so this mostly relabels; it
 * still groups by symbol in case two asset definitions share one. Negative or
 * dust balances (an overdrawn sweep) are left out of the split.
 */
export function currencyExposure(holdings: AssetHolding[]): CurrencyExposure[] {
  const byCurrency = new Map<string, { quantity: number; value: number }>();
  for (const h of holdings) {
    const row = byCurrency.get(h.symbol) ?? { quantity: 0, value: 0 };
    row.quantity += h.quantity;
    row.value += h.currentValue;
    byCurrency.set(h.symbol, row);
  }
  const rows = [...byCurrency].filter(([, r]) => r.value > 0.01);
  const total = rows.reduce((s, [, r]) => s + r.value, 0);
  return rows
    .map(([currency, r]) => ({ currency, quantity: r.quantity, value: r.value, share: total > 0 ? r.value / total : 0 }))
    .sort((a, b) => b.value - a.value);
}

/**
 * Same shape as distributionWithinClass, grouped by sector/mandate instead of
 * by individual asset — for CATEGORISED_CLASSES (Stock/UA in AssetClassPage),
 * a Stock-class holding list mixes several sectors and FII mandates, and
 * "what am I actually exposed to" is a different question from "which ticker
 * is biggest". `sectorOf` is the caller's own classifyAsset-backed lookup
 * (see AssetClassPage.tsx / ComparisonView) so this stays free of any direct
 * dependency on the asset list itself.
 */
export function distributionBySector(
  holdings: AssetHolding[],
  sectorOf: (assetId: string) => string | undefined
): AssetDistributionPoint[] {
  const bySector = new Map<string, number>();
  for (const h of holdings) {
    if (h.currentValue <= 0) continue;
    const sector = sectorOf(h.assetId) ?? 'Unclassified';
    bySector.set(sector, (bySector.get(sector) ?? 0) + h.currentValue);
  }
  return [...bySector.entries()]
    .map(([symbol, value]) => ({ symbol, value }))
    .sort((a, b) => b.value - a.value);
}

export interface InstrumentSectorSlice {
  instrument: InstrumentType;
  /** Sector name; for an instrument with no sector (cash), the instrument's own label. */
  sector: string;
  value: number;
}

export interface InstrumentSectorBreakdown {
  /** Inner ring: one entry per instrument type, largest first. */
  instruments: { instrument: InstrumentType; value: number }[];
  /** Outer ring: sectors, grouped under their instrument in the same order as `instruments`. */
  sectors: InstrumentSectorSlice[];
}

/**
 * Two-level split for a sunburst: instrument type (Stocks / FIIs / Cash…) and,
 * within each, its sectors. The outer list is ordered instrument by instrument
 * so each sector slice sits directly beside the instrument slice it belongs to.
 */
export function distributionByInstrumentAndSector(
  holdings: AssetHolding[],
  instrumentOf: (assetId: string) => InstrumentType | null,
  sectorOf: (assetId: string) => string | undefined
): InstrumentSectorBreakdown {
  const byInstrument = new Map<InstrumentType, Map<string, number>>();
  for (const h of holdings) {
    if (h.currentValue <= 0) continue;
    const instrument = instrumentOf(h.assetId) ?? 'Other';
    const sector = sectorOf(h.assetId) ?? (instrument === 'Other' ? 'Unclassified' : INSTRUMENT_LABELS[instrument]);
    const sectors = byInstrument.get(instrument) ?? new Map<string, number>();
    sectors.set(sector, (sectors.get(sector) ?? 0) + h.currentValue);
    byInstrument.set(instrument, sectors);
  }
  const instruments = [...byInstrument.entries()]
    .map(([instrument, sectors]) => ({ instrument, value: [...sectors.values()].reduce((a, b) => a + b, 0) }))
    .sort((a, b) => b.value - a.value || INSTRUMENT_ORDER.indexOf(a.instrument) - INSTRUMENT_ORDER.indexOf(b.instrument));
  const sectors = instruments.flatMap(({ instrument }) =>
    [...byInstrument.get(instrument)!.entries()]
      .map(([sector, value]) => ({ instrument, sector, value }))
      .sort((a, b) => b.value - a.value)
  );
  return { instruments, sectors };
}

export interface CategoryAssetBreakdown {
  /** Inner ring: one entry per category, largest first. */
  categories: { category: string; value: number }[];
  /** Outer ring: the assets, grouped under their category in the same order. */
  assets: { category: string; symbol: string; value: number }[];
}

/**
 * Two-level split for the Crypto page: category (Layer 2, DeFi…) and, within it,
 * each coin. Same shape of idea as `distributionByInstrumentAndSector`, but the
 * outer ring is individual assets rather than sub-categories.
 */
export function distributionByCategoryAndAsset(
  holdings: AssetHolding[],
  categoryOf: (assetId: string) => string
): CategoryAssetBreakdown {
  const byCategory = new Map<string, Map<string, number>>();
  for (const h of holdings) {
    if (h.currentValue <= 0) continue;
    const category = categoryOf(h.assetId);
    const assets = byCategory.get(category) ?? new Map<string, number>();
    assets.set(h.symbol, (assets.get(h.symbol) ?? 0) + h.currentValue);
    byCategory.set(category, assets);
  }
  const categories = [...byCategory.entries()]
    .map(([category, assets]) => ({ category, value: [...assets.values()].reduce((a, b) => a + b, 0) }))
    .sort((a, b) => b.value - a.value);
  const assets = categories.flatMap(({ category }) =>
    [...byCategory.get(category)!.entries()].map(([symbol, value]) => ({ category, symbol, value })).sort((a, b) => b.value - a.value)
  );
  return { categories, assets };
}

export interface GainLossByClass {
  assetClass: AssetClass;
  currentValue: number;
  /** Net capital deployed (total inflows − total outflows) for non-currency assets */
  costBasis: number;
  /** Total P&L = open position value + realised exits − capital deployed */
  gainLoss: number;
}

/**
 * Gain/loss per asset class, including both unrealised (still held) and
 * realised (already sold/withdrawn) P&L for non-currency assets.
 *
 * Formula per asset: P&L = openValue + Σ(outflows) − Σ(inflows)
 * This captures:
 *   • Closed positions (qty=0): sell revenue − buy cost
 *   • Partial sells: live open value + prior sell revenue − total buy cost
 *
 * Currency-denominated assets (USD, BRL, EUR…) are excluded from P&L because
 * 1 unit of a currency is always worth 1 unit — no economic gain/loss accrues.
 * Land and similar buy-only open positions with no current price are skipped
 * (no sells → no realised P&L; no price → no unrealised P&L).
 */
export function gainLossByClass(
  holdings: AssetHolding[],
  transactions: Transaction[],
  assets: AssetDef[],
): GainLossByClass[] {
  return ASSET_CLASSES.map((assetClass) => {
    const classHoldings = holdings.filter((h) => h.assetClass === assetClass);
    const currentValue = classHoldings.reduce((s, h) => s + h.currentValue, 0);

    // All non-currency assets in this class
    const nonCurrencyAssets = assets.filter(
      (a) => a.assetClass === assetClass && !CURRENCY_SYMBOLS.has(a.symbol),
    );
    if (nonCurrencyAssets.length === 0) {
      // Pure-currency class (Cash, Debt) — no P&L
      return { assetClass, currentValue, costBasis: 0, gainLoss: 0 };
    }

    const holdingById = new Map(classHoldings.map((h) => [h.assetId, h]));

    let totalInflows = 0;
    let totalOutflows = 0;
    // Only assets whose P&L is actually knowable (see below) contribute, and
    // `openValue` has to be summed over exactly the same set — counting a
    // skipped asset's current value while dropping what was paid for it would
    // swap one wrong number for another.
    const measurable = new Set<string>();

    for (const asset of nonCurrencyAssets) {
      const assetTxns = transactions.filter((t) => t.assetId === asset.id);
      const holding = holdingById.get(asset.id);
      const hasSales = assetTxns.some((t) => DECREASES.includes(t.transactionType));

      // P&L needs either a price for what is still held, or a sale that has
      // already realised it. An asset with neither — a buy-and-hold position
      // nobody has priced — has no knowable P&L, and the money paid into it is
      // NOT a loss.
      //
      // This used to test `isOpen || hasSales`, which reads like the same idea
      // but is the opposite of it: being *in* holdings was what let an asset
      // through, so an unpriced buy-and-hold was skipped only while it was
      // closed. Land is the case that exposed it — 14 instalments, nothing ever
      // sold, no current price — and every dollar paid in was counted as an
      // inflow against a $0 open value, reporting the entire purchase as
      // "Realized P&L -$4,454.30 · sold / withdrawn". The per-row table already
      // showed "—" for exactly these positions; the class total now agrees.
      if (!hasSales && !holding?.hasPriceData) continue;
      measurable.add(asset.id);

      for (const txn of assetTxns) {
        // txn.rate is always USD regardless of txn.currency (currency is
        // provenance metadata only) — no currency filter here.
        // Income (Interest / Dividend / Staking Reward) on a non-currency
        // asset raises its quantity (and so openValue) but was never paid
        // for — counting it as an inflow cancelled it out and it never
        // showed up as profit.
        if (INCOME_TYPES.includes(txn.transactionType)) continue;
        const usdValue = txn.amount * txn.rate;
        if (INCREASES.includes(txn.transactionType)) totalInflows += usdValue;
        else if (DECREASES.includes(txn.transactionType)) totalOutflows += usdValue;
      }
    }

    // Open position value already reflected in currentValue (live prices for Crypto)
    const openValue = classHoldings
      .filter((h) => !CURRENCY_SYMBOLS.has(h.symbol) && measurable.has(h.assetId))
      .reduce((s, h) => s + h.currentValue, 0);

    const gainLoss = openValue + totalOutflows - totalInflows;
    const costBasis = totalInflows - totalOutflows;

    return { assetClass, currentValue, costBasis, gainLoss };
  }).filter((g) => g.currentValue > 0.01 || Math.abs(g.gainLoss) > 10);
}

export interface ClassPnL {
  unrealizedGainLoss: number; // still-held positions: current value − avg-cost basis
  realizedGainLoss: number; // already sold/withdrawn: total P&L − unrealized
  totalGainLoss: number; // same figure as gainLossByClass's `gainLoss` for this class
}

/**
 * Splits a single asset class's total P&L (see `gainLossByClass`) into its
 * unrealized and realized halves — for the "how much have I actually locked
 * in vs. still floating" view on each asset-class page.
 *
 * `unrealizedGainLoss` reuses the same avg-cost gain/loss already computed
 * per holding in `assetHoldings` (open positions only); `realizedGainLoss` is
 * derived as the remainder of the class's total P&L, so the three numbers
 * always add up exactly rather than risking a second, slightly different
 * cost-basis method producing a mismatched total.
 */
export function classPnL(
  assetClass: AssetClass,
  holdings: AssetHolding[],
  transactions: Transaction[],
  assets: AssetDef[],
): ClassPnL {
  const totalGainLoss = gainLossByClass(holdings, transactions, assets)
    .find((g) => g.assetClass === assetClass)?.gainLoss ?? 0;
  const unrealizedGainLoss = holdings
    .filter((h) => h.assetClass === assetClass && !CURRENCY_SYMBOLS.has(h.symbol))
    .reduce((s, h) => s + h.gainLoss, 0);
  return {
    unrealizedGainLoss,
    realizedGainLoss: totalGainLoss - unrealizedGainLoss,
    totalGainLoss,
  };
}

export interface TopHolding {
  symbol: string;
  assetClass: AssetClass;
  value: number;
}

export function topHoldings(holdings: AssetHolding[], limit = 8): TopHolding[] {
  return [...holdings]
    .filter((h) => h.currentValue > 0)
    .sort((a, b) => b.currentValue - a.currentValue)
    .slice(0, limit)
    .map((h) => ({ symbol: h.symbol, assetClass: h.assetClass, value: h.currentValue }));
}

export interface ClosedPosition {
  assetId: string;
  symbol: string;
  assetClass: AssetClass;
  totalBought: number;
  totalSold: number;
  costBasis: number; // USD
  proceeds: number; // USD
  realizedGainLoss: number; // USD
  lastActivityDate: string;
}

// A position that was fully bought AND fully sold (net quantity ~0) doesn't
// show up in assetHoldings at all — correct for "what do I currently hold,"
// but it also makes the round-trip invisible, including its realized P&L.
// This surfaces those separately so "I bought and sold this" isn't silently
// dropped just because nothing remains open.
export function closedPositions(transactions: Transaction[], assets: AssetDef[]): ClosedPosition[] {
  return assets
    .map((asset): ClosedPosition | null => {
      if (CURRENCY_SYMBOLS.has(asset.symbol)) return null; // no meaningful "closed position" for a currency
      const assetTxns = transactions.filter((t) => t.assetId === asset.id);
      const buys = assetTxns.filter((t) => t.transactionType === 'Buy');
      const sells = assetTxns.filter((t) => t.transactionType === 'Sell');
      if (buys.length === 0 || sells.length === 0) return null; // not a round-trip

      const quantity = assetTxns.reduce((s, t) => s + signedQuantity(t), 0);
      if (Math.abs(quantity) > 0.01) return null; // still has an open position

      const totalBought = buys.reduce((s, t) => s + t.amount, 0);
      const totalSold = sells.reduce((s, t) => s + t.amount, 0);
      // t.rate is always USD regardless of t.currency — no currency filter here.
      const costBasis = buys.reduce((s, t) => s + t.amount * t.rate, 0);
      const proceeds = sells.reduce((s, t) => s + t.amount * t.rate, 0);
      const lastActivityDate = assetTxns.reduce((max, t) => (t.date > max ? t.date : max), assetTxns[0].date);

      return {
        assetId: asset.id,
        symbol: asset.symbol,
        assetClass: asset.assetClass,
        totalBought,
        totalSold,
        costBasis,
        proceeds,
        realizedGainLoss: proceeds - costBasis,
        lastActivityDate,
      };
    })
    .filter((p): p is ClosedPosition => p !== null)
    .sort((a, b) => b.lastActivityDate.localeCompare(a.lastActivityDate));
}

export interface CryptoCapitalFlow {
  deposited: number;
  withdrawn: number;
  netCapital: number;
}

// "My real money" tracking for Crypto: Deposit = new money in, Withdraw = money out.
// Buy/Sell are internal transfers between assets (no new capital enters/leaves).
export function cryptoCapitalFlow(transactions: Transaction[]): CryptoCapitalFlow {
  const txns = transactions.filter((t) => t.assetClass === 'Crypto');
  const deposited = txns.filter((t) => t.transactionType === 'Deposit').reduce((s, t) => s + t.amount * t.rate, 0);
  const withdrawn = txns.filter((t) => t.transactionType === 'Withdraw').reduce((s, t) => s + t.amount * t.rate, 0);
  return { deposited, withdrawn, netCapital: deposited - withdrawn };
}

// Avg cost for a crypto asset — Buy AND Deposit (fiat→crypto purchases),
// unpaired Rebalance-In, and zero-cost income. Delegates to the same
// `costBasisAcquisitions` rule `assetHoldings` uses, so the two can never
// disagree.
export function cryptoAvgCost(transactions: Transaction[], assetId: string): number {
  return costBasisAcquisitions(transactions.filter((t) => t.assetId === assetId), 'Crypto').avgCost;
}

export interface DebtByCounterparty {
  walletId: string;
  walletName: string;
  outstandingUSD: number;
}

// "Who owes what" — grouped by wallet (the counterparty in the Debt class,
// e.g. a person's name or "Home (ins)"), not by asset symbol, since a debt's
// identity is who it's with, not the currency it's denominated in.
//
// Tracks NATIVE currency quantity net per wallet+currency (not a running sum
// of historical USD-converted amounts) and converts each group to USD using
// its own most recent non-zero rate — otherwise a debt fully repaid in its
// own currency (net quantity 0) would still show a spurious USD "balance"
// purely from FX-rate drift between when it was lent and when it was repaid.
// Groups are per currency so a wallet holding e.g. a BRL loan AND a USD loan
// never reprices the BRL quantity with the USD row's rate of 1 (or vice
// versa); a rate of 0 means "never recorded" and is skipped. Groups that net
// to zero are dropped before conversion, then groups are summed per wallet.
export function debtByCounterparty(transactions: Transaction[], wallets: Wallet[]): DebtByCounterparty[] {
  const walletNames = new Map(wallets.map((w) => [w.id, w.name]));
  const debtTxns = transactions.filter((t) => t.assetClass === 'Debt').sort((a, b) => a.date.localeCompare(b.date));

  const groups = new Map<string, { walletId: string; quantity: number; rate: number | null }>(); // `${walletId}|${currency}`
  for (const t of debtTxns) {
    const key = `${t.walletId}|${t.currency}`;
    const g = groups.get(key) ?? { walletId: t.walletId, quantity: 0, rate: null };
    g.quantity += signedQuantity(t);
    if (t.rate > 0) g.rate = t.rate;
    groups.set(key, g);
  }

  const outstandingByWallet = new Map<string, number>();
  for (const g of groups.values()) {
    if (Math.abs(g.quantity) < 1e-9) continue;
    const usd = g.quantity * (g.rate ?? 1);
    outstandingByWallet.set(g.walletId, (outstandingByWallet.get(g.walletId) ?? 0) + usd);
  }

  return [...outstandingByWallet.entries()]
    .map(([walletId, outstandingUSD]) => ({
      walletId,
      walletName: walletNames.get(walletId) ?? '—',
      outstandingUSD,
    }))
    .filter((d) => Math.abs(d.outstandingUSD) > 0.01)
    .sort((a, b) => b.outstandingUSD - a.outstandingUSD);
}

// ── Timeline / composition selectors ─────────────────────────────────────────

export type StackedTimelinePoint = { date: string } & Partial<Record<AssetClass, number>>;

/** Group snapshots by date and pivot by asset class — one point per day. */
export function stackedValueOverTime(snapshots: Snapshot[]): StackedTimelinePoint[] {
  const byDate = new Map<string, Record<string, number>>();
  for (const s of snapshots) {
    if (!byDate.has(s.date)) byDate.set(s.date, {});
    const entry = byDate.get(s.date)!;
    entry[s.assetClass] = (entry[s.assetClass] ?? 0) + s.totalValueUSD;
  }
  return [...byDate.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, classes]) => ({ date, ...classes } as StackedTimelinePoint));
}

// ── Monthly investment selectors ──────────────────────────────────────────────

export type MonthlyByClassPoint = { month: string } & Partial<Record<AssetClass, number>>;

/** Monthly net invested capital (Deposits minus Withdrawals) per asset class. */
export function monthlyInvestedByClass(transactions: Transaction[]): MonthlyByClassPoint[] {
  const byMonth = new Map<string, Record<string, number>>();
  for (const t of transactions) {
    const sign = t.transactionType === 'Deposit' ? 1 : t.transactionType === 'Withdraw' ? -1 : 0;
    if (sign === 0) continue;
    const month = t.date.substring(0, 7);
    if (!byMonth.has(month)) byMonth.set(month, {});
    const entry = byMonth.get(month)!;
    entry[t.assetClass] = (entry[t.assetClass] ?? 0) + sign * t.amount * t.rate;
  }
  return [...byMonth.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, classes]) => ({ month, ...classes } as MonthlyByClassPoint));
}

/** Monthly Interest + Staking Reward + Dividend income per asset class. */
export function monthlyDividends(transactions: Transaction[]): MonthlyByClassPoint[] {
  const byMonth = new Map<string, Record<string, number>>();
  for (const t of transactions) {
    // Staking rewards are income in the same sense as interest: quantity arrives
    // with no cost outlay, valued at the market rate on the day received.
    if (t.transactionType !== 'Interest' && t.transactionType !== 'Staking Reward' && t.transactionType !== 'Dividend') continue;
    const month = t.date.substring(0, 7);
    if (!byMonth.has(month)) byMonth.set(month, {});
    const entry = byMonth.get(month)!;
    entry[t.assetClass] = (entry[t.assetClass] ?? 0) + t.amount * t.rate;
  }
  return [...byMonth.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, classes]) => ({ month, ...classes } as MonthlyByClassPoint));
}

export interface MonthlyDividendsByInstrumentPoint {
  month: string;
  [instrument: string]: number | string; // InstrumentType keys, e.g. Stock/FII/ETF
}

/**
 * Real "Dividend" payouts only (not Interest/Staking Reward, which aren't
 * tied to a specific paying security), grouped by month and by the paying
 * asset's INSTRUMENT type rather than its asset class. A Stock-class holding
 * list is a mix of plain shares and FIIs (Brazilian real estate funds), and
 * `monthlyDividends` above lumps both into one "Stock" bucket — this exists
 * specifically to tell them apart, since the split (not the class) is the
 * interesting question for income composition.
 */
export function monthlyDividendsByInstrument(
  transactions: Transaction[],
  assets: AssetDef[]
): MonthlyDividendsByInstrumentPoint[] {
  const byMonth = new Map<string, Record<string, number>>();
  for (const t of transactions) {
    if (t.transactionType !== 'Dividend' || !t.sourceAssetId) continue;
    const asset = assets.find((a) => a.id === t.sourceAssetId);
    const instrument = asset ? classifyAsset(asset).instrument : 'Other';
    const month = t.date.slice(0, 7);
    if (!byMonth.has(month)) byMonth.set(month, {});
    const entry = byMonth.get(month)!;
    entry[instrument] = (entry[instrument] ?? 0) + t.amount * t.rate;
  }
  return [...byMonth.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, byInstrument]) => ({ month, ...byInstrument }));
}

/**
 * Total dividends received per paying asset, in USD, keyed by
 * `Transaction.sourceAssetId`. The lookup the holdings tables use for their
 * Dividends column — same data as `dividendsByAsset`, without needing the
 * asset list, so it can be scoped to whatever transactions the page is
 * already showing (one wallet, or the whole class).
 *
 * Only structured `Dividend` rows count. Older payouts logged as plain
 * `Interest` with a free-text note name no paying asset, so there is nothing
 * to attribute them to — see `dividendsByAsset`'s note.
 */
export function dividendTotalsByAsset(transactions: Transaction[]): Map<string, number> {
  const totals = new Map<string, number>();
  for (const t of transactions) {
    if (t.transactionType !== 'Dividend' || !t.sourceAssetId) continue;
    totals.set(t.sourceAssetId, (totals.get(t.sourceAssetId) ?? 0) + t.amount * t.rate);
  }
  return totals;
}

/**
 * Average dividend income per month, per paying asset (USD).
 *
 * Total received ÷ calendar months from the first payment through the latest
 * month that is *due*. The current month counts only once it has paid: a
 * monthly FII that hasn't credited yet on the 5th hasn't missed anything, so
 * dividing by it would understate the average for the first half of every
 * month. Months in between that paid nothing do count — a quarterly payer
 * averages a third of each cheque, which is the figure that matters when
 * judging it as income. Same attribution limits as `dividendTotalsByAsset`.
 *
 * `today` is an ISO `YYYY-MM-DD`; passed in so the result is testable.
 */
export function avgMonthlyDividendsByAsset(transactions: Transaction[], today: string): Map<string, number> {
  const monthIndex = (iso: string) => Number(iso.slice(0, 4)) * 12 + Number(iso.slice(5, 7)) - 1;
  const perAsset = new Map<string, { total: number; first: number; last: number }>();
  for (const t of transactions) {
    if (t.transactionType !== 'Dividend' || !t.sourceAssetId) continue;
    const m = monthIndex(t.date);
    const cur = perAsset.get(t.sourceAssetId);
    const value = t.amount * t.rate;
    if (!cur) perAsset.set(t.sourceAssetId, { total: value, first: m, last: m });
    else {
      cur.total += value;
      cur.first = Math.min(cur.first, m);
      cur.last = Math.max(cur.last, m);
    }
  }
  const thisMonth = monthIndex(today);
  const result = new Map<string, number>();
  for (const [assetId, { total, first, last }] of perAsset) {
    const end = Math.max(last, thisMonth - 1);
    result.set(assetId, total / Math.max(1, end - first + 1));
  }
  return result;
}

export interface RecordingGap {
  /** Last date that has a snapshot before the gap. */
  from: string;
  /** First date that has one after it. */
  to: string;
  /** Whole days between the two. */
  days: number;
}

// A day or two missing is just a laptop that stayed shut; a week-plus is a
// stretch of history nobody recorded, and it is drawn as one straight segment
// that looks exactly like "nothing happened".
const GAP_THRESHOLD_DAYS = 7;

/**
 * The longest stretch of missing days in a recorded series, or null when it
 * has no real gaps.
 *
 * Snapshots were import-only for most of this app's life, so the series simply
 * stopped wherever the last spreadsheet import ended — and a line chart joins
 * the two ends with a straight segment, which reads as a flat portfolio rather
 * than as absent data. Surfacing the gap is the honest alternative to
 * inventing points to fill it: daily market values for months nobody recorded
 * cannot be reconstructed from the transaction log, which knows what was
 * bought but not what anything was worth on any given day.
 */
export function longestRecordingGap(series: { date: string }[]): RecordingGap | null {
  let worst: RecordingGap | null = null;
  for (let i = 1; i < series.length; i++) {
    const from = series[i - 1].date;
    const to = series[i].date;
    const days = Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
    if (days > GAP_THRESHOLD_DAYS && (!worst || days > worst.days)) worst = { from, to, days };
  }
  return worst;
}

/**
 * Inserts a single blank point inside every gap longer than
 * `GAP_THRESHOLD_DAYS`, so a line chart **breaks** there instead of drawing a
 * straight segment across it.
 *
 * That straight segment is the whole problem: it looks exactly like a
 * portfolio that sat still, when in fact nothing was measured. A break says
 * "no data here" in the one language a chart actually speaks. Recharts skips
 * null values as long as `connectNulls` is off, which is its default.
 *
 * Returns the series unchanged when it has no real gaps, so this is free to
 * apply unconditionally.
 */
export function breakSeriesAtGaps<T extends { date: string }>(series: T[]): (T | { date: string })[] {
  const out: (T | { date: string })[] = [];
  for (let i = 0; i < series.length; i++) {
    if (i > 0) {
      const from = series[i - 1].date;
      const to = series[i].date;
      const days = Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
      // Dated midway through the gap so the break sits where the missing
      // stretch actually is, rather than hugging either end of it.
      if (days > GAP_THRESHOLD_DAYS) {
        const midpoint = new Date(Date.parse(from) + ((Date.parse(to) - Date.parse(from)) / 2));
        out.push({ date: midpoint.toISOString().slice(0, 10) });
      }
    }
    out.push(series[i]);
  }
  return out;
}

export interface AssetDividendSummary {
  assetId: string; // the stock/asset that PAID the dividend (Transaction.sourceAssetId)
  symbol: string;
  assetClass: AssetClass;
  totalUSD: number;
  count: number;
  lastDate: string;
}

/**
 * Dividends grouped by the asset that paid them — only covers transactions
 * logged with the structured 'Dividend' type + `sourceAssetId` (older
 * dividends logged as plain 'Interest' with a free-text note aren't
 * attributable to a specific asset, so they're not included here).
 */
export function dividendsByAsset(transactions: Transaction[], assets: AssetDef[]): AssetDividendSummary[] {
  const totals = new Map<string, { total: number; count: number; lastDate: string }>();
  for (const t of transactions) {
    if (t.transactionType !== 'Dividend' || !t.sourceAssetId) continue;
    const cur = totals.get(t.sourceAssetId) ?? { total: 0, count: 0, lastDate: '' };
    cur.total += t.amount * t.rate;
    cur.count += 1;
    if (t.date > cur.lastDate) cur.lastDate = t.date;
    totals.set(t.sourceAssetId, cur);
  }
  return [...totals.entries()]
    .map(([assetId, v]) => {
      const asset = assets.find((a) => a.id === assetId);
      return {
        assetId,
        symbol: asset?.symbol ?? '—',
        assetClass: asset?.assetClass ?? 'Stock',
        totalUSD: v.total,
        count: v.count,
        lastDate: v.lastDate,
      };
    })
    .sort((a, b) => b.totalUSD - a.totalUSD);
}
