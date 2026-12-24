import { describe, it, expect } from 'vitest';
import type { CreditCard, MonthlyEntry } from '../types';
import { categoryTxns, monthSeries, windowMonths } from './categoryDeepDiveSelectors';
import { categoryPeriodStats } from './insightSelectors';
import { spendingYear } from './spendingYear';
import { categoryHistory } from './advisorSelectors';
import { moneyFlow } from './moneyFlowSelectors';

// A yearly subscription bought on 13 December for R$453,72, in 12 parcelas from January on.
const PARCELA = 3781;
const TOTAL = PARCELA * 12;
const card = { id: 'nu', name: 'Nubank', color: '#8b5cf6' } as CreditCard;
const purchase: MonthlyEntry = {
  id: 'buy', year: 2026, month: 12, categoryId: 'subs', name: 'Finclass', plannedAmount: TOTAL, actualAmount: TOTAL,
  isPaid: true, isQuickExpense: true, paidDate: '2026-12-13', creditCardId: 'nu', purchaseInstallmentPlanId: 'p',
};
const parcelas: MonthlyEntry[] = Array.from({ length: 12 }, (_, i) => ({
  id: `p${i + 1}`, year: 2027, month: i + 1, categoryId: 'subs', name: 'Finclass', plannedAmount: PARCELA,
  isPaid: false, creditCardId: 'nu', installmentPlanId: 'p',
}));
const entries = [purchase, ...parcelas];
const DEC27 = { year: 2027, month: 12 };

function series(list: MonthlyEntry[], today = DEC27) {
  const months = windowMonths(2027, 12, 13);
  return monthSeries(categoryTxns(list, 'subs', months, today, [card]), months);
}

describe('a card purchase in parcelas, by purpose', () => {
  it('counts one parcela per month, never the whole purchase in the month it was bought', () => {
    const s = series(entries);
    expect(s.map((p) => p.total)).toEqual([0, ...Array(12).fill(PARCELA)]);
    expect(s.map((p) => p.planned)).toEqual([0, ...Array(12).fill(PARCELA)]);
  });

  it('leaves the parcelas of months still to come out of real spending', () => {
    const s = series(entries, { year: 2027, month: 2 });
    expect(s.map((p) => p.total).slice(0, 4)).toEqual([0, PARCELA, PARCELA, 0]);
  });

  it('keeps the purchase on the page, not counted', () => {
    const tx = categoryTxns(entries, 'subs', windowMonths(2026, 12, 1), DEC27, [card]);
    expect(tx).toHaveLength(1);
    expect(tx[0]).toMatchObject({ kind: 'parcelado', counted: false, spend: 0 });
  });

  it('agrees across the Categorias grid, Orçamento, the money flow and the advisor', () => {
    expect(categoryPeriodStats(entries, 2027, 1, 2, DEC27, [card])[0].points.map((p) => p.total)).toEqual([0, PARCELA]);
    expect(spendingYear(entries, 2027, DEC27, [card]).months).toEqual(Array(12).fill(PARCELA));
    const input = { entries, monthConfigs: [], monthlySavings: [], goals: [], syncedSavings: [], categories: [], subcategories: [], cards: [card] };
    const spent = (year: number, month: number) => moneyFlow(input as never, { kind: 'month', year, month }, 'real', DEC27).totals.spent;
    expect([spent(2026, 12), spent(2027, 1)]).toEqual([0, PARCELA]);
    const [h] = categoryHistory({ entries, categories: [{ id: 'subs', name: 'Assinaturas', color: '#000' }], cards: [card], today: { ...DEC27, month: 1, day: 5 } } as never);
    expect(h.current).toMatchObject({ plan: PARCELA, planned: PARCELA, unplanned: 0 });
    expect(h.past[0]).toMatchObject({ plan: 0, planned: 0, unplanned: 0 });
  });

  it('a planned bill paid on the card in parcelas moves its plan to them too', () => {
    const planned = { ...purchase, isQuickExpense: undefined, paidOnCard: true };
    expect(series([planned, ...parcelas])[0]).toMatchObject({ total: 0, planned: 0 });
  });

  it('counts the purchase itself when its parcelas are gone', () => {
    expect(series([purchase])[0].total).toBe(TOTAL);
  });

  it('a refund cancels the parcelas still to come, and only the rest is money back', () => {
    // Everything returned in March: January and February were charged, the other ten never are.
    const refund: MonthlyEntry = {
      id: 'r', year: 2027, month: 3, categoryId: 'subs', name: 'Finclass', plannedAmount: -TOTAL, actualAmount: -TOTAL,
      isPaid: true, isQuickExpense: true, paidDate: '2027-03-05', creditCardId: 'nu', refundOf: 'buy',
    };
    const totals = series([...entries, refund]).map((p) => p.total);
    expect(totals).toEqual([0, PARCELA, PARCELA, -2 * PARCELA, ...Array(9).fill(0)]);
  });
});
