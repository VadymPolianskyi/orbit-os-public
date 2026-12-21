import { describe, it, expect } from 'vitest';
import { usdSalaryUpdates, usdToBRLCentavos } from './usdSalary';
import type { MonthConfig } from '../types';

const NOW = { year: 2027, month: 3 };
const rate = (brlPerUsd: number) => ({ brlPerUsd, asOf: '2027-03-10T12:00:00Z' });

describe('usdToBRLCentavos', () => {
  it('converts US cents to BRL centavos', () => {
    expect(usdToBRLCentavos(100_000, 5.5)).toBe(550_000); // US$ 1.000 → R$ 5.500
  });
});

describe('usdSalaryUpdates', () => {
  it('does nothing while the dollar salary is off or there is no rate', () => {
    expect(usdSalaryUpdates([], 0, rate(5), NOW)).toEqual([]);
    expect(usdSalaryUpdates([], 100_000, null, NOW)).toEqual([]);
    expect(usdSalaryUpdates([], 100_000, rate(0), NOW)).toEqual([]);
  });

  it('creates the current month when it has no config yet', () => {
    expect(usdSalaryUpdates([], 100_000, rate(5.25), NOW)).toEqual([
      { year: 2027, month: 3, plannedSalary: 525_000, plannedSalaryUSD: 100_000, plannedRate: 5.25 },
    ]);
  });

  it('updates the current and later months, never past ones', () => {
    const configs: MonthConfig[] = [
      { year: 2027, month: 2, plannedSalary: 400_000 },
      { year: 2027, month: 3, plannedSalary: 400_000, actualSalary: 200_000 },
      { year: 2027, month: 5, plannedSalary: 400_000 },
    ];
    const updates = usdSalaryUpdates(configs, 100_000, rate(5), NOW);
    expect(updates.map((u) => `${u.year}-${u.month}`)).toEqual(['2027-3', '2027-5']);
    expect(updates.every((u) => u.plannedSalary === 500_000)).toBe(true);
  });

  it('ignores a rate move worth less than R$ 1, so a refresh does not rewrite the month', () => {
    const configs: MonthConfig[] = [{ year: 2027, month: 3, plannedSalary: 500_000, plannedSalaryUSD: 100_000, plannedRate: 5 }];
    expect(usdSalaryUpdates(configs, 100_000, rate(5.00005), NOW)).toEqual([]);
    expect(usdSalaryUpdates(configs, 100_000, rate(5.1), NOW)).toHaveLength(1);
  });

  it('rewrites when the dollar salary itself changed, even at the same BRL figure', () => {
    const configs: MonthConfig[] = [{ year: 2027, month: 3, plannedSalary: 500_000 }];
    expect(usdSalaryUpdates(configs, 100_000, rate(5), NOW)).toHaveLength(1);
  });
});
