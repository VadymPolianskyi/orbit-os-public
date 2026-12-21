import { describe, it, expect } from 'vitest';
import { monthlyStats, notableMonths } from './monthlyStats';
import type { MonthlyByClassPoint } from './portfolioSelectors';

const rows = [
  { month: '2026-01', Cash: 100, Crypto: -40 },
  { month: '2026-03', Cash: 300 },
] as MonthlyByClassPoint[];

describe('monthlyStats', () => {
  it('totals, inflow/outflow and the average over calendar months (empty ones included)', () => {
    const s = monthlyStats(rows);
    expect(s.net).toBe(360);
    expect(s.inflow).toBe(400);
    expect(s.outflow).toBe(-40);
    expect(s.months).toBe(3);
    expect(s.avgPerMonth).toBe(120);
    expect(s.best).toEqual({ month: '2026-03', net: 300 });
    expect(s.worst).toEqual({ month: '2026-01', net: 60 });
  });
  it('per class totals sorted by size, shares sum to 1', () => {
    const s = monthlyStats(rows);
    expect(s.byClass.map((c) => c.cls)).toEqual(['Cash', 'Crypto']);
    expect(s.byClass.reduce((a, c) => a + c.share, 0)).toBeCloseTo(1);
  });
  it('empty input is all zeros', () => {
    expect(monthlyStats([]).months).toBe(0);
    expect(notableMonths([])).toEqual([]);
  });
  it('notableMonths picks the biggest', () => {
    expect(notableMonths(rows, 1)).toEqual(['2026-03']);
  });
});
