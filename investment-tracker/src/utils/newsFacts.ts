import { fetchAssetNews, type NewsItem } from './assetNews';
import { readCachedNews, writeCachedNews } from './newsCache';
import type { AssetHolding } from '../selectors/portfolioSelectors';

const WEEK_MS = 7 * 86_400_000;
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}…` : s);

async function newsFor(h: AssetHolding): Promise<NewsItem[]> {
  try {
    const items = await fetchAssetNews(h.symbol, h.assetClass, 'en', AbortSignal.timeout(10_000));
    if (items.length) writeCachedNews(h.symbol, 'en', items);
    return items;
  } catch {
    return readCachedNews(h.symbol, 'en') ?? [];
  }
}

/** This week's headlines about the largest holdings (free feed), for the AI to digest. */
export async function newsFacts(holdings: AssetHolding[], total: number, now = Date.now()): Promise<object> {
  const headlines = await Promise.all(holdings.map(async (h) => ({
    asset: h.symbol,
    class: h.assetClass,
    sharePct: total > 0 ? Math.round((h.currentValue / total) * 1000) / 10 : 0,
    news: (await newsFor(h))
      .filter((n) => !n.publishedAt || now - Date.parse(n.publishedAt) < WEEK_MS)
      .slice(0, 6)
      .map((n) => ({ date: n.publishedAt.slice(0, 10), source: n.source, title: clip(n.title, 160), summary: clip(n.summary, 220) })),
  })));
  return { headlines };
}
