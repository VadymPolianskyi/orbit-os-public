// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { fetchFxRateToUSD, __resetLatestFxCache } from './fxRates';

const CACHE_KEY = 'investment-fx-rate-cache';

function mockFeed(rateFor: (url: string) => number) {
  const fetchMock = vi.fn(async (url: string) => ({
    ok: true,
    status: 200,
    json: async () => {
      const cur = url.match(/currencies\/(\w+)\.json/)![1];
      return { [cur]: { usd: rateFor(url) } };
    },
  }));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

describe('fetchFxRateToUSD', () => {
  beforeEach(() => {
    localStorage.clear();
    __resetLatestFxCache();
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-09-22T12:00:00Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('returns 1 for USD/USDT without fetching', async () => {
    const fetchMock = mockFeed(() => 0.5);
    expect(await fetchFxRateToUSD('USD', '2026-09-22')).toBe(1);
    expect(await fetchFxRateToUSD('USDT', '2020-01-01')).toBe(1);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejects currencies with no lookup', async () => {
    await expect(fetchFxRateToUSD('JPY', '2026-01-01')).rejects.toThrow(/No FX lookup/);
  });

  it('persists dated lookups to localStorage and never re-fetches them', async () => {
    const fetchMock = mockFeed(() => 0.18);
    expect(await fetchFxRateToUSD('BRL', '2025-01-10')).toBe(0.18);
    expect(fetchMock.mock.calls[0][0]).toContain('@2025-01-10/');
    expect(JSON.parse(localStorage.getItem(CACHE_KEY)!)).toEqual({ 'BRL:2025-01-10': 0.18 });
    vi.advanceTimersByTime(24 * 60 * 60_000);
    expect(await fetchFxRateToUSD('BRL', '2025-01-10')).toBe(0.18);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('never writes a "latest" rate to localStorage', async () => {
    mockFeed(() => 0.19);
    expect(await fetchFxRateToUSD('BRL', '2026-09-22')).toBe(0.19);
    const stored = JSON.parse(localStorage.getItem(CACHE_KEY) ?? '{}');
    expect(Object.keys(stored).some((k) => k.endsWith(':latest'))).toBe(false);
  });

  it('caches "latest" in memory for 10 minutes, then re-fetches', async () => {
    let rate = 0.19;
    const fetchMock = mockFeed(() => rate);
    expect(await fetchFxRateToUSD('BRL', '2026-09-22')).toBe(0.19);
    rate = 0.2;
    vi.advanceTimersByTime(9 * 60_000);
    // Future dates also resolve to 'latest' and share the same entry.
    expect(await fetchFxRateToUSD('BRL', '2026-12-31')).toBe(0.19);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(2 * 60_000);
    expect(await fetchFxRateToUSD('BRL', '2026-09-22')).toBe(0.2);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1][0]).toContain('@latest/');
  });

  it('ignores and purges a stale ":latest" entry left in localStorage by older builds', async () => {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ 'BRL:latest': 0.1, 'EUR:2024-05-01': 1.08 }));
    const fetchMock = mockFeed(() => 0.19);
    expect(await fetchFxRateToUSD('BRL', '2026-09-22')).toBe(0.19);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(JSON.parse(localStorage.getItem(CACHE_KEY)!)).toEqual({ 'EUR:2024-05-01': 1.08 });
  });

  it('does not cache failed lookups', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 503, json: async () => ({}) })));
    await expect(fetchFxRateToUSD('EUR', '2026-09-22')).rejects.toThrow(/HTTP 503/);
    const fetchMock = mockFeed(() => 1.1);
    expect(await fetchFxRateToUSD('EUR', '2026-09-22')).toBe(1.1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
