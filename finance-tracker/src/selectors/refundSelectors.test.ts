// @vitest-environment jsdom
import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest';
import { setLang } from '../i18n/lang';
import type { CreditCard, InstallmentPlan, MonthlyEntry, Vehicle } from '../types';
import { useFinancialStore } from '../store/financialStore';
import { useCreditCardStore } from '../store/creditCardStore';
import { faturaChanges } from '../store/faturaFollowsCharges';
import { canRefund, refundableAmount, refundedAmount } from './refundSelectors';
import { cardRefunds, faturaCharges, faturaKnownTotal, caixinhaReservations, reservationContext, reservableItems } from './caixinhaSelectors';
import { faturaSummary, limitUsage, planProgress } from './cardBillSelectors';
import { monthResto, quickSpentTotal } from './monthSelectors';
import { avulsoFlow, moneyFlow, netRefunds } from './moneyFlowSelectors';
import { buildLedger, groupByDay, ledgerTotals } from './ledgerSelectors';
import { groupQuickExpensesByName, installmentsDueInMonth, paymentMethodSplit } from './quickExpenseSelectors';
import { budgetVehicleExpenses } from './vehicleBudgetFeed';
import { descriptionSuggestions } from './descriptionSuggestions';

const TODAY = '2026-12-18';
const CARD: CreditCard = { id: 'c1', name: 'Roxo', color: '#808', closingDay: 5, dueDay: 12, creditLimit: 500000 };
const buy = (id: string, amount: number, date: string, over: Partial<MonthlyEntry> = {}): MonthlyEntry => ({
  id, name: id, categoryId: 'casa', year: +date.slice(0, 4), month: +date.slice(5, 7), dueDayOfMonth: +date.slice(8),
  plannedAmount: amount, actualAmount: amount, isPaid: true, isQuickExpense: true, paidDate: date, ...over,
});
const onCard = { creditCardId: 'c1' };
const state = () => useFinancialStore.getState();
const set = (...entries: MonthlyEntry[]) => useFinancialStore.setState({ entries });
const refund = (id: string, amount: number, date = '2026-12-15') => state().refundEntry(id, { amount, date });
const fatura = (year: number, month: number) => faturaKnownTotal(faturaCharges('c1', year, month, state().entries, [CARD]));
const plan: InstallmentPlan = { id: 'pl', name: 'Sofá', categoryId: 'casa', totalAmount: 40000, monthlyAmount: 10000, numberOfMonths: 4, startYear: 2026, startMonth: 12, creditCardId: 'c1' } as InstallmentPlan;
/** Bought in November in 4×: December's fatura (closed on the 5th) to March's. */
const sofa = (): MonthlyEntry[] => [
  buy('sofa', 40000, '2026-11-10', { ...onCard, name: 'Sofá', purchaseInstallmentPlanId: 'pl' }),
  ...[[2026, 12], [2027, 1], [2027, 2], [2027, 3]].map(([year, month], i) => ({
    id: `p${i + 1}`, name: 'Sofá', categoryId: 'casa', year, month, plannedAmount: 10000, isPaid: false, ...onCard, installmentPlanId: 'pl',
  })),
];

beforeAll(() => { void setLang('pt'); });
beforeEach(() => {
  vi.useFakeTimers({ now: new Date(`${TODAY}T12:00:00-03:00`) });
  localStorage.clear();
  set();
  useCreditCardStore.setState({ cards: [CARD] });
});
afterEach(() => vi.useRealTimers());

describe('refundEntry', () => {
  it('records money back on the day it came back, without touching the purchase', () => {
    const tenis = buy('tenis', 20000, '2026-11-02', { subcategoryId: 'roupa', addedBy: 'joyce' });
    set(tenis);
    const id = refund('tenis', 20000)!;
    expect(state().entries.find((e) => e.id === 'tenis')).toEqual(tenis);
    expect(state().entries.find((e) => e.id === id)).toMatchObject({
      refundOf: 'tenis', name: 'tenis', categoryId: 'casa', subcategoryId: 'roupa', addedBy: 'joyce',
      year: 2026, month: 12, paidDate: '2026-12-15', plannedAmount: -20000, actualAmount: -20000, isPaid: true, isQuickExpense: true,
    });
  });

  it('on the account, the month it came back in gets it in Resto; the month of the purchase stays', () => {
    set(buy('tenis', 20000, '2026-11-02'));
    const resto = (month: number) => monthResto({ year: 2026, month, plannedSalary: 100000 }, state().entries.filter((e) => e.month === month), [], 0).resto;
    const before = [resto(11), resto(12)];
    refund('tenis', 20000);
    expect([resto(11), resto(12)]).toEqual([before[0], before[1] + 20000]);
  });

  it('takes parts, never more than what is left', () => {
    set(buy('tv', 30000, '2026-12-02'));
    refund('tv', 10000);
    expect(refundableAmount(state().entries[0], state().entries)).toBe(20000);
    refund('tv', 99999);
    expect(refundedAmount('tv', state().entries)).toBe(30000);
    expect(refund('tv', 1)).toBeNull();
  });

  it('changes an estorno within the same limit', () => {
    set(buy('tv', 30000, '2026-11-02'));
    const id = refund('tv', 10000)!;
    state().updateRefund(id, { amount: 25000, date: '2026-11-20', comment: 'loja' });
    expect(state().entries.find((e) => e.id === id)).toMatchObject({ plannedAmount: -25000, actualAmount: -25000, month: 11, paidDate: '2026-11-20', comment: 'loja' });
    state().updateRefund(id, { amount: 99999, date: '2026-11-20' });
    expect(refundedAmount('tv', state().entries)).toBe(30000);
  });

  it('is for what was paid: not a fatura, a transfer, a parcela, another estorno or something unpaid', () => {
    set(
      ...sofa(), buy('t', 100, '2026-12-01', { walletTransferTo: 'joyce' }),
      buy('f', 100, '2026-12-01', { isQuickExpense: false, paysCardId: 'c1' }),
      { ...buy('conta', 100, '2026-12-01', { isQuickExpense: false }), isPaid: false, paidDate: undefined },
      buy('ok', 100, '2026-12-01'),
    );
    const id = refund('ok', 50)!;
    const can = (x: string) => canRefund(state().entries.find((e) => e.id === x)!, state().entries, TODAY);
    expect(['p1', 't', 'f', 'conta', id].map(can)).toEqual([false, false, false, false, false]);
    expect(['sofa', 'ok'].map(can)).toEqual([true, true]);
  });

  it('follows the purchase: renamed, moved to another category, deleted, un-paid', () => {
    set(buy('luz', 20000, '2026-12-02', { isQuickExpense: false }), buy('tv', 5000, '2026-12-02'));
    refund('luz', 500);
    refund('tv', 500);
    state().updateEntry('tv', { name: 'TV', categoryId: 'lazer' });
    expect(state().entries.find((e) => e.refundOf === 'tv')).toMatchObject({ name: 'TV', categoryId: 'lazer', plannedAmount: -500 });
    state().deleteEntry('tv');
    state().togglePaid('luz');
    expect(state().entries.map((e) => e.id)).toEqual(['luz']);
  });

  it('is never "un-paid" or moved by itself', () => {
    set(buy('tv', 5000, '2026-12-02'));
    const id = refund('tv', 500)!;
    const before = state().entries;
    state().togglePaid(id);
    state().resetPayment(id);
    state().recordPayment(id, 100, true);
    state().moveEntry(id, 2027, 3);
    expect(state().entries).toEqual(before);
  });
});

describe('on a card', () => {
  it('à vista: cancels in the same fatura and gives the limit back', () => {
    set(buy('tv', 50000, '2026-12-10', onCard), buy('uber', 3000, '2026-12-11', onCard));
    const used = () => limitUsage(CARD, state().entries, [CARD], TODAY)!.used;
    expect([fatura(2027, 1), used()]).toEqual([53000, 53000]);
    refund('tv', 50000);
    expect([fatura(2027, 1), used()]).toEqual([3000, 3000]);
    expect(faturaSummary('c1', 2027, 1, state().entries, [CARD])).toMatchObject({ tracked: 3000, refunded: 50000 });
  });

  it('bought on a fatura already closed: credit from the open one on, rolling over', () => {
    set(buy('velha', 30000, '2026-10-10', onCard), buy('a', 10000, '2026-12-10', onCard), buy('b', 50000, '2027-01-10', onCard));
    refund('velha', 30000);
    expect([fatura(2026, 11), fatura(2027, 1), fatura(2027, 2)]).toEqual([30000, 0, 30000]);
  });

  it('with nothing to absorb it, the credit stays in the first fatura', () => {
    set(buy('velha', 30000, '2026-10-10', onCard));
    refund('velha', 30000);
    expect(fatura(2027, 1)).toBe(-30000);
  });

  it('parcelado: parcelas to come are cancelled, the ones already paid come back as credit', () => {
    set(...sofa(), buy('b', 50000, '2026-12-10', onCard));
    refund('sofa', 40000);
    // January: 500 + parcela 100 − (parcela 100 + the 100 already paid in December).
    expect([fatura(2026, 12), fatura(2027, 1), fatura(2027, 2), fatura(2027, 3)]).toEqual([10000, 40000, 0, 0]);
    const { covered } = cardRefunds('c1', state().entries, [CARD]);
    expect([...covered]).toEqual([['p2', 10000], ['p3', 10000], ['p4', 10000]]);
    const [p] = planProgress('c1', [plan], state().entries, [CARD]);
    expect(p).toMatchObject({ paid: 3, remaining: 10000 });
    expect(installmentsDueInMonth(state().entries, 2027, 1, covered)).toMatchObject({ total: 0, count: 0 });
  });

  it('an automatic fatura goes down with it; a typed one keeps its amount', () => {
    const f = (over: Partial<MonthlyEntry>): MonthlyEntry => ({ id: 'fat', name: 'Fatura Roxo', categoryId: 'div', year: 2027, month: 1, plannedAmount: 53000, isPaid: false, paysCardId: 'c1', ...over });
    set(buy('tv', 50000, '2026-12-10', onCard), buy('uber', 3000, '2026-12-11', onCard));
    refund('tv', 50000);
    const changes = (over: Partial<MonthlyEntry>) => faturaChanges([...state().entries, f(over)], [CARD], { year: 2026, month: 12 }).updates;
    expect(changes({ faturaAuto: 53000 })).toEqual([{ id: 'fat', plannedAmount: 3000, faturaAuto: 3000 }]);
    expect(changes({ plannedAmount: 80000 })).toEqual([]);
  });

  it('caixinha money reserved for it is livre again', () => {
    set(...sofa());
    const box = { id: 'cx', name: 'Roxo', color: '#808', cardId: 'c1', createdAt: '2026-11-10', movements: [{ id: 'd', type: 'deposit' as const, date: '2026-11-10', amount: 40000, purchaseEntryId: 'sofa' }] };
    const held = () => caixinhaReservations(box, reservationContext(state().entries, [CARD]))[0].slices.reduce((s, x) => s + x.amount, 0);
    expect(held()).toBe(40000);
    refund('sofa', 40000);
    expect(held()).toBe(10000);
    expect(reservableItems('c1', state().entries, [CARD], [], TODAY).filter((x) => x.key === 'purchase:sofa')).toEqual([]);
  });
});

describe('reports', () => {
  const NOV = { kind: 'month', year: 2026, month: 12 } as const;
  const input = (entries: MonthlyEntry[]) => ({
    entries, monthConfigs: [{ year: 2026, month: 12, plannedSalary: 100000, actualSalary: 100000 }], monthlySavings: [], goals: [], syncedMonths: {},
    categories: [{ id: 'casa', name: 'Casa', color: '#111111' }], subcategories: [],
  });

  it('the money flow nets it; what came back from an earlier month is money in', () => {
    set(buy('tv', 30000, '2026-12-02'), buy('mesa', 10000, '2026-12-03'), buy('velha', 50000, '2026-10-03'));
    refund('tv', 30000);
    const flow = moneyFlow(input(state().entries), NOV, 'real', { year: 2026, month: 12 });
    expect(JSON.stringify(flow)).not.toMatch(/"value":-/);
    refund('velha', 50000);
    const net = netRefunds([{ categoryId: 'casa', name: 'mesa', amount: 10000 }, { categoryId: 'casa', name: 'velha', amount: -50000 }] as never);
    expect(net).toEqual({ lines: [], excess: 40000 });
    expect(JSON.stringify(moneyFlow(input(state().entries), NOV, 'real', { year: 2026, month: 12 }))).toContain('"in/refunds"');
    expect(JSON.stringify(avulsoFlow(state().entries, input([]).categories, [], NOV))).not.toMatch(/"value":-/);
  });

  it('the Extrato shows it as money in, off what was spent', () => {
    set(buy('tv', 30000, '2026-12-15'), buy('uber', 2000, '2026-12-15'));
    refund('tv', 30000);
    const rows = buildLedger({ entries: state().entries, caixinhas: [], savings: [], goals: [] });
    expect(rows.find((r) => r.entry?.refundOf)).toMatchObject({ flow: 'in', amount: 30000 });
    expect(ledgerTotals(rows).spent).toBe(2000);
    expect(groupByDay(rows)[0].out).toBe(2000);
  });

  it('Gastos avulsos: lowers totals, not counts, in the method the purchase was paid with', () => {
    set(...sofa().slice(0, 1), buy('uber', 2000, '2026-12-01'));
    refund('sofa', 10000);
    const split = paymentMethodSplit(state().entries);
    expect(split.installments).toMatchObject({ total: 30000, count: 1 });
    expect(split.cash).toMatchObject({ total: 2000, count: 1 });
    expect(groupQuickExpensesByName(state().entries).find((g) => g.name === 'Sofá')).toMatchObject({ total: 30000, count: 1, average: 30000 });
    expect(quickSpentTotal(state().entries)).toBe(2000);
    expect(descriptionSuggestions(state().entries, 'sof')).toHaveLength(1);
  });

  it('Garagem counts what the car really cost', () => {
    set(buy('pneu', 40000, '2026-12-02'), buy('oleo', 9000, '2026-12-02'));
    refund('pneu', 10000);
    refund('oleo', 9000);
    const v = { id: 'v', name: 'Carro', budgetCategoryId: 'casa' } as Vehicle;
    const rows = budgetVehicleExpenses(v, state().entries, [], new Set());
    expect(rows.map((r) => [r.title, r.amount])).toEqual([['pneu', 30000]]);
  });
});
