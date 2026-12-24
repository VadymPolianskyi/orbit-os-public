const fuel = require('../fuel');
const { InputError } = require('../data');

const car = (extra = {}) => ({
  id: 'car', name: 'HR-V', kind: 'car', purchaseDate: '2024-06-01', purchaseOdometer: 30000, odometerLog: [{ date: '2026-12-01', km: 69400 }],
  budgetCategoryId: 'carro', budgetExcludedSubcategoryIds: ['escola'], ...extra,
});
function doc(vehicles = [car(), { id: 'moto', name: 'Moto', sold: true, purchaseDate: '2020-01-01', purchaseOdometer: 0 }], entries = []) {
  const k = (state, version = 1) => ({ state, version });
  return {
    'finance-categories': k({ categories: [{ id: 'carro', name: 'Carro' }], subcategories: [{ id: 'gas', categoryId: 'carro', name: 'Gasolina' }, { id: 'escola', categoryId: 'carro', name: 'Autoescola' }] }),
    'finance-entries': k({ entries, monthConfigs: [] }, 2),
    'finance-vehicles': k({ vehicles, expenses: [] }),
  };
}
const entries = (d) => d['finance-entries'].state.entries;
const expenses = (d) => d['finance-vehicles'].state.expenses;
const fill = (p) => ({ date: '2026-12-22', odometerKm: 69600, fuel: 'aditivada', fullTank: true, liters: 40, totalBRL: 260, ...p });

describe('log a fill-up', () => {
  test('one fill-up in Garagem, one linked spending in the car category, counted once', () => {
    const d = doc();
    const r = fuel.logFuel(d, fill(), 'vadym');
    expect(r.logged).toMatchObject({ odometerKm: 69600, fuel: 'aditivada', liters: 40, totalBRL: 260, pricePerLiterBRL: 6.5, inBudget: true });
    expect(entries(d)).toHaveLength(1);
    expect(entries(d)[0]).toMatchObject({ categoryId: 'carro', subcategoryId: 'gas', name: 'HR-V · Gasolina aditivada', actualAmount: 26000, isPaid: true, isQuickExpense: true, addedBy: 'vadym', year: 2026, month: 12, paidDate: '2026-12-22' });
    expect(expenses(d)[0]).toMatchObject({ type: 'combustivel', fuelKind: 'aditivada', odometer: 69600, amount: 26000, status: 'done', linkedEntryId: entries(d)[0].id });
    expect(fuel.fuelLog(d).vehicles[0]).toMatchObject({ totalFillUps: 1, currentKm: 69600 });
  });

  test('the next full tank gives km/L, and fuels are compared by cost per km', () => {
    const d = doc();
    fuel.logFuel(d, fill({ date: '2026-12-02', fuel: 'comum', totalBRL: 240 }), 'vadym');
    const r = fuel.logFuel(d, fill({ date: '2026-12-10', odometerKm: 70000 }), 'vadym');
    expect(r.previousTank).toMatchObject({ date: '2026-12-02', fuel: 'comum', kmPerL: 10, kmDrivenOnThisTank: 400 });
    expect(r.logged.kmPerL).toBeUndefined(); // not known until the next fill-up
    const last = fuel.logFuel(d, fill({ date: '2026-12-20', odometerKm: 70500 }), 'vadym');
    expect(last.vehicle.byFuel).toEqual([
      { fuel: 'comum', fillUps: 1, averagePricePerLiterBRL: 6, kmPerL: 10, measuredOverKm: 400, costPerKmBRL: 0.6 },
      { fuel: 'aditivada', fillUps: 2, averagePricePerLiterBRL: 6.5, kmPerL: 12.5, measuredOverKm: 500, costPerKmBRL: 0.52 },
    ]);
  });

  test('litres or total can come from the price per litre; numbers that disagree are refused', () => {
    expect(fuel.logFuel(doc(), fill({ totalBRL: undefined, pricePerLiterBRL: 6.5 }), 'vadym').logged.totalBRL).toBe(260);
    expect(fuel.logFuel(doc(), fill({ liters: undefined, pricePerLiterBRL: 6.5 }), 'vadym').logged.liters).toBe(40);
    expect(() => fuel.logFuel(doc(), fill({ pricePerLiterBRL: 5 }), 'vadym')).toThrow(/check the numbers/);
    expect(() => fuel.logFuel(doc(), fill({ totalBRL: undefined }), 'vadym')).toThrow(/two of/);
  });

  test('an odometer that goes backwards, and the same fill-up twice, are refused', () => {
    const d = doc();
    expect(() => fuel.logFuel(d, fill({ odometerKm: 6960 }), 'vadym')).toThrow(/69400 km on 2026-12-01/);
    fuel.logFuel(d, fill(), 'vadym');
    expect(() => fuel.logFuel(d, fill(), 'vadym')).toThrow(/already logged/);
    expect(entries(d)).toHaveLength(1);
  });

  test('a spending already in the budget is completed, not counted twice', () => {
    const d = doc(undefined, [{ id: 'g1', year: 2026, month: 12, categoryId: 'carro', subcategoryId: 'gas', name: 'Gasolina', plannedAmount: 26000, actualAmount: 26000, isPaid: true, paidDate: '2026-12-22' }]);
    expect(() => fuel.logFuel(d, fill(), 'vadym')).toThrow(/budgetEntryId "g1"/);
    const r = fuel.logFuel(d, fill({ budgetEntryId: 'g1' }), 'vadym');
    expect(r.logged).toMatchObject({ id: 'budget:g1', odometerKm: 69600, liters: 40, fuel: 'aditivada', totalBRL: 260 });
    expect(entries(d)).toHaveLength(1);
    expect(expenses(d)).toHaveLength(0);
    expect(d['finance-vehicles'].state.vehicles[0].budgetExtras.g1).toEqual({ type: 'combustivel', odometer: 69600, fuelKind: 'aditivada', fullTank: true, liters: 40 });
  });

  test('two vehicles in use: asks which', () => {
    expect(() => fuel.logFuel(doc([car(), car({ id: 'b', name: 'Fit' })]), fill(), 'vadym')).toThrow(InputError);
  });
});

test('budget rows are read like the app does: names give litres and fuel, other costs are left out', () => {
  const e = (id, name, subcategoryId = 'gas') => ({ id, year: 2026, month: 9, categoryId: 'carro', subcategoryId, name, plannedAmount: 30100, actualAmount: 30100, isPaid: true, paidDate: '2026-09-02' });
  const v = fuel.fuelLog(doc(undefined, [e('a', 'Gasolina aditivada 44L'), e('b', 'Lavagem'), e('c', 'Gasolina', 'escola')])).vehicles[0];
  expect(v.fillUps).toHaveLength(1);
  expect(v.fillUps[0]).toMatchObject({ id: 'budget:a', liters: 44, fuel: 'aditivada', missing: ['odometerKm', 'fullTank'] });
});

test('editing keeps the spending in step; deleting removes both', () => {
  const d = doc();
  const { id } = fuel.logFuel(d, fill(), 'vadym').logged;
  fuel.updateFuel(d, { id, fuel: 'comum', totalBRL: 250, date: '2027-01-02' });
  expect(entries(d)[0]).toMatchObject({ name: 'HR-V · Gasolina comum', actualAmount: 25000, plannedAmount: 25000, year: 2027, month: 1, paidDate: '2027-01-02' });
  expect(fuel.deleteFuel(d, { id }).budgetEntryDeleted).toBe(true);
  expect(entries(d)).toHaveLength(0);
  expect(expenses(d)).toHaveLength(0);
});

test('a fill-up whose spending moved to a card keeps the card bill in step', () => {
  const fw = require('../financeWrites');
  const ctx = { today: { year: 2026, month: 12, day: 22, date: '2026-12-22', ym: '2026-12' }, people: [{ id: 'vadym', name: 'Vadym P' }] };
  const bills = [[2026, 12], [2027, 1]].map(([year, month]) => ({ id: `fat${month}`, year, month, categoryId: 'casa', name: 'Fatura Nubank', plannedAmount: 0, isPaid: false, dueDayOfMonth: 27 }));
  const d = doc(undefined, bills);
  d['finance-credit-cards'] = { version: 1, state: { cards: [{ id: 'nu', name: 'Nubank', color: '#000000', closingDay: 20, dueDay: 27 }] } };
  const { id } = fuel.logFuel(d, fill(), 'vadym').logged;
  fw.updateEntry(d, { entryId: entries(d).at(-1).id, creditCardId: 'nu' }, ctx);
  const bill = () => entries(d).filter((e) => e.name === 'Fatura Nubank').reduce((n, e) => n + e.plannedAmount, 0);
  expect(bill()).toBe(26000);
  fuel.updateFuel(d, { id, totalBRL: 200 }, 'updated', ctx);
  expect(bill()).toBe(20000);
  fuel.deleteFuel(d, { id }, ctx);
  expect(bill()).toBe(0);
});
