import type { AssetDef, Snapshot, Transaction } from '../types';
import { assetHoldings, CURRENCY_SYMBOLS } from '../selectors/portfolioSelectors';
import {
  valuePortfolioOn, classFlows, calibrate, applyCalibration, toSnapshots, daysNeedingRebuild,
  type ClassTotals, type DayPricing, type Calibration,
} from '../selectors/rebuildSnapshots';
import {
  coingeckoDailyHistory, nasdaqDailyHistory, closeOnOrBefore, hasCachedCoinHistory,
  COINGECKO_SPACING_MS, type DailyCloses,
} from './priceHistoryFeeds';
import { fetchFxRateToUSD, isFxLookupCurrency } from './fxRates';
import { STABLECOINS } from '../hooks/useCryptoPrices';

export interface RebuildProgress {
  phase: 'prices' | 'fx' | 'building';
  done: number;
  total: number;
  label: string;
}

export interface RebuildReport {
  rows: Snapshot[];
  days: number;
  from: string;
  to: string;
  /** Symbols with real daily price history behind them. */
  priced: string[];
  calibration: Calibration;
  /** Full rebuild only: symbols no source could price, valued at cost. */
  atCost?: string[];
  /** Full rebuild only: rebuilt vs. recorded value per class on the newest day, for sanity-checking. */
  reconcile?: Record<string, { rebuilt: number; recorded: number }>;
}

// B3 tickers end in a digit — the same rule the quote feeds use. No free venue
// serves their daily history and Yahoo is IP-blocked, so they're valued at cost.
const isB3 = (symbol: string) => /\d$/.test(symbol);

/**
 * Reconstructs the longest stretch with no measured snapshot (see
 * `src/selectors/rebuildSnapshots.ts` for the method). Returns an empty report
 * when there's nothing to fill.
 */
export async function rebuildHistory(
  transactions: Transaction[],
  assets: AssetDef[],
  wallets: { id: string; name: string }[],
  snapshots: Snapshot[],
  onProgress?: (p: RebuildProgress) => void,
  force = false
): Promise<RebuildReport> {
  const empty: RebuildReport = { rows: [], days: 0, from: '', to: '', priced: [], calibration: { offset: {}, carried: {} } };

  // `force` (the Settings button) rebuilds the gap even if current rows exist.
  const target = daysNeedingRebuild(force ? snapshots.filter((s) => !s.estimated) : snapshots);
  if (!target) return empty;
  const { from: boundary, days: dates } = target;
  const last = dates[dates.length - 1];

  const held = assetHoldings(transactions.filter((t) => t.date <= last), assets).filter((h) => Math.abs(h.quantity) > 1e-9);
  const cryptoSymbols = held.filter((h) => h.assetClass === 'Crypto' && !STABLECOINS.has(h.symbol)).map((h) => h.symbol);
  const usSymbols = held
    .filter((h) => h.assetClass === 'Stock' && !CURRENCY_SYMBOLS.has(h.symbol) && !isB3(h.symbol))
    .map((h) => h.symbol);

  const history: Record<string, DailyCloses> = {};
  const targets = [...cryptoSymbols, ...usSymbols];
  for (let i = 0; i < targets.length; i++) {
    const symbol = targets[i];
    onProgress?.({ phase: 'prices', done: i, total: targets.length, label: symbol });
    const isCrypto = cryptoSymbols.includes(symbol);
    const needsRequest = isCrypto && !hasCachedCoinHistory(symbol);
    const closes = isCrypto ? await coingeckoDailyHistory(symbol, 90) : await nasdaqDailyHistory(symbol, boundary, last);
    if (closes) history[symbol] = closes;
    if (needsRequest && i < targets.length - 1) await new Promise((r) => setTimeout(r, COINGECKO_SPACING_MS));
  }

  // FX for the boundary too — calibration is computed there. A day the API
  // can't answer inherits the previous day's rate rather than dropping a
  // currency to zero and inventing a crash.
  const currencies = [...new Set(held.map((h) => h.symbol).filter((s) => isFxLookupCurrency(s)))];
  if (held.some((h) => h.assetClass === 'Land') && !currencies.includes('BRL')) currencies.push('BRL');
  const fxDays = [boundary, ...dates];
  const fxByDate: Record<string, Record<string, number>> = {};
  let previous: Record<string, number> = {};
  for (let i = 0; i < fxDays.length; i++) {
    onProgress?.({ phase: 'fx', done: i, total: fxDays.length, label: fxDays[i] });
    const day: Record<string, number> = { ...previous };
    for (const currency of currencies) {
      try {
        day[currency] = await fetchFxRateToUSD(currency, fxDays[i]);
      } catch {
        // keep yesterday's
      }
    }
    fxByDate[fxDays[i]] = day;
    previous = day;
  }

  const pricingFor = (date: string): DayPricing => {
    const market: Record<string, number> = {};
    for (const h of held) if (h.assetClass === 'Crypto' && STABLECOINS.has(h.symbol)) market[h.symbol] = 1;
    for (const [symbol, closes] of Object.entries(history)) {
      const close = closeOnOrBefore(closes, date);
      if (close !== null) market[symbol] = close;
    }
    return { fx: fxByDate[date] ?? {}, market };
  };

  const measuredAtBoundary: ClassTotals = {};
  for (const s of snapshots) {
    if (s.estimated || s.date !== boundary) continue;
    measuredAtBoundary[s.assetClass] = (measuredAtBoundary[s.assetClass] ?? 0) + s.totalValueUSD;
  }
  const calibration = calibrate(measuredAtBoundary, valuePortfolioOn(transactions, assets, wallets, boundary, pricingFor(boundary)));

  const rows: Snapshot[] = [];
  for (let i = 0; i < dates.length; i++) {
    onProgress?.({ phase: 'building', done: i, total: dates.length, label: dates[i] });
    const rebuilt = valuePortfolioOn(transactions, assets, wallets, dates[i], pricingFor(dates[i]));
    const flows = classFlows(transactions, boundary, dates[i]);
    rows.push(...toSnapshots(dates[i], applyCalibration(rebuilt, flows, calibration)));
  }

  return { rows, days: dates.length, from: dates[0], to: last, priced: Object.keys(history).sort(), calibration };
}
