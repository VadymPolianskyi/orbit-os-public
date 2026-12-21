// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { useCreditCardStore } from './creditCardStore';
import { useFinancialStore } from './financialStore';
import { useTemplateStore } from './templateStore';
import { useInstallmentStore } from './installmentStore';
import type { InstallmentPlan, MonthlyEntry, SpendingTemplate } from '../types';

const entry = (id: string, extra: Partial<MonthlyEntry> = {}): MonthlyEntry => ({
  id, year: 2026, month: 9, categoryId: 'cat-casa', name: id, plannedAmount: 100, isPaid: true, actualAmount: 100, ...extra,
});
const template = (id: string, extra: Partial<SpendingTemplate> = {}): SpendingTemplate => ({
  id, categoryId: 'cat-casa', name: id, plannedAmount: 100, isRecurring: true, recurringMonths: [], recurringYears: [], ...extra,
});
const plan = (id: string, extra: Partial<InstallmentPlan> = {}): InstallmentPlan => ({
  id, name: id, categoryId: 'cat-casa', totalAmount: 400, monthlyAmount: 100, startYear: 2026, startMonth: 9, numberOfMonths: 4, color: '#000', ...extra,
});
const entries = () => useFinancialStore.getState().entries;
const byId = (id: string) => entries().find((e) => e.id === id)!;

beforeEach(() => {
  localStorage.clear();
  useCreditCardStore.setState(useCreditCardStore.getInitialState(), true);
  useFinancialStore.setState(useFinancialStore.getInitialState(), true);
  useTemplateStore.setState(useTemplateStore.getInitialState(), true);
  useInstallmentStore.setState(useInstallmentStore.getInitialState(), true);
});

describe('deleteCard cascade', () => {
  beforeEach(() => {
    useCreditCardStore.setState({ cards: [{ id: 'nu', name: 'Nubank', color: '#8b5cf6' }, { id: 'itau', name: 'Itaú', color: '#f97316' }] });
    useFinancialStore.setState({
      entries: [
        entry('charge', { creditCardId: 'nu' }),
        entry('bill', { linkedCreditCardId: 'nu' }),
        entry('otherCard', { creditCardId: 'itau' }),
        entry('mixed', { creditCardId: 'itau', linkedCreditCardId: 'nu' }),
        entry('plain'),
      ],
    });
    useTemplateStore.setState({
      templates: [template('tCharge', { creditCardId: 'nu' }), template('tBill', { linkedCreditCardId: 'nu' }), template('tOther', { creditCardId: 'itau' })],
    });
    useInstallmentStore.setState({ plans: [plan('pNu', { creditCardId: 'nu' }), plan('pItau', { creditCardId: 'itau' })] });
    useCreditCardStore.getState().deleteCard('nu');
  });

  it('removes the card and keeps every entry, clearing only the deleted card’s ids', () => {
    expect(useCreditCardStore.getState().cards.map((c) => c.id)).toEqual(['itau']);
    expect(entries().map((e) => e.id)).toEqual(['charge', 'bill', 'otherCard', 'mixed', 'plain']);
    expect(byId('charge').creditCardId).toBeUndefined();
    expect(byId('bill').linkedCreditCardId).toBeUndefined();
    expect(byId('otherCard').creditCardId).toBe('itau');
    expect(byId('mixed')).toMatchObject({ creditCardId: 'itau', linkedCreditCardId: undefined });
    // history (payment) untouched
    expect(byId('charge')).toMatchObject({ isPaid: true, actualAmount: 100 });
  });

  it('clears the card on templates and installment plans too', () => {
    const t = Object.fromEntries(useTemplateStore.getState().templates.map((x) => [x.id, x]));
    expect(t.tCharge.creditCardId).toBeUndefined();
    expect(t.tBill.linkedCreditCardId).toBeUndefined();
    expect(t.tOther.creditCardId).toBe('itau');
    const p = Object.fromEntries(useInstallmentStore.getState().plans.map((x) => [x.id, x]));
    expect(p.pNu.creditCardId).toBeUndefined();
    expect(p.pItau.creditCardId).toBe('itau');
  });

  it('a later installment re-sync does not re-stamp the deleted card', () => {
    const p = useInstallmentStore.getState().plans.find((x) => x.id === 'pNu')!;
    useInstallmentStore.getState().updatePlan(p.id, { name: 'renamed' });
    const generated = entries().filter((e) => e.installmentPlanId === 'pNu');
    expect(generated).toHaveLength(4);
    expect(generated.every((e) => e.creditCardId === undefined)).toBe(true);
  });
});

describe('deleteTemplate cascade', () => {
  it('removes the template and detaches (but keeps) its generated entries', () => {
    useTemplateStore.setState({ templates: [template('t1'), template('t2')] });
    useFinancialStore.setState({
      entries: [entry('a', { templateId: 't1' }), entry('b', { templateId: 't1', month: 10, isPaid: false }), entry('c', { templateId: 't2' })],
    });
    useTemplateStore.getState().deleteTemplate('t1');

    expect(useTemplateStore.getState().templates.map((t) => t.id)).toEqual(['t2']);
    expect(entries().map((e) => e.id)).toEqual(['a', 'b', 'c']);
    expect(byId('a').templateId).toBeUndefined();
    expect(byId('b').templateId).toBeUndefined();
    expect(byId('c').templateId).toBe('t2');
    expect(byId('a')).toMatchObject({ isPaid: true, actualAmount: 100 });
  });

  it('a detached entry can be deleted afterward without touching any template', () => {
    useTemplateStore.setState({ templates: [template('t1')] });
    useFinancialStore.setState({ entries: [entry('a', { templateId: 't1' })] });
    useTemplateStore.getState().deleteTemplate('t1');
    useFinancialStore.getState().deleteEntry('a');
    expect(entries()).toEqual([]);
    expect(useTemplateStore.getState().templates).toEqual([]);
  });
});
