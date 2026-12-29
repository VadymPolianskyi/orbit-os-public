import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { yahooSparkQuotes, yahooSymbolCandidates } from './yahoo';

type SparkEntry = { fulldayPrice?: number; close?: (number | null)[]; chartPreviousClose?: number };

const realFetch = globalThis.fetch;
let calls: string[];

/**
 * Stands in for Yahoo: answers a `spark` request with whichever of `book`'s
 * tickers were asked for, omitting the rest — exactly how the real endpoint
 * treats a ticker it doesn't recognise.
 */
function stubYahoo(book: Record<string, SparkEntry>, opts: { failFirstN?: number } = {}) {
  let failures = opts.failFirstN ?? 0;
  globalThis.fetch = vi.fn(async (input: string | URL | Request) => {
    const url = String(input);
    calls.push(url);
    if (failures > 0) {
      failures--;
      return new Response('Too Many Requests', { status: 429 });
    }
    // Unwrap whichever transport this is: the dev proxy passes the path
    // through as-is, the public proxies carry the real URL in a query param
    // or straight after `?`.
    const wrapped = new URL(url, 'http://localhost').searchParams.get('url');
    const inner = wrapped ?? (url.includes('query1.finance.yahoo.com') ? url.slice(url.indexOf('http', 1)) : url);
    const asked = new URL(inner, 'http://localhost').searchParams.get('symbols') ?? '';
    const body: Record<string, SparkEntry> = {};
    for (const sym of asked.split(',')) if (book[sym]) body[sym] = book[sym];
    return new Response(JSON.stringify(body), { status: 200 });
  }) as unknown as typeof fetch;
}

beforeEach(() => { calls = []; });
afterEach(() => { globalThis.fetch = realFetch; vi.restoreAllMocks(); });

describe('yahooSymbolCandidates', () => {
  it('maps a B3 code to .SA and crypto to its own namespace', () => {
    expect(yahooSymbolCandidates('CPTS11')).toEqual(['CPTS11.SA']);
    expect(yahooSymbolCandidates('BTC', 'crypto')).toEqual(['BTC-USD']);
  });
});

describe('yahooSparkQuotes', () => {
  it('prices a whole portfolio in ONE request, not one per symbol', async () => {
    stubYahoo({
      'CPTS11.SA': { fulldayPrice: 7.39 },
      'PRIO3.SA': { fulldayPrice: 60.42 },
      AAPL: { fulldayPrice: 336.23 },
    });

    const { quotes } = await yahooSparkQuotes(['CPTS11', 'PRIO3', 'AAPL']);

    expect(calls).toHaveLength(1);
    expect(quotes).toEqual({
      CPTS11: { price: 7.39, currency: 'BRL' },
      PRIO3: { price: 60.42, currency: 'BRL' },
      AAPL: { price: 336.23, currency: 'USD' },
    });
  });

  it('keeps the caller’s priority order, so held symbols land in the first batch', async () => {
    stubYahoo({});
    await yahooSparkQuotes(['ZED3', 'AAA3']);
    const asked = new URL(calls[0], 'http://x').searchParams.get('symbols');
    expect(asked).toBe('ZED3.SA,AAA3.SA');
  });

  it('splits a portfolio bigger than one batch across requests', async () => {
    const many = Array.from({ length: 95 }, (_, i) => `SYM${i}A`);
    stubYahoo({});
    await yahooSparkQuotes(many);
    expect(calls).toHaveLength(3); // 40 + 40 + 15
  });

  it('omits a ticker Yahoo does not know instead of inventing a price', async () => {
    stubYahoo({ 'CPTS11.SA': { fulldayPrice: 7.39 } });
    const { quotes } = await yahooSparkQuotes(['CPTS11', 'NOTREAL3']);
    expect(quotes).toEqual({ CPTS11: { price: 7.39, currency: 'BRL' } });
  });

  it('never guesses a currency it cannot read off the suffix', async () => {
    // VWRA quotes on the LSE, which lists some lines in USD and others in
    // pence — reading that wrong is a 100x valuation error, so spark skips it
    // and the caller falls back to chart's authoritative meta.currency.
    stubYahoo({ 'VWRA.L': { fulldayPrice: 130 }, VWRA: { fulldayPrice: 130 } });
    const { quotes } = await yahooSparkQuotes(['VWRA']);
    expect(quotes.VWRA).toEqual({ price: 130, currency: 'USD' }); // the bare US spelling, not .L
    expect(calls[0]).not.toContain('VWRA.L');
  });

  it('falls back through the close series and previous close when there is no live mark', async () => {
    stubYahoo({
      'A3.SA': { close: [null, 5.5, null] },
      'B3.SA': { close: [], chartPreviousClose: 9.25 },
    });
    const { quotes } = await yahooSparkQuotes(['A3', 'B3']);
    expect(quotes.A3.price).toBe(5.5);
    expect(quotes.B3.price).toBe(9.25);
  });

  it('never sends the holdings anywhere but our own proxy, even when Yahoo refuses', async () => {
    stubYahoo({ 'CPTS11.SA': { fulldayPrice: 7.39 } }, { failFirstN: 1 });
    const { quotes } = await yahooSparkQuotes(['CPTS11']);
    expect(quotes).toEqual({});
    expect(calls.length).toBeGreaterThan(0);
    expect(calls.every((url) => String(url).startsWith('/yahoo/'))).toBe(true);
  });

  it('returns nothing, and throws nothing, when every transport is down', async () => {
    stubYahoo({ 'CPTS11.SA': { fulldayPrice: 7.39 } }, { failFirstN: 99 });
    await expect(yahooSparkQuotes(['CPTS11'])).resolves.toEqual({ quotes: {}, answered: false });
  });
});

describe('yahooSparkQuotes reachability', () => {
  it('reports answered:true even when Yahoo simply knows none of the tickers', async () => {
    stubYahoo({});
    // Tesouro/hedge-fund holdings look exactly like this: a real 200 response
    // with nothing in it. The caller must be able to tell that apart from an
    // outage, or it will either retry forever or blocklist a live ticker.
    await expect(yahooSparkQuotes(['TESOURO SELIC'])).resolves.toEqual({ quotes: {}, answered: true });
  });
});
