// @vitest-environment jsdom
// Shared household data: every spending says who added it, and two people generating the
// same month at once must not end up with two copies of a recurring bill.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { useFinancialStore, stableEntryId } from './financialStore';
import { useCreditCardStore } from './creditCardStore';
import { useInstallmentStore } from './installmentStore';
import { useVehicleStore } from './vehicleStore';
import { useCategoryStore } from './categoryStore';
import { saveCardPurchase } from './cardPurchase';
import { saveVehicleExpense } from './vehicleBudgetLink';
import { setMe } from '../sync/people';
import { mergeDocs, type Json } from '../sync/merge';
import { prepareFinanceAdopt } from '../sync/appSync';
import { isGeneratedEntry, markEntriesAddedBy } from '../utils/addedBy';
import type { MonthlyEntry, SpendingTemplate } from '../types';

const PEOPLE = [
  { id: 'vadym', name: 'Vadym Polianskyi' },
  { id: 'joyce', name: 'Joyce Example' },
];
const actAs = (id: 'vadym' | 'joyce') => setMe({ ...PEOPLE.find((p) => p.id === id)!, people: PEOPLE });
const entries = () => useFinancialStore.getState().entries;
const reset = () => {
  localStorage.clear();
  useFinancialStore.setState(useFinancialStore.getInitialState(), true);
  useInstallmentStore.setState(useInstallmentStore.getInitialState(), true);
  useVehicleStore.setState(useVehicleStore.getInitialState(), true);
  useCategoryStore.setState(useCategoryStore.getInitialState(), true);
  useCreditCardStore.setState({ cards: [{ id: 'nu', name: 'Nubank', color: '#8b5cf6', dueDay: 4, closingDay: 26 }] });
};

beforeEach(reset);
afterEach(() => setMe(null));

describe('who added a spending', () => {
  it('addEntry records the person using the app', () => {
    actAs('joyce');
    const id = useFinancialStore.getState().addEntry({ year: 2026, month: 12, categoryId: 'c', name: 'Farmácia', plannedAmount: 5000, isPaid: true });
    expect(entries().find((e) => e.id === id)?.addedBy).toBe('joyce');
    actAs('vadym');
    const id2 = useFinancialStore.getState().addEntry({ year: 2026, month: 12, categoryId: 'c', name: 'Mercado', plannedAmount: 5000, isPaid: true });
    expect(entries().find((e) => e.id === id2)?.addedBy).toBe('vadym');
  });

  it('an explicit author wins over the current person', () => {
    actAs('vadym');
    const id = useFinancialStore.getState().addEntry({ year: 2026, month: 12, categoryId: 'c', name: 'X', plannedAmount: 1, isPaid: false, addedBy: 'joyce' });
    expect(entries().find((e) => e.id === id)?.addedBy).toBe('joyce');
  });

  it('without a known person (sync off) no author is invented', () => {
    const id = useFinancialStore.getState().addEntry({ year: 2026, month: 12, categoryId: 'c', name: 'X', plannedAmount: 1, isPaid: false });
    expect(entries().find((e) => e.id === id)).not.toHaveProperty('addedBy');
  });

  it('editing an entry never changes who added it', () => {
    actAs('joyce');
    const id = useFinancialStore.getState().addEntry({ year: 2026, month: 12, categoryId: 'c', name: 'X', plannedAmount: 1, isPaid: false });
    actAs('vadym');
    useFinancialStore.getState().updateEntry(id, { plannedAmount: 2 });
    useFinancialStore.getState().togglePaid(id);
    expect(entries().find((e) => e.id === id)?.addedBy).toBe('joyce');
  });

  it('Registrar gasto (card purchase, à vista and parcelado) records the person', () => {
    actAs('joyce');
    const avista = saveCardPurchase({ name: 'Padaria', categoryId: 'c', amount: 2000, date: '2026-12-10', installments: 1, creditCardId: '' });
    const parcelado = saveCardPurchase({ name: 'TV', categoryId: 'c', amount: 300000, date: '2026-12-10', installments: 3, creditCardId: 'nu' });
    expect(entries().find((e) => e.id === avista)?.addedBy).toBe('joyce');
    expect(entries().find((e) => e.id === parcelado)?.addedBy).toBe('joyce');
    // The parcelas are generated from the plan: no author of their own.
    const parcelas = entries().filter((e) => e.installmentPlanId);
    expect(parcelas.length).toBe(3);
    expect(parcelas.every((e) => e.addedBy === undefined)).toBe(true);
  });

  it('a Garagem expense posted to the budget records the person', () => {
    actAs('joyce');
    const vid = useVehicleStore.getState().addVehicle({
      name: 'HR-V', kind: 'car', make: 'Honda', model: 'HR-V', year: 2021, color: '#1e3a8a',
      purchaseDate: '2021-04-30', purchaseOdometer: 0, revisionEveryKm: 10000, revisionEveryMonths: 12, odometerLog: [],
    });
    const expenseId = saveVehicleExpense(
      { vehicleId: vid, date: '2026-12-02', type: 'combustivel', title: 'Gasolina', amount: 25000, status: 'done' },
      { linkToBudget: true, target: { categoryId: 'cat-transporte' } }
    );
    const linked = useVehicleStore.getState().expenses.find((e) => e.id === expenseId)?.linkedEntryId;
    expect(entries().find((e) => e.id === linked)?.addedBy).toBe('joyce');
  });
});

describe('existing data becomes the owner\'s', () => {
  const e = (over: Partial<MonthlyEntry>): MonthlyEntry => ({ id: 'x', year: 2026, month: 1, categoryId: 'c', name: 'n', plannedAmount: 1, isPaid: false, ...over });

  it('markEntriesAddedBy skips generated entries and ones that already have an author', () => {
    const list = [e({ id: 'a' }), e({ id: 'b', templateId: 't' }), e({ id: 'c', installmentPlanId: 'p' }), e({ id: 'd', isTaxPrediction: true }), e({ id: 'f', addedBy: 'joyce' })];
    expect(markEntriesAddedBy(list, 'vadym').map((x) => x.addedBy)).toEqual(['vadym', undefined, undefined, undefined, 'joyce']);
    expect(isGeneratedEntry(list[1])).toBe(true);
    // Nothing to change: same array back (no needless store write).
    const done = [e({ addedBy: 'vadym' })];
    expect(markEntriesAddedBy(done, 'vadym')).toBe(done);
  });

  it('adopting the owner\'s browser data marks every hand-added spending as his', () => {
    const doc = {
      'finance-entries': { state: { entries: [e({ id: 'a' }), e({ id: 'b', templateId: 't' })], monthConfigs: [] }, version: 1 },
      'finance-categories': { state: { categories: [] }, version: 3 },
    } as unknown as Record<string, Json>;
    const out = prepareFinanceAdopt(doc, 'vadym') as unknown as { 'finance-entries': { state: { entries: MonthlyEntry[] } }; 'finance-categories': unknown };
    expect(out['finance-entries'].state.entries.map((x) => x.addedBy)).toEqual(['vadym', undefined]);
    expect(out['finance-categories']).toEqual(doc['finance-categories']);
    expect(prepareFinanceAdopt({}, 'vadym')).toEqual({});
  });
});

describe('generated entries get the same id on every device', () => {
  const template: SpendingTemplate = { id: 't-net', categoryId: 'c', name: 'Internet', plannedAmount: 12000, isRecurring: true, recurringMonths: [], recurringYears: [] } as SpendingTemplate;

  it('templates, installment plans and tax forecasts use deterministic ids', () => {
    useFinancialStore.getState().generateFromTemplates(2026, 12, [template]);
    expect(entries().map((x) => x.id)).toEqual(['tpl-t-net-2026-12']);
    useFinancialStore.getState().syncInstallmentEntries({ id: 'p1', name: 'Sofá', categoryId: 'c', totalAmount: 300, monthlyAmount: 100, startYear: 2026, startMonth: 11, numberOfMonths: 3, color: '#000' });
    expect(entries().filter((x) => x.installmentPlanId === 'p1').map((x) => x.id)).toEqual(['inst-p1-2026-11', 'inst-p1-2026-12', 'inst-p1-2027-1']);
  });

  it('falls back to a random id if the stable one is already taken', () => {
    expect(stableEntryId('tpl-a-2026-1', [{ id: 'other' }])).toBe('tpl-a-2026-1');
    const taken = stableEntryId('tpl-a-2026-1', [{ id: 'tpl-a-2026-1' }]);
    expect(taken).not.toBe('tpl-a-2026-1');
    expect(taken.length).toBeGreaterThan(5);
  });

  it('two people opening the same month at once end up with ONE copy of each recurring bill', () => {
    const base = { entries: [] as MonthlyEntry[] };
    // Vadym's device
    useFinancialStore.getState().generateFromTemplates(2026, 12, [template]);
    const vadyms = { entries: entries() };
    // Joyce's device, independently, from the same starting point
    reset();
    useFinancialStore.getState().generateFromTemplates(2026, 12, [template]);
    const joyces = { entries: entries() };
    const merged = mergeDocs(base as unknown as Json, vadyms as unknown as Json, joyces as unknown as Json) as unknown as { entries: MonthlyEntry[] };
    expect(merged.entries.filter((x) => x.templateId === 't-net')).toHaveLength(1);
  });
});
