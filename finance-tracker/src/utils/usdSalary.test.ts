import { describe, it, expect } from 'vitest';
import { salaryUSDPerMonth, usdSalaryUpdates, usdToBRLCentavos } from './usdSalary';
import type { MonthConfig } from '../types';

const NOW = { year: 2027, month: 3 };
const rate = (brlPerUsd: number) => ({ brlPerUsd, asOf: '2027-03-10T12:00:00Z' });

describe('usdToBRLCentavos', () => {
  it('converts US cents to BRL centavos', () => {
    expect(usdToBRLCentavos(100_000, 5.5)).toBe(550_000); // US$ 1.000 → R$ 5.500
  });
});

describe('usdSalaryUpdates', () => {
  it('does nothing without a month in dollars or without a rate', () => {
    const configs: MonthConfig[] = [{ year: 2027, month: 3, plannedSalary: 0, plannedSalaryUSD: 100_000 }];
    expect(usdSalaryUpdates([], rate(5), NOW)).toEqual([]);
    expect(usdSalaryUpdates([{ year: 2027, month: 3, plannedSalary: 400_000 }], rate(5), NOW)).toEqual([]);
    expect(usdSalaryUpdates(configs, null, NOW)).toEqual([]);
    expect(usdSalaryUpdates(configs, rate(0), NOW)).toEqual([]);
  });

  it('each month follows the rate with its own dollars', () => {
    const configs: MonthConfig[] = [
      { year: 2027, month: 3, plannedSalary: 1, plannedSalaryUSD: 800_000 },
      { year: 2027, month: 4, plannedSalary: 1, plannedSalaryUSD: 900_000 },
      { year: 2027, month: 5, plannedSalary: 400_000 },
    ];
    expect(usdSalaryUpdates(configs, rate(5), NOW)).toEqual([
      { year: 2027, month: 3, plannedSalary: 4_000_000, plannedRate: 5 },
      { year: 2027, month: 4, plannedSalary: 4_500_000, plannedRate: 5 },
    ]);
  });

  it('never touches past months', () => {
    const configs: MonthConfig[] = [{ year: 2027, month: 2, plannedSalary: 400_000, plannedSalaryUSD: 100_000, plannedRate: 4 }];
    expect(usdSalaryUpdates(configs, rate(5), NOW)).toEqual([]);
  });

  it('ignores a rate move worth less than R$ 1, so a refresh does not rewrite the month', () => {
    const configs: MonthConfig[] = [{ year: 2027, month: 3, plannedSalary: 500_000, plannedSalaryUSD: 100_000, plannedRate: 5 }];
    expect(usdSalaryUpdates(configs, rate(5.00005), NOW)).toEqual([]);
    expect(usdSalaryUpdates(configs, rate(5.1), NOW)).toHaveLength(1);
  });
});

describe('salaryUSDPerMonth (the old single dollar salary → each month its own)', () => {
  it('changes nothing when it was off', () => {
    const configs: MonthConfig[] = [{ year: 2027, month: 3, plannedSalary: 400_000 }];
    expect(salaryUSDPerMonth(configs, 0, NOW)).toBe(configs);
    expect(salaryUSDPerMonth(configs, undefined, NOW)).toBe(configs);
  });

  it('gives it to the current and later months without dollars of their own, creating the current one', () => {
    const configs: MonthConfig[] = [
      { year: 2027, month: 2, plannedSalary: 400_000 },
      { year: 2027, month: 4, plannedSalary: 400_000 },
      { year: 2027, month: 5, plannedSalary: 4_000_000, plannedSalaryUSD: 800_000, plannedRate: 5 },
    ];
    expect(salaryUSDPerMonth(configs, 100_000, NOW)).toEqual([
      configs[0],
      { ...configs[1], plannedSalaryUSD: 100_000 },
      configs[2],
      { year: 2027, month: 3, plannedSalary: 0, plannedSalaryUSD: 100_000 },
    ]);
  });
});
