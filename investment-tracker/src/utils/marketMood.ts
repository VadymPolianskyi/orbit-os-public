import { yahooHistory, type YahooHistoryPoint } from './yahoo';
import { readJSON, writeJSON } from './localJson';

/**
 * How nervous or greedy the markets are, 0 (extreme fear) to 100 (extreme greed). Free and
 * key-less, no AI.
 *
 * Crypto: the Crypto Fear & Greed Index from alternative.me (open CORS).
 * Stocks: there is no free feed of CNN's index, so this is Orbit's own estimate from two of
 * its inputs: how far the S&P 500 sits from its 125-day average, and the VIX, each ranked
 * against the last year. The page says so.
 */
export interface MoodPoint {
  date: string; // YYYY-MM-DD
  value: number; // 0–100
}
export interface MarketMood {
  crypto: MoodPoint[]; // oldest first; empty = unknown
  stocks: MoodPoint[];
}
export type MoodBand = 'extremeFear' | 'fear' | 'neutral' | 'greed' | 'extremeGreed';

export function moodBand(value: number): MoodBand {
  return value < 25 ? 'extremeFear' : value < 45 ? 'fear' : value <= 55 ? 'neutral' : value <= 75 ? 'greed' : 'extremeGreed';
}

/** Share of `xs` below `x`, 0–100; ties count half. */
function percentile(xs: number[], x: number): number {
  const below = xs.filter((v) => v < x).length;
  const same = xs.filter((v) => v === x).length;
  return ((below + same / 2) / xs.length) * 100;
}

const AVERAGE_DAYS = 125;
const RANK_DAYS = 250;

export function stockMood(spx: YahooHistoryPoint[], vix: YahooHistoryPoint[], days = 31): MoodPoint[] {
  const vixOn = new Map(vix.map((p) => [p.date, p.close]));
  const rows: { date: string; momentum: number; vix: number }[] = [];
  let sum = 0;
  spx.forEach((p, i) => {
    sum += p.close;
    if (i >= AVERAGE_DAYS) sum -= spx[i - AVERAGE_DAYS].close;
    const v = vixOn.get(p.date);
    if (i >= AVERAGE_DAYS - 1 && v !== undefined) rows.push({ date: p.date, momentum: p.close / (sum / AVERAGE_DAYS) - 1, vix: v });
  });
  if (rows.length < 60) return []; // too little history to rank against
  return rows.slice(-days).map((r, i, last) => {
    const end = rows.length - last.length + i + 1;
    const window = rows.slice(Math.max(0, end - RANK_DAYS), end);
    const momentum = percentile(window.map((w) => w.momentum), r.momentum);
    const calm = 100 - percentile(window.map((w) => w.vix), r.vix);
    return { date: r.date, value: Math.round((momentum + calm) / 2) };
  });
}

export function parseCryptoMood(body: unknown): MoodPoint[] {
  const data = (body as { data?: { value?: string; timestamp?: string }[] } | null)?.data;
  if (!Array.isArray(data)) return [];
  return data
    .map((d) => ({ value: Number(d.value), at: Number(d.timestamp) * 1000 }))
    .filter((d) => d.value >= 0 && d.value <= 100 && d.at > 0)
    .map((d) => ({ value: d.value, date: new Date(d.at).toISOString().slice(0, 10) }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

async function fetchCryptoMood(): Promise<MoodPoint[]> {
  try {
    const res = await fetch('https://api.alternative.me/fng/?limit=31', { signal: AbortSignal.timeout(10_000) });
    return res.ok ? parseCryptoMood(await res.json()) : [];
  } catch {
    return [];
  }
}

async function fetchStockMood(): Promise<MoodPoint[]> {
  const [spx, vix] = await Promise.all([yahooHistory('^GSPC', '2y'), yahooHistory('^VIX', '2y')]);
  return spx && vix ? stockMood(spx, vix) : [];
}

const KEY = 'investment-market-mood';
const MAX_AGE_MS = 60 * 60_000;

/** Cached for an hour; a source that fails keeps its last known figures. */
export async function loadMarketMood(now = Date.now()): Promise<MarketMood> {
  const cached = readJSON<{ mood: MarketMood; at: number } | null>(KEY, null);
  if (cached && now - cached.at < MAX_AGE_MS) return cached.mood;
  const [crypto, stocks] = await Promise.all([fetchCryptoMood(), fetchStockMood()]);
  const mood = {
    crypto: crypto.length ? crypto : cached?.mood.crypto ?? [],
    stocks: stocks.length ? stocks : cached?.mood.stocks ?? [],
  };
  // Remember only a full answer, so a source that was down is asked again next time.
  if (crypto.length && stocks.length) writeJSON(KEY, { mood, at: now });
  return mood;
}

/** The value about `daysAgo` days before the latest point. */
export function moodAgo(points: MoodPoint[], daysAgo: number): number | null {
  const last = points[points.length - 1];
  if (!last) return null;
  const target = new Date(Date.parse(last.date) - daysAgo * 86_400_000).toISOString().slice(0, 10);
  const older = points.filter((p) => p.date <= target);
  return older.length ? older[older.length - 1].value : null;
}
