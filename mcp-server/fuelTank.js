// The car's odometer over time and what is in its tank. Ports of finance-tracker's selectors/fuelTank.ts and
// of odometerPoints / kmPerDay in selectors/vehicleSelectors.ts (keep in step). Litres, km and centavos.
const { compact, round } = require('./lib');

const DAY = 864e5;
const time = (iso) => Date.parse(`${iso.slice(0, 10)}T00:00:00Z`);
const days = (a, b) => Math.round((time(b) - time(a)) / DAY);

/** Known (date, km) readings by date and never going down: a typo can't make the car un-drive. */
function odometerPoints(readings) {
  const out = [];
  for (const p of [...readings].sort((a, b) => a.date.localeCompare(b.date) || a.km - b.km)) {
    const prev = out[out.length - 1];
    if (prev && p.km < prev.km) continue;
    if (prev?.date === p.date) out[out.length - 1] = p;
    else out.push(p);
  }
  return out;
}

/** Recent pace: from the last reading back to one at least 180 days earlier. */
function kmPerDay(points) {
  if (points.length < 2) return null;
  const last = points[points.length - 1];
  let base;
  for (let i = points.length - 2; i >= 0; i--) {
    base = points[i];
    if (days(base.date, last.date) >= 180) break;
  }
  const n = days(base.date, last.date);
  return n < 7 ? null : Math.max(0, (last.km - base.km) / n);
}

/** Tank sizes of the vehicles the app knows in detail (its utils/vehicleCatalog.ts). */
const CATALOG_TANKS = { 'honda-hrv-exl-18-2021': 50 };
const tankCapacity = (vehicle) => vehicle.tankLiters ?? CATALOG_TANKS[vehicle.catalogId] ?? null;

const clamp = (n, max) => Math.min(max, Math.max(0, n));
const rateOf = (fill, economy) => economy.byKind.find((k) => k.kind === fill.fuelKind)?.kmPerL ?? economy.average;

/** The tank before and after each fill-up, oldest first. */
function tankFills(capacity, fills, economy) {
  const stretch = new Map(economy.segments.map((s) => [s.fillId, s.kmPerL]));
  const out = [];
  let prev = null;
  // The measured km/L of the full-to-full stretch being walked.
  let measuredRate = null;
  for (const e of fills) {
    const km = e.odometer ?? 0;
    const prevKm = prev?.expense.odometer ?? 0;
    const distance = km > 0 && prevKm > 0 && km >= prevKm ? km - prevKm : null;
    const rate = prev ? measuredRate ?? rateOf(prev.expense, economy) : null;
    const expected = prev && prev.after !== null && distance !== null && rate ? clamp(prev.after - distance / rate, capacity) : null;
    const liters = e.liters > 0 ? e.liters : null;
    let before = null;
    let after = null;
    let basis = 'unknown';
    if (liters !== null && e.fullTank !== false) {
      before = clamp(capacity - liters, capacity);
      after = capacity;
      basis = e.fullTank ? 'measured' : 'assumed';
    } else if (liters !== null && expected !== null) {
      before = Math.min(expected, clamp(capacity - liters, capacity));
      after = Math.min(capacity, before + liters);
      basis = 'estimated';
    } else if (liters === null && e.fullTank) {
      before = expected;
      after = capacity;
      basis = expected === null ? 'unknown' : 'estimated';
    }
    prev = {
      expense: e,
      before,
      after,
      added: liters ?? (before !== null && after !== null ? after - before : null),
      over: liters === null ? 0 : Math.max(0, liters - capacity),
      distance,
      basis,
    };
    out.push(prev);
    if (e.fullTank && km > 0) measuredRate = stretch.get(e.id) ?? null;
  }
  return out;
}

/** What is probably in the tank today: the last level minus the km driven since. */
function tankNow(vehicle, points, fills, economy, today) {
  const last = fills[fills.length - 1];
  if (vehicle.sold || !last || last.after === null || !last.expense.odometer) return null;
  const rate = rateOf(last.expense, economy);
  if (!rate) return null;
  const reading = points[points.length - 1];
  const pace = kmPerDay(points);
  const driven = Math.max(0, reading.km + (pace ?? 0) * Math.max(0, days(reading.date, today)) - last.expense.odometer);
  const left = last.after - driven / rate;
  const liters = Math.max(0, left);
  const rangeKm = liters * rate;
  return { liters, driven, rangeKm, daysLeft: pace ? Math.floor(rangeKm / pace) : null, ranOut: left <= 0 };
}

function tankHabits(capacity, fills, economy) {
  const known = fills.filter((f) => f.before !== null).map((f) => f.before / capacity);
  const priced = [...fills].reverse().find((f) => f.expense.liters > 0 && f.expense.amount > 0)?.expense;
  return {
    usualBefore: known.length ? known.reduce((s, x) => s + x, 0) / known.length : null,
    lowest: known.length ? Math.min(...known) : null,
    fullRangeKm: economy.average ? capacity * economy.average : null,
    fullCost: priced ? Math.round((priced.amount / priced.liters) * capacity) : null,
  };
}

const pct = (share) => (share === null ? undefined : Math.round(share * 100));

/** The tank as finance_fuel shows it: the summary, and the levels of each fill-up by its id. */
function tankView(vehicle, points, fillUps, economy, today) {
  const capacity = tankCapacity(vehicle);
  if (!capacity) return { levels: new Map() };
  const fills = tankFills(capacity, fillUps, economy);
  const now = tankNow(vehicle, points, fills, economy, today);
  const habits = tankHabits(capacity, fills, economy);
  return {
    tank: compact({
      sizeLiters: capacity,
      now: now && compact({
        liters: round(now.liters, 1),
        pct: pct(now.liters / capacity),
        kmSinceFillUp: Math.round(now.driven),
        rangeKm: Math.round(now.rangeKm),
        daysLeft: now.ranOut ? undefined : now.daysLeft,
        ranOut: now.ranOut || undefined,
      }),
      usualPctBeforeFillUp: pct(habits.usualBefore),
      lowestPct: pct(habits.lowest),
      fullTankKm: round(habits.fullRangeKm ?? undefined, 0),
      fullTankCostBRL: round((habits.fullCost ?? undefined) / 100),
    }),
    levels: new Map(
      fills.map((f) => [f.expense.id, compact({ basis: f.basis, beforeLiters: round(f.before ?? undefined, 1), afterLiters: round(f.after ?? undefined, 1), overLiters: round(f.over, 1) || undefined })])
    ),
  };
}

module.exports = { CATALOG_TANKS, days, odometerPoints, kmPerDay, tankCapacity, tankFills, tankNow, tankHabits, tankView };
