// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadMarketMood, moodAgo, moodBand, parseCryptoMood, stockMood } from './marketMood';

const day = (i: number) => new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10);
const series = (f: (i: number) => number, n = 260) => Array.from({ length: n }, (_, i) => ({ date: day(i), close: f(i) }));

describe('stockMood', () => {
  it('reads a crash with a VIX spike as fear, and a calm rally as greed', () => {
    const crash = stockMood(series((i) => (i < 250 ? 100 + (i % 7) : 80)), series((i) => (i < 250 ? 15 + (i % 3) : 45)));
    const rally = stockMood(series((i) => (i < 250 ? 100 + (i % 7) : 130)), series((i) => (i < 250 ? 15 + (i % 3) : 11)));
    expect(crash[crash.length - 1].value).toBeLessThan(25);
    expect(rally[rally.length - 1].value).toBeGreaterThan(75);
  });
  it('says nothing without enough history', () => {
    expect(stockMood(series(() => 100, 150), series(() => 15, 150))).toEqual([]);
  });
});

describe('parseCryptoMood', () => {
  it('sorts oldest first and drops junk', () => {
    expect(parseCryptoMood({ data: [{ value: '20', timestamp: '1767312000' }, { value: 'x', timestamp: '1' }, { value: '30', timestamp: '1767225600' }] })).toEqual([{ date: '2026-01-01', value: 30 }, { date: '2026-01-02', value: 20 }]);
    expect(parseCryptoMood(null)).toEqual([]);
  });
});

describe('moodBand and moodAgo', () => {
  it('names the bands and looks back over a weekend', () => {
    expect([10, 30, 50, 70, 90].map(moodBand)).toEqual(['extremeFear', 'fear', 'neutral', 'greed', 'extremeGreed']);
    const points = [{ date: '2026-01-02', value: 40 }, { date: '2026-01-10', value: 60 }];
    expect(moodAgo(points, 7)).toBe(40); // Jan 3 was a Saturday: Friday's figure
    expect(moodAgo(points, 30)).toBeNull();
  });
});

describe('loadMarketMood', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.unstubAllGlobals());
  it('gives empty lists, not an error, when every source is down', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline'); }));
    expect(await loadMarketMood()).toEqual({ crypto: [], stocks: [] });
    expect(localStorage.length).toBe(0);
  });
});
