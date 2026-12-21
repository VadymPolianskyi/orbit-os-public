// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { awesomeUrl, fetchFxQuotes, newerQuote, parseAwesome, parseFallback, type FxQuote } from './liveFxQuotes';

const NOW = 1793708600_000; // 2026-11-03 09:23 BRT

describe('parseAwesome', () => {
  it('reads bid, day change and quote time', () => {
    const res = parseAwesome(
      {
        USDBRL: { bid: '5.4922', ask: '5.4928', pctChange: '1.022694', timestamp: '1793708510' },
        USDUAH: { bid: '44.408154', ask: '47.14453', pctChange: '-0.06', timestamp: '1793703928' },
      },
      NOW,
    );
    expect(res.USDBRL).toEqual({ pair: 'USDBRL', rate: 5.4922, pctChange: 1.022694, quotedAt: 1793708510_000, live: true });
    // bid, not the wide retail ask
    expect(res.USDUAH?.rate).toBe(44.408154);
  });

  it('does not call an old quote live (the stale-CDN case)', () => {
    // Monday 17:04 close, served by the CDN on Tuesday morning.
    const res = parseAwesome({ USDBRL: { bid: '5.4366', pctChange: '-0.05', timestamp: '1793649844' } }, NOW);
    expect(res.USDBRL?.rate).toBe(5.4366);
    expect(res.USDBRL?.live).toBe(false);
  });

  it('skips a pair with a missing or non-positive rate', () => {
    expect(parseAwesome({ USDBRL: { bid: '0' }, USDUAH: { bid: 'abc' } })).toEqual({});
    expect(parseAwesome(null)).toEqual({});
    expect(parseAwesome({ status: 429, message: 'limit' })).toEqual({});
  });

  it('asks for one pair per URL, never the combined form', () => {
    expect(awesomeUrl('USDBRL')).toMatch(/\/json\/last\/USD-BRL$/);
    expect(awesomeUrl('USDUAH', 42)).toMatch(/\/json\/last\/USD-UAH\?t=42$/);
  });
});

describe('parseFallback', () => {
  it('reads daily rates, dated by the feed, never live', () => {
    const res = parseFallback({ date: '2026-11-02', usd: { brl: 5.4387, uah: 45.41 } }, NOW);
    expect(res.USDBRL).toEqual({ pair: 'USDBRL', rate: 5.4387, pctChange: null, quotedAt: Date.parse('2026-11-02T12:00:00Z'), live: false });
    expect(res.USDUAH?.rate).toBe(45.41);
  });

  it('returns nothing for a malformed payload', () => {
    expect(parseFallback({}, 0)).toEqual({});
    expect(parseFallback(null, 0)).toEqual({});
  });
});

describe('newerQuote', () => {
  const q = (rate: number, quotedAt: number): FxQuote => ({ pair: 'USDBRL', rate, pctChange: null, quotedAt, live: false });
  it('keeps whichever was quoted later', () => {
    expect(newerQuote(q(5.49, 2), q(5.43, 1))?.rate).toBe(5.49);
    expect(newerQuote(q(5.43, 1), q(5.49, 2))?.rate).toBe(5.49);
    expect(newerQuote(undefined, q(5.49, 2))?.rate).toBe(5.49);
    expect(newerQuote(undefined, undefined)).toBeUndefined();
  });
});

describe('fetchFxQuotes', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('retries past the CDN cache when the cached answer is old, and keeps the newer quote', async () => {
    vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
    const calls: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => {
      calls.push(url);
      const body = url.includes('USD-BRL')
        ? url.includes('?t=')
          ? { USDBRL: { bid: '5.4922', pctChange: '1.02', timestamp: '1793708510' } }
          : { USDBRL: { bid: '5.4366', pctChange: '-0.05', timestamp: '1793649844' } } // stale CDN copy
        : { USDUAH: { bid: '44.408154', pctChange: '-0.06', timestamp: String(NOW / 1000 - 60) } };
      return new Response(JSON.stringify(body));
    });
    const quotes = await fetchFxQuotes();
    expect(quotes.USDBRL).toMatchObject({ rate: 5.4922, live: true });
    expect(quotes.USDUAH).toMatchObject({ rate: 44.408154, live: true });
    // UAH was fresh on the first try, so only BRL went past the cache.
    expect(calls.filter((u) => u.includes('?t='))).toHaveLength(1);
    expect(calls.every((u) => !u.includes(','))).toBe(true);
  });
});
