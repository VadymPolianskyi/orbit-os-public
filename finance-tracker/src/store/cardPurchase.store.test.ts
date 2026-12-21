// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { useCreditCardStore } from './creditCardStore';
import { useFinancialStore } from './financialStore';
import { useInstallmentStore } from './installmentStore';
import { useDebtStore } from './debtStore';
import { saveCardPurchase, firstInstallmentMonth, installmentAmount } from './cardPurchase';
import { countableEntries } from '../selectors/monthSelectors';

const entries = () => useFinancialStore.getState().entries;
const plans = () => useInstallmentStore.getState().plans;
const parcels = (planId: string) =>
  entries().filter((e) => e.installmentPlanId === planId).sort((a, b) => a.year * 12 + a.month - (b.year * 12 + b.month));

const base = {
  name: 'New Balance',
  categoryId: 'cat-roupas',
  amount: 60000,
  date: '2026-11-15',
  creditCardId: 'nu',
};

beforeEach(() => {
  localStorage.clear();
  useCreditCardStore.setState({ cards: [{ id: 'nu', name: 'Nubank', color: '#8b5cf6', dueDay: 10 }] });
  useFinancialStore.setState(useFinancialStore.getInitialState(), true);
  useInstallmentStore.setState(useInstallmentStore.getInitialState(), true);
  useDebtStore.setState(useDebtStore.getInitialState(), true);
});

describe('firstInstallmentMonth', () => {
  it('is the month after the purchase, rolling over the year', () => {
    expect(firstInstallmentMonth('2026-11-15')).toEqual({ year: 2026, month: 12 });
    expect(firstInstallmentMonth('2026-12-31')).toEqual({ year: 2027, month: 1 });
  });
});

describe('saveCardPurchase', () => {
  it('à vista on the card creates only the purchase', () => {
    saveCardPurchase({ ...base, installments: 1 });
    expect(entries()).toHaveLength(1);
    expect(plans()).toHaveLength(0);
    expect(entries()[0]).toMatchObject({ isQuickExpense: true, isPaid: true, creditCardId: 'nu', year: 2026, month: 11, paidDate: '2026-11-15' });
  });

  it('parcelado keeps the purchase on its date and bills parcelas from next month', () => {
    const id = saveCardPurchase({ ...base, installments: 3 });
    const purchase = entries().find((e) => e.id === id)!;
    expect(purchase).toMatchObject({ month: 11, plannedAmount: 60000, creditCardId: 'nu' });
    const [plan] = plans();
    expect(plan).toMatchObject({ numberOfMonths: 3, monthlyAmount: 20000, totalAmount: 60000, startYear: 2026, startMonth: 12, creditCardId: 'nu', purchaseEntryId: id, dueDayOfMonth: 10 });
    expect(purchase.purchaseInstallmentPlanId).toBe(plan.id);
    expect(parcels(plan.id).map((e) => `${e.year}-${e.month}`)).toEqual(['2026-12', '2027-1', '2027-2']);
    expect(parcels(plan.id).every((e) => e.creditCardId === 'nu' && !e.isPaid)).toBe(true);
  });

  it('never reaches Resto: purchase and parcelas are all card charges', () => {
    saveCardPurchase({ ...base, installments: 3 });
    expect(countableEntries(entries())).toHaveLength(0);
  });

  it('ignores installments when paid from the account', () => {
    saveCardPurchase({ ...base, creditCardId: '', installments: 6 });
    expect(plans()).toHaveLength(0);
    expect(entries()[0].creditCardId).toBeUndefined();
  });

  it('editing the count / date reshapes the plan', () => {
    const id = saveCardPurchase({ ...base, installments: 3 });
    saveCardPurchase({ ...base, date: '2026-12-02', installments: 2 }, entries().find((e) => e.id === id));
    expect(plans()).toHaveLength(1);
    const [plan] = plans();
    expect(plan).toMatchObject({ numberOfMonths: 2, monthlyAmount: 30000, startYear: 2027, startMonth: 1 });
    expect(parcels(plan.id).map((e) => `${e.year}-${e.month}`)).toEqual(['2027-1', '2027-2']);
  });

  it('switching back to à vista removes the parcelas', () => {
    const id = saveCardPurchase({ ...base, installments: 3 });
    saveCardPurchase({ ...base, installments: 1 }, entries().find((e) => e.id === id));
    expect(plans()).toHaveLength(0);
    expect(entries()).toHaveLength(1);
    expect(entries()[0].purchaseInstallmentPlanId).toBeUndefined();
  });

  it('deleting the purchase removes it everywhere: parcelas in future months, the plan, debt links', () => {
    const id = saveCardPurchase({ ...base, installments: 3 });
    const planId = plans()[0].id;
    useFinancialStore.setState((s) => ({ entries: [...s.entries, { id: 'aluguel', year: 2026, month: 12, categoryId: 'cat-casa', name: 'Aluguel', plannedAmount: 1, isPaid: false }] }));
    useDebtStore.setState({ debts: [{ id: 'd', name: 'Nubank', color: '#000', totalAmount: 60000, installmentPlanIds: [planId, 'other'] }] });
    expect(entries().filter((e) => e.installmentPlanId === planId)).toHaveLength(3);

    useFinancialStore.getState().deleteEntry(id);

    expect(entries().map((e) => e.id)).toEqual(['aluguel']);
    expect(plans()).toHaveLength(0);
    expect(useDebtStore.getState().debts[0].installmentPlanIds).toEqual(['other']);
  });

  it('deleting the plan leaves the purchase as a plain card charge', () => {
    const id = saveCardPurchase({ ...base, installments: 3 });
    useInstallmentStore.getState().deletePlan(plans()[0].id);
    expect(entries()).toHaveLength(1);
    expect(entries()[0]).toMatchObject({ id, creditCardId: 'nu' });
    expect(entries()[0].purchaseInstallmentPlanId).toBeUndefined();
  });
});

describe('installmentAmount', () => {
  it('rounds to the centavo', () => {
    expect(installmentAmount(10000, 3)).toBe(3333);
  });
});
