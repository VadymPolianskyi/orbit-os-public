import type { AssetDef, Snapshot, Transaction } from '../types';
import { assetHoldings, CURRENCY_SYMBOLS } from '../selectors/portfolioSelectors';
import { valuePortfolioOn, daysBetween, toSnapshots, type ClassTotals, type DayPricing } from '../selectors/rebuildSnapshots';
import {
  binanceDailyHistory, BINANCE_COLLISIONS, coingeckoDailyHistory, coingeckoSpot, nasdaqDailyHistory, closeOnOrBefore,
  COINGECKO_SPACING_MS, type DailyCloses,
} from './priceHistoryFeeds';
import { yahooHistory } from './yahoo';
import { readCachedPrices } from './priceCache';
import { fetchFxRateToUSD, isFxLookupCurrency } from './fxRates';
import { STABLECOINS } from '../hooks/useCryptoPrices';
import type { RebuildProgress, RebuildReport } from './rebuildHistory';

/** How far back the full rebuild reaches: one year. */
export const FULL_REBUILD_DAYS = 365;

const isB3 = (symbol: string) => /\d$/.test(symbol);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/**
 * Rebuilds every day of the last ~6 months purely from the transaction log
 * (exact quantities) and real daily prices — **no calibration to the stored
 * snapshots**. The earlier gap rebuild anchored on the last measured day and,
 * when its own valuation of Crypto/Stock/Cash disagreed with that day, carried
 * the class flat (deposits only, no price moves) — which is the flat blocks
 * on the composition chart. Measured rows can themselves be wrong (they came
 * from a spreadsheet), so here they are replaced, not trusted.
 *
 * Price sources: Binance (crypto, years of history), CoinGecko as a fallback
 * (90 days), Nasdaq (US tickers), Yahoo (B3, best effort — often rate-limited).
 * Whatever no source answers for is valued at cost and reported in `atCost`.
 */
export async function rebuildFullHistory(
  transactions: Transaction[],
  assets: AssetDef[],
  wallets: { id: string; name: string }[],
  recordedToday: Snapshot[],
  today: string,
  onProgress?: (p: RebuildProgress) => void
): Promise<RebuildReport> {
  const start = isoDay(Date.parse(today) - FULL_REBUILD_DAYS * 86_400_000);
  // daysBetween is exclusive on both ends: (start-1, today) = start … yesterday.
  const dates = daysBetween(isoDay(Date.parse(start) - 86_400_000), today);

  const held = assetHoldings(transactions.filter((t) => t.date <= today), assets).filter((h) => Math.abs(h.quantity) > 1e-9);
  // A holding that existed earlier in the window but was sold since still needs prices.
  const everHeld = new Set(transactions.filter((t) => t.date >= start).map((t) => t.assetId));
  const symbolsOf = (cls: string) =>
    [...new Set([...held.map((h) => h), ...assetHoldings(transactions.filter((t) => t.date <= start), assets), ...assets.filter((a) => everHeld.has(a.id)).map((a) => ({ symbol: a.symbol, assetClass: a.assetClass, assetId: a.id }))]
      .filter((h) => h.assetClass === cls).map((h) => h.symbol))];

  const cryptoSymbols = symbolsOf('Crypto').filter((s) => !STABLECOINS.has(s));
  const stockSymbols = symbolsOf('Stock').filter((s) => !CURRENCY_SYMBOLS.has(s));
  const usSymbols = stockSymbols.filter((s) => !isB3(s));
  const b3Symbols = stockSymbols.filter(isB3);

  // Binance tickers collide with unrelated assets (its GRAM, DOGS, GAL, LIT,
  // BETA, MATIC, OM are not the coins CoinGecko — and so the rest of this app —
  // means by those symbols; GRAM is off by 2,900x). A Binance series is used
  // only if its latest close agrees with CoinGecko's live price.
  // Live prices: CoinGecko now, backed by the last prices the Dashboard itself
  // fetched — the same figures the recorded "today" row is built from.
  const cachedLive = Object.fromEntries(Object.entries(readCachedPrices('crypto')).map(([k, v]) => [k, v.price]));
  const spot: Record<string, number> = { ...cachedLive, ...(await coingeckoSpot(cryptoSymbols)) };
  const history: Record<string, DailyCloses> = {};
  const inBRL = new Set<string>();
  const log = (msg: string) => console.warn(`[HistoryRebuild] full: ${msg}`);
  const total = cryptoSymbols.length + usSymbols.length + b3Symbols.length;
  let done = 0;
  const tick = (label: string) => {
    done++;
    onProgress?.({ phase: 'prices', done, total, label });
    if (done % 10 === 0 || done === total) log(`prices ${done}/${total}`);
  };
  log(`start: ${cryptoSymbols.length} crypto, ${usSymbols.length} US, ${b3Symbols.length} B3 symbols`);

  // Crypto, step 1: Binance, five at a time (no rate limit to speak of).
  const needCoinGecko: string[] = [];
  for (let i = 0; i < cryptoSymbols.length; i += 5) {
    await Promise.all(
      cryptoSymbols.slice(i, i + 5).map(async (symbol) => {
        let closes = await binanceDailyHistory(symbol, start);
        if (closes) {
          const latest = closeOnOrBefore(closes, today);
          const ref = spot[symbol];
          if (BINANCE_COLLISIONS.has(symbol) || latest === null) closes = null;
          else if (ref && (latest / ref < 0.85 || latest / ref > 1.15)) closes = null;
        }
        if (closes) history[symbol] = closes;
        else needCoinGecko.push(symbol);
        tick(symbol);
      })
    );
  }

  // Step 2: CoinGecko for what Binance can't price. One attempt each, and after
  // three failures in a row it is skipped for this run — its keyless tier
  // rate-limits hard, and retrying through the backoff is what made a run take
  // 30+ minutes. Whatever is left falls back to the flat price below.
  let cgFailures = 0;
  for (const symbol of needCoinGecko) {
    if (cgFailures >= 3) break;
    const closes = await coingeckoDailyHistory(symbol, FULL_REBUILD_DAYS, 1);
    if (closes) {
      history[symbol] = closes;
      cgFailures = 0;
    } else cgFailures++;
    await sleep(COINGECKO_SPACING_MS);
  }
  log(`coingecko: ${needCoinGecko.filter((s) => history[s]).length}/${needCoinGecko.length} of the non-Binance coins priced`);

  for (const symbol of usSymbols) {
    const closes = await nasdaqDailyHistory(symbol, start, today);
    if (closes) history[symbol] = closes;
    tick(symbol);
  }

  // B3 via Yahoo (best effort): two quick tries each, and give up on Yahoo
  // for the run after four failures in a row — it is often IP-rate-limited.
  let yahooFailures = 0;
  for (const symbol of b3Symbols) {
    let closes: DailyCloses | null = null;
    for (let attempt = 0; attempt < 2 && !closes && yahooFailures < 4; attempt++) {
      const points = await yahooHistory(symbol, '2y');
      if (points && points.length > 0) {
        closes = Object.fromEntries(points.map((p) => [p.date, p.close]));
        inBRL.add(symbol);
        yahooFailures = 0;
      } else {
        yahooFailures++;
        await sleep(1_000);
      }
    }
    if (closes) history[symbol] = closes;
    tick(symbol);
  }

  const currencies = [...new Set([...held.map((h) => h.symbol), ...assets.filter((a) => everHeld.has(a.id)).map((a) => a.symbol)].filter((s) => isFxLookupCurrency(s)))];
  if (!currencies.includes('BRL') && (b3Symbols.length > 0 || assets.some((a) => a.assetClass === 'Land'))) currencies.push('BRL');
  const allDays = [...dates, today];
  const fxByDate: Record<string, Record<string, number>> = {};
  // Fetch in parallel batches (each lookup is cached forever once made), then
  // forward-fill in date order: a day the API can't answer inherits the
  // previous day's rate instead of dropping a currency to zero.
  const fetched: Record<string, Record<string, number>> = {};
  for (let i = 0; i < allDays.length; i += 10) {
    onProgress?.({ phase: 'fx', done: i, total: allDays.length, label: allDays[i] });
    await Promise.all(
      allDays.slice(i, i + 10).map(async (d) => {
        fetched[d] = {};
        for (const currency of currencies) {
          try {
            fetched[d][currency] = await fetchFxRateToUSD(currency, d);
          } catch {
            // filled forward below
          }
        }
      })
    );
  }
  let previous: Record<string, number> = {};
  for (const d of allDays) {
    previous = { ...previous, ...fetched[d] };
    fxByDate[d] = previous;
  }

  const pricingFor = (date: string): DayPricing => {
    const fx = fxByDate[date] ?? {};
    const market: Record<string, number> = {};
    for (const a of assets) if (a.assetClass === 'Crypto' && STABLECOINS.has(a.symbol)) market[a.symbol] = 1;
    // No history from any source: today's live price, flat, beats cost basis.
    for (const [symbol, usd] of Object.entries(spot)) if (!history[symbol]) market[symbol] = usd;
    for (const [symbol, closes] of Object.entries(history)) {
      // Before a series begins (CoinGecko's fallback covers 90 days only) use its
      // earliest close: right order of magnitude, where cost basis can be 20x off
      // for a coin that has since crashed.
      const close = closeOnOrBefore(closes, date) ?? closes[Object.keys(closes).sort()[0]];
      if (close === undefined) continue;
      if (inBRL.has(symbol)) {
        if (fx.BRL) market[symbol] = close * fx.BRL;
      } else market[symbol] = close;
    }
    return { fx, market };
  };

  const rows: Snapshot[] = [];
  for (let i = 0; i < dates.length; i++) {
    onProgress?.({ phase: 'building', done: i, total: dates.length, label: dates[i] });
    // A non-positive asset-class total is a data-order artefact (a sale logged
    // before its purchase), not a value; a stacked chart can't draw it.
    rows.push(...toSnapshots(dates[i], valuePortfolioOn(transactions, assets, wallets, dates[i], pricingFor(dates[i]))).filter((r) => r.totalValueUSD > 0));
  }

  const rebuiltToday = valuePortfolioOn(transactions, assets, wallets, today, pricingFor(today));
  const recorded: ClassTotals = {};
  for (const s of recordedToday) if (s.date === today) recorded[s.assetClass] = (recorded[s.assetClass] ?? 0) + s.totalValueUSD;
  const reconcile: Record<string, { rebuilt: number; recorded: number }> = {};
  for (const c of new Set([...Object.keys(rebuiltToday), ...Object.keys(recorded)])) {
    reconcile[c] = { rebuilt: Math.round((rebuiltToday as Record<string, number>)[c] ?? 0), recorded: Math.round((recorded as Record<string, number>)[c] ?? 0) };
  }

  const atCost = [...cryptoSymbols, ...stockSymbols].filter((s) => !history[s] && held.some((h) => h.symbol === s)).map((s) => (spot[s] ? `${s}(flat@spot)` : s));
  return {
    rows, days: dates.length, from: dates[0], to: dates[dates.length - 1],
    priced: Object.keys(history).sort(), calibration: { offset: {}, carried: {} }, atCost, reconcile,
  };
}
