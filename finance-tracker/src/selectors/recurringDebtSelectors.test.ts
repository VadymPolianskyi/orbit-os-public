import { describe, it, expect } from 'vitest';
import { isDebtCategory, templateYearlyCost, recurringDebtsSummary } from './recurringDebtSelectors';
import type { MonthlyEntry, SpendingTemplate } from '../types';

const tpl = (over: Partial<SpendingTemplate> = {}): SpendingTemplate => ({
  id: 't1', categoryId: 'cat-dividas', name: 'Terreno', plannedAmount: 50000,
  isRecurring: true, recurringMonths: [], recurringYears: [], ...over,
});

const entry = (over: Partial<MonthlyEntry>): MonthlyEntry => ({
  id: Math.random().toString(36), year: 2026, month: 1, templateId: 't1', categoryId: 'cat-dividas',
  name: 'Terreno', plannedAmount: 50000, isPaid: false, ...over,
} as MonthlyEntry);

describe('isDebtCategory', () => {
  it('matches the seed id and the name, with or without accent', () => {
    expect(isDebtCategory({ id: 'cat-dividas', name: 'X' })).toBe(true);
    expect(isDebtCategory({ id: 'abc', name: 'Dívidas' })).toBe(true);
    expect(isDebtCategory({ id: 'abc', name: 'dividas' })).toBe(true);
    expect(isDebtCategory({ id: 'cat-casa', name: 'Casa' })).toBe(false);
  });
});

describe('templateYearlyCost', () => {
  it('honours skipped months, per-month amounts, per-year months and recurringYears', () => {
    const t = tpl({
      skippedMonths: { 2026: [7] },
      monthlyAmounts: { 2026: { 1: 100000 } },
      recurringMonthsByYear: { 2027: [1, 2] },
      recurringYears: [2026, 2027],
    });
    expect(templateYearlyCost(t, 2026)).toBe(100000 + 10 * 50000);
    expect(templateYearlyCost(t, 2027)).toBe(2 * 50000);
    expect(templateYearlyCost(t, 2028)).toBe(0);
  });
});

describe('recurringDebtsSummary', () => {
  it('sums paid (including partial) and remaining, preferring an edited entry amount', () => {
    const entries = [
      entry({ month: 1, isPaid: true, actualAmount: 50000 }),
      entry({ month: 2, plannedAmount: 80000, isPaid: false, actualAmount: 30000 }),
      entry({ month: 1, year: 2025, isPaid: true }), // other year
    ];
    const s = recurringDebtsSummary([tpl()], entries, 2026, 2);
    expect(s.yearly).toBe(50000 * 11 + 80000);
    expect(s.paid).toBe(80000);
    expect(s.remaining).toBe(s.yearly - 80000);
    expect(s.thisMonthPlanned).toBe(80000);
    expect(s.thisMonthPaid).toBe(30000);
    expect(s.rows[0].thisMonth?.isPaid).toBe(false);
  });

  it('falls back to the template for a month not generated yet, and null when not billed', () => {
    const s = recurringDebtsSummary([tpl({ recurringMonths: [3] })], [], 2026, 3);
    expect(s.rows[0].thisMonth).toEqual({ planned: 50000, paid: 0, isPaid: false });
    expect(recurringDebtsSummary([tpl({ recurringMonths: [3] })], [], 2026, 4).rows[0].thisMonth).toBeNull();
  });
});
