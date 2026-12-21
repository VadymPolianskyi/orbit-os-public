import type { AssetClass } from '../types';

/**
 * Automatic "latest news" for an asset's detail page (Stock/Crypto only —
 * every other class has no ticker-shaped identity a news search could key
 * on). Source is Bing News' public RSS search.
 *
 * This isn't the first source tried. Google News' RSS search (the obvious
 * free, no-key candidate) was tested first and rejected: its own
 * `<description>` is just `<a>{title}</a>&nbsp;&nbsp;<font>{source}</font>` —
 * there is no summary text at all, so "pulling the news" would have meant
 * literally restating the headline a second time and calling it a summary.
 * CryptoCompare's news API (a real `body` summary field) was the next
 * candidate, but it now 401s "API key required" for every request — it's
 * been folded into CoinDesk's API and the old no-key tier is gone. Finnhub's
 * company-news endpoint has real summaries too but flatly requires a key
 * with no anonymous tier at all. Bing News RSS is the one source verified
 * (live, via curl) to need no key/signup *and* carry a genuine plain-text
 * summary per story — see the description field below.
 *
 * It sends no CORS headers, so — same reasoning as Yahoo/Nasdaq in
 * quoteFeeds.ts — this goes through the dev-server proxy (`/bingnews` in
 * vite.config.ts) rather than the browser calling bing.com directly.
 */

export interface NewsItem {
  title: string;
  url: string;
  /** Publisher name, e.g. "Reuters" — Bing's own `<News:Source>` tag. */
  source: string;
  /** ISO 8601, parsed from the feed's RFC-822 `pubDate`. */
  publishedAt: string;
  /** Bing's own one-or-two-sentence summary for the story. */
  summary: string;
}

export type NewsLang = 'en' | 'uk';

const LOCALE: Record<NewsLang, { mkt: string; setLang: string }> = {
  en: { mkt: 'en-US', setLang: 'en' },
  uk: { mkt: 'uk-UA', setLang: 'uk' },
};

// Asset-class-specific qualifier so e.g. "BTC" doesn't pull in unrelated
// stories — kept short since a longer query reads as AND-of-words to Bing too.
const QUALIFIER: Record<AssetClass, Record<NewsLang, string>> = {
  Crypto: { en: 'crypto', uk: 'криптовалюта' },
  Stock: { en: 'stock', uk: 'акції' },
  // News search is only ever offered for Stock/Crypto in the UI — these
  // exist so the type stays total rather than a partial lookup.
  Cash: { en: '', uk: '' },
  Metals: { en: '', uk: '' },
  Land: { en: '', uk: '' },
  UA: { en: '', uk: '' },
  Debt: { en: '', uk: '' },
};

export function newsSearchQuery(symbol: string, assetClass: AssetClass, lang: NewsLang): string {
  const qualifier = QUALIFIER[assetClass]?.[lang] ?? '';
  return qualifier ? `${symbol} ${qualifier}` : symbol;
}

export function newsFeedUrl(symbol: string, assetClass: AssetClass, lang: NewsLang): string {
  const { mkt, setLang } = LOCALE[lang];
  const q = encodeURIComponent(newsSearchQuery(symbol, assetClass, lang));
  return `/bingnews/news/search?q=${q}&format=RSS&mkt=${mkt}&setLang=${setLang}`;
}

/** Bing's RSS `<link>` is a `bing.com/news/apiclick.aspx?...&url=<real article url>&...` redirect — follow it statically rather than sending the user through a tracked hop. Falls back to the redirect link itself if it's ever shaped differently. */
function realArticleUrl(bingLink: string): string {
  try {
    const real = new URL(bingLink).searchParams.get('url');
    return real || bingLink;
  } catch {
    return bingLink;
  }
}

export function parseBingNewsRss(xml: string, limit = 8): NewsItem[] {
  const doc = new DOMParser().parseFromString(xml, 'text/xml');
  if (doc.querySelector('parsererror')) return [];

  const items: NewsItem[] = [];
  for (const el of Array.from(doc.querySelectorAll('item')).slice(0, limit)) {
    const title = el.querySelector('title')?.textContent?.trim() ?? '';
    const link = el.querySelector('link')?.textContent?.trim() ?? '';
    const pubDate = el.querySelector('pubDate')?.textContent?.trim() ?? '';
    const summary = el.querySelector('description')?.textContent?.trim() ?? '';
    // Namespaced (News:Source) — querySelector can't match the prefixed tag
    // name in an XML document, so look it up by its qualified name directly.
    const source = el.getElementsByTagName('News:Source')[0]?.textContent?.trim() ?? '';
    if (!title || !link) continue;

    const parsedDate = pubDate ? new Date(pubDate) : null;
    const publishedAt = parsedDate && !Number.isNaN(parsedDate.getTime()) ? parsedDate.toISOString() : '';

    items.push({ title, url: realArticleUrl(link), source, publishedAt, summary });
  }
  return items;
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** 'just now' / '3h ago' / '5d ago' / a short date once it's old enough that a day count stops being useful. */
export function formatRelativeNewsDate(iso: string, now = new Date()): string {
  if (!iso) return '';
  const then = new Date(iso).getTime();
  const diff = now.getTime() - then;
  if (!Number.isFinite(diff) || diff < 0) return '';
  if (diff < MINUTE) return 'just now';
  if (diff < HOUR) return `${Math.floor(diff / MINUTE)}m ago`;
  if (diff < DAY) return `${Math.floor(diff / HOUR)}h ago`;
  if (diff < 14 * DAY) return `${Math.floor(diff / DAY)}d ago`;
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export async function fetchAssetNews(
  symbol: string,
  assetClass: AssetClass,
  lang: NewsLang,
  signal?: AbortSignal
): Promise<NewsItem[]> {
  const res = await fetch(newsFeedUrl(symbol, assetClass, lang), { signal });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const xml = await res.text();
  return parseBingNewsRss(xml);
}
