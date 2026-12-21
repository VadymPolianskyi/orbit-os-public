import { describe, it, expect } from 'vitest';
import { monthResto, dailyExpectedVsActual } from './monthSelectors';
import { getCurrentYearMonth } from '../utils/dateUtils';
import type { MonthConfig, MonthlyEntry, MonthlySaving } from '../types';

// All amounts in centavos, matching the app's storage convention.
const R = (reais: number) => Math.round(reais * 100);

const now = getCurrentYearMonth();
const PAST = { year: now.year - 1, month: 1 };

let seq = 0;
function entry(over: Partial<MonthlyEntry> & { year: number; month: number }): MonthlyEntry {
  return {
    id: `e${seq++}`,
    categoryId: 'c1',
    name: 'item',
    plannedAmount: 0,
    isPaid: false,
    ...over,
  };
}

function saving(over: Partial<MonthlySaving> & { year: number; month: number }): MonthlySaving {
  return { id: `s${seq++}`, goalId: 'g1', plannedAmount: 0, isPaid: false, ...over };
}

describe('a salary that arrives in installments', () => {
  // The reported bug: R$60.000 planned, R$46.048,72 received so far,
  // R$34.205,49 of expenses and R$13.500 of savings planned. Resto showed
  // -R$1.656,77 — the partial receipt was being treated as the whole month's
  // income, understating it by exactly the R$13.951,28 still to come.
  const config: MonthConfig = {
    ...now,
    plannedSalary: R(60000),
    actualSalary: R(46048.72),
    receipts: [{ id: 'r1', date: `${now.year}-01-05`, amountBRL: R(46048.72) }],
  };
  const entries = [entry({ ...now, plannedAmount: R(34205.49) })];
  const savings = [saving({ ...now, plannedAmount: R(13500) })];
  const r = monthResto(config, entries, savings);

  it('counts the salary still due this month', () => {
    expect(r.salaryStillExpected).toBe(R(13951.28));
    expect(r.effectiveSalary).toBe(R(60000));
  });

  it('no longer reports a negative Resto for a month that is on plan', () => {
    expect(r.realResto).toBe(R(12294.51));
    expect(r.realResto).toBeGreaterThan(0);
  });

  it('agrees with the projected figure while nothing has diverged from plan', () => {
    // The documented intent: realResto starts equal to projectedResto and only
    // moves as actual amounts come in differing from their estimates.
    expect(r.realResto).toBe(r.projectedResto);
  });

  it('marked as fully received, the shortfall is final: nothing still expected', () => {
    const closed = monthResto({ ...config, salaryComplete: true }, entries, savings);
    expect(closed.salaryStillExpected).toBe(0);
    expect(closed.effectiveSalary).toBe(R(46048.72));
    expect(closed.realResto).toBe(R(12294.51) - R(13951.28));
  });
});

describe('salary treatment across the month boundary', () => {
  it('expects nothing more once the month is over, so a shortfall is real', () => {
    const config: MonthConfig = { ...PAST, plannedSalary: R(60000), actualSalary: R(46048.72) };
    const r = monthResto(config, [entry({ ...PAST, plannedAmount: R(34205.49) })], []);
    expect(r.salaryStillExpected).toBe(0);
    expect(r.effectiveSalary).toBe(R(46048.72));
    expect(r.realResto).toBe(R(46048.72) - R(34205.49));
  });

  it('does not inflate income when more was received than planned', () => {
    const config: MonthConfig = { ...now, plannedSalary: R(50000), actualSalary: R(55000) };
    const r = monthResto(config, [], []);
    expect(r.salaryStillExpected).toBe(0);
    expect(r.effectiveSalary).toBe(R(55000));
  });

  it('falls back to the plan when no receipt has been registered at all', () => {
    const config: MonthConfig = { ...now, plannedSalary: R(60000) };
    const r = monthResto(config, [entry({ ...now, plannedAmount: R(10000) })], []);
    expect(r.actualSalary).toBeUndefined();
    expect(r.salaryStillExpected).toBe(0); // nothing received yet, so nothing to top up
    expect(r.effectiveSalary).toBe(R(60000));
    expect(r.projectedResto).toBe(R(50000));
  });
});

describe('what Resto subtracts', () => {
  const base: MonthConfig = { ...now, plannedSalary: R(10000), actualSalary: R(10000) };

  it('uses the actual amount for a paid entry and the estimate for an unpaid one', () => {
    const entries = [
      entry({ ...now, plannedAmount: R(1000), actualAmount: R(1200), isPaid: true }),
      entry({ ...now, plannedAmount: R(500) }),
    ];
    const r = monthResto(base, entries, []);
    expect(r.paidOrPlanned).toBe(R(1700));
    expect(r.realResto).toBe(R(10000) - R(1700));
  });

  it('counts ad-hoc spending once, not twice', () => {
    const entries = [
      entry({ ...now, plannedAmount: R(1000) }),
      entry({ ...now, plannedAmount: R(300), isPaid: true, isQuickExpense: true }),
    ];
    const r = monthResto(base, entries, []);
    expect(r.quickSpent).toBe(R(300));
    expect(r.paidOrPlanned).toBe(R(1000)); // quick expense excluded from the board total
    expect(r.realResto).toBe(R(10000) - R(1000) - R(300));
  });

  it('leaves an ad-hoc expense charged to a credit card out of the debit total', () => {
    // Logging a card purchase via "Registrar gasto" must not reduce this
    // month's cash — the money leaves when the card bill is paid, and that
    // bill is its own entry. Without the card set, the same row does count.
    const onCard = [
      entry({ ...now, plannedAmount: R(800), isPaid: true, isQuickExpense: true, creditCardId: 'card1' }),
    ];
    const onDebit = [
      entry({ ...now, plannedAmount: R(800), isPaid: true, isQuickExpense: true }),
    ];
    expect(monthResto(base, onCard, []).quickSpent).toBe(0);
    expect(monthResto(base, onCard, []).realResto).toBe(R(10000));
    expect(monthResto(base, onDebit, []).quickSpent).toBe(R(800));
    expect(monthResto(base, onDebit, []).realResto).toBe(R(9200));
  });

  it('ignores credit-card rows, which are covered by the bill entry', () => {
    const entries = [
      entry({ ...now, plannedAmount: R(400), creditCardId: 'card1' }),
      entry({ ...now, plannedAmount: R(400), linkedCreditCardId: 'card1' }),
      entry({ ...now, plannedAmount: R(1000) }),
    ];
    expect(monthResto(base, entries, []).paidOrPlanned).toBe(R(1000));
  });

  it('subtracts savings, since that money is allocated away from spending', () => {
    const r = monthResto(base, [], [saving({ ...now, plannedAmount: R(2000) })]);
    expect(r.paidOrPlannedSavings).toBe(R(2000));
    expect(r.realResto).toBe(R(8000));
  });
});

describe('edge cases', () => {
  it('handles a missing month config without throwing', () => {
    const r = monthResto(undefined, [], []);
    expect(r.effectiveSalary).toBe(0);
    expect(r.hasSalary).toBe(false);
    expect(Number.isFinite(r.realResto)).toBe(true);
  });

  it('can still go genuinely negative when spending really exceeds income', () => {
    const config: MonthConfig = { ...now, plannedSalary: R(1000), actualSalary: R(1000) };
    const r = monthResto(config, [entry({ ...now, plannedAmount: R(2500) })], []);
    expect(r.realResto).toBe(R(-1500));
  });
});

describe('dailyExpectedVsActual on edge days', () => {
  const paid = (paidDate: string, over: Partial<MonthlyEntry> = {}) =>
    entry({ year: 2026, month: 2, plannedAmount: R(100), actualAmount: R(90), isPaid: true, paidDate, ...over });

  it('has one point per calendar day (Feb 2026 = 28, Feb 2028 = 29, Dec = 31)', () => {
    expect(dailyExpectedVsActual([], 2026, 2)).toHaveLength(28);
    expect(dailyExpectedVsActual([], 2028, 2)).toHaveLength(29);
    expect(dailyExpectedVsActual([], 2026, 12).at(-1)!.day).toBe(31);
  });

  it('puts payments on the first and last day of the month on those exact days', () => {
    const data = dailyExpectedVsActual([paid('2026-02-01'), paid('2026-02-28', { isQuickExpense: true })], 2026, 2);
    expect(data[0]).toEqual({ day: 1, expected: R(100), actual: R(90), avulso: 0 });
    expect(data[27]).toEqual({ day: 28, expected: 0, actual: 0, avulso: R(90) });
  });

  it('ignores unpaid entries, card-linked entries, other months and out-of-range days', () => {
    const data = dailyExpectedVsActual(
      [
        paid('2026-02-10', { isPaid: false }),
        paid('2026-02-10', { creditCardId: 'card' }),
        paid('2026-02-10', { month: 3 }),
        paid('2026-02-31'), // a malformed/mismatched date must not wrap into March
        paid('2026-02-00'),
        entry({ year: 2026, month: 2, isPaid: true, plannedAmount: R(5) }), // paid but no paidDate
      ],
      2026,
      2
    );
    expect(data.every((d) => d.expected === 0 && d.actual === 0 && d.avulso === 0)).toBe(true);
  });
});
