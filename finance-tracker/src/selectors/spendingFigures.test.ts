import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MonthConfig, MonthlyEntry, MonthlySaving } from '../types';
import { avulsoBudget, monthResto } from './monthSelectors';
import { installmentsDueInMonth, paymentMethodSplit } from './quickExpenseSelectors';
import { figureSections, type FigureContext, type SpendingFigure } from './spendingFigures';

const e = (id: string, amount: number, extra: Partial<MonthlyEntry> = {}): MonthlyEntry => ({
  id, year: 2026, month: 11, categoryId: 'c', name: id, plannedAmount: amount, isPaid: true, ...extra,
});
const quick = (id: string, amount: number, extra: Partial<MonthlyEntry> = {}) => e(id, amount, { isQuickExpense: true, actualAmount: amount, ...extra });

const entries: MonthlyEntry[] = [
  e('rent', 200_000, { actualAmount: 210_000 }),
  e('power', 30_000, { isPaid: false }),
  quick('market', 40_000, { paidDate: '2026-11-03' }),
  quick('refund', -5_000, { paidDate: '2026-11-04' }),
  quick('to joyce', 25_000, { walletTransferTo: 'joyce' }),
  quick('her lunch', 7_000, { paidFromWallet: 'joyce' }),
  quick('shoes', 9_000, { creditCardId: 'nu' }),
  quick('sofa', 60_000, { creditCardId: 'nu', purchaseInstallmentPlanId: 'p-new' }),
  quick('october tv', 80_000, { month: 10, creditCardId: 'nu', purchaseInstallmentPlanId: 'p-tv' }),
  e('tv 1/2', 40_000, { isPaid: false, creditCardId: 'nu', installmentPlanId: 'p-tv' }),
  e('course 3/6', 10_000, { isPaid: false, creditCardId: 'nu', installmentPlanId: 'p-course' }),
];
const savings: MonthlySaving[] = [
  { id: 's1', year: 2026, month: 11, goalId: 'g1', plannedAmount: 50_000, actualAmount: 45_000, isPaid: true },
  { id: 's2', year: 2026, month: 11, goalId: 'g2', plannedAmount: 20_000, isPaid: false },
];
const flow = { deposited: 12_000, withdrawn: 2_000, paidFromCaixinha: 3_000, pendingCover: 1_000, net: 6_000 };

function ctx(config: Partial<MonthConfig>): FigureContext {
  const full: MonthConfig = { year: 2026, month: 11, plannedSalary: 500_000, ...config };
  const resto = monthResto(full, entries.filter((x) => x.month === 11), savings, flow.net);
  return { entries, year: 2026, month: 11, config: full, savings, flow, resto, budget: avulsoBudget(full, resto), covered: new Map([['tv 1/2', 4_000]]) };
}
const sum = (f: SpendingFigure, c: FigureContext) => {
  const sections = figureSections(f, c);
  for (const s of sections) if (s.lines.length) expect(s.lines.reduce((a, l) => a + l.amount, 0)).toBe(s.total);
  return sections.reduce((a, s) => a + s.total, 0);
};
const ids = (f: SpendingFigure, c: FigureContext) => figureSections(f, c).map((s) => [s.id, s.lines.map((l) => l.key)]);

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date('2026-11-20T12:00:00')); });
afterEach(() => { vi.useRealTimers(); });

describe('figureSections adds up to the number on the page', () => {
  const receipts = [{ id: 'r1', date: '2026-11-05', amountBRL: 300_000 }];
  it.each<[string, Partial<MonthConfig>]>([
    ['before any salary', {}],
    ['part of the salary in', { actualSalary: 300_000, receipts }],
    ['salary closed short of plan', { actualSalary: 300_000, receipts, salaryComplete: true }],
    ['salary typed without receipts', { actualSalary: 480_000 }],
  ])('left for one-offs, spent and still free: %s', (_, config) => {
    const c = ctx(config);
    expect(sum('available', c)).toBe(c.budget.available);
    expect(sum('spent', c)).toBe(c.budget.spent);
    expect(sum('free', c)).toBe(c.budget.left);
  });

  it('over budget, as the positive number shown', () => {
    const c = ctx({ plannedSalary: 320_000 });
    expect(c.budget.left).toBeLessThan(0);
    expect(sum('over', c)).toBe(-c.budget.left);
  });

  it('untracked, once the month is over', () => {
    vi.setSystemTime(new Date('2026-12-10T12:00:00'));
    const c = ctx({ actualSalary: 500_000, keptLeftover: 30_000 });
    expect(c.budget.untracked).toBeGreaterThan(0);
    expect(sum('untracked', c)).toBe(c.budget.untracked);
  });

  it('the summary cards', () => {
    const c = ctx({});
    const split = paymentMethodSplit(entries.filter((x) => x.month === 11));
    expect(sum('total', c)).toBe(split.total);
    expect(sum('cash', c)).toBe(split.cash.total);
    expect(sum('credit', c)).toBe(split.credit.total);
    expect(sum('due', c)).toBe(installmentsDueInMonth(entries, 2026, 11, c.covered).total);
  });
});

describe('figureSections lists the right transactions', () => {
  it('money from the account includes wallet transfers, not card or wallet purchases; newest first', () => {
    expect(ids('spent', ctx({}))).toEqual([['spent', ['refund', 'market', 'to joyce']]]);
  });

  it('cash and card purchases by how they were paid', () => {
    const c = ctx({});
    expect(ids('credit', c)).toEqual([['card', ['shoes']], ['installments', ['sofa']]]);
    expect(ids('cash', c)[0][1]).toEqual(['refund', 'market', 'her lunch']);
  });

  it('installments, telling purchases logged here from other plans, net of refunds', () => {
    const due = figureSections('due', ctx({}));
    expect(due.map((s) => [s.id, s.lines.map((l) => [l.key, l.amount])])).toEqual([
      ['fromPurchase', [['tv 1/2', 36_000]]],
      ['fromPlan', [['course 3/6', 10_000]]],
    ]);
  });
});
