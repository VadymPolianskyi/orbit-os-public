import { describe, it, expect } from 'vitest';
import { peakMonth, risingCategory, spendingYear } from './spendingYear';
import type { CreditCard, MonthlyEntry } from '../types';

const TODAY = { year: 2026, month: 8 };
let seq = 0;
function paid(month: number, categoryId: string, amount: number, over: Partial<MonthlyEntry> = {}): MonthlyEntry {
  return { id: `e${seq++}`, year: 2026, month, categoryId, name: 'item', plannedAmount: amount, actualAmount: amount, isPaid: true, ...over };
}

describe('spendingYear', () => {
  it('ranks categories and averages over finished months only', () => {
    const y = spendingYear([paid(1, 'casa', 300), paid(2, 'casa', 500), paid(2, 'lazer', 100), paid(8, 'casa', 100)], 2026, TODAY);
    expect(y.basis).toBe('real');
    expect(y.rows.map((r) => [r.categoryId, r.total])).toEqual([['casa', 900], ['lazer', 100]]);
    expect(y.rows[0].share).toBeCloseTo(0.9);
    expect(y.averageMonths).toEqual([0, 1]); // August is still running
    expect(y.average).toBe(450);
  });

  it('counts a card bill only for the part no logged charge explains', () => {
    const cards = [{ id: 'nu', name: 'Nubank', color: '#000', closingDay: 26, dueDay: 4 } as unknown as CreditCard];
    const y = spendingYear(
      [
        paid(3, 'comida', 400, { creditCardId: 'nu', isQuickExpense: true, paidDate: '2026-03-10' }),
        paid(4, 'dividas', 1000, { name: 'Fatura Nubank', paysCardId: 'nu' }),
      ],
      2026,
      TODAY,
      cards,
    );
    expect(y.total).toBe(1000);
    expect(y.rows.map((r) => [r.categoryId, r.total])).toEqual([['dividas', 600], ['comida', 400]]);
  });

  it('shows the plan for a year with nothing spent yet', () => {
    const y = spendingYear([paid(1, 'casa', 300, { year: 2027, isPaid: false, actualAmount: undefined })], 2027, TODAY);
    expect(y.basis).toBe('planned');
    expect(y.total).toBe(300);
  });

  it('keeps an unpaid category in the list, at zero, so it can still be filtered', () => {
    const y = spendingYear([paid(1, 'casa', 300), paid(9, 'viagem', 900, { isPaid: false, actualAmount: undefined })], 2026, TODAY);
    const viagem = y.rows.find((r) => r.categoryId === 'viagem')!;
    expect(viagem.total).toBe(0);
    expect(viagem.plannedMonthly[8]).toBe(900);
  });
});

describe('insights', () => {
  const months = [1, 2, 3, 4, 5, 6];
  const flat = months.map((m) => paid(m, 'casa', 1000));

  it('names the most expensive month and what drove it', () => {
    const y = spendingYear([...flat, paid(5, 'viagem', 600)], 2026, TODAY);
    expect(peakMonth(y)).toEqual({ month: 5, total: 1600, above: 500, driver: { categoryId: 'viagem', above: 500 } });
  });

  it('has no peak in a flat year or a single month', () => {
    expect(peakMonth(spendingYear(flat, 2026, TODAY))).toBeNull();
    expect(peakMonth(spendingYear([flat[0]], 2026, TODAY))).toBeNull();
  });

  it('finds the category growing most, 3 finished months against the 3 before', () => {
    const y = spendingYear([...flat, ...months.map((m) => paid(m, 'comida', m > 3 ? 500 : 200)), paid(8, 'lazer', 9000)], 2026, TODAY);
    expect(risingCategory(y)).toEqual({ categoryId: 'comida', increase: 300, before: 200, now: 500 });
  });

  it('says nothing about growth with under 6 finished months', () => {
    expect(risingCategory(spendingYear(flat.slice(0, 5), 2026, TODAY))).toBeNull();
  });
});
