import type { AssetDef, Transaction } from '../types';
import { segmentIndex, unpricedSymbols, type IndexPoint } from '../selectors/segmentReturns';
import { CURRENCY_SYMBOLS, signedQuantity } from '../selectors/portfolioSelectors';
import {
  agreesWithTrades, binanceDailyHistoryAll, BINANCE_COLLISIONS, closeOnOrBefore, coingeckoDailyHistory,
  COINGECKO_LONG_DAYS, coversWindow, gateDailyHistoryAll, interpolateTradePrices, mergeCloses, nasdaqDailyHistory,
  type DailyCloses, type TradePrice,
} from './priceHistoryFeeds';
import { yahooChart } from './yahoo';
import { readCachedPrices } from './priceCache';
import { fetchFxRateToUSD } from './fxRates';
import { STABLECOINS } from '../hooks/useCryptoPrices';
import { getTodayISO } from './dateUtils';
import { t } from '../i18n';

export type SegmentId = 'crypto' | 'usStocks' | 'brStocks';

export const SEGMENTS: { id: SegmentId; label: string }[] = [
  { id: 'crypto', get label() { return t('b-misc2.myCrypto'); } },
  { id: 'usStocks', get label() { return t('b-misc2.myUs'); } },
  { id: 'brStocks', get label() { return t('b-misc2.myB3Brl'); } },
];

export type SegmentSeries = Record<SegmentId, IndexPoint[]>;
/** Per segment: held symbols that no price source covers, so they are not in its line. */
export type SegmentSkipped = Record<SegmentId, string[]>;

/** Portfolio history starts in late 2023; nothing earlier is ever drawn. */
export const SEGMENT_FROM = '2023-01-01';

/** A live quote younger than this replaces today's close, so the line's last point moves with the market. */
const LIVE_MAX_AGE_MS = 2 * 3600_000;
const DAY_MS = 86_400_000;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/**
 * Brazilian instruments, measured in BRL: B3 tickers end in a digit (VALE3, CPTS11, B5P211), and the ones
 * no exchange lists are Tesouro Direto bonds and Brazilian funds. These used to fall into "US stocks" for
 * want of a trailing digit, where nothing could ever price them.
 */
export function isBrazilian(symbol: string): boolean {
  return /\d$/.test(symbol) || /^(tesouro|kinea)\b/i.test(symbol);
}

/** Which segment an asset belongs to, or null when it isn't part of any (cash, stablecoins, land, …). */
export function segmentOf(a: AssetDef): SegmentId | null {
  if (a.assetClass === 'Crypto') return STABLECOINS.has(a.symbol) ? null : 'crypto';
  if (a.assetClass === 'Stock' && !CURRENCY_SYMBOLS.has(a.symbol)) return isBrazilian(a.symbol) ? 'brStocks' : 'usStocks';
  return null;
}

interface Need {
  asset: AssetDef;
  /** First and last day a price is needed: while held inside the window, or traded. */
  from: string;
  to: string;
  heldNow: boolean;
  /** The user's own trade prices, USD per unit. */
  trades: TradePrice[];
}

const PRICED_TYPES = new Set<Transaction['transactionType']>(['Buy', 'Sell', 'Deposit', 'Withdraw', 'Rebalance-In', 'Rebalance-Out']);

/** Assets worth pricing (held when the window opens, or traded since), with the span each needs a price for. */
export function segmentNeeds(transactions: Transaction[], assets: AssetDef[], today: string): Need[] {
  const byAsset = new Map<string, Transaction[]>();
  for (const t of transactions) byAsset.set(t.assetId, [...(byAsset.get(t.assetId) ?? []), t]);
  const out: Need[] = [];
  for (const asset of assets) {
    if (segmentOf(asset) === null) continue;
    const rows = (byAsset.get(asset.id) ?? []).slice().sort((a, b) => a.date.localeCompare(b.date));
    if (rows.length === 0) continue;
    const qty = rows.reduce((q, t) => q + signedQuantity(t), 0);
    const heldNow = qty > 1e-9;
    const last = rows[rows.length - 1].date;
    if (last < SEGMENT_FROM && !heldNow) continue;
    const first = rows[0].date < SEGMENT_FROM ? SEGMENT_FROM : rows[0].date;
    const trades = rows
      .filter((t) => PRICED_TYPES.has(t.transactionType) && t.rate > 0 && !(t.note ?? '').startsWith('Auto:'))
      .map((t) => ({ date: t.date, price: t.rate }));
    out.push({ asset, from: first, to: heldNow ? today : last, heldNow, trades });
  }
  return out;
}

/** Trade prices converted from the stored USD rate into reais, at each trade day's exchange rate. */
async function tradesInBRL(trades: TradePrice[]): Promise<TradePrice[]> {
  const out: TradePrice[] = [];
  for (const t of trades) {
    try {
      const usdPerBrl = await fetchFxRateToUSD('BRL', t.date);
      if (usdPerBrl > 0) out.push({ date: t.date, price: t.price / usdPerBrl });
    } catch {
      // that trade just doesn't anchor the line
    }
  }
  return out;
}

/**
 * The fallback for anything no market lists: a line between the user's own trade prices, plus today's
 * manual `currentPrice` when the position is still open.
 */
function fromOwnTrades(need: Need, trades: TradePrice[], todayPrice: number | null, today: string): DailyCloses | null {
  const points = todayPrice && need.heldNow ? [...trades, { date: today, price: todayPrice }] : trades;
  const closes = interpolateTradePrices(points);
  // One price is not a line: it can't measure any day, so that holding is reported as skipped, not estimated.
  return Object.keys(closes).length > 1 ? closes : null;
}

/**
 * A ticker-keyed crypto series (Binance, Gate) is used only if it is the coin the user holds. Their own trade
 * prices settle it; with none to compare (an airdrop, staking income), a series still trading today must
 * match the live price within 15%, and a stale one is accepted only for tickers not known to collide.
 */
function acceptCoinSeries(closes: DailyCloses | null, need: Need, live: number | undefined, today: string): boolean {
  if (!closes) return false;
  const byTrades = agreesWithTrades(closes, need.trades);
  if (byTrades !== undefined) return byTrades;
  const days = Object.keys(closes).sort();
  const last = days[days.length - 1];
  if (live && Date.parse(last) >= Date.parse(today) - 5 * DAY_MS) {
    const ratio = closeOnOrBefore(closes, today)! / live;
    return ratio >= 0.85 && ratio <= 1.15;
  }
  return !BINANCE_COLLISIONS.has(need.asset.symbol);
}

async function coinHistory(need: Need, live: number | undefined, today: string): Promise<{ closes: DailyCloses | null; estimated: boolean }> {
  const { symbol } = need.asset;
  const binance = await binanceDailyHistoryAll(symbol, SEGMENT_FROM);
  let closes = acceptCoinSeries(binance, need, live, today) ? binance : null;
  // Binance doesn't list many small caps, and stops at a delisting (TON, HFT): Gate fills either gap.
  if (!coversWindow(closes, need.from, need.to)) {
    const gate = await gateDailyHistoryAll(symbol, SEGMENT_FROM);
    if (acceptCoinSeries(gate, need, live, today)) closes = mergeCloses(closes, gate);
  }
  // CoinGecko is keyed by its own coin id, so it is never the wrong coin — but keyless it serves one year only.
  if (!coversWindow(closes, need.from, need.to) && Date.parse(need.to) >= Date.parse(today) - COINGECKO_LONG_DAYS * DAY_MS) {
    closes = mergeCloses(closes, await coingeckoDailyHistory(symbol, COINGECKO_LONG_DAYS, 2));
  }
  if (closes) return { closes, estimated: false };
  return { closes: fromOwnTrades(need, need.trades, live ?? null, today), estimated: true };
}

/** Daily closes from Yahoo, only when quoted in `currency` (an LSE line in pence would be 100× off). */
async function yahooDaily(symbol: string, currency: 'USD' | 'BRL'): Promise<DailyCloses | null> {
  const result = await yahooChart(symbol, '?range=5y&interval=1d');
  if (!result || result.meta?.currency !== currency) return null;
  const closes = result.indicators?.quote?.[0]?.close ?? [];
  const out: DailyCloses = {};
  (result.timestamp ?? []).forEach((ts, i) => {
    const c = closes[i];
    if (typeof c === 'number' && c > 0) out[isoDay(ts * 1000)] = c;
  });
  return Object.keys(out).length > 0 ? out : null;
}

export interface SegmentBuild {
  series: SegmentSeries;
  skipped: SegmentSkipped;
  /** Per segment: symbols no market lists, priced by a line between the user's own trades instead. */
  estimated: SegmentSkipped;
}

/**
 * Builds the three segment indices from the transaction log and daily price histories.
 *
 * - Crypto: Binance, then Gate.io for what Binance lacks or stopped listing, then CoinGecko (one year).
 *   Ticker-keyed series are checked against the user's own trade prices, since tickers collide.
 * - US: Nasdaq, then Yahoo (London ETFs, HEI-A), in USD.
 * - B3: Yahoo, in BRL.
 * - Anything still unpriced (Tesouro Direto, private funds, delisted tickers) is drawn between the user's
 *   own trade prices, and reported as estimated rather than left out.
 *
 * Today's close is replaced by the live quote the price hooks cached, when it is fresh.
 */
export async function buildSegmentSeries(
  transactions: Transaction[],
  assets: AssetDef[],
  onProgress?: (done: number, total: number) => void,
  /** Called as soon as each segment is computed, so its line can be drawn while the others are still loading. */
  onSegment?: (id: SegmentId, points: IndexPoint[]) => void
): Promise<SegmentBuild> {
  const today = getTodayISO();
  const needs = segmentNeeds(transactions, assets, today);
  const now = Date.now();
  const freshLive = (feed: 'crypto' | 'stock') =>
    Object.fromEntries(
      Object.entries(readCachedPrices(feed))
        .filter(([, v]) => now - v.at < LIVE_MAX_AGE_MS)
        .map(([k, v]) => [k, v.price])
    ) as Record<string, number>;
  const anyLive = Object.fromEntries(Object.entries(readCachedPrices('crypto')).map(([k, v]) => [k, v.price])) as Record<string, number>;
  const liveCrypto = freshLive('crypto');
  const liveStock = freshLive('stock'); // USD
  let usdPerBrlToday: number | null = null;
  try {
    usdPerBrlToday = await fetchFxRateToUSD('BRL', today);
  } catch {
    // B3 lines just keep the last close for today
  }

  const prices: Record<string, DailyCloses> = {};
  const estimated: SegmentSkipped = { crypto: [], usStocks: [], brStocks: [] };
  let done = 0;
  const tick = () => onProgress?.(++done, needs.length);
  const withToday = (closes: DailyCloses, price: number | undefined | null): DailyCloses =>
    price && price > 0 ? { ...closes, [today]: price } : closes;

  const result = {} as SegmentSeries;
  const skipped = {} as SegmentSkipped;
  const of = (id: SegmentId) => needs.filter((n) => segmentOf(n.asset) === id);
  const finish = (id: SegmentId) => {
    const members = new Set(of(id).map((n) => n.asset.symbol));
    result[id] = segmentIndex(transactions, assets, members, prices, SEGMENT_FROM, today, id === 'brStocks' ? 'BRL' : 'USD');
    skipped[id] = unpricedSymbols(transactions, assets, members, prices, SEGMENT_FROM);
    estimated[id].sort();
    onSegment?.(id, result[id]);
  };

  // Crypto, five coins at a time (Binance and Gate have generous public limits; CoinGecko is the rare fallback).
  const coins = of('crypto');
  for (let i = 0; i < coins.length; i += 5) {
    await Promise.all(
      coins.slice(i, i + 5).map(async (need) => {
        const { symbol } = need.asset;
        const { closes, estimated: est } = await coinHistory(need, anyLive[symbol], today);
        if (closes) {
          prices[symbol] = need.heldNow ? withToday(closes, liveCrypto[symbol]) : closes;
          if (est) estimated.crypto.push(symbol);
        }
        tick();
      })
    );
  }
  finish('crypto');

  for (const need of of('usStocks')) {
    const { symbol } = need.asset;
    let closes = await nasdaqDailyHistory(symbol, SEGMENT_FROM, today);
    if (!coversWindow(closes, need.from, need.to)) closes = mergeCloses(closes, await yahooDaily(symbol, 'USD'));
    if (closes) {
      prices[symbol] = need.heldNow ? withToday(closes, liveStock[symbol]) : closes;
    } else {
      const own = fromOwnTrades(need, need.trades, need.asset.currentPrice ?? null, today);
      if (own) {
        prices[symbol] = own;
        estimated.usStocks.push(symbol);
      }
    }
    tick();
  }
  finish('usStocks');

  // Yahoo rate-limits bursts (and the benchmark fetches are hitting it at the same time), so B3 tickers are
  // asked one at a time, 500 ms apart, and a refusal backs off and retries rather than giving up on the run.
  // Tesouro and funds are not asked at all: Yahoo has never listed them. A hard time cap keeps it bounded.
  const deadline = Date.now() + 4 * 60_000;
  for (const need of of('brStocks')) {
    const { symbol } = need.asset;
    const listed = /\d$/.test(symbol);
    let closes: DailyCloses | null = null;
    for (let attempt = 0; listed && attempt < 4 && !closes && Date.now() < deadline; attempt++) {
      closes = await yahooDaily(symbol, 'BRL');
      if (!closes) await sleep(2_000 * (attempt + 1));
    }
    if (closes) {
      const live = liveStock[symbol] && usdPerBrlToday ? liveStock[symbol] / usdPerBrlToday : null;
      prices[symbol] = need.heldNow ? withToday(closes, live) : closes;
    } else {
      const manual = need.asset.currentPrice && usdPerBrlToday ? need.asset.currentPrice / usdPerBrlToday : null;
      const own = fromOwnTrades(need, await tradesInBRL(need.trades), manual, today);
      if (own) {
        prices[symbol] = own;
        estimated.brStocks.push(symbol);
      }
    }
    tick();
    if (listed) await sleep(500);
  }
  finish('brStocks');

  return { series: result, skipped, estimated };
}
