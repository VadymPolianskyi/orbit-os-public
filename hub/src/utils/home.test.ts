import { beforeEach, describe, it, expect } from 'vitest';
import { spreadLabels, investedTotal, greeting, firstName, familyName, moneyFlow, monthProgress, portfolioChange, formatBRL, formatUSD, monthShort } from './home';
import type { FinanceSummary, InvestmentSummary } from '../types';
import { setLang } from '../i18n/lang';

// Written against the Portuguese text; the English versions have their own tests below.
beforeEach(() => void setLang('pt'));

const R = (reais: number) => reais * 100;
const finance = (over: Partial<FinanceSummary>): FinanceSummary => ({
  loaded: true, error: null, year: 2026, month: 12, salary: 0, planned: 0, paid: 0, resto: 0, savingsTotal: 0,
  overdueCount: 0, overdueTotal: 0, dueCount: 0, byCategory: [], quickSpent: 0, daysRemaining: 16, dailyBudget: 0, history: [], ...over,
});
const cat = (id: string, outflow: number, color = '#123456') => ({ id, name: id, color, planned: outflow, paid: 0, outflow });

describe('greeting and names', () => {
  it('greets by the time of day', () => {
    expect(greeting(new Date(2026, 11, 16, 7))).toBe('Bom dia');
    expect(greeting(new Date(2026, 11, 16, 12))).toBe('Boa tarde');
    expect(greeting(new Date(2026, 11, 16, 21))).toBe('Boa noite');
    expect(greeting(new Date(2026, 11, 16, 2))).toBe('Boa noite');
  });

  it('first and family name from the signed-in person', () => {
    expect(firstName('Joyce Example')).toBe('Joyce');
    expect(familyName('Joyce Example')).toBe('Example');
    expect(familyName('Joyce')).toBeNull();
    expect(firstName(undefined)).toBeNull();
    expect(firstName('  ')).toBeNull();
  });
});

describe('moneyFlow — older Finança builds (planned figures only)', () => {
  it('biggest categories first, savings and what is left at the end', () => {
    const f = moneyFlow(finance({ salary: R(10000), savingsTotal: R(1000), resto: R(2000), byCategory: [cat('casa', R(4000)), cat('mercado', R(3000))] }));
    expect(f.nodes.map((n) => [n.label, n.value])).toEqual([
      ['casa', R(4000)],
      ['mercado', R(3000)],
      ['Poupança', R(1000)],
      ['Sobra', R(2000)],
    ]);
    expect(f.out).toBe(R(10000));
    expect(f.overspend).toBe(0);
  });

  it('folds small categories into "Outros" past the limit, but never a lone one', () => {
    const many = Array.from({ length: 9 }, (_, i) => cat(`c${i}`, R(100 * (9 - i))));
    const f = moneyFlow(finance({ salary: R(10000), byCategory: many }), 6);
    expect(f.nodes.map((n) => n.label)).toEqual(['c0', 'c1', 'c2', 'c3', 'c4', 'c5', 'Outros']);
    expect(f.nodes[6].value).toBe(R(300 + 200 + 100));

    const seven = moneyFlow(finance({ salary: R(10000), byCategory: many.slice(0, 7) }), 6);
    expect(seven.nodes.map((n) => n.label)).not.toContain('Outros');
  });

  it('a month in the red shows no "Sobra" and reports the overspend', () => {
    const f = moneyFlow(finance({ salary: R(5000), savingsTotal: R(500), resto: R(-1500), byCategory: [cat('casa', R(6000))] }));
    expect(f.nodes.map((n) => n.label)).toEqual(['casa', 'Poupança']);
    expect(f.overspend).toBe(R(1500));
  });

  it('an older Finança build without outflow falls back to the larger of planned and paid', () => {
    const f = moneyFlow(finance({ salary: R(1000), byCategory: [{ id: 'x', name: 'x', color: '#000', planned: R(100), paid: R(150) }] }));
    expect(f.nodes[0].value).toBe(R(150));
  });
});

describe('moneyFlow — real money only (current Finança builds)', () => {
  const spend = (id: string, planned: number, unplanned = 0) =>
    ({ id, name: id, color: '#000', planned: R(99999), paid: planned, outflow: R(99999), spentPlanned: planned, spentUnplanned: unplanned });

  it('starts from the salary received, not the whole expected salary (was: "Renda R$ 52 mil" with R$ 48,4 mil in)', () => {
    const f = moneyFlow(finance({ salary: R(52000), received: R(48435), savingsTotal: R(8500), savingsReal: R(8000), resto: R(8000), caixinhaNet: 0,
      byCategory: [spend('casa', R(7000), R(200))] }));
    expect(f.income).toBe(R(48435));
    expect(f.nodes.map((n) => [n.label, n.value])).toEqual([
      ['casa', R(7200)],
      ['Poupança', R(8000)],
      ['Na conta', R(48435 - 7200 - 8000)],
    ]);
    expect(f.nodes[0].unplanned).toBe(R(200));
    expect(f.hasUnplanned).toBe(true);
    expect(f.out).toBe(R(48435));
  });

  it('counts only what was spent: unpaid planned spending is left out', () => {
    const f = moneyFlow(finance({ received: R(1000), savingsReal: 0, byCategory: [spend('casa', 0), spend('mercado', R(300))] }));
    expect(f.nodes.map((n) => n.label)).toEqual(['mercado', 'Na conta']);
  });

  it('money put in a caixinha is its own destination; money a caixinha paid comes in on the left', () => {
    const into = moneyFlow(finance({ received: R(1000), savingsReal: 0, caixinhaNet: R(200), byCategory: [] }));
    expect(into.nodes.map((n) => [n.label, n.value])).toEqual([['Caixinhas', R(200)], ['Na conta', R(800)]]);
    const outOf = moneyFlow(finance({ received: R(1000), savingsReal: 0, caixinhaNet: -R(300), byCategory: [spend('cartão', R(1300))] }));
    expect(outOf.income).toBe(R(1300));
    expect(outOf.fromCaixinha).toBe(R(300));
    expect(outOf.overspend).toBe(0);
  });

  it('spending past what came in has no "Na conta" and reports the overspend', () => {
    const f = moneyFlow(finance({ received: R(1000), savingsReal: R(500), byCategory: [spend('casa', R(900))] }));
    expect(f.nodes.map((n) => n.label)).toEqual(['casa', 'Poupança']);
    expect(f.overspend).toBe(R(400));
  });
});

describe('monthProgress / portfolioChange / formatting', () => {
  it('month progress runs 0..1', () => {
    expect(monthProgress(new Date(2026, 11, 1))).toBeCloseTo(0.5 / 31);
    expect(monthProgress(new Date(2026, 11, 31))).toBeCloseTo(30.5 / 31);
  });

  it('portfolio change is against the previous month’s close, using the live total', () => {
    const inv = { totalValue: 110, history: [{ month: '2026-11', value: 100 }, { month: '2026-12', value: 105 }] } as InvestmentSummary;
    expect(portfolioChange(inv)).toEqual({ abs: 10, pct: 0.1 });
    expect(portfolioChange({ ...inv, history: inv.history.slice(1) })).toBeNull();
  });

  it('a cost-based estimate never wins over the live-priced snapshot', () => {
    const history = [{ month: '2026-11', value: 16_000 }, { month: '2026-12', value: 16_400 }];
    const stored = { totalValue: 65_600, valuation: 'stored', history } as InvestmentSummary;
    expect(investedTotal(stored)).toBe(16_400);
    expect(portfolioChange(stored)!.abs).toBe(400);
    expect(investedTotal({ ...stored, valuation: 'live', totalValue: 16_500 })).toBe(16_500);
    expect(investedTotal({ ...stored, valuation: 'stored', history: [] })).toBe(65_600);
    expect(investedTotal({ totalValue: 0, history } as unknown as InvestmentSummary)).toBe(16_400);
  });

  it('formats money for tiles', () => {
    expect(formatBRL(R(12345.67))).toBe('R$ 12.345,67');
    expect(formatBRL(R(12345.67), { compact: true })).toBe('R$ 12,3 mil');
    expect(formatUSD(98765.4, { compact: true })).toBe('US$ 98,8 mil');
    expect(formatUSD(950)).toBe('US$ 950');
    expect(monthShort(1)).toBe('jan');
    expect(monthShort(12)).toBe('dez');
  });
});

describe('spreadLabels — flow chart labels never overlap', () => {
  it('leaves well-spaced labels at their node middles', () => {
    expect(spreadLabels([10, 50, 90], 0, 100, 17)).toEqual([10, 50, 90]);
  });

  it('pushes crowded labels apart, at least the gap', () => {
    const ys = spreadLabels([40, 42, 44, 46], 0, 200, 17);
    ys.slice(1).forEach((y, i) => expect(y - ys[i]).toBeGreaterThanOrEqual(17));
  });

  it('keeps them inside the chart, moving up from the bottom edge', () => {
    const ys = spreadLabels([190, 195, 199], 0, 200, 17);
    expect(ys[2]).toBeLessThanOrEqual(200);
    expect(ys[1]).toBe(ys[2] - 17);
  });
});
