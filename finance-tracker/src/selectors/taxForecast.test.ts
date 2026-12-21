import { describe, it, expect } from 'vitest';
import { forecastRate, backtestRates, type RatePoint } from './taxForecast';

const at = (month: number) => 2026 * 12 + month;
const series = (rates: number[], from = 2): RatePoint[] => rates.map((rate, i) => ({ at: at(from + i), rate }));

describe('forecastRate', () => {
  it('is null with no history, and the single paid rate with one point', () => {
    expect(forecastRate([], at(3))).toBeNull();
    expect(forecastRate(series([0.05]), at(5))!.rate).toBeCloseTo(0.05);
  });

  it('ignores history at or after the target month', () => {
    expect(forecastRate(series([0.04, 0.09]), at(3))!.rate).toBeCloseTo(0.04);
  });

  it('never goes below the last paid rate, even after a dip in the history', () => {
    const f = forecastRate(series([0.05, 0.055, 0.052]), at(5))!;
    expect(f.floor).toBeCloseTo(0.052);
    expect(f.rate).toBeGreaterThanOrEqual(0.052);
  });

  it('keeps climbing on a steadily rising history, more the further out it looks', () => {
    const history = series([0.048, 0.049, 0.05, 0.051, 0.052, 0.053]);
    const next = forecastRate(history, at(8))!;
    const later = forecastRate(history, at(12))!;
    expect(next.trend).toBeGreaterThan(0);
    expect(next.rate).toBeGreaterThan(0.053);
    expect(later.rate).toBeGreaterThan(next.rate);
  });

  it('stays put on a flat history', () => {
    const f = forecastRate(series([0.05, 0.05, 0.05, 0.05, 0.05]), at(10))!;
    expect(f.rate).toBeCloseTo(0.05);
    expect(f.trend).toBe(0);
  });

  it('corrects upward when recent forecasts kept landing low', () => {
    // Steps up faster than any smoothing can follow: each guia beat its forecast.
    const f = forecastRate(series([0.04, 0.04, 0.04, 0.042, 0.045, 0.049]), at(8))!;
    expect(f.bias).toBeGreaterThan(0);
    expect(f.bias).toBeLessThanOrEqual(0.05);
  });
});

describe('backtestRates', () => {
  it('predicts each point from the ones before it only, skipping the first', () => {
    const bt = backtestRates(series([0.05, 0.05, 0.06]));
    expect(bt.map((b) => b.at)).toEqual([at(3), at(4)]);
    expect(bt[0]).toMatchObject({ predicted: 0.05, error: 0 });
    expect(bt[1].predicted).toBeCloseTo(0.05);
    expect(bt[1].error).toBeCloseTo(-1 / 6);
  });
});
