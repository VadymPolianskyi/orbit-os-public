/**
 * Last-known live prices, persisted across reloads.
 *
 * Every live-price hook used to start from `{}` on mount, so the holdings
 * table showed a column of "—" until the first fetch came back — and if that
 * fetch failed (a rate-limited upstream, an offline laptop), it stayed empty
 * with nothing to show at all. The prices themselves are cheap to keep and
 * perfectly useful while stale: yesterday's close beats a blank cell.
 *
 * Deliberately NOT part of the app's backup export (see § Backup in
 * CLAUDE.md) — it's derived data that any refresh reproduces, same reasoning
 * as the FX rate cache.
 */
const KEY = 'investment-price-cache';

// Anything older than this is dropped on write: a symbol that was sold off
// or renamed months ago shouldn't sit in storage forever, and a price that
// old is too stale to be worth showing even as a placeholder.
const MAX_AGE_MS = 90 * 24 * 60 * 60_000;

/** Which feed a price came from — the three hooks don't share a namespace. */
export type PriceFeed = 'stock' | 'crypto' | 'metal';

export interface CachedPrice {
  price: number;
  /** Epoch ms of the fetch that produced this price. */
  at: number;
}

type CacheShape = Partial<Record<PriceFeed, Record<string, CachedPrice>>>;

function readAll(): CacheShape {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as CacheShape) : {};
  } catch {
    // Corrupted JSON, disabled storage, private mode — a missing cache is
    // only ever a cosmetic loss, so never let it throw into a render.
    return {};
  }
}

/** Every cached price for one feed, dropping anything past MAX_AGE_MS. */
export function readCachedPrices(feed: PriceFeed, now = Date.now()): Record<string, CachedPrice> {
  const entries = readAll()[feed] ?? {};
  const fresh: Record<string, CachedPrice> = {};
  for (const [symbol, entry] of Object.entries(entries)) {
    if (
      entry &&
      typeof entry.price === 'number' &&
      Number.isFinite(entry.price) &&
      typeof entry.at === 'number' &&
      now - entry.at < MAX_AGE_MS
    ) {
      fresh[symbol] = entry;
    }
  }
  return fresh;
}

/** Just the prices, in the `Record<string, number>` shape the hooks hold. */
export function readCachedPriceMap(feed: PriceFeed, now = Date.now()): Record<string, number> {
  return Object.fromEntries(Object.entries(readCachedPrices(feed, now)).map(([s, e]) => [s, e.price]));
}

/**
 * Merge freshly-fetched prices into the cache. Symbols absent from `prices`
 * keep whatever they had — a failed lookup must never erase a good value,
 * the same rule the hooks follow in memory.
 */
export function writeCachedPrices(feed: PriceFeed, prices: Record<string, number>, now = Date.now()): void {
  const updates = Object.entries(prices).filter(([, p]) => typeof p === 'number' && Number.isFinite(p));
  if (updates.length === 0) return;
  try {
    const all = readAll();
    const merged = { ...readCachedPrices(feed, now) };
    for (const [symbol, price] of updates) merged[symbol] = { price, at: now };
    localStorage.setItem(KEY, JSON.stringify({ ...all, [feed]: merged }));
  } catch {
    // Storage full or unavailable — the in-memory prices still work.
  }
}

// ---------------------------------------------------------------------------
// Symbols the feed has no listing for
// ---------------------------------------------------------------------------

// -v2: the first version of this could be poisoned by a Yahoo outage (see
// `fallbackAnswered` in quoteFeeds.ts), so entries written by that build are
// abandoned rather than trusted for their full week.
const UNLISTED_KEY = 'investment-price-unlisted-v2';

// Re-checked about once a week: a ticker can get listed (a fund IPOs, a
// symbol is renamed), so this forgets rather than blocklists forever.
const UNLISTED_TTL_MS = 7 * 24 * 60 * 60_000;

/**
 * A portfolio accumulates holdings no price feed will ever have — Tesouro
 * Direto bonds, Brazilian hedge funds, private positions. Without this they
 * were re-attempted on every single refresh through the slow per-symbol
 * fallback, three URL spellings each, and that long tail is what a refresh
 * ends up waiting on once batching has already answered everything real.
 *
 * Only ever written when the feed actually answered (see `SparkBatchResult.
 * answered`) — a symbol that failed because every transport was down is not
 * unlisted, it's unreachable, and must be retried next time.
 */
export function readUnlistedSymbols(feed: PriceFeed, now = Date.now()): Set<string> {
  try {
    const raw = localStorage.getItem(UNLISTED_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw) as Partial<Record<PriceFeed, Record<string, number>>>;
    const entries = parsed?.[feed] ?? {};
    return new Set(
      Object.entries(entries)
        .filter(([, at]) => typeof at === 'number' && now - at < UNLISTED_TTL_MS)
        .map(([symbol]) => symbol)
    );
  } catch {
    return new Set();
  }
}

export function markUnlistedSymbols(feed: PriceFeed, symbols: string[], now = Date.now()): void {
  if (symbols.length === 0) return;
  try {
    const raw = localStorage.getItem(UNLISTED_KEY);
    const parsed = raw ? (JSON.parse(raw) as Partial<Record<PriceFeed, Record<string, number>>>) : {};
    const merged: Record<string, number> = {};
    for (const symbol of readUnlistedSymbols(feed, now)) merged[symbol] = parsed?.[feed]?.[symbol] ?? now;
    for (const symbol of symbols) merged[symbol] = now;
    localStorage.setItem(UNLISTED_KEY, JSON.stringify({ ...parsed, [feed]: merged }));
  } catch {
    // Same as above: losing this cache only costs some redundant lookups.
  }
}
