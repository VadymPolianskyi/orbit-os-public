import type { FuelKind, Vehicle, VehicleExpense, VehicleExpenseType } from '../types';
import { FUEL_KIND_ORDER } from '../utils/fuelKinds';

const DAY = 86_400_000;

function toTime(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).getTime();
}
function toISO(t: number): string {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function addMonths(iso: string, months: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const target = new Date(y, m - 1 + months, 1);
  const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  target.setDate(Math.min(d, lastDay));
  return toISO(target.getTime());
}
export function daysBetween(a: string, b: string): number {
  return Math.round((toTime(b) - toTime(a)) / DAY);
}

export function vehicleExpenses(vehicleId: string, expenses: VehicleExpense[]): VehicleExpense[] {
  return expenses.filter((e) => e.vehicleId === vehicleId);
}

export interface OdometerPoint {
  date: string;
  km: number;
}

/**
 * Every known (date, km) of a vehicle — purchase, "Atualizar km" readings and
 * done expenses that recorded the odometer — by date, and never going down
 * (a typo can't make the car un-drive).
 */
export function odometerPoints(vehicle: Vehicle, expenses: VehicleExpense[]): OdometerPoint[] {
  const raw: OdometerPoint[] = [
    { date: vehicle.purchaseDate, km: vehicle.purchaseOdometer },
    ...(vehicle.odometerLog ?? []),
    ...vehicleExpenses(vehicle.id, expenses)
      .filter((e) => e.status === 'done' && typeof e.odometer === 'number' && e.odometer > 0)
      .map((e) => ({ date: e.date, km: e.odometer! })),
  ];
  raw.sort((a, b) => a.date.localeCompare(b.date) || a.km - b.km);
  const out: OdometerPoint[] = [];
  for (const p of raw) {
    const prev = out[out.length - 1];
    if (prev && p.km < prev.km) continue;
    if (prev && prev.date === p.date) out[out.length - 1] = p;
    else out.push(p);
  }
  return out;
}

export function currentOdometer(vehicle: Vehicle, expenses: VehicleExpense[]): number {
  const pts = odometerPoints(vehicle, expenses);
  return pts.reduce((m, p) => Math.max(m, p.km), vehicle.purchaseOdometer);
}

/**
 * Recent driving pace in km/day: from the last reading back to one at least
 * 180 days earlier (so a long-ago year of light use doesn't dilute it), or to
 * the first reading. null with fewer than two readings a week apart.
 */
export function kmPerDay(points: OdometerPoint[]): number | null {
  if (points.length < 2) return null;
  const last = points[points.length - 1];
  let base = points[0];
  for (let i = points.length - 2; i >= 0; i--) {
    base = points[i];
    if (daysBetween(points[i].date, last.date) >= 180) break;
  }
  const days = daysBetween(base.date, last.date);
  if (days < 7) return null;
  return Math.max(0, (last.km - base.km) / days);
}

export type RevisionStatus = 'ok' | 'soon' | 'overdue';

export interface NextRevision {
  /** The revision it counts from (null: counts from the purchase). */
  lastDate: string;
  lastKm: number;
  dueKm: number;
  dueDate: string;
  currentKm: number;
  kmLeft: number;
  daysLeft: number;
  /** 0..1+ of the km interval / the time interval already used. */
  kmProgress: number;
  timeProgress: number;
  /** Last recorded odometer reading and how old it is. */
  lastReadingDate: string;
  daysSinceReading: number;
  /** Where the odometer probably is today, at the recent pace (null: no pace). */
  estimatedKm: number | null;
  /** When the km limit is reached at the recent pace. */
  projectedKmDate: string | null;
  /** Whichever comes first: the date limit or the projected km date. */
  dueBy: string;
  dueByReason: 'km' | 'time';
  status: RevisionStatus;
}

/** The next service for a vehicle in use — by km or by time, whichever comes first. null once sold. */
export function nextRevision(vehicle: Vehicle, expenses: VehicleExpense[], today: string): NextRevision | null {
  if (vehicle.sold) return null;
  const revisions = vehicleExpenses(vehicle.id, expenses)
    // Budget rows count once they carry the km of the service (set in Garagem); the
    // parcelas of a revision paid in installments have none and aren't the service itself.
    .filter((e) => e.type === 'revisao' && e.status === 'done' && (e.source !== 'budget' || (e.odometer ?? 0) > 0))
    .sort((a, b) => a.date.localeCompare(b.date));
  const last = revisions[revisions.length - 1];
  const lastDate = last?.date ?? vehicle.purchaseDate;
  const lastKm = last?.odometer ?? vehicle.purchaseOdometer;
  // Revisions go by milestone (10k, 20k, …): one done at 69 400 km is the 70k revision
  // and the next is due at 80k, not 79 400. The history agrees: the 40k one was at 35 760.
  const every = vehicle.revisionEveryKm;
  const dueKm = Math.round(lastKm / every) * every + every;
  const dueDate = addMonths(lastDate, vehicle.revisionEveryMonths);

  const points = odometerPoints(vehicle, expenses);
  const reading = points[points.length - 1];
  const currentKm = Math.max(reading.km, lastKm);
  const pace = kmPerDay(points);
  const daysSinceReading = Math.max(0, daysBetween(reading.date, today));
  const estimatedKm = pace === null ? null : Math.round(currentKm + pace * daysSinceReading);

  const kmLeft = dueKm - currentKm;
  const daysLeft = daysBetween(today, dueDate);
  const kmProgress = (currentKm - lastKm) / Math.max(1, dueKm - lastKm);
  const totalDays = Math.max(1, daysBetween(lastDate, dueDate));
  const timeProgress = daysBetween(lastDate, today) / totalDays;
  const projectedKmDate = pace && pace > 0 ? toISO(toTime(reading.date) + (kmLeft / pace) * DAY) : null;

  const byKm = projectedKmDate !== null && projectedKmDate < dueDate;
  const dueBy = byKm ? projectedKmDate! : dueDate;

  const overdue = kmLeft <= 0 || daysLeft < 0;
  const soon = !overdue && (Math.max(kmProgress, timeProgress) >= 0.85 || daysBetween(today, dueBy) <= 30);
  return {
    lastDate,
    lastKm,
    dueKm,
    dueDate,
    currentKm,
    kmLeft,
    daysLeft,
    kmProgress,
    timeProgress,
    lastReadingDate: reading.date,
    daysSinceReading,
    estimatedKm,
    projectedKmDate,
    dueBy,
    dueByReason: byKm ? 'km' : 'time',
    status: overdue ? 'overdue' : soon ? 'soon' : 'ok',
  };
}

export interface YearCost {
  year: number;
  total: number;
  byType: Partial<Record<VehicleExpenseType, number>>;
}

export interface CostSummary {
  total: number;
  plannedTotal: number;
  plannedCount: number;
  last12Months: number;
  byType: { type: VehicleExpenseType; total: number; count: number }[];
  byYear: YearCost[];
  monthsOwned: number;
  perMonth: number;
  kmDriven: number;
  /** centavos per km; null before any km is recorded. */
  perKm: number | null;
}

/** What the vehicle has cost so far (done expenses only; planned ones are reported apart). */
export function costSummary(vehicle: Vehicle, expenses: VehicleExpense[], today: string): CostSummary {
  const own = vehicleExpenses(vehicle.id, expenses);
  const done = own.filter((e) => e.status === 'done');
  const planned = own.filter((e) => e.status === 'planned');
  const total = done.reduce((s, e) => s + e.amount, 0);

  const typeMap = new Map<VehicleExpenseType, { total: number; count: number }>();
  const yearMap = new Map<number, YearCost>();
  for (const e of done) {
    const t = typeMap.get(e.type) ?? { total: 0, count: 0 };
    t.total += e.amount;
    t.count += 1;
    typeMap.set(e.type, t);
    const y = Number(e.date.slice(0, 4));
    const yc = yearMap.get(y) ?? { year: y, total: 0, byType: {} };
    yc.total += e.amount;
    yc.byType[e.type] = (yc.byType[e.type] ?? 0) + e.amount;
    yearMap.set(y, yc);
  }
  // Every year owned gets a row, even one with nothing logged.
  const endIso = vehicle.sold && vehicle.soldDate ? vehicle.soldDate : today;
  const firstYear = Number(vehicle.purchaseDate.slice(0, 4));
  const lastYear = Math.max(Number(endIso.slice(0, 4)), ...[...yearMap.keys()]);
  for (let y = firstYear; y <= lastYear; y++) if (!yearMap.has(y)) yearMap.set(y, { year: y, total: 0, byType: {} });

  const yearAgo = addMonths(today, -12);
  const last12Months = done.filter((e) => e.date > yearAgo && e.date <= today).reduce((s, e) => s + e.amount, 0);

  const monthsOwned = Math.max(1, daysBetween(vehicle.purchaseDate, endIso) / 30.4375);
  const kmDriven = currentOdometer(vehicle, expenses) - vehicle.purchaseOdometer;

  // Years before the purchase only exist because of earlier-owner records with no cost.
  const purchaseYear = Number(vehicle.purchaseDate.slice(0, 4));
  for (const [y, yc] of yearMap) if (y < purchaseYear && yc.total === 0) yearMap.delete(y);

  return {
    total,
    plannedTotal: planned.reduce((s, e) => s + e.amount, 0),
    plannedCount: planned.length,
    last12Months,
    byType: [...typeMap.entries()].map(([type, v]) => ({ type, ...v })).sort((a, b) => b.total - a.total),
    byYear: [...yearMap.values()].sort((a, b) => a.year - b.year),
    monthsOwned,
    perMonth: Math.round(total / monthsOwned),
    kmDriven,
    perKm: kmDriven > 0 ? total / kmDriven : null,
  };
}

/** Linear km at a date between known readings; clamps to the first/last reading. */
export function kmAt(points: OdometerPoint[], iso: string): number {
  if (points.length === 0) return 0;
  if (iso <= points[0].date) return points[0].km;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    if (iso <= b.date) {
      const span = daysBetween(a.date, b.date) || 1;
      return a.km + ((b.km - a.km) * daysBetween(a.date, iso)) / span;
    }
  }
  return points[points.length - 1].km;
}

/** Km driven per calendar year, interpolated between readings — only years the readings cover. */
export function kmByYear(points: OdometerPoint[]): { year: number; km: number }[] {
  if (points.length < 2) return [];
  const first = Number(points[0].date.slice(0, 4));
  const last = Number(points[points.length - 1].date.slice(0, 4));
  const out: { year: number; km: number }[] = [];
  for (let y = first; y <= last; y++) {
    out.push({ year: y, km: Math.round(kmAt(points, `${y}-12-31`) - kmAt(points, `${y - 1}-12-31`)) });
  }
  return out;
}

export interface FuelSegment {
  /** The full tank whose fuel was burned (it opened the stretch), not the later fill-up that measured it. */
  fillId: string;
  /** When that tank was filled. */
  date: string;
  distance: number;
  liters: number;
  kmPerL: number;
  /** What was in the tank over these km; null when mixed or not said. */
  kind: FuelKind | null;
}

/** The benchmark: one row per fuel used. */
export interface FuelKindStats {
  kind: FuelKind;
  fillUps: number;
  /** centavos per litre. */
  pricePerLiter: number | null;
  /** Measured only over stretches driven on this fuel alone. */
  kmPerL: number | null;
  distance: number;
  /** centavos per km: what decides which fuel is really cheaper. */
  costPerKm: number | null;
}

export interface FuelEconomy {
  segments: FuelSegment[];
  /** Total distance ÷ total litres over measured segments; null with none. */
  average: number | null;
  /** centavos per litre, over every fill-up with litres. */
  pricePerLiter: number | null;
  /** centavos per km, at the average price and consumption. */
  costPerKm: number | null;
  byKind: FuelKindStats[];
  fillUps: VehicleExpense[];
}

function litrePrice(fills: VehicleExpense[]): number | null {
  const priced = fills.filter((e) => (e.liters ?? 0) > 0 && e.amount > 0);
  const liters = priced.reduce((s, e) => s + e.liters!, 0);
  return liters > 0 ? priced.reduce((s, e) => s + e.amount, 0) / liters : null;
}
function consumption(segments: FuelSegment[]): number | null {
  const liters = segments.reduce((s, x) => s + x.liters, 0);
  return liters > 0 ? segments.reduce((s, x) => s + x.distance, 0) / liters : null;
}
const perKm = (price: number | null, kmPerL: number | null) => (price && kmPerL ? price / kmPerL : null);

/**
 * Consumption measured full tank to full tank: the litres of every fill-up
 * after the previous full tank (partial ones included, with or without km)
 * moved the car the km between the two full tanks. A fill-up without litres
 * in between makes that stretch unmeasurable: some of its fuel is unknown.
 *
 * A stretch is credited to the fuel it was driven ON, i.e. the one put in by the
 * full tank that opened it (and any partial after it), not the one that closed it.
 *
 * Ported to mcp-server/fuel.js — keep the two in step.
 */
export function fuelEconomy(vehicleId: string, expenses: VehicleExpense[]): FuelEconomy {
  const fills = vehicleExpenses(vehicleId, expenses)
    .filter((e) => e.type === 'combustivel' && e.status === 'done')
    .sort((a, b) => a.date.localeCompare(b.date) || (a.odometer ?? 0) - (b.odometer ?? 0));

  const segments: FuelSegment[] = [];
  let anchor: VehicleExpense | null = null;
  let liters = 0;
  let unknown = false;
  let kinds = new Set<FuelKind | undefined>();
  for (const f of fills) {
    if (anchor) {
      if ((f.liters ?? 0) > 0) liters += f.liters!;
      else unknown = true;
    }
    if (f.fullTank && (f.odometer ?? 0) > 0) {
      if (anchor && !unknown && f.odometer! > anchor.odometer!) {
        const distance = f.odometer! - anchor.odometer!;
        const kind = kinds.size === 1 ? ([...kinds][0] ?? null) : null;
        segments.push({ fillId: anchor.id, date: anchor.date, distance, liters, kmPerL: distance / liters, kind });
      }
      anchor = f;
      liters = 0;
      unknown = false;
      kinds = new Set([f.fuelKind]);
    } else if (anchor) kinds.add(f.fuelKind);
  }

  const average = consumption(segments);
  const pricePerLiter = litrePrice(fills);
  const byKind = FUEL_KIND_ORDER.flatMap((kind): FuelKindStats[] => {
    const own = fills.filter((f) => f.fuelKind === kind);
    if (!own.length) return [];
    const driven = segments.filter((s) => s.kind === kind);
    const kmPerL = consumption(driven);
    const price = litrePrice(own);
    return [{
      kind,
      fillUps: own.length,
      pricePerLiter: price,
      kmPerL,
      distance: driven.reduce((s, x) => s + x.distance, 0),
      costPerKm: perKm(price, kmPerL),
    }];
  });
  return { segments, average, pricePerLiter, costPerKm: perKm(pricePerLiter, average), byKind, fillUps: fills };
}
