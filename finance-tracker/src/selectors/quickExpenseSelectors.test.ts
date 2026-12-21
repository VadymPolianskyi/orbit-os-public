import { describe, it, expect } from 'vitest';
import {
  quickExpenseEntries,
  groupQuickExpensesByName,
  groupQuickExpensesByCategory,
  groupQuickExpensesBySubcategory,
  groupQuickExpensesByDay,
  paymentMethodSplit,
  paymentMethodByMonth,
  installmentsDueInMonth,
} from './quickExpenseSelectors';
import type { MonthlyEntry } from '../types';

let seq = 0;
const q = (over: Partial<MonthlyEntry>): MonthlyEntry => ({
  id: `q${seq++}`, year: 2026, month: 9, categoryId: 'c1', name: 'Mercado', plannedAmount: 1000,
  isPaid: true, isQuickExpense: true, ...over,
});

const entries = [
  q({ actualAmount: 3000, paidDate: '2026-09-02', subcategoryId: 's1' }),
  q({ name: 'mercado', plannedAmount: 1000, paidDate: '2026-09-10' }),
  q({ name: 'Farmácia', categoryId: 'c2', plannedAmount: 500, paidDate: '2026-09-02' }),
  q({ name: 'planned bill', isQuickExpense: false, plannedAmount: 99999 }),
  q({ name: 'unpaid quick', isPaid: false, plannedAmount: 99999 }),
];

describe('quick expense selectors', () => {
  it('only counts paid quick expenses', () => {
    expect(quickExpenseEntries(entries)).toHaveLength(3);
  });

  it('groups by normalized name + category, biggest total first, with the latest date', () => {
    const groups = groupQuickExpensesByName(entries);
    expect(groups.map((g) => [g.key, g.total, g.count, g.average, g.lastDate])).toEqual([
      ['mercado::c1', 4000, 2, 2000, '2026-09-10'],
      ['farmacia::c2', 500, 1, 500, '2026-09-02'],
    ]);
  });

  it('totals per category and per subcategory (undefined = no subcategory)', () => {
    expect(groupQuickExpensesByCategory(entries)).toEqual([
      { categoryId: 'c1', total: 4000, count: 2 },
      { categoryId: 'c2', total: 500, count: 1 },
    ]);
    expect(groupQuickExpensesBySubcategory(entries).map((g) => [g.categoryId, g.subcategoryId, g.total])).toEqual([
      ['c1', 's1', 3000],
      ['c1', undefined, 1000],
      ['c2', undefined, 500],
    ]);
  });

  it('day groups are newest first; entries without paidDate fall on day 1 of their month', () => {
    const days = groupQuickExpensesByDay(quickExpenseEntries(entries).concat(q({ paidDate: undefined, plannedAmount: 7 })));
    expect(days.map((d) => [d.date, d.total, d.entries.length])).toEqual([
      ['2026-09-10', 1000, 1],
      ['2026-09-02', 3500, 2],
      ['2026-09-01', 7, 1],
    ]);
  });
});

describe('payment method stats', () => {
  const q = (id: string, month: number, amount: number, extra: Partial<MonthlyEntry> = {}): MonthlyEntry => ({
    id, year: 2026, month, categoryId: 'c', name: id, plannedAmount: amount, actualAmount: amount, isPaid: true, isQuickExpense: true, ...extra,
  });
  const data: MonthlyEntry[] = [
    q('pix', 11, 1000),
    q('card', 11, 2000, { creditCardId: 'nu' }),
    q('parc', 11, 6000, { creditCardId: 'nu', purchaseInstallmentPlanId: 'p1' }),
    q('dec', 12, 500),
    // parcelas of 'parc' plus one from a plan set up in Pagamentos
    { id: 'p1-12', year: 2026, month: 12, categoryId: 'c', name: 'parc', plannedAmount: 2000, isPaid: false, installmentPlanId: 'p1', creditCardId: 'nu' },
    { id: 'tv-12', year: 2026, month: 12, categoryId: 'c', name: 'tv', plannedAmount: 900, isPaid: false, installmentPlanId: 'tv', creditCardId: 'nu' },
    // an installment paid from the account is not a fatura parcela
    { id: 'boleto', year: 2026, month: 12, categoryId: 'c', name: 'boleto', plannedAmount: 700, isPaid: false, installmentPlanId: 'b' },
  ];

  it('splits ad-hoc spending into à vista, card and parcelado', () => {
    const s = paymentMethodSplit(data.filter((e) => e.month === 11));
    expect(s.cash).toEqual({ total: 1000, count: 1 });
    expect(s.card).toEqual({ total: 2000, count: 1 });
    expect(s.installments).toEqual({ total: 6000, count: 1 });
    expect(s.credit).toEqual({ total: 8000, count: 2 });
    expect(s.total).toBe(9000);
  });

  it('per month, counting a parcelado purchase in full when bought', () => {
    const rows = paymentMethodByMonth(data, 2026);
    expect(rows[10]).toEqual({ month: 11, cash: 1000, card: 2000, installments: 6000 });
    expect(rows[11]).toEqual({ month: 12, cash: 500, card: 0, installments: 0 });
  });

  it('parcelas on a month’s faturas, telling purchase plans apart', () => {
    expect(installmentsDueInMonth(data, 2026, 12)).toEqual({ total: 2900, count: 2, fromPurchases: 2000 });
    expect(installmentsDueInMonth(data, 2026, 11)).toEqual({ total: 0, count: 0, fromPurchases: 0 });
  });
});
