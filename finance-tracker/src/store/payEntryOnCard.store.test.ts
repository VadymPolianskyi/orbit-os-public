// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { useCreditCardStore } from './creditCardStore';
import { useFinancialStore } from './financialStore';
import { useInstallmentStore } from './installmentStore';
import { useDebtStore } from './debtStore';
import { useCaixinhaStore } from './caixinhaStore';
import { useTemplateStore } from './templateStore';
import { payEntryOnCard } from './cardPurchase';
import { countableEntries } from '../selectors/monthSelectors';
import { caixinhaPlan, faturaCharges } from '../selectors/caixinhaSelectors';

const fin = () => useFinancialStore.getState();
const entry = (id: string) => fin().entries.find((e) => e.id === id)!;
const parcels = (planId: string) =>
  fin().entries.filter((e) => e.installmentPlanId === planId).sort((a, b) => a.year * 12 + a.month - (b.year * 12 + b.month));
const ozzy = () => useCaixinhaStore.getState().caixinhas[0];

let racao = '';
let banho = '';

beforeEach(() => {
  localStorage.clear();
  useCreditCardStore.setState({ cards: [{ id: 'nu', name: 'Nubank', color: '#8b5cf6', closingDay: 26, dueDay: 4 }] });
  useFinancialStore.setState(useFinancialStore.getInitialState(), true);
  useInstallmentStore.setState(useInstallmentStore.getInitialState(), true);
  useDebtStore.setState(useDebtStore.getInitialState(), true);
  useCaixinhaStore.setState(useCaixinhaStore.getInitialState(), true);
  useTemplateStore.setState(useTemplateStore.getInitialState(), true);
  racao = fin().addEntry({ year: 2026, month: 12, name: 'Ração', categoryId: 'cat-ozzy', plannedAmount: 30000, isPaid: false, dueDayOfMonth: 10 });
  banho = fin().addEntry({ year: 2026, month: 12, name: 'Banho', categoryId: 'cat-ozzy', plannedAmount: 23200, isPaid: false, dueDayOfMonth: 15 });
  const c = useCaixinhaStore.getState().addCaixinha({ name: 'Ozzy', color: '#0ea5e9' });
  useCaixinhaStore.getState().addMovement(c, { type: 'deposit', date: '2026-12-01', amount: 53200, forEntryIds: [banho, racao] });
});

describe('payEntryOnCard', () => {
  it('turns the planned lançamento into a paid card purchase in parcelas, out of Resto', () => {
    payEntryOnCard(racao, { creditCardId: 'nu', installments: 3, amount: 30000, date: '2026-12-17' });
    const e = entry(racao);
    expect(e).toMatchObject({ isPaid: true, actualAmount: 30000, creditCardId: 'nu', paidOnCard: true, paidDate: '2026-12-17' });
    // Nubank closes the 26th, due the 4th: the 1st parcela is in jan/27's fatura.
    const list = parcels(e.purchaseInstallmentPlanId!);
    expect(list.map((p) => `${p.year}-${p.month}:${p.plannedAmount}`)).toEqual(['2027-1:10000', '2027-2:10000', '2027-3:10000']);
    expect(countableEntries(fin().entries).map((x) => x.id)).toEqual([banho]);
    expect(faturaCharges('nu', 2027, 1, fin().entries, useCreditCardStore.getState().cards).map((c) => c.entry.name)).toEqual(['Ração']);
  });

  it('moves the caixinha money reserved for it onto the parcelas, keeping the rest for Banho', () => {
    payEntryOnCard(racao, { creditCardId: 'nu', installments: 3, amount: 30000, date: '2026-12-17' });
    const deposits = ozzy().movements;
    expect(deposits.reduce((s, m) => s + m.amount, 0)).toBe(53200);
    expect(deposits.find((m) => m.forEntryIds)).toMatchObject({ amount: 23200, forEntryIds: [banho] });
    expect(deposits.find((m) => m.purchaseEntryId)).toMatchObject({ amount: 30000, purchaseEntryId: racao, date: '2026-12-01' });

    const plan = caixinhaPlan(useCaixinhaStore.getState().caixinhas, fin().entries, useCreditCardStore.getState().cards, { year: 2026, month: 12 });
    const r = plan.reservations.get(ozzy().id)!.find((x) => x.kind === 'purchase')!;
    expect(r.slices.map((s) => `${s.year}-${s.month}:${s.amount}`)).toEqual(['2027-1:10000', '2027-2:10000', '2027-3:10000']);
    expect(plan.coverByEntry.get(banho)?.total).toBe(23200);
  });

  it('à vista: no parcelas, the whole reservation moves', () => {
    payEntryOnCard(banho, { creditCardId: 'nu', installments: 1, amount: 23200, date: '2026-12-17' });
    expect(entry(banho).purchaseInstallmentPlanId).toBeUndefined();
    expect(useInstallmentStore.getState().plans).toHaveLength(0);
    expect(ozzy().movements.find((m) => m.purchaseEntryId === banho)?.amount).toBe(23200);
  });

  it('removing the payment undoes it: parcelas gone, account payment again, money reserved for it again', () => {
    payEntryOnCard(racao, { creditCardId: 'nu', installments: 3, amount: 30000, date: '2026-12-17' });
    fin().resetPayment(racao);
    const e = entry(racao);
    expect(e).toMatchObject({ isPaid: false });
    expect(e.creditCardId).toBeUndefined();
    expect(e.paidOnCard).toBeUndefined();
    expect(e.purchaseInstallmentPlanId).toBeUndefined();
    expect(useInstallmentStore.getState().plans).toHaveLength(0);
    expect(fin().entries.filter((x) => x.installmentPlanId)).toHaveLength(0);
    expect(ozzy().movements.find((m) => m.amount === 30000)).toMatchObject({ forEntryIds: [racao] });
    expect(countableEntries(fin().entries)).toHaveLength(2);
  });

  it('un-ticking paid undoes it too', () => {
    payEntryOnCard(racao, { creditCardId: 'nu', installments: 2, amount: 30000, date: '2026-12-17' });
    fin().togglePaid(racao);
    expect(entry(racao).creditCardId).toBeUndefined();
    expect(useInstallmentStore.getState().plans).toHaveLength(0);
  });

  it('a template sync keeps the card it was paid on', () => {
    const tplId = useTemplateStore.getState().addTemplate({ name: 'Ração', categoryId: 'cat-ozzy', plannedAmount: 30000, isActive: true } as never);
    fin().updateEntry(racao, { templateId: tplId });
    payEntryOnCard(racao, { creditCardId: 'nu', installments: 3, amount: 30000, date: '2026-12-17' });
    fin().syncTemplateEntries(tplId, { name: 'Ração Premier', categoryId: 'cat-ozzy', plannedAmount: 32000, recurringMonths: [], recurringYears: [] });
    expect(entry(racao)).toMatchObject({ name: 'Ração Premier', creditCardId: 'nu', paidOnCard: true });
  });
});
