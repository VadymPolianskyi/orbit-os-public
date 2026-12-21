import type { NewsItem, NewsLang } from './assetNews';

/**
 * Last-fetched news per asset, persisted across reloads — same reasoning as
 * priceCache.ts: a hook starting from `[]` on every mount means the card is
 * empty until the fetch lands, and empty again on a failed fetch even though
 * yesterday's headlines are still perfectly readable.
 *
 * Deliberately NOT part of the app's backup export (see § Backup in
 * CLAUDE.md) — it's derived data any refresh reproduces, same as the price
 * and FX caches.
 */
const KEY = 'investment-news-cache';

// News goes stale fast in a way a price doesn't — a day-old story is still
// fine to show while refreshing, but a week-old one is just clutter.
const MAX_AGE_MS = 7 * 24 * 60 * 60_000;

interface CacheEntry {
  items: NewsItem[];
  at: number;
}

type CacheShape = Record<string, CacheEntry>;

function cacheKey(symbol: string, lang: NewsLang): string {
  return `${symbol}:${lang}`;
}

function readAll(): CacheShape {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as CacheShape) : {};
  } catch {
    return {};
  }
}

export function readCachedNews(symbol: string, lang: NewsLang, now = Date.now()): NewsItem[] | null {
  const entry = readAll()[cacheKey(symbol, lang)];
  if (!entry || now - entry.at >= MAX_AGE_MS) return null;
  return entry.items;
}

export function writeCachedNews(symbol: string, lang: NewsLang, items: NewsItem[], now = Date.now()): void {
  try {
    const all = readAll();
    all[cacheKey(symbol, lang)] = { items, at: now };
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    // Storage full or unavailable — the in-memory news still renders this session.
  }
}
