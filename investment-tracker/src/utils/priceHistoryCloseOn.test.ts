import { describe, it, expect } from 'vitest';
import { closeOn, type PriceSeries } from './priceHistory';

// Yahoo monthly bars: dated the 1st, close = that month's last close.
const series: PriceSeries = {
  currency: 'BRL',
  points: [
    ['2025-12-01', 100], // December's close (31 Dec)
    ['2026-01-01', 131], // January's close (31 Jan)
    ['2026-02-01', 131],
  ],
};

describe('closeOn', () => {
  it("doesn't put January's whole move on 4 January", () => {
    // closeAtOrBefore would say 131 (+31% in four days); interpolated it's 4/31 of the way.
    expect(closeOn(series, '2026-01-04', '2026-12-09')).toBeCloseTo(104, 6);
  });

  it('hits the month-end close exactly', () => {
    expect(closeOn(series, '2025-12-31', '2026-12-09')).toBe(100);
    expect(closeOn(series, '2026-01-31', '2026-12-09')).toBe(131);
  });

  it('is undefined before the series starts and flat after it ends', () => {
    expect(closeOn(series, '2025-11-30', '2026-12-09')).toBeUndefined();
    expect(closeOn(series, '2026-06-01', '2026-12-09')).toBe(131);
  });

  it("places the running month's bar at today, not at its month-end", () => {
    // Fetched on 10 Feb: the Feb bar is the price on 10 Feb.
    const running: PriceSeries = { currency: 'BRL', points: [['2026-01-01', 100], ['2026-02-01', 110]] };
    expect(closeOn(running, '2026-02-10', '2026-02-10')).toBe(110);
    expect(closeOn(running, '2026-02-05', '2026-02-10')).toBeCloseTo(100 + 10 * (5 / 10), 6);
  });
});
