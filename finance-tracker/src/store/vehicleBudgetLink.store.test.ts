// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { useVehicleStore } from './vehicleStore';
import { useFinancialStore } from './financialStore';
import { useCategoryStore } from './categoryStore';
import { defaultBudgetTarget, deleteVehicleExpense, markVehicleExpenseDone, saveVehicleExpense } from './vehicleBudgetLink';

let vid = '';
const base = { date: '2026-11-20', type: 'bateria' as const, title: 'Bateria', amount: 65000, status: 'done' as const };

beforeEach(() => {
  localStorage.clear();
  useVehicleStore.setState(useVehicleStore.getInitialState(), true);
  useFinancialStore.setState(useFinancialStore.getInitialState(), true);
  useCategoryStore.setState(useCategoryStore.getInitialState(), true);
  vid = useVehicleStore.getState().addVehicle({
    name: 'HR-V', kind: 'car', make: 'Honda', model: 'HR-V', year: 2021, color: '#1e3a8a',
    purchaseDate: '2021-04-30', purchaseOdometer: 0, revisionEveryKm: 10000, revisionEveryMonths: 12, odometerLog: [],
  });
});

const target = () => {
  const { categories, subcategories } = useCategoryStore.getState();
  return defaultBudgetTarget('bateria', categories, subcategories);
};
const entries = () => useFinancialStore.getState().entries;
const expense = (id: string) => useVehicleStore.getState().expenses.find((e) => e.id === id)!;

describe('default budget category', () => {
  it('maps maintenance types to Transporte › Manutenção do carro, fuel and insurance to their own', () => {
    const { categories, subcategories } = useCategoryStore.getState();
    expect(defaultBudgetTarget('bateria', categories, subcategories)).toEqual({ categoryId: 'cat-transporte', subcategoryId: 'sub-manutencao-carro' });
    expect(defaultBudgetTarget('combustivel', categories, subcategories)).toEqual({ categoryId: 'cat-combustivel' });
    expect(defaultBudgetTarget('seguro', categories, subcategories)).toEqual({ categoryId: 'cat-seguros', subcategoryId: 'sub-seguro-carro' });
  });

  it('fuel of a vehicle fed by a budget category goes to that category', () => {
    const cats = [{ id: 'carro', name: 'Carro', color: '#000' }];
    const subs = [{ id: 'gas', categoryId: 'carro', name: 'Gasolina' }];
    const vehicle = { ...useVehicleStore.getState().vehicles[0], budgetCategoryId: 'carro' };
    expect(defaultBudgetTarget('combustivel', cats, subs, vehicle)).toEqual({ categoryId: 'carro', subcategoryId: 'gas' });
  });

  it('falls back to the category name when the seed id is gone', () => {
    const cats = [{ id: 'x1', name: 'transporte', color: '#000' }];
    expect(defaultBudgetTarget('multa', cats, [])).toEqual({ categoryId: 'x1' });
    expect(defaultBudgetTarget('combustivel', cats, [])).toBeNull();
  });
});

describe('saveVehicleExpense', () => {
  it('without the box ticked, stays out of the budget', () => {
    saveVehicleExpense({ ...base, vehicleId: vid }, { linkToBudget: false, target: target() });
    expect(entries()).toHaveLength(0);
    expect(useVehicleStore.getState().expenses).toHaveLength(1);
  });

  it('linked: creates a paid avulso and keeps it in step on edit', () => {
    const id = saveVehicleExpense({ ...base, vehicleId: vid }, { linkToBudget: true, target: target() });
    expect(entries()).toHaveLength(1);
    const entry = entries()[0];
    expect(expense(id).linkedEntryId).toBe(entry.id);
    expect(entry).toMatchObject({
      year: 2026, month: 11, name: 'HR-V · Bateria', plannedAmount: 65000, actualAmount: 65000,
      isPaid: true, isQuickExpense: true, paidDate: '2026-11-20', categoryId: 'cat-transporte',
    });

    saveVehicleExpense({ ...base, vehicleId: vid, amount: 70000, date: '2026-12-02' }, { linkToBudget: true, target: target() }, id);
    expect(entries()).toHaveLength(1);
    expect(entries()[0]).toMatchObject({ month: 12, plannedAmount: 70000, actualAmount: 70000, paidDate: '2026-12-02' });
  });

  it('unticking keeps the lançamento but unlinks it', () => {
    const id = saveVehicleExpense({ ...base, vehicleId: vid }, { linkToBudget: true, target: target() });
    saveVehicleExpense({ ...base, vehicleId: vid, amount: 1 }, { linkToBudget: false, target: target() }, id);
    expect(expense(id).linkedEntryId).toBeUndefined();
    expect(entries()[0].plannedAmount).toBe(65000);
  });

  it('a planned expense never reaches the budget, even with the box ticked', () => {
    saveVehicleExpense({ ...base, vehicleId: vid, type: 'pneus', title: 'Roda', status: 'planned' }, { linkToBudget: true, target: target() });
    expect(entries()).toHaveLength(0);
  });

  it('planned → done links at completion time', () => {
    const id = saveVehicleExpense({ ...base, vehicleId: vid, type: 'pneus', title: 'Roda', status: 'planned', amount: 120000 }, { linkToBudget: false });
    markVehicleExpenseDone(id, '2026-12-10', 115000, { linkToBudget: true, target: target() });
    expect(expense(id)).toMatchObject({ status: 'done', amount: 115000, date: '2026-12-10' });
    expect(entries()).toHaveLength(1);
    expect(entries()[0].plannedAmount).toBe(115000);
  });
});

describe('deleting', () => {
  it('deleting the lançamento in the budget only unlinks the vehicle expense', () => {
    const id = saveVehicleExpense({ ...base, vehicleId: vid }, { linkToBudget: true, target: target() });
    useFinancialStore.getState().deleteEntry(entries()[0].id);
    expect(expense(id).linkedEntryId).toBeUndefined();
    expect(expense(id).amount).toBe(65000);
  });

  it('deleting the vehicle expense keeps the lançamento unless asked', () => {
    const a = saveVehicleExpense({ ...base, vehicleId: vid }, { linkToBudget: true, target: target() });
    deleteVehicleExpense(a, false);
    expect(entries()).toHaveLength(1);
    const b = saveVehicleExpense({ ...base, vehicleId: vid }, { linkToBudget: true, target: target() });
    deleteVehicleExpense(b, true);
    expect(entries()).toHaveLength(1);
    expect(useVehicleStore.getState().expenses).toHaveLength(0);
  });
});
