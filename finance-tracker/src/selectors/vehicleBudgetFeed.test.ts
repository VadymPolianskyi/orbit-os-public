import { describe, it, expect } from 'vitest';
import type { MonthlyEntry, Vehicle } from '../types';
import { allVehicleExpenses, budgetExpenseType, budgetVehicleExpenses, litersFromText } from './vehicleBudgetFeed';
import { fuelKindFromText } from '../utils/fuelKinds';
import { costSummary, fuelEconomy, nextRevision } from './vehicleSelectors';

const car: Vehicle = {
  id: 'car', name: 'HR-V', kind: 'car', make: 'Honda', model: 'HR-V', year: 2021, color: '#1e3a8a',
  purchaseDate: '2024-06-01', purchaseOdometer: 30000, revisionEveryKm: 10000, revisionEveryMonths: 12,
  odometerLog: [], budgetCategoryId: 'carro', budgetExcludedSubcategoryIds: ['autoescola'],
};
const subs = [
  { id: 'gas', categoryId: 'carro', name: 'Gasolina' },
  { id: 'ipva', categoryId: 'carro', name: 'IPVA 2026' },
  { id: 'lic', categoryId: 'carro', name: 'Licenciamento Anual 2026' },
  { id: 'rev', categoryId: 'carro', name: 'Revisao 2026' },
  { id: 'acc', categoryId: 'carro', name: 'Acessorios' },
  { id: 'autoescola', categoryId: 'carro', name: 'Autoescola' },
];
let n = 0;
const entry = (p: Partial<MonthlyEntry>): MonthlyEntry => ({
  id: `e${++n}`, year: 2026, month: 11, categoryId: 'carro', name: 'x', plannedAmount: 1000, isPaid: true, actualAmount: 1000, ...p,
});

describe('type from the lançamento', () => {
  it('entry name wins over the subcategory, accents ignored', () => {
    expect(budgetExpenseType('Bateria de carro', 'Acessorios')).toBe('bateria');
    expect(budgetExpenseType('Gasolina Aditivada', 'Gasolina')).toBe('combustivel');
    expect(budgetExpenseType('IPVA Cotas 2026')).toBe('ipva');
    expect(budgetExpenseType('Licenciamento Anual 2026')).toBe('licenciamento');
    expect(budgetExpenseType('Revisao de Carro')).toBe('revisao');
    expect(budgetExpenseType('Capa de cachorro para porta de carro', 'Acessorios')).toBe('acessorios');
    expect(budgetExpenseType('Pedágio BR-101')).toBe('pedagio');
  });

  it('reads litres from the name', () => {
    expect(litersFromText('Gasolina aditivada 44L')).toBe(44);
    expect(litersFromText('posto 40,5 litros')).toBe(40.5);
    expect(litersFromText('Gasolina')).toBeUndefined();
  });

  it('reads the fuel kind from the name, and none from a bare "Gasolina"', () => {
    expect(fuelKindFromText('Gasolina aditivada 44L')).toBe('aditivada');
    expect(fuelKindFromText('Gasolina Comum')).toBe('comum');
    expect(fuelKindFromText('Álcool')).toBe('etanol');
    expect(fuelKindFromText('Gasolina')).toBeUndefined();
  });
});

describe('budgetVehicleExpenses', () => {
  const entries = [
    entry({ name: 'Gasolina aditivada 44L', subcategoryId: 'gas', paidDate: '2026-09-02', actualAmount: 30100 }),
    entry({ name: 'IPVA Cotas 2026', subcategoryId: 'ipva', actualAmount: 74748 }),
    entry({ name: 'Licenciamento Anual 2026', subcategoryId: 'lic', actualAmount: 14937 }),
    entry({ name: 'Aula', subcategoryId: 'autoescola' }),
    entry({ name: 'Revisao de carro', subcategoryId: 'rev', year: 2027, month: 1, isPaid: false, actualAmount: undefined, plannedAmount: 300000 }),
    entry({ name: 'Luz', categoryId: 'casa' }),
  ];

  it('reads the connected category, skips excluded subcategories and other categories', () => {
    const rows = budgetVehicleExpenses(car, entries, subs, new Set());
    expect(rows.map((r) => r.type)).toEqual(['combustivel', 'ipva', 'licenciamento', 'revisao']);
    expect(rows.every((r) => r.source === 'budget' && r.id === `budget:${r.linkedEntryId}`)).toBe(true);
    expect(rows[0]).toMatchObject({ amount: 30100, date: '2026-09-02', liters: 44, fuelKind: 'aditivada', status: 'done' });
    expect(rows[3]).toMatchObject({ status: 'planned', amount: 300000, date: '2027-01-01' });
  });

  it('never repeats an entry a Garagem expense already links, or one excluded by hand', () => {
    const linked = new Set([entries[1].id]);
    const v = { ...car, budgetExcludedEntryIds: [entries[2].id] };
    const ids = budgetVehicleExpenses(v, entries, subs, linked).map((r) => r.linkedEntryId);
    expect(ids).not.toContain(entries[1].id);
    expect(ids).not.toContain(entries[2].id);
  });

  it('skips faturas and the parcelas of a card purchase (the purchase counts once)', () => {
    const purchase = entry({ name: 'Pneus 4x', purchaseInstallmentPlanId: 'plan', actualAmount: 200000 });
    const parcela = entry({ name: 'Pneus 1/4', installmentPlanId: 'plan', actualAmount: 50000 });
    const fatura = entry({ name: 'Fatura', linkedCreditCardId: 'nu' });
    const rows = budgetVehicleExpenses(car, [purchase, parcela, fatura], subs, new Set());
    expect(rows.map((r) => r.title)).toEqual(['Pneus 4x']);
  });

  it('Garagem extras complete a budget row (type, km, litres)', () => {
    const e = entry({ name: 'Posto Shell', subcategoryId: 'gas' });
    const v = { ...car, budgetExtras: { [e.id]: { odometer: 74000, liters: 40, fullTank: true } } };
    expect(budgetVehicleExpenses(v, [e], subs, new Set())[0]).toMatchObject({ odometer: 74000, liters: 40, fullTank: true, type: 'combustivel' });
  });

  it('feeds the totals but not the revision schedule (parcelas have no km)', () => {
    const own = [{ id: 'r', vehicleId: 'car', date: '2026-05-08', type: 'revisao' as const, title: 'Revisão 60 mil', amount: 0, odometer: 60000, status: 'done' as const }];
    const parcelas = [6, 7, 8].map((m) => entry({ name: 'Revisao de Carro', subcategoryId: 'rev', month: m, actualAmount: 56297 }));
    const all = allVehicleExpenses([car], own, parcelas, subs);
    expect(costSummary(car, all, '2026-12-04').total).toBe(3 * 56297);
    expect(nextRevision(car, all, '2026-12-04')!.lastKm).toBe(60000);
    expect(fuelEconomy('car', all).fillUps).toHaveLength(0);
  });
});
