import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { fetchStockQuotes } from './quoteFeeds';

const realFetch = globalThis.fetch;
let calls: string[];

interface StubOpts {
  b3?: Record<string, number>;
  nasdaqStocks?: Record<string, number>;
  nasdaqEtf?: Record<string, number>;
  yahoo?: Record<string, number>;
  /** Hosts that are down entirely — a network error, not a "no such ticker". */
  down?: ('b3' | 'nasdaq' | 'yahoo')[];
}

function stubFeeds({ b3 = {}, nasdaqStocks = {}, nasdaqEtf = {}, yahoo = {}, down = [] }: StubOpts) {
  globalThis.fetch = vi.fn(async (input: string | URL | Request) => {
    const url = String(input);
    calls.push(url);

    if (url.includes('b3.com.br')) {
      if (down.includes('b3')) throw new Error('network down');
      const symbol = decodeURIComponent(url.split('/').pop()!);
      const price = b3[symbol];
      // B3 answers 200 with an empty Trad list for a code it doesn't list.
      const body = price ? { BizSts: { cd: 'OK' }, Trad: [{ scty: { SctyQtn: { curPrc: price } } }] } : { BizSts: { cd: 'OK' }, Trad: [] };
      return new Response(JSON.stringify(body), { status: 200 });
    }

    if (url.includes('/nasdaq/')) {
      if (down.includes('nasdaq')) throw new Error('network down');
      const symbol = decodeURIComponent(url.split('/quote/')[1].split('/')[0]);
      const isEtf = url.includes('assetclass=etf');
      const price = isEtf ? nasdaqEtf[symbol] : nasdaqStocks[symbol];
      const body = price ? { data: { primaryData: { lastSalePrice: `$${price}` } } } : { data: null };
      return new Response(JSON.stringify(body), { status: 200 });
    }

    // Yahoo spark
    if (down.includes('yahoo')) return new Response('Too Many Requests', { status: 429 });
    const inner = new URL(url, 'http://x').searchParams.get('url') ?? url;
    const asked = new URL(inner, 'http://x').searchParams.get('symbols') ?? '';
    const body: Record<string, { fulldayPrice: number }> = {};
    for (const candidate of asked.split(',')) if (yahoo[candidate]) body[candidate] = { fulldayPrice: yahoo[candidate] };
    return new Response(JSON.stringify(body), { status: 200 });
  }) as unknown as typeof fetch;
}

beforeEach(() => { calls = []; });
afterEach(() => { globalThis.fetch = realFetch; vi.restoreAllMocks(); });

describe('fetchStockQuotes', () => {
  it('routes Brazilian tickers to B3 in BRL and US tickers to Nasdaq in USD', async () => {
    stubFeeds({ b3: { CPTS11: 7.44, PRIO3: 60.88 }, nasdaqStocks: { AAPL: 336.92 } });

    const { quotes } = await fetchStockQuotes(['CPTS11', 'AAPL', 'PRIO3']);

    expect(quotes).toEqual({
      CPTS11: { price: 7.44, currency: 'BRL' },
      PRIO3: { price: 60.88, currency: 'BRL' },
      AAPL: { price: 336.92, currency: 'USD' },
    });
    // No Yahoo call at all: both venues answered, so there were no leftovers.
    expect(calls.some((c) => c.includes('spark'))).toBe(false);
  });

  it('falls back from Nasdaq stocks to ETFs for a fund', async () => {
    stubFeeds({ nasdaqEtf: { QQQ: 733.82 } });
    const { quotes } = await fetchStockQuotes(['QQQ']);
    expect(quotes.QQQ).toEqual({ price: 733.82, currency: 'USD' });
  });

  it('sends only what neither venue lists on to Yahoo', async () => {
    stubFeeds({ b3: { CPTS11: 7.44 }, nasdaqStocks: { AAPL: 336.92 }, yahoo: { 'VWRA.L': 130 } });

    const { quotes } = await fetchStockQuotes(['CPTS11', 'AAPL', 'VWRA']);

    const spark = calls.find((c) => c.includes('spark'))!;
    expect(spark).toContain('VWRA');
    expect(spark).not.toContain('CPTS11');
    expect(quotes.VWRA).toBeUndefined(); // .L currency is not inferable — pass 2's job
  });

  it('reports fallbackAnswered separately, so a Yahoo outage is not read as "ticker does not exist"', async () => {
    // The exact shape of the reported bug: B3 and Nasdaq are healthy, Yahoo is
    // rate-limited. Marking VWRA unlisted here would hide it for a week.
    stubFeeds({ b3: { CPTS11: 7.44 }, down: ['yahoo'] });

    const result = await fetchStockQuotes(['CPTS11', 'VWRA']);

    expect(result.answered).toBe(true);
    expect(result.fallbackAnswered).toBe(false);
  });

  it('reports fallbackAnswered when Yahoo genuinely has never heard of the ticker', async () => {
    stubFeeds({ yahoo: {} });
    const result = await fetchStockQuotes(['NOTREAL']);
    expect(result).toEqual({ quotes: {}, answered: true, fallbackAnswered: true });
  });

  it('reports answered:false, and throws nothing, when every venue is unreachable', async () => {
    stubFeeds({ down: ['b3', 'nasdaq', 'yahoo'] });
    const result = await fetchStockQuotes(['CPTS11', 'AAPL']);
    expect(result).toEqual({ quotes: {}, answered: false, fallbackAnswered: false });
  });

  it('treats an empty B3 trade block as answered-but-unlisted, not as an outage', async () => {
    stubFeeds({ b3: {}, yahoo: {} });
    const result = await fetchStockQuotes(['DELISTED3']);
    expect(result.answered).toBe(true);
    expect(result.quotes).toEqual({});
  });
});
