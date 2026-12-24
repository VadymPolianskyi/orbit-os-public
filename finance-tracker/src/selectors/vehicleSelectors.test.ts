import { describe, it, expect } from 'vitest';
import type { Vehicle, VehicleExpense } from '../types';
import { costSummary, currentOdometer, fuelEconomy, kmByYear, kmPerDay, nextRevision, odometerPoints } from './vehicleSelectors';

const car: Vehicle = {
  id: 'car',
  name: 'HR-V',
  kind: 'car',
  make: 'Honda',
  model: 'HR-V',
  year: 2021,
  color: '#1e3a8a',
  purchaseDate: '2021-04-30',
  purchaseOdometer: 0,
  revisionEveryKm: 10000,
  revisionEveryMonths: 12,
  odometerLog: [],
};

let n = 0;
const exp = (p: Partial<VehicleExpense>): VehicleExpense => ({
  id: `e${++n}`,
  vehicleId: 'car',
  date: '2026-01-01',
  type: 'outro',
  title: 'x',
  amount: 0,
  status: 'done',
  ...p,
});

// The user's real revision history (Car_Moto.xlsx).
const revisions = [
  exp({ type: 'revisao', date: '2022-04-20', odometer: 10020 }),
  exp({ type: 'revisao', date: '2023-03-11', odometer: 20086 }),
  exp({ type: 'revisao', date: '2024-01-09', odometer: 29995 }),
  exp({ type: 'revisao', date: '2025-01-28', odometer: 35760, amount: 357000 }),
  exp({ type: 'revisao', date: '2025-10-16', odometer: 45950, amount: 87790 }),
  exp({ type: 'revisao', date: '2026-05-08', odometer: 60000, amount: 337772 }),
];

describe('odometer', () => {
  it('collects purchase, readings and done expenses, never going down', () => {
    const v = { ...car, odometerLog: [{ date: '2026-06-01', km: 59000 }] }; // typo below the revision
    const pts = odometerPoints(v, revisions);
    expect(pts[0]).toEqual({ date: '2021-04-30', km: 0 });
    expect(pts.map((p) => p.km)).toEqual([0, 10020, 20086, 29995, 35760, 45950, 60000]);
    expect(currentOdometer(v, revisions)).toBe(60000);
  });

  it('ignores planned expenses', () => {
    expect(currentOdometer(car, [exp({ status: 'planned', odometer: 99999 })])).toBe(0);
  });

  it('pace looks back ~6 months, not the whole life', () => {
    const pace = kmPerDay(odometerPoints(car, revisions))!;
    // The nearest reading ≥180 days back is 2025-10-16 (204 days): 14 050 km → ~69 km/day.
    expect(pace).toBeCloseTo((60000 - 45950) / 204, 3);
  });
});

describe('nextRevision', () => {
  it('counts from the last revision: 70 000 km or 2027-05-08', () => {
    const r = nextRevision(car, revisions, '2026-12-04')!;
    expect(r.lastKm).toBe(60000);
    expect(r.dueKm).toBe(70000);
    expect(r.dueDate).toBe('2027-05-08');
    expect(r.kmLeft).toBe(10000);
    expect(r.timeProgress).toBeGreaterThan(0.5);
    // At ~69 km/day since May, the car has very likely already passed 70 000 km.
    expect(r.estimatedKm!).toBeGreaterThan(70000);
    expect(r.dueByReason).toBe('km');
    expect(r.dueBy < r.dueDate).toBe(true);
  });

  it('is overdue once the km is past, and when the date is past', () => {
    const byKm = nextRevision({ ...car, odometerLog: [{ date: '2026-11-01', km: 70500 }] }, revisions, '2026-12-04')!;
    expect(byKm.status).toBe('overdue');
    expect(byKm.kmLeft).toBe(-500);
    const byDate = nextRevision(car, revisions, '2027-06-01')!;
    expect(byDate.status).toBe('overdue');
  });

  it('is "soon" past 85% of the interval', () => {
    const r = nextRevision({ ...car, odometerLog: [{ date: '2026-06-01', km: 68800 }] }, revisions, '2026-06-02')!;
    expect(r.status).toBe('soon');
  });

  it('goes by milestone: the 70k revision done at 69 400 km, from the budget, makes the next one 80k', () => {
    const fromBudget = {
      id: 'budget:rev70', vehicleId: car.id, date: '2026-12-11', type: 'revisao' as const, title: 'Revisao de carro',
      amount: 84036, odometer: 69400, status: 'done' as const, source: 'budget' as const, linkedEntryId: 'rev70',
    };
    const r = nextRevision(car, [...revisions, fromBudget], '2026-12-13')!;
    expect(r).toMatchObject({ lastKm: 69400, lastDate: '2026-12-11', dueKm: 80000, dueDate: '2027-12-11', kmLeft: 10600 });
    expect(r.kmProgress).toBe(0);
  });

  it('ignores budget revision rows without km (parcelas of a revision)', () => {
    const parcela = { id: 'budget:p', vehicleId: car.id, date: '2026-11-05', type: 'revisao' as const, title: 'Revisao de Carro',
      amount: 56297, status: 'done' as const, source: 'budget' as const };
    expect(nextRevision(car, [...revisions, parcela], '2026-12-04')!.lastKm).toBe(60000);
  });

  it('counts from the purchase with no revision yet; null once sold', () => {
    const r = nextRevision(car, [], '2021-06-01')!;
    expect(r.dueKm).toBe(10000);
    expect(r.dueDate).toBe('2022-04-30');
    expect(nextRevision({ ...car, sold: true }, revisions, '2026-12-04')).toBeNull();
  });
});

describe('costSummary', () => {
  const ipva = [1, 2, 3, 4, 5].map((i) => exp({ type: 'ipva', date: `2025-0${i}-10`, amount: 80542 }));
  const planned = exp({ type: 'pneus', status: 'planned', amount: 120000, date: '2027-01-10' });
  const all = [...revisions, ...ipva, planned];

  it('totals done costs only; planned reported apart; revisions without price add 0', () => {
    const c = costSummary(car, all, '2026-12-04');
    expect(c.total).toBe(357000 + 87790 + 337772 + 5 * 80542);
    expect(c.plannedTotal).toBe(120000);
    expect(c.plannedCount).toBe(1);
    expect(c.byType[0]).toEqual({ type: 'revisao', total: 782562, count: 6 });
  });

  it('has a row for every year owned, even empty ones', () => {
    const c = costSummary(car, all, '2026-12-04');
    expect(c.byYear.map((y) => y.year)).toEqual([2021, 2022, 2023, 2024, 2025, 2026]);
    expect(c.byYear.find((y) => y.year === 2025)!.byType.ipva).toBe(402710);
  });

  it('R$/km over km driven, R$/month since purchase', () => {
    const c = costSummary(car, all, '2026-12-04');
    expect(c.kmDriven).toBe(60000);
    expect(c.perKm).toBeCloseTo(c.total / 60000, 5);
    expect(c.monthsOwned).toBeCloseTo(67.1, 0);
  });

  it('a sold vehicle stops the clock at the sale date', () => {
    const moto: Vehicle = { ...car, id: 'm', purchaseDate: '2024-03-18', sold: true, soldDate: '2025-03-18' };
    const c = costSummary(moto, [exp({ vehicleId: 'm', type: 'revisao', amount: 5500, date: '2024-04-20', odometer: 1000 })], '2026-12-04');
    expect(Math.round(c.monthsOwned)).toBe(12);
    expect(c.perKm).toBeCloseTo(5.5, 5);
  });

  it('perKm is null before any km is recorded', () => {
    expect(costSummary(car, [exp({ amount: 100 })], '2026-12-04').perKm).toBeNull();
  });
});

describe('kmByYear', () => {
  it('interpolates readings into calendar years', () => {
    const rows = kmByYear([
      { date: '2025-01-01', km: 0 },
      { date: '2026-01-01', km: 10000 },
    ]);
    expect(rows.map((r) => r.year)).toEqual([2025, 2026]);
    expect(rows[0].km).toBeGreaterThan(9950);
    expect(rows.reduce((s, r) => s + r.km, 0)).toBe(10000);
  });
});

describe('fuelEconomy', () => {
  const fuel = (date: string, odometer: number, liters: number, fullTank: boolean, amount = 25000) =>
    exp({ type: 'combustivel', date, odometer, liters, fullTank, amount });

  it('measures full tank to full tank, counting partial fills in between', () => {
    const f = fuelEconomy('car', [
      fuel('2026-11-01', 60000, 40, true),
      fuel('2026-11-08', 60200, 10, false),
      fuel('2026-11-15', 60500, 40, true),
    ]);
    expect(f.segments).toHaveLength(1);
    expect(f.segments[0].distance).toBe(500);
    expect(f.segments[0].liters).toBe(50);
    expect(f.average).toBeCloseTo(10, 5);
    expect(f.pricePerLiter).toBeCloseTo(75000 / 90, 5);
  });

  it('needs two full tanks; fill-ups without km or litres are skipped', () => {
    const f = fuelEconomy('car', [fuel('2026-11-01', 60000, 40, true), exp({ type: 'combustivel', amount: 20000 })]);
    expect(f.segments).toHaveLength(0);
    expect(f.average).toBeNull();
    expect(f.fillUps).toHaveLength(2);
  });

  it('litres of a fill-up without km still count: they moved the car too', () => {
    const f = fuelEconomy('car', [
      fuel('2026-11-01', 60000, 40, true),
      exp({ type: 'combustivel', date: '2026-11-08', liters: 10, amount: 6000 }),
      fuel('2026-11-15', 60500, 40, true),
    ]);
    expect(f.average).toBeCloseTo(10, 5); // was 12.5: the 10 L were dropped
  });

  it('a fill-up without litres in between makes the stretch unmeasurable', () => {
    const f = fuelEconomy('car', [
      fuel('2026-11-01', 60000, 40, true),
      exp({ type: 'combustivel', date: '2026-11-08', amount: 6000 }),
      fuel('2026-11-15', 60500, 40, true),
      fuel('2026-11-25', 60900, 40, true),
    ]);
    expect(f.segments.map((s) => s.distance)).toEqual([400]);
  });

  it('km/L belongs to the tank that was burned; the newest fill-up has none yet', () => {
    const fills = [fuel('2026-12-21', 69931, 41.6, true), fuel('2026-12-23', 70255, 24.8, true), fuel('2026-12-23', 70704, 31.4, true), fuel('2026-12-23', 71008, 26.9, true)];
    const byFill = new Map(fuelEconomy('car', fills).segments.map((s) => [s.fillId, s.kmPerL]));
    expect(fills.map((f) => byFill.get(f.id)?.toFixed(1))).toEqual(['13.1', '14.3', '11.3', undefined]);
  });

  it('compares fuels: a stretch belongs to the fuel it was driven on; mixed ones to none', () => {
    const k = (e: VehicleExpense, fuelKind: VehicleExpense['fuelKind']) => ({ ...e, fuelKind });
    const f = fuelEconomy('car', [
      k(fuel('2026-10-01', 60000, 40, true, 24000), 'comum'),
      k(fuel('2026-10-10', 60400, 40, true, 26000), 'aditivada'), // 400 km on comum → 10 km/L
      k(fuel('2026-10-20', 60900, 40, true, 26000), 'aditivada'), // 500 km on aditivada → 12.5 km/L
      k(fuel('2026-10-25', 61000, 10, false, 6000), 'comum'),
      k(fuel('2026-11-01', 61300, 30, true, 18000), 'comum'), // mixed
    ]);
    expect(f.segments.map((s) => s.kind)).toEqual(['comum', 'aditivada', null]);
    const [comum, aditivada] = f.byKind;
    expect(comum).toMatchObject({ kind: 'comum', fillUps: 3, kmPerL: 10, pricePerLiter: 600, costPerKm: 60, distance: 400 });
    expect(aditivada).toMatchObject({ kind: 'aditivada', fillUps: 2, kmPerL: 12.5, pricePerLiter: 650, costPerKm: 52 });
  });
});
