// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { newsSearchQuery, newsFeedUrl, parseBingNewsRss, formatRelativeNewsDate } from './assetNews';

// A trimmed-down but structurally real sample — captured live from
// bing.com/news/search?...&format=RSS (see assetNews.ts's own doc comment
// for why Bing was picked). Keeps the apiclick.aspx redirect wrapper and the
// namespaced <News:Source> tag, since both are things the parser has to
// handle correctly, not simplify away.
const SAMPLE_RSS = `<?xml version="1.0" encoding="utf-8" ?><rss version="2.0" xmlns:News="https://www.bing.com/news/search?q=AAPL&amp;format=RSS"><channel><title>AAPL stock - BingNews</title><link>https://www.bing.com/news/search?q=AAPL</link><description>Search results</description><item><title>Apple shares climb on strong iPhone demand</title><link>http://www.bing.com/news/apiclick.aspx?ref=FexRss&amp;aid=&amp;tid=abc123&amp;url=https%3a%2f%2fwww.example.com%2fnews%2fapple-iphone-demand&amp;c=1&amp;mkt=en-us</link><description>Apple's latest quarter beat estimates as iPhone sales accelerated across every region.</description><pubDate>Fri, 02 Oct 2026 04:50:00 GMT</pubDate><News:Source>Example Wire</News:Source></item><item><title>Second story with no summary</title><link>https://news.example.org/second-story</link><description></description><pubDate>Thu, 01 Oct 2026 12:00:00 GMT</pubDate><News:Source>Other Source</News:Source></item></channel></rss>`;

describe('newsSearchQuery', () => {
  it('appends an English qualifier for Crypto', () => {
    expect(newsSearchQuery('BTC', 'Crypto', 'en')).toBe('BTC crypto');
  });

  it('appends a Ukrainian qualifier for Stock', () => {
    expect(newsSearchQuery('AAPL', 'Stock', 'uk')).toBe('AAPL акції');
  });

  it('falls back to the bare symbol for a class with no qualifier (news is Stock/Crypto-only in the UI)', () => {
    expect(newsSearchQuery('Gold', 'Metals', 'en')).toBe('Gold');
  });
});

describe('newsFeedUrl', () => {
  it('builds a dev-proxied Bing News RSS URL with the right locale params', () => {
    const url = newsFeedUrl('AAPL', 'Stock', 'en');
    expect(url).toBe('/bingnews/news/search?q=AAPL%20stock&format=RSS&mkt=en-US&setLang=en');
  });

  it('switches locale params for Ukrainian', () => {
    const url = newsFeedUrl('BTC', 'Crypto', 'uk');
    expect(url).toContain('mkt=uk-UA');
    expect(url).toContain('setLang=uk');
  });
});

describe('parseBingNewsRss', () => {
  it('extracts title, real article URL, source, date and summary per item', () => {
    const items = parseBingNewsRss(SAMPLE_RSS);
    expect(items).toHaveLength(2);
    expect(items[0]).toEqual({
      title: 'Apple shares climb on strong iPhone demand',
      url: 'https://www.example.com/news/apple-iphone-demand',
      source: 'Example Wire',
      publishedAt: new Date('Fri, 02 Oct 2026 04:50:00 GMT').toISOString(),
      summary: "Apple's latest quarter beat estimates as iPhone sales accelerated across every region.",
    });
  });

  it('unwraps the apiclick.aspx redirect to the real article URL rather than linking through Bing', () => {
    const items = parseBingNewsRss(SAMPLE_RSS);
    expect(items[0].url).not.toContain('bing.com');
  });

  it('falls back to the link as-is when it is already a direct URL (no apiclick wrapper)', () => {
    const items = parseBingNewsRss(SAMPLE_RSS);
    expect(items[1].url).toBe('https://news.example.org/second-story');
  });

  it('leaves summary empty rather than fabricating one when the feed has none', () => {
    const items = parseBingNewsRss(SAMPLE_RSS);
    expect(items[1].summary).toBe('');
  });

  it('respects the limit', () => {
    expect(parseBingNewsRss(SAMPLE_RSS, 1)).toHaveLength(1);
  });

  it('returns an empty list for unparseable XML rather than throwing', () => {
    expect(parseBingNewsRss('not xml at all <<<')).toEqual([]);
  });

  it('skips an item missing a title or link', () => {
    const xml = `<rss><channel><item><description>no title or link here</description></item></channel></rss>`;
    expect(parseBingNewsRss(xml)).toEqual([]);
  });
});

describe('formatRelativeNewsDate', () => {
  const now = new Date('2026-10-02T12:00:00Z');

  it('returns empty for a missing date', () => {
    expect(formatRelativeNewsDate('', now)).toBe('');
  });

  it('shows "just now" for something seconds old', () => {
    expect(formatRelativeNewsDate(new Date(now.getTime() - 10_000).toISOString(), now)).toBe('just now');
  });

  it('shows minutes for something under an hour old', () => {
    expect(formatRelativeNewsDate(new Date(now.getTime() - 20 * 60_000).toISOString(), now)).toBe('20m ago');
  });

  it('shows hours for something under a day old', () => {
    expect(formatRelativeNewsDate(new Date(now.getTime() - 5 * 3_600_000).toISOString(), now)).toBe('5h ago');
  });

  it('shows days for something under two weeks old', () => {
    expect(formatRelativeNewsDate(new Date(now.getTime() - 3 * 86_400_000).toISOString(), now)).toBe('3d ago');
  });

  it('falls back to a short date once it is two weeks old or more', () => {
    const old = new Date(now.getTime() - 20 * 86_400_000).toISOString();
    expect(formatRelativeNewsDate(old, now)).toBe(new Date(old).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }));
  });

  it('never shows a negative/future offset', () => {
    expect(formatRelativeNewsDate(new Date(now.getTime() + 60_000).toISOString(), now)).toBe('');
  });
});
