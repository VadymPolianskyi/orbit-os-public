// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  agreesWithTrades, binanceDailyHistory, coversWindow, gateDailyHistoryAll, interpolateTradePrices, mergeCloses,
  nasdaqDailyHistory,
} from './priceHistoryFeeds';

describe('agreesWithTrades', () => {
  const closes = { '2024-04-01': 0.075, '2024-07-10': 0.01, '2024-08-13': 0.005 };
  it('accepts a series that matches what the user traded at', () => {
    expect(agreesWithTrades(closes, [{ date: '2024-04-01', price: 0.0763 }, { date: '2024-08-13', price: 0.00503 }])).toBe(true);
  });
  it("rejects a ticker collision (Gate's GRAM is $0.72, the user's was cents)", () => {
    const other = { '2024-04-01': 0.72, '2024-08-13': 0.7 };
    expect(agreesWithTrades(other, [{ date: '2024-04-01', price: 0.0763 }, { date: '2024-08-13', price: 0.00503 }])).toBe(false);
  });
  it('a delisted series (TON stopped on Binance in June 2026) is judged by the trades it covers, not by today', () => {
    expect(agreesWithTrades({ '2024-06-01': 7, '2026-06-29': 1.6 }, [{ date: '2024-06-02', price: 7.1 }])).toBe(true);
  });
  it('tolerates booked rates that are not market prices (ADA transferred "at" its $1.15 average cost while trading at $0.55)', () => {
    const ada = { '2024-02-09': 0.55, '2024-02-12': 0.56 };
    const trades = [{ date: '2024-02-09', price: 1.15 }, { date: '2024-02-09', price: 0.961 }, { date: '2024-02-12', price: 0.566 }];
    expect(agreesWithTrades(ada, trades)).toBe(true);
  });
  it('says nothing when no trade falls inside the series', () => {
    expect(agreesWithTrades(closes, [{ date: '2023-01-01', price: 1 }])).toBeUndefined();
    expect(agreesWithTrades(closes, [{ date: '2024-05-01', price: 0 }])).toBeUndefined();
  });
});

describe('interpolateTradePrices', () => {
  it('draws a line between trades, so a bond accrues instead of jumping on the sale day', () => {
    const out = interpolateTradePrices([{ date: '2026-01-01', price: 100 }, { date: '2026-01-11', price: 110 }]);
    expect(out['2026-01-01']).toBe(100);
    expect(out['2026-01-06']).toBeCloseTo(105);
    expect(out['2026-01-11']).toBe(110);
    expect(Object.keys(out)).toHaveLength(11);
  });
  it('averages same-day trades and ignores unpriced ones', () => {
    const out = interpolateTradePrices([{ date: '2026-01-01', price: 10 }, { date: '2026-01-01', price: 20 }, { date: '2026-01-02', price: 0 }]);
    expect(out).toEqual({ '2026-01-01': 15 });
  });
});

describe('mergeCloses / coversWindow', () => {
  it('earlier series win, later ones fill the gaps', () => {
    expect(mergeCloses({ a: 1 }, { a: 2, b: 3 }, null)).toEqual({ a: 1, b: 3 });
    expect(mergeCloses(null, undefined)).toBeNull();
  });
  it('a series that stops early does not cover a position still held', () => {
    const s = { '2024-01-01': 1, '2026-06-29': 2 };
    expect(coversWindow(s, '2024-01-02', '2026-06-01')).toBe(true);
    expect(coversWindow(s, '2024-01-02', '2026-12-16')).toBe(false);
  });
});

describe('failure caching', () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    localStorage.clear();
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('an HTML page where Nasdaq JSON was expected (production without the /nasdaq route) is not cached as "not listed"', async () => {
    fetchMock.mockImplementation(async () => new Response('<!doctype html><html></html>', { status: 200, headers: { 'content-type': 'text/html' } }));
    expect(await nasdaqDailyHistory('AAPL', '2026-01-01', '2026-01-10')).toBeNull();
    fetchMock.mockImplementation(async () =>
      Response.json({ data: { tradesTable: { rows: [{ date: '01/09/2026', close: '$250.00' }] } } })
    );
    expect(await nasdaqDailyHistory('AAPL', '2026-01-01', '2026-01-10')).toEqual({ '2026-01-09': 250 });
  });

  it('Nasdaq saying "no data" for both asset classes is remembered for the day', async () => {
    fetchMock.mockImplementation(async () => Response.json({ data: null }));
    expect(await nasdaqDailyHistory('ZZZZ', '2026-01-01', '2026-01-10')).toBeNull();
    expect(await nasdaqDailyHistory('ZZZZ', '2026-01-01', '2026-01-10')).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(2); // second call served from the cache
  });

  it('a Binance network error is retried next time; "invalid symbol" is not', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('network'));
    expect(await binanceDailyHistory('TON', '2026-01-01')).toBeNull();
    fetchMock.mockResolvedValueOnce(Response.json([[Date.parse('2026-01-02'), '1', '1', '1', '1.5']]));
    expect(await binanceDailyHistory('TON', '2026-01-01')).toEqual({ '2026-01-02': 1.5 });

    fetchMock.mockResolvedValue(new Response('{"code":-1121}', { status: 400 }));
    await binanceDailyHistory('XCH', '2026-01-01');
    await binanceDailyHistory('XCH', '2026-01-01');
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('Gate history is read in 1000-day pages and parsed from [time, volume, close, …]', async () => {
    const calls: string[] = [];
    fetchMock.mockImplementation(async (url: string) => {
      calls.push(url);
      const from = Number(new URL(url).searchParams.get('from'));
      return Response.json([[String(from), '100', '0.85', '0.9', '0.8', '0.84', '120', 'true']]);
    });
    const out = await gateDailyHistoryAll('XCH', '2023-01-01');
    expect(calls.length).toBeGreaterThanOrEqual(2);
    expect(out!['2023-01-01']).toBe(0.85);
  });

  it('Gate "invalid currency pair" is not listed', async () => {
    fetchMock.mockResolvedValue(new Response('{"label":"INVALID_CURRENCY_PAIR"}', { status: 400 }));
    expect(await gateDailyHistoryAll('TON', '2023-01-01')).toBeNull();
  });
});
