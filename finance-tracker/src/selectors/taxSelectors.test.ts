import { describe, it, expect } from 'vitest';
import { incomeMonthFor, paymentMonthFor, taxRateForMonth, predictTaxAmount, yearlyTaxSummary, monthlyIncome, taxPredictionAccuracy, meanPredictionError } from './taxSelectors';
import type { MonthConfig, MonthlyEntry } from '../types';

const R = (reais: number) => Math.round(reais * 100);
const CAT = 'cat-impostos';
let seq = 0;
const tax = (over: Partial<MonthlyEntry> & { year: number; month: number }): MonthlyEntry => ({
  id: `t${seq++}`, categoryId: CAT, name: 'Receita Federal', plannedAmount: 0, isPaid: false, ...over,
});
const cfg = (year: number, month: number, plannedSalary: number, actualSalary?: number): MonthConfig => ({ year, month, plannedSalary, actualSalary });

describe('income/payment month (DAS paid a month in arrears)', () => {
  it('crosses the year edge both ways', () => {
    expect(incomeMonthFor(2026, 1)).toEqual({ year: 2025, month: 12 });
    expect(incomeMonthFor(2026, 7)).toEqual({ year: 2026, month: 6 });
    expect(paymentMonthFor(2025, 12)).toEqual({ year: 2026, month: 1 });
    expect(paymentMonthFor(2026, 6)).toEqual({ year: 2026, month: 7 });
  });

  it('are inverses for every month', () => {
    for (let m = 1; m <= 12; m++) {
      const p = paymentMonthFor(2026, m);
      expect(incomeMonthFor(p.year, p.month)).toEqual({ year: 2026, month: m });
    }
  });

  it('monthlyIncome prefers actual over planned salary', () => {
    expect(monthlyIncome(cfg(2026, 1, R(100), R(80)))).toBe(R(80));
    expect(monthlyIncome(cfg(2026, 1, R(100)))).toBe(R(100));
    expect(monthlyIncome(undefined)).toBe(0);
  });
});

describe('taxRateForMonth', () => {
  it('falls back to 5% with no payment history', () => {
    expect(taxRateForMonth([], [], CAT, 'Receita Federal', 2026, 3)).toBe(0.05);
  });

  it('never forecasts below the last paid rate, and never falls month over month', () => {
    // The reported bug: Set paid 5,3%, yet Out/Nov/Dez were forecast at 5,2% —
    // the old 3-month average dragged in rates the user had already outgrown.
    // The user's real 2026 incomes and guias:
    const incomes = [40961.18, 38611.17, 38959.53, 38171, 45166.49, 46382.62, 42180.82, 111263.03, 48441.56];
    const guias = [1978.02, 1872.12, 1952.07, 1965.64, 2321.93, 2378.15, 2167.78, 5703.9, 2589.67];
    const configs = [...incomes.map((v, i) => cfg(2026, i + 1, R(v))), cfg(2026, 10, R(52119)), cfg(2026, 11, R(44604.19))];
    const entries = guias.map((g, i) => tax({ year: 2026, month: i + 2, isPaid: true, actualAmount: R(g) }));
    const lastPaid = R(2589.67) / R(48441.56);

    const forecasts = [11, 12, 13, 14, 15].map((pay) =>
      taxRateForMonth(entries, configs, CAT, 'Receita Federal', pay > 12 ? 2027 : 2026, pay > 12 ? pay - 12 : pay)
    );
    expect(forecasts[0]).toBeGreaterThanOrEqual(lastPaid);
    for (let i = 1; i < forecasts.length; i++) expect(forecasts[i]).toBeGreaterThanOrEqual(forecasts[i - 1]);
  });

  it('reads actual ÷ income of PAID guias before the target only, using the income month', () => {
    const configs = [cfg(2025, 12, R(10000)), cfg(2026, 1, R(20000))];
    const entries = [
      tax({ year: 2026, month: 1, isPaid: true, actualAmount: R(400) }), // Dec 2025 income → 4%
      tax({ year: 2026, month: 2, isPaid: true, plannedAmount: R(1200) }), // Jan income → 6%
      tax({ year: 2026, month: 3, isPaid: false, plannedAmount: R(99999) }), // unpaid — ignored
      tax({ year: 2026, month: 2, isPaid: true, actualAmount: R(1), categoryId: 'other' }), // other category — ignored
    ];
    // Only history strictly before the target month counts.
    expect(taxRateForMonth(entries, configs, CAT, 'Receita Federal', 2026, 2)).toBeCloseTo(0.04);
    expect(taxRateForMonth(entries, configs, CAT, 'Receita Federal', 2026, 3)).toBeGreaterThanOrEqual(0.06);
  });
});

describe('taxPredictionAccuracy', () => {
  it('backtests every paid guia after the first against what was paid, and keeps the number shown back then', () => {
    const configs = [1, 2, 3, 4].map((m) => cfg(2026, m, R(10000)));
    const entries = [
      tax({ id: 'jan', year: 2026, month: 2, isPaid: true, actualAmount: R(500) }),
      tax({ id: 'feb', year: 2026, month: 3, isPaid: true, actualAmount: R(500) }),
      tax({ id: 'mar', year: 2026, month: 4, isPaid: true, isTaxPrediction: true, plannedAmount: R(480), actualAmount: R(520) }),
    ];
    const acc = taxPredictionAccuracy(entries, configs, CAT, 'Receita Federal');
    expect(acc.has('jan')).toBe(false); // nothing to learn from yet
    expect(acc.get('feb')).toMatchObject({ predicted: R(500), error: 0 });
    expect(acc.get('mar')!.predicted).toBe(R(500));
    expect(acc.get('mar')!.error).toBeCloseTo(-20 / 520);
    expect(acc.get('mar')!.recordedPrediction).toBe(R(480));
    expect(meanPredictionError(acc.values())).toBeCloseTo((0 + 20 / 520) / 2);
    expect(meanPredictionError([])).toBeNull();
  });
});

describe('predictTaxAmount', () => {
  it('previous month income × rate; 0 when there is no income', () => {
    const configs = [cfg(2025, 12, R(10000))];
    expect(predictTaxAmount([], configs, CAT, 'Receita Federal', 2026, 1)).toBe(R(500));
    expect(predictTaxAmount([], configs, CAT, 'Receita Federal', 2026, 2)).toBe(0);
  });

  it('scales with each month own income — two months never predict the same amount', () => {
    // The reported bug: Set/Out/Nov all showed R$2.048,24 while their incomes
    // were 48.441,56 / 52.000 / 41.000. The prediction is a rate on income, so
    // different incomes have to give different amounts.
    const configs = [cfg(2026, 9, R(48441.56)), cfg(2026, 10, R(52000)), cfg(2026, 11, R(41000))];
    const paid = [tax({ year: 2026, month: 9, isPaid: true, actualAmount: R(500) })];
    const forIncomeMonth = (m: number) =>
      predictTaxAmount(paid, configs, CAT, 'Receita Federal', ...[m === 12 ? 2027 : 2026, (m % 12) + 1] as [number, number]);
    const [sep, oct, nov] = [9, 10, 11].map(forIncomeMonth);
    expect(new Set([sep, oct, nov]).size).toBe(3);
    expect(oct).toBeGreaterThan(sep); // October earned more
    expect(nov).toBeLessThan(sep); // November earned less
  });
});

describe('yearlyTaxSummary', () => {
  it('keys rows by income month, reading the entry dated the month after (Dec → next Jan)', () => {
    const configs = [cfg(2026, 12, R(10000)), cfg(2026, 6, R(20000))];
    const entries = [
      tax({ year: 2027, month: 1, plannedAmount: R(500), isTaxPrediction: true }),
      tax({ year: 2026, month: 7, isPaid: true, plannedAmount: R(1000), actualAmount: R(900) }),
      { ...tax({ year: 2026, month: 6, plannedAmount: R(300) }), name: 'Contador', categoryId: 'cat-dividas' },
    ];
    const rows = yearlyTaxSummary(entries, configs, CAT, 2026);
    expect(rows).toHaveLength(12);
    expect(rows[11].amounts['Receita Federal']).toMatchObject({ amount: R(500), isPrediction: true, isPaid: false, paidYear: 2027, paidMonth: 1 });
    expect(rows[11].rate).toBeCloseTo(0.05);
    expect(rows[5]).toMatchObject({ income: R(20000), total: R(900) });
    expect(rows[5].contador).toMatchObject({ amount: R(300), paidMonth: 6 });
    expect(rows[5].total).toBe(R(900)); // Contador is context only, never in the total
    expect(rows[0]).toMatchObject({ income: 0, total: 0, rate: 0 });
  });
});
