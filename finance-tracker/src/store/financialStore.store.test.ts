// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { useFinancialStore } from './financialStore';
import { useTemplateStore } from './templateStore';
import { useCategoryStore } from './categoryStore';
import type { InstallmentPlan, SpendingTemplate } from '../types';

const R = (reais: number) => Math.round(reais * 100);
const store = () => useFinancialStore.getState();

beforeEach(() => {
  localStorage.clear();
  useFinancialStore.setState(useFinancialStore.getInitialState(), true);
  useTemplateStore.setState(useTemplateStore.getInitialState(), true);
  useCategoryStore.setState(useCategoryStore.getInitialState(), true);
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 8, 15, 22, 30)); // 15 Sep 2026, 22:30 local (already the 16th in UTC)
});
afterEach(() => vi.useRealTimers());

function addBill(plannedAmount: number) {
  return store().addEntry({ year: 2026, month: 9, categoryId: 'cat-casa', name: 'Luz', plannedAmount, isPaid: false });
}
const byId = (id: string) => store().entries.find((e) => e.id === id)!;

describe('recordPayment', () => {
  it('accumulates partial payments and closes the entry once the plan is reached', () => {
    const id = addBill(R(300));
    store().recordPayment(id, R(100), false);
    expect(byId(id)).toMatchObject({ isPaid: false, actualAmount: R(100) });
    store().recordPayment(id, R(200), false);
    expect(byId(id)).toMatchObject({ isPaid: true, actualAmount: R(300) });
  });

  it('a dollar bill is settled by the dollars, not by the reais they cost', () => {
    const id = store().addEntry({
      year: 2026, month: 9, categoryId: 'cat-dividas', name: 'Loan', plannedAmount: R(5000), isPaid: false,
      currency: 'USD', nativePlannedAmount: 100000,
    });
    // R$5.300 (more than planned in reais) but only US$500 of the US$1.000
    store().recordPayment(id, R(2650), false, undefined, 50000);
    expect(byId(id)).toMatchObject({ isPaid: false, nativePaidAmount: 50000 });
    store().recordPayment(id, R(2650), false, undefined, 50000);
    expect(byId(id)).toMatchObject({ isPaid: true, nativePaidAmount: 100000, actualAmount: R(5300) });
    store().resetPayment(id);
    expect(byId(id).nativePaidAmount).toBeUndefined();
  });

  it('markComplete settles for less than planned', () => {
    const id = addBill(R(300));
    store().recordPayment(id, R(250), true);
    expect(byId(id)).toMatchObject({ isPaid: true, actualAmount: R(250) });
  });

  it('stamps paidDate with the LOCAL date (M6)', () => {
    const id = addBill(R(10));
    store().recordPayment(id, R(10), false);
    expect(byId(id).paidDate).toBe('2026-09-15');
    const id2 = addBill(R(10));
    store().togglePaid(id2);
    expect(byId(id2).paidDate).toBe('2026-09-15');
  });

  it('uses the chosen payment date instead of today when one is given', () => {
    const id = addBill(R(10));
    store().recordPayment(id, R(10), false, '2026-09-03');
    expect(byId(id).paidDate).toBe('2026-09-03');
    const id2 = addBill(R(10));
    store().togglePaid(id2, undefined, '2026-09-01');
    expect(byId(id2).paidDate).toBe('2026-09-01');
  });

  it('resetPayment clears all progress', () => {
    const id = addBill(R(300));
    store().recordPayment(id, R(100), false);
    store().resetPayment(id);
    expect(byId(id)).toMatchObject({ isPaid: false, actualAmount: undefined, paidDate: undefined });
  });
});

describe('planned payment from a wallet', () => {
  it('un-paying a planned entry paid from Joyce\'s wallet takes it out of the wallet', () => {
    const id = addBill(R(300));
    store().recordPayment(id, R(300), true);
    store().updateEntry(id, { paidFromWallet: 'joyce' });
    store().togglePaid(id);
    expect(byId(id).paidFromWallet).toBeUndefined();
    store().recordPayment(id, R(300), true);
    store().updateEntry(id, { paidFromWallet: 'joyce' });
    store().resetPayment(id);
    expect(byId(id).paidFromWallet).toBeUndefined();
  });

  it('an avulso spent from the wallet keeps its wallet when reset', () => {
    const id = store().addEntry({ year: 2026, month: 9, categoryId: 'cat-casa', name: 'Farmácia', plannedAmount: R(50), isPaid: true, isQuickExpense: true, paidFromWallet: 'joyce' });
    store().resetPayment(id);
    expect(byId(id).paidFromWallet).toBe('joyce');
  });
});

describe('salary receipts', () => {
  it('keeps actualSalary as the sum of receipts, folding a legacy actualSalary into a first receipt', () => {
    store().setMonthConfig(2026, 9, { plannedSalary: R(10000), actualSalary: R(2000) });
    const r = store().addSalaryReceipt(2026, 9, { date: '2026-09-20', amountBRL: R(3000) });
    let cfg = store().getMonthConfig(2026, 9)!;
    expect(cfg.receipts).toHaveLength(2);
    expect(cfg.receipts![0]).toMatchObject({ date: '2026-09-01', amountBRL: R(2000) });
    expect(cfg.actualSalary).toBe(R(5000));

    store().deleteSalaryReceipt(2026, 9, r.id);
    cfg = store().getMonthConfig(2026, 9)!;
    expect(cfg.actualSalary).toBe(R(2000));

    store().deleteSalaryReceipt(2026, 9, cfg.receipts![0].id);
    cfg = store().getMonthConfig(2026, 9)!;
    expect(cfg.receipts).toEqual([]);
    expect(cfg.actualSalary).toBeUndefined();
  });

  it('creates the month config when a receipt lands in a month without one', () => {
    store().addSalaryReceipt(2027, 1, { date: '2027-01-05', amountBRL: R(100) });
    expect(store().getMonthConfig(2027, 1)).toMatchObject({ plannedSalary: 0, actualSalary: R(100) });
  });
});

describe('syncInstallmentEntries', () => {
  const plan: InstallmentPlan = {
    id: 'p1', name: 'Sofá', categoryId: 'cat-casa', totalAmount: R(400), monthlyAmount: R(100),
    startYear: 2026, startMonth: 11, numberOfMonths: 4, color: '#000',
  };
  const planMonths = () =>
    store().entries.filter((e) => e.installmentPlanId === 'p1').map((e) => `${e.year}-${e.month}`).sort();

  it('rolls over the year edge (Nov 2026 → Feb 2027)', () => {
    store().syncInstallmentEntries(plan);
    expect(planMonths()).toEqual(['2026-11', '2026-12', '2027-1', '2027-2']);
  });

  it('updates existing entries and drops months beyond a shrunk range', () => {
    store().syncInstallmentEntries(plan);
    store().syncInstallmentEntries({ ...plan, numberOfMonths: 2, monthlyAmount: R(200) });
    expect(planMonths()).toEqual(['2026-11', '2026-12']);
    expect(store().entries.every((e) => e.plannedAmount === R(200))).toBe(true);
  });
});

describe('generateFromTemplates', () => {
  const tpl: SpendingTemplate = {
    id: 't1', categoryId: 'cat-casa', name: 'Internet', plannedAmount: R(100),
    monthlyAmounts: { 2026: { 9: R(120) } }, isRecurring: true, recurringMonths: [], recurringYears: [],
  };

  it('uses the per-year/month override and is idempotent', () => {
    store().generateFromTemplates(2026, 9, [tpl]);
    store().generateFromTemplates(2026, 9, [tpl]);
    const gen = store().entries.filter((e) => e.templateId === 't1');
    expect(gen).toHaveLength(1);
    expect(gen[0].plannedAmount).toBe(R(120));
    store().generateFromTemplates(2026, 10, [tpl]);
    expect(store().entries.find((e) => e.month === 10)!.plannedAmount).toBe(R(100));
  });

  it('a deleted generated entry records a template skip, so it does not come back', () => {
    useTemplateStore.setState({ templates: [tpl] });
    store().generateFromTemplates(2026, 9, useTemplateStore.getState().getTemplatesForMonth(2026, 9));
    store().deleteEntry(store().entries[0].id);
    store().generateFromTemplates(2026, 9, useTemplateStore.getState().getTemplatesForMonth(2026, 9));
    expect(store().entries).toHaveLength(0);
    expect(useTemplateStore.getState().templates[0].skippedMonths).toEqual({ 2026: [9] });
  });
});

describe('generateTaxEntries', () => {
  const taxEntries = () => store().entries.filter((e) => e.name === 'Receita Federal');

  beforeEach(() => {
    // August income → the DAS predicted for September (paid a month in arrears).
    store().setMonthConfig(2026, 8, { plannedSalary: R(20000) });
  });

  it('predicts one Receita Federal entry from the previous month income, idempotently', () => {
    store().generateTaxEntries(2026, 9);
    store().generateTaxEntries(2026, 9);
    expect(taxEntries()).toHaveLength(1);
    expect(taxEntries()[0]).toMatchObject({ year: 2026, month: 9, plannedAmount: R(1000), isTaxPrediction: true });
  });

  it('skips months with no income to base a prediction on', () => {
    store().generateTaxEntries(2026, 11);
    expect(taxEntries()).toHaveLength(0);
  });

  it('M5: a deleted prediction stays deleted (skip marker), other months still generate', () => {
    store().generateTaxEntries(2026, 9);
    store().deleteEntry(taxEntries()[0].id);
    store().generateTaxEntries(2026, 9);
    expect(taxEntries()).toHaveLength(0);

    store().setMonthConfig(2026, 9, { plannedSalary: R(20000) });
    store().generateTaxEntries(2026, 10);
    expect(taxEntries().map((e) => e.month)).toEqual([10]);
  });
});
