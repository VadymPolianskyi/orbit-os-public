import { describe, it, expect } from 'vitest';
import type { CreditCard, InstallmentPlan, MonthlyEntry } from '../types';
import { currentFatura, faturaSummary, planProgress } from './cardBillSelectors';

const MP: CreditCard = { id: 'card-mercadopago', name: 'Mercado Pago', color: '#009ee3', dueDay: 14, closingDay: 12 };
const e = (x: Partial<MonthlyEntry>): MonthlyEntry => ({ id: 'x', year: 2026, month: 12, categoryId: 'c', name: 'x', plannedAmount: 0, isPaid: false, ...x });
const fat = (id: string, year: number, month: number, x: Partial<MonthlyEntry> = {}) =>
  e({ id, year, month, name: 'Fatura Mercado Pago', paysCardId: MP.id, plannedAmount: 13449, ...x });
const parcela = (month: number, year = month === 12 ? 2026 : 2027, x: Partial<MonthlyEntry> = {}) =>
  e({ id: `p${month}`, year, month, name: 'Reserva', plannedAmount: 13449, creditCardId: MP.id, installmentPlanId: 'plan', ...x });
const plan: InstallmentPlan = { id: 'plan', name: 'Reserva', categoryId: 'c', totalAmount: 40347, monthlyAmount: 13449, numberOfMonths: 3, startYear: 2026, startMonth: 12, color: '#000', creditCardId: MP.id };

// The user's December: paid R$ 174,39 on a R$ 134,49 fatura, R$ 39,90 of it adiantado for January.
const dec = fat('dec', 2026, 12, { actualAmount: 17439, isPaid: true, paidDate: '2026-12-11', advancedTo: [{ entryId: 'jan', amount: 3990 }] });
const jan = fat('jan', 2027, 1, { plannedAmount: 9459, advanceCredits: [{ fromEntryId: 'dec', amount: 3990 }] });
const feb = fat('feb', 2027, 2);
const entries = [dec, jan, feb, parcela(12), parcela(1), parcela(2)];

describe('faturaSummary', () => {
  it('a fatura paid partly adiantado: its charges are covered and the rest is shown as adiantado, not "sem lançamento"', () => {
    const s = faturaSummary(MP.id, 2026, 12, entries, [MP]);
    expect(s).toMatchObject({ billed: 17439, advancedOut: 3990, covers: 13449, tracked: 13449, unlogged: 0, overPlan: 0 });
    expect(s.advancedTo[0].entry?.id).toBe('jan');
  });

  it('the discounted fatura: its charges are whole, the plan is lower by the credit', () => {
    const s = faturaSummary(MP.id, 2027, 1, entries, [MP]);
    expect(s).toMatchObject({ billed: 9459, creditIn: 3990, covers: 13449, tracked: 13449, unlogged: 0 });
    expect(s.creditFrom[0].entry?.id).toBe('dec');
  });

  it('paid above the plan with no adiantado: unlogged, and flagged as possibly adiantado', () => {
    const s = faturaSummary(MP.id, 2026, 12, [fat('dec', 2026, 12, { actualAmount: 17439, isPaid: true }), parcela(12)], [MP]);
    expect(s).toMatchObject({ covers: 17439, unlogged: 3990, overPlan: 3990 });
  });
});

describe('planProgress', () => {
  it('a card parcela counts as paid when the fatura it sits in is paid', () => {
    const [p] = planProgress(MP.id, [plan], entries, [MP]);
    expect(p).toMatchObject({ paid: 1, total: 3, remaining: 26898, done: false });
    expect(p.next?.id).toBe('p1');
  });

  it('all faturas paid → done', () => {
    const all = [dec, { ...jan, isPaid: true }, { ...feb, isPaid: true }, parcela(12), parcela(1), parcela(2)];
    expect(planProgress(MP.id, [plan], all, [MP])[0]).toMatchObject({ paid: 3, done: true, remaining: 0 });
  });
});

describe('planProgress with its parcelas deleted from the budget', () => {
  it('uses the plan schedule against the paid faturas', () => {
    const [p] = planProgress(MP.id, [plan], [dec, jan, feb], [MP]);
    expect(p).toMatchObject({ paid: 1, total: 3, remaining: 26898, done: false });
    expect(p.next).toMatchObject({ year: 2027, month: 1 });
  });
});

describe('currentFatura', () => {
  it('the first unpaid one from this month on', () => {
    expect(currentFatura(MP.id, entries, [MP], { year: 2026, month: 12 })?.id).toBe('jan');
    expect(currentFatura(MP.id, [dec], [MP], { year: 2026, month: 12 })?.id).toBe('dec');
  });
});

describe('limitUsage', () => {
  it('counts the open fatura onward, every coming parcela, and an unpaid closed fatura; a paid one frees its limit', async () => {
    const { limitUsage } = await import('./cardBillSelectors');
    const card = { id: 'card-nubank', name: 'Nubank', color: '#8b5cf6', dueDay: 4, closingDay: 26, creditLimit: 1575000 };
    const e = (x: Partial<MonthlyEntry>): MonthlyEntry => ({ id: 'e', year: 2026, month: 12, categoryId: 'c', name: 'x', plannedAmount: 0, isPaid: false, ...x });
    const parcelas = [12, 1, 2].map((m, i) => e({ id: `p${i}`, year: m === 12 ? 2026 : 2027, month: m, plannedAmount: 10000, creditCardId: 'card-nubank', installmentPlanId: 'plan' }));
    const avista = e({ id: 'av', plannedAmount: 5000, actualAmount: 5000, isPaid: true, isQuickExpense: true, paidDate: '2026-12-10', creditCardId: 'card-nubank' });
    const fatDec = e({ id: 'fd', name: 'Fatura Nubank', paysCardId: 'card-nubank', plannedAmount: 300000 });
    // 13/12, Nubank closes on the 26th: the open fatura is jan/27; dez/26 closed and still unpaid.
    const u = limitUsage(card, [...parcelas, avista, fatDec], [card], '2026-12-13')!;
    expect(u.from).toEqual({ year: 2026, month: 12 });
    expect(u.used).toBe(35000);
    expect(u.available).toBe(1575000 - 35000);
    const paid = limitUsage(card, [...parcelas, avista, { ...fatDec, isPaid: true }], [card], '2026-12-13')!;
    expect(paid.from).toEqual({ year: 2027, month: 1 });
    expect(paid.used).toBe(25000);
    expect(limitUsage({ ...card, creditLimit: undefined }, parcelas, [card], '2026-12-13')).toBeNull();
  });
});
