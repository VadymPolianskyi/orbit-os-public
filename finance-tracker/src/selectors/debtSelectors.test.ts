import { describe, it, expect } from 'vitest';
import { debtProgress, debtPaymentEntries, debtsSummary, debtRateToBRL, PAYMENT_WINDOW_MONTHS } from './debtSelectors';
import type { Debt, MonthlyEntry } from '../types';

const R = (reais: number) => Math.round(reais * 100);
const TODAY = { year: 2026, month: 9 };

let seq = 0;
function entry(over: Partial<MonthlyEntry> & { year: number; month: number }): MonthlyEntry {
  return {
    id: `e${seq++}`,
    categoryId: 'cat-dividas',
    name: 'pagamento',
    plannedAmount: 0,
    isPaid: false,
    ...over,
  };
}

const debt = (over: Partial<Debt> = {}): Debt => ({
  id: 'd1',
  name: 'Terreno',
  color: '#ef4444',
  totalAmount: R(95000),
  categoryId: 'cat-dividas',
  subcategoryId: 'sub-terreno',
  ...over,
});

describe('debtPaymentEntries', () => {
  it('counts paid entries of the debt’s subcategory, and nothing else', () => {
    const entries = [
      entry({ year: 2026, month: 8, subcategoryId: 'sub-terreno', plannedAmount: R(500), isPaid: true }),
      entry({ year: 2026, month: 9, subcategoryId: 'sub-terreno', plannedAmount: R(500), isPaid: false }), // unpaid
      entry({ year: 2026, month: 8, subcategoryId: 'sub-carro', plannedAmount: R(900), isPaid: true }), // other debt
      entry({ year: 2026, month: 8, categoryId: 'cat-casa', plannedAmount: R(2000), isPaid: true }), // other category
    ];
    expect(debtPaymentEntries(debt(), entries).map((e) => e.plannedAmount)).toEqual([R(500)]);
  });

  it('never counts the same entry twice when a plan sits inside the debt’s category', () => {
    const shared = entry({
      year: 2026, month: 8, subcategoryId: 'sub-terreno', installmentPlanId: 'p1',
      plannedAmount: R(500), isPaid: true,
    });
    const found = debtPaymentEntries(debt({ installmentPlanIds: ['p1'] }), [shared]);
    expect(found).toHaveLength(1);
  });

  it('counts a linked plan even when its parcelas are charged to a card', () => {
    // Parcelar on the card is the normal case — a debt pointed at that plan
    // showing 0% forever would read as broken.
    const entries = [
      entry({ year: 2026, month: 8, installmentPlanId: 'p1', plannedAmount: R(400), isPaid: true, creditCardId: 'cc1' }),
    ];
    const d = debt({ categoryId: undefined, subcategoryId: undefined, installmentPlanIds: ['p1'] });
    expect(debtPaymentEntries(d, entries).map((e) => e.plannedAmount)).toEqual([R(400)]);
  });

  it('ignores a card charge but keeps the card bill', () => {
    const entries = [
      entry({ year: 2026, month: 8, subcategoryId: 'sub-nubank', plannedAmount: R(300), isPaid: true, creditCardId: 'cc1' }),
      entry({ year: 2026, month: 8, subcategoryId: 'sub-nubank', plannedAmount: R(1300), isPaid: true, linkedCreditCardId: 'cc1' }),
    ];
    const rotativo = debt({ subcategoryId: 'sub-nubank', totalAmount: R(5000) });
    // buying on the card is new debt, paying the fatura is what reduces it
    expect(debtPaymentEntries(rotativo, entries).map((e) => e.plannedAmount)).toEqual([R(1300)]);
  });
});

describe('debtProgress', () => {
  const sixMonthsOfPayments = Array.from({ length: PAYMENT_WINDOW_MONTHS }, (_, i) =>
    entry({ year: 2026, month: 4 + i, subcategoryId: 'sub-terreno', plannedAmount: R(500), isPaid: true })
  );

  it('measures progress against the total, including what was paid before tracking', () => {
    const p = debtProgress(debt({ openingPaid: R(40000) }), sixMonthsOfPayments, TODAY);
    expect(p.paid).toBe(R(43000)); // 40.000 opening + 6 × 500
    expect(p.remaining).toBe(R(52000));
    expect(p.pct).toBe(45);
    expect(p.settled).toBe(false);
  });

  it('averages the monthly payment over calendar months, not just the ones that had one', () => {
    // Two payments of R$500 inside a six-month window is R$1.000 ÷ 6, not ÷ 2 —
    // the months you skipped are part of how fast this is really going down.
    const p = debtProgress(debt(), [sixMonthsOfPayments[0], sixMonthsOfPayments[1]], TODAY);
    expect(p.monthlyPayment).toBe(Math.round(R(1000) / PAYMENT_WINDOW_MONTHS));
    expect(p.monthlyPayment).toBe(16667); // R$166,67
  });

  it('uses the real schedule for payoff when installments cover what is left', () => {
    const entries = [
      entry({ year: 2026, month: 8, installmentPlanId: 'p1', plannedAmount: R(500), isPaid: true }),
      entry({ year: 2026, month: 10, installmentPlanId: 'p1', plannedAmount: R(600), isPaid: false }),
      entry({ year: 2026, month: 11, installmentPlanId: 'p1', plannedAmount: R(600), isPaid: false }),
    ];
    const d = debt({ categoryId: undefined, subcategoryId: undefined, installmentPlanIds: ['p1'], totalAmount: R(1700) });
    const p = debtProgress(d, entries, TODAY);

    expect(p.paid).toBe(R(500));
    expect(p.remaining).toBe(R(1200));
    expect(p.scheduledRemaining).toBe(R(1200));
    expect(p.payoffBasis).toBe('schedule');
    expect(p.payoffMonth).toBe('2026-11'); // the last scheduled installment, not an estimate
  });

  it('falls back to the trailing pace when the schedule does not cover the rest', () => {
    const entries = [
      ...sixMonthsOfPayments, // R$500/mês → pace R$500
      entry({ year: 2026, month: 10, installmentPlanId: 'p1', plannedAmount: R(500), isPaid: false }),
    ];
    const d = debt({ installmentPlanIds: ['p1'], totalAmount: R(5000) });
    const p = debtProgress(d, entries, TODAY);

    expect(p.payoffBasis).toBe('pace');
    expect(p.monthlyPayment).toBe(R(500));
    expect(p.monthsToPayoff).toBe(4); // R$2.000 left ÷ R$500
    expect(p.payoffMonth).toBe('2027-01');
  });

  it('offers no payoff date when nothing has been paid lately', () => {
    const old = [entry({ year: 2025, month: 1, subcategoryId: 'sub-terreno', plannedAmount: R(500), isPaid: true })];
    const p = debtProgress(debt(), old, TODAY);
    expect(p.monthlyPayment).toBe(0);
    expect(p.monthsToPayoff).toBeNull();
    expect(p.payoffBasis).toBeNull();
  });

  it('marks a debt settled once it is fully paid, with nothing left to project', () => {
    const p = debtProgress(debt({ totalAmount: R(1000), openingPaid: R(1000) }), [], TODAY);
    expect(p.settled).toBe(true);
    expect(p.remaining).toBe(0);
    expect(p.pct).toBe(100);
    expect(p.monthsToPayoff).toBeNull();
  });
});

describe('debtsSummary', () => {
  it('adds up what is owed across every debt', () => {
    const entries = [
      entry({ year: 2026, month: 8, subcategoryId: 'sub-terreno', plannedAmount: R(500), isPaid: true }),
      entry({ year: 2026, month: 8, subcategoryId: 'sub-carro', plannedAmount: R(1000), isPaid: true }),
    ];
    const debts = [
      debt({ id: 'd1', totalAmount: R(10000) }),
      debt({ id: 'd2', subcategoryId: 'sub-carro', totalAmount: R(40000), openingPaid: R(5000) }),
    ];
    const s = debtsSummary(debts, entries, TODAY);
    expect(s.totalOwed).toBe(R(50000));
    expect(s.totalPaid).toBe(R(6500)); // 500 + (5.000 + 1.000)
    expect(s.totalRemaining).toBe(R(43500));
  });
});

describe('foreign-currency debts', () => {
  const usd: Debt = { id: 'y', name: 'Loan', color: '#f00', currency: 'USD', totalAmount: 1400000, categoryId: 'cat-d', subcategoryId: 'sub-y' };
  const base = { categoryId: 'cat-d', subcategoryId: 'sub-y', name: 'Loan', year: 2026 } as const;

  it('counts the foreign amount when present, and converts reais (flagged) when not', () => {
    const entries = [
      { ...base, id: 'a', month: 9, plannedAmount: 510000, actualAmount: 510000, isPaid: true, currency: 'USD', nativePaidAmount: 100000 },
      { ...base, id: 'b', month: 10, plannedAmount: 520000, actualAmount: 520000, isPaid: true },
    ] as MonthlyEntry[];
    const p = debtProgress(usd, entries, { year: 2026, month: 10 }, { USD: 5.2 });
    expect(p.currency).toBe('USD');
    expect(p.paid).toBe(200000);
    expect(p.estimatedPayments).toBe(1);
  });

  it('falls back to the rate actually paid when there is no quote, and sums the headline in reais', () => {
    const entries = [
      { ...base, id: 'a', month: 9, plannedAmount: 510000, actualAmount: 510000, isPaid: true, currency: 'USD', nativePaidAmount: 100000 },
    ] as MonthlyEntry[];
    expect(debtRateToBRL(usd, entries, {})).toBeCloseTo(5.1);
    const s = debtsSummary([usd], entries, { year: 2026, month: 10 }, { USD: 5 });
    expect(s.totalRemaining).toBe(1300000 * 5);
  });
});
