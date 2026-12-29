import type { Vehicle, VehicleExpense } from '../types';
import { catalogFor } from '../utils/vehicleCatalog';
import { daysBetween, fuelEconomy, kmPerDay, odometerPoints, type FuelEconomy } from './vehicleSelectors';

/** Litres the tank holds: what was typed on the vehicle, else the catalogue's figure. null = not known. */
export function tankCapacity(vehicle: Vehicle): number | null {
  return vehicle.tankLiters ?? catalogFor(vehicle.catalogId)?.tankLiters ?? null;
}

/**
 * How the level before a fill-up is known:
 * - measured: filled to the top, so what was left is the capacity minus the litres added;
 * - assumed: the same sum, but nobody said whether it was filled to the top;
 * - estimated: worked out from the previous level, the km driven and the km/L;
 * - unknown: not enough was logged.
 */
export type TankBasis = 'measured' | 'assumed' | 'estimated' | 'unknown';

export interface TankFill {
  expense: VehicleExpense;
  /** Litres in the tank before and after; both null when `basis` is unknown. */
  before: number | null;
  after: number | null;
  /** Litres that went in: as logged, else the difference between the two levels. */
  added: number | null;
  /** Litres logged beyond what the tank holds (a typo, or a wrong tank size). */
  over: number;
  /** Km since the previous fill-up, when both have the odometer. */
  distance: number | null;
  basis: TankBasis;
}

const clamp = (n: number, max: number) => Math.min(max, Math.max(0, n));

function rateOf(fill: VehicleExpense, fuel: FuelEconomy): number | null {
  return fuel.byKind.find((k) => k.kind === fill.fuelKind)?.kmPerL ?? fuel.average;
}

/** The tank before and after each fill-up, oldest first. */
export function tankFills(capacity: number, fuel: FuelEconomy): TankFill[] {
  const stretch = new Map(fuel.segments.map((s) => [s.fillId, s.kmPerL]));
  const out: TankFill[] = [];
  let prev: TankFill | null = null;
  // The measured km/L of the full-to-full stretch being walked. Using it keeps a partial fill-up's
  // estimate consistent with the full tank that closes the stretch.
  let measuredRate: number | null = null;

  for (const e of fuel.fillUps) {
    const km = e.odometer ?? 0;
    const prevKm = prev?.expense.odometer ?? 0;
    const distance = km > 0 && prevKm > 0 && km >= prevKm ? km - prevKm : null;
    const rate = prev ? (measuredRate ?? rateOf(prev.expense, fuel)) : null;
    const expected = prev?.after != null && distance !== null && rate ? clamp(prev.after - distance / rate, capacity) : null;
    const liters = (e.liters ?? 0) > 0 ? e.liters! : null;

    let before: number | null = null;
    let after: number | null = null;
    let basis: TankBasis = 'unknown';
    if (liters !== null && e.fullTank !== false) {
      before = clamp(capacity - liters, capacity);
      after = capacity;
      basis = e.fullTank ? 'measured' : 'assumed';
    } else if (liters !== null && expected !== null) {
      // What was left plus what went in can't be more than the tank holds.
      before = Math.min(expected, clamp(capacity - liters, capacity));
      after = Math.min(capacity, before + liters);
      basis = 'estimated';
    } else if (liters === null && e.fullTank) {
      before = expected;
      after = capacity;
      basis = expected === null ? 'unknown' : 'estimated';
    }

    const fill: TankFill = {
      expense: e,
      before,
      after,
      added: liters ?? (before !== null && after !== null ? after - before : null),
      over: liters === null ? 0 : Math.max(0, liters - capacity),
      distance,
      basis,
    };
    out.push(fill);
    prev = fill;
    if (e.fullTank && km > 0) measuredRate = stretch.get(e.id) ?? null;
  }
  return out;
}

export interface TankNow {
  liters: number;
  /** Km since the last fill-up; an estimate unless the odometer was read today. */
  driven: number;
  rangeKm: number;
  /** Days until empty at the recent pace; null without a pace. */
  daysLeft: number | null;
  /** The sums say it ran dry: most likely a fill-up wasn't logged. */
  ranOut: boolean;
}

/** What is probably in the tank today: the last level minus the km driven since. */
export function tankNow(vehicle: Vehicle, expenses: VehicleExpense[], fills: TankFill[], fuel: FuelEconomy, today: string): TankNow | null {
  const last = fills[fills.length - 1];
  if (vehicle.sold || !last || last.after === null || !last.expense.odometer) return null;
  const rate = rateOf(last.expense, fuel);
  if (!rate) return null;
  const points = odometerPoints(vehicle, expenses);
  const reading = points[points.length - 1];
  const pace = kmPerDay(points);
  const kmToday = reading.km + (pace ?? 0) * Math.max(0, daysBetween(reading.date, today));
  const driven = Math.max(0, kmToday - last.expense.odometer);
  const left = last.after - driven / rate;
  const liters = Math.max(0, left);
  const rangeKm = liters * rate;
  return { liters, driven, rangeKm, daysLeft: pace ? Math.floor(rangeKm / pace) : null, ranOut: left <= 0 };
}

export interface TankHabits {
  /** Average share of the tank left when filling up, 0..1. */
  usualBefore: number | null;
  lowest: number | null;
  /** Km a full tank gives at the average consumption. */
  fullRangeKm: number | null;
  /** Centavos to fill an empty tank at the last price paid. */
  fullCost: number | null;
}

export function tankHabits(capacity: number, fills: TankFill[], fuel: FuelEconomy): TankHabits {
  const known = fills.filter((f) => f.before !== null).map((f) => f.before! / capacity);
  const priced = [...fills].reverse().find((f) => (f.expense.liters ?? 0) > 0 && f.expense.amount > 0)?.expense;
  return {
    usualBefore: known.length ? known.reduce((s, x) => s + x, 0) / known.length : null,
    lowest: known.length ? Math.min(...known) : null,
    fullRangeKm: fuel.average ? capacity * fuel.average : null,
    fullCost: priced ? Math.round((priced.amount / priced.liters!) * capacity) : null,
  };
}

/** The tank as it would be with `draft` saved: what the fill-up form shows while typing. */
export function previewFill(vehicle: Vehicle, expenses: VehicleExpense[], draft: VehicleExpense): TankFill | null {
  const capacity = tankCapacity(vehicle);
  if (!capacity) return null;
  const fuel = fuelEconomy(vehicle.id, [...expenses.filter((e) => e.id !== draft.id), draft]);
  return tankFills(capacity, fuel).find((f) => f.expense.id === draft.id) ?? null;
}
