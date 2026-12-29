import { describe, it, expect } from 'vitest';
import type { Vehicle, VehicleExpense } from '../types';
import { fuelEconomy } from './vehicleSelectors';
import { previewFill, tankCapacity, tankFills, tankHabits, tankNow } from './fuelTank';

const car: Vehicle = {
  id: 'car', name: 'Car', kind: 'car', make: 'X', model: 'Y', year: 2021, color: '#1e3a8a',
  purchaseDate: '2026-01-01', purchaseOdometer: 0, revisionEveryKm: 10000, revisionEveryMonths: 12,
  odometerLog: [], tankLiters: 50,
};
let n = 0;
const fill = (date: string, odometer: number | undefined, liters: number | undefined, fullTank?: boolean): VehicleExpense => ({
  id: `f${++n}`, vehicleId: 'car', type: 'combustivel', title: 'x', status: 'done', amount: (liters ?? 0) * 600, date, odometer, liters, fullTank,
});
const run = (list: VehicleExpense[]) => {
  const fuel = fuelEconomy('car', list);
  return { fuel, fills: tankFills(50, fuel) };
};

describe('tankCapacity', () => {
  it('typed on the vehicle, else the catalogue, else unknown', () => {
    expect(tankCapacity(car)).toBe(50);
    expect(tankCapacity({ ...car, tankLiters: undefined, catalogId: 'honda-hrv-exl-18-2021' })).toBe(50);
    expect(tankCapacity({ ...car, tankLiters: undefined })).toBeNull();
  });
});

describe('tankFills', () => {
  it('a full tank tells what was left: 20 L into 50 means 30 were there', () => {
    expect(run([fill('2026-11-01', 1000, 20, true)]).fills[0]).toMatchObject({ before: 30, after: 50, added: 20, basis: 'measured', over: 0 });
  });

  it('nobody said it was full: assumed so, and marked', () => {
    expect(run([fill('2026-11-01', 1000, 40)]).fills[0]).toMatchObject({ before: 10, after: 50, basis: 'assumed' });
  });

  it('a partial fill-up is estimated from the km driven, at the km/L measured on that stretch', () => {
    // 500 km on 10 + 40 L = 10 km/L. After 200 km: 50 - 20 = 30, plus 10 = 40.
    const { fills } = run([fill('2026-11-01', 1000, 40, true), fill('2026-11-05', 1200, 10, false), fill('2026-11-10', 1500, 40, true)]);
    expect(fills[1]).toMatchObject({ basis: 'estimated', distance: 200 });
    expect(fills[1].before).toBeCloseTo(30);
    expect(fills[1].after).toBeCloseTo(40);
    // ...and 300 km later (30 L) the full tank confirms it: 10 L left.
    expect(fills[2].before).toBeCloseTo(10);
  });

  it('is unknown with no level or km to start from', () => {
    const { fills } = run([fill('2026-11-01', 1000, 10, false), fill('2026-11-05', undefined, undefined)]);
    expect(fills.map((f) => f.basis)).toEqual(['unknown', 'unknown']);
    expect(fills[0]).toMatchObject({ before: null, after: null, added: 10 });
  });

  it('more litres than the tank holds: empty before, and the excess reported', () => {
    expect(run([fill('2026-11-01', 1000, 53, true)]).fills[0]).toMatchObject({ before: 0, after: 50, over: 3 });
  });

  it('a partial fill-up never goes above the capacity', () => {
    const { fills } = run([fill('2026-11-01', 1000, 40, true), fill('2026-11-10', 1400, 40, true), fill('2026-11-11', 1410, 20, false)]);
    expect(fills[2]).toMatchObject({ before: 30, after: 50 });
  });
});

describe('tankNow', () => {
  const list = [fill('2026-11-01', 1000, 40, true), fill('2026-11-11', 1400, 40, true)]; // 10 km/L

  it('takes off the km read since the last fill-up', () => {
    const v = { ...car, odometerLog: [{ date: '2026-11-15', km: 1600 }] };
    const { fuel, fills } = run(list);
    const now = tankNow(v, list, fills, fuel, '2026-11-15')!;
    expect(now).toMatchObject({ driven: 200, ranOut: false });
    expect(now.liters).toBeCloseTo(30);
    expect(now.rangeKm).toBeCloseTo(300);
  });

  it('adds the recent pace for the days since the last reading, and never goes below empty', () => {
    const { fuel, fills } = run(list);
    const soon = tankNow(car, list, fills, fuel, '2026-11-21')!;
    expect(soon.driven).toBeGreaterThan(0);
    expect(soon.liters).toBeLessThan(50);
    expect(tankNow(car, list, fills, fuel, '2027-11-21')).toMatchObject({ liters: 0, daysLeft: 0, ranOut: true });
  });

  it('null for a sold vehicle, or before any km/L is measured', () => {
    const { fuel, fills } = run(list);
    expect(tankNow({ ...car, sold: true }, list, fills, fuel, '2026-11-15')).toBeNull();
    const one = run([list[0]]);
    expect(tankNow(car, [list[0]], one.fills, one.fuel, '2026-11-15')).toBeNull();
  });
});

describe('tankHabits and previewFill', () => {
  it('usual and lowest level, full-tank range and price', () => {
    const { fuel, fills } = run([fill('2026-11-01', 1000, 30, true), fill('2026-11-11', 1400, 40, true)]);
    const h = tankHabits(50, fills, fuel);
    expect(h.usualBefore).toBeCloseTo(0.3);
    expect(h.lowest).toBeCloseTo(0.2);
    expect(h.fullRangeKm).toBeCloseTo(500);
    expect(h.fullCost).toBe(30000);
  });

  it('previews a fill-up being typed, replacing the saved one when editing', () => {
    const saved = fill('2026-11-01', 1000, 30, true);
    expect(previewFill(car, [saved], { ...saved, liters: 45 })).toMatchObject({ before: 5, after: 50 });
    expect(previewFill({ ...car, tankLiters: undefined }, [saved], saved)).toBeNull();
  });
});
