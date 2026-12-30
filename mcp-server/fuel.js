// Fuel in Finança's Garagem: what each fill-up cost and how far it took the car.
// Reads are ports of finance-tracker's selectors (vehicleBudgetFeed.ts for the budget
// category read as vehicle costs, vehicleSelectors.ts `fuelEconomy`, utils/fuelKinds.ts);
// writes mirror store/vehicleBudgetLink.ts `saveVehicleExpense`. Keep them in step.

const { InputError } = require('./data');
const { deleteEntry } = require('./financeWrites');
const cards = require('./financeCards');
const { odometerPoints, tankView } = require('./fuelTank');

const FUEL_KINDS = ['comum', 'aditivada', 'premium', 'etanol'];
const TITLES = { comum: 'Gasolina comum', aditivada: 'Gasolina aditivada', premium: 'Gasolina premium', etanol: 'Etanol' };
// Titles written by the app or here, in either language (finance-tracker utils/fuelKinds.ts).
const AUTO_TITLES = new Set(['Combustível', ...Object.values(TITLES), 'Fuel', 'Regular gasoline', 'Additive gasoline', 'Premium gasoline', 'Ethanol']);

const st = (doc, key) => doc?.[key]?.state || {};
const cents = (brl) => Math.round(Number(brl) * 100);
const round = (n, d = 2) => (Number.isFinite(n) ? Math.round(n * 10 ** d) / 10 ** d : undefined);
const compact = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== ''));
const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
let counter = 0;
const newId = () => `${Date.now()}-${Math.random().toString(36).slice(2)}-fuel${counter++}`;

// ── Reading ───────────────────────────────────────────────────────────────

const FUEL_NAME = /gasolin|etanol|alcool|combust|diesel|posto|abastec/;
const OTHER_NAME =
  /ipva|licenc|detran|crlv|revis|bateria|pneu|roda|alinhamento|balanceamento|multa|infra|lavag|lava jato|lavar|estacion|pedag|seguro|oleo|filtro|pastilha|freio|amortec|mecanic|oficina|manuten|acessor|capa|tapete|suporte/;

function isFuelEntry(entry, extras, subName) {
  if (extras.type) return extras.type === 'combustivel';
  for (const text of [norm(entry.name), norm(subName)]) {
    if (FUEL_NAME.test(text)) return true;
    if (OTHER_NAME.test(text)) return false;
  }
  return false;
}
function kindFromText(text) {
  const n = norm(text);
  if (/etanol|alcool/.test(n)) return 'etanol';
  if (/podium|premium/.test(n)) return 'premium';
  if (/aditivad/.test(n)) return 'aditivada';
  if (/\bcomum\b/.test(n)) return 'comum';
  return undefined;
}
function litersFromText(text) {
  const m = /(\d+(?:[.,]\d+)?)\s*(?:l|lt|lts|litros?)\b/i.exec(text);
  const v = m ? Number(m[1].replace(',', '.')) : NaN;
  return v > 0 && v < 200 ? v : undefined;
}

const isPaid = (e) => e.isPaid || (e.actualAmount || 0) > 0;

/** Every done fill-up of a vehicle, oldest first: Garagem's own and the budget category's, amounts in centavos. */
function fillUps(doc, vehicle) {
  const own = st(doc, 'finance-vehicles').expenses || [];
  const out = own
    .filter((e) => e.vehicleId === vehicle.id && e.type === 'combustivel' && e.status === 'done')
    .map((e) => ({ ...e, inBudget: !!e.linkedEntryId }));
  if (vehicle.budgetCategoryId) {
    const linked = new Set(own.map((e) => e.linkedEntryId).filter(Boolean));
    const skipSubs = new Set(vehicle.budgetExcludedSubcategoryIds || []);
    const skip = new Set(vehicle.budgetExcludedEntryIds || []);
    const subName = new Map((st(doc, 'finance-categories').subcategories || []).map((s) => [s.id, s.name]));
    const entries = st(doc, 'finance-entries').entries || [];
    const purchasePlans = new Set(entries.map((e) => e.purchaseInstallmentPlanId).filter(Boolean));
    for (const e of entries) {
      if (e.categoryId !== vehicle.budgetCategoryId || !isPaid(e)) continue;
      if (skipSubs.has(e.subcategoryId) || skip.has(e.id) || linked.has(e.id) || e.linkedCreditCardId) continue;
      if (e.installmentPlanId && purchasePlans.has(e.installmentPlanId)) continue;
      const x = vehicle.budgetExtras?.[e.id] || {};
      if (!isFuelEntry(e, x, subName.get(e.subcategoryId))) continue;
      const text = `${e.name} ${e.comment || ''}`;
      const day = String(Math.min(e.dueDayOfMonth || 1, 28)).padStart(2, '0');
      out.push({
        id: `budget:${e.id}`,
        date: e.paidDate || `${e.year}-${String(e.month).padStart(2, '0')}-${day}`,
        title: e.name,
        amount: e.actualAmount ?? e.plannedAmount,
        odometer: x.odometer,
        liters: x.liters ?? litersFromText(text),
        fullTank: x.fullTank,
        fuelKind: x.fuelKind ?? kindFromText(text),
        note: e.comment,
        linkedEntryId: e.id,
        inBudget: true,
        source: 'budget',
      });
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || (a.odometer || 0) - (b.odometer || 0));
}

const sum = (list, f) => list.reduce((s, x) => s + f(x), 0);
function litrePrice(fills) {
  const priced = fills.filter((e) => e.liters > 0 && e.amount > 0);
  return priced.length ? sum(priced, (e) => e.amount) / sum(priced, (e) => e.liters) : null;
}
const consumption = (segments) => (segments.length ? sum(segments, (s) => s.distance) / sum(segments, (s) => s.liters) : null);
const perKm = (price, kmPerL) => (price && kmPerL ? price / kmPerL : null);

/** Port of finance-tracker's fuelEconomy(): full tank to full tank, credited to the fuel driven on. */
function fuelEconomy(fills) {
  const segments = [];
  let anchor = null;
  let liters = 0;
  let unknown = false;
  let kinds = new Set();
  for (const f of fills) {
    if (anchor) {
      if (f.liters > 0) liters += f.liters;
      else unknown = true;
    }
    if (f.fullTank && f.odometer > 0) {
      if (anchor && !unknown && f.odometer > anchor.odometer) {
        const distance = f.odometer - anchor.odometer;
        segments.push({ fillId: anchor.id, measuredBy: f.id, distance, liters, kmPerL: distance / liters, kind: kinds.size === 1 ? [...kinds][0] ?? null : null });
      }
      anchor = f;
      liters = 0;
      unknown = false;
      kinds = new Set([f.fuelKind]);
    } else if (anchor) kinds.add(f.fuelKind);
  }
  const average = consumption(segments);
  const price = litrePrice(fills);
  const byKind = FUEL_KINDS.flatMap((kind) => {
    const own = fills.filter((f) => f.fuelKind === kind);
    if (!own.length) return [];
    const driven = segments.filter((s) => s.kind === kind);
    const kmPerL = consumption(driven);
    const p = litrePrice(own);
    return [{ kind, fillUps: own.length, pricePerLiter: p, kmPerL, distance: sum(driven, (s) => s.distance), costPerKm: perKm(p, kmPerL) }];
  });
  return { segments, average, pricePerLiter: price, costPerKm: perKm(price, average), byKind };
}

/** Known (date, km) readings: purchase, "Atualizar km", every done expense, and km typed on budget rows. */
function readings(doc, vehicle, exceptId) {
  const entries = new Map((st(doc, 'finance-entries').entries || []).map((e) => [e.id, e]));
  return [
    { date: vehicle.purchaseDate, km: vehicle.purchaseOdometer },
    ...(vehicle.odometerLog || []),
    ...(st(doc, 'finance-vehicles').expenses || [])
      .filter((e) => e.vehicleId === vehicle.id && e.status === 'done' && e.id !== exceptId)
      .map((e) => ({ date: e.date, km: e.odometer })),
    ...Object.entries(vehicle.budgetExtras || {})
      .filter(([id]) => `budget:${id}` !== exceptId && entries.has(id))
      .map(([id, x]) => ({ date: entries.get(id).paidDate, km: x.odometer })),
  ].filter((r) => r.date && r.km > 0);
}

function checkOdometer(doc, vehicle, date, km, exceptId) {
  // Newest first, so the message names the last reading and not the purchase.
  for (const r of readings(doc, vehicle, exceptId).sort((a, b) => b.date.localeCompare(a.date))) {
    if ((r.date < date && r.km > km) || (r.date > date && r.km < km)) {
      throw new InputError(`${km} km on ${date} does not fit the odometer: ${vehicle.name} had ${r.km} km on ${r.date}. Check the number with the person.`);
    }
  }
}

function fillView(f, economy, levels) {
  const seg = economy.segments.find((s) => s.fillId === f.id);
  const missing = [!f.odometer && 'odometerKm', !(f.liters > 0) && 'liters', !f.fuelKind && 'fuel', f.fullTank === undefined && 'fullTank'].filter(Boolean);
  return compact({
    id: f.id,
    date: f.date,
    odometerKm: f.odometer,
    fuel: f.fuelKind,
    liters: f.liters,
    totalBRL: round(f.amount / 100),
    pricePerLiterBRL: f.liters > 0 && f.amount > 0 ? round(f.amount / 100 / f.liters, 3) : undefined,
    fullTank: f.fullTank,
    kmPerL: round(seg?.kmPerL),
    kmDrivenOnThisTank: seg?.distance,
    tank: levels?.get(f.id),
    note: f.note,
    inBudget: f.inBudget,
    missing: missing.length ? missing : undefined,
  });
}

function summary(vehicle, doc, economy) {
  return compact({
    vehicleId: vehicle.id,
    name: vehicle.name,
    sold: vehicle.sold || undefined,
    currentKm: Math.max(...readings(doc, vehicle).map((r) => r.km), vehicle.purchaseOdometer || 0),
    averageKmPerL: round(economy.average),
    averagePricePerLiterBRL: round(economy.pricePerLiter / 100, 3) || undefined,
    costPerKmBRL: round(economy.costPerKm / 100, 3) || undefined,
    byFuel: economy.byKind.map((k) =>
      compact({
        fuel: k.kind,
        fillUps: k.fillUps,
        averagePricePerLiterBRL: k.pricePerLiter ? round(k.pricePerLiter / 100, 3) : undefined,
        kmPerL: k.kmPerL ? round(k.kmPerL) : undefined,
        measuredOverKm: k.distance || undefined,
        costPerKmBRL: k.costPerKm ? round(k.costPerKm / 100, 3) : undefined,
      })
    ),
  });
}

function fuelLog(doc, { vehicleId, limit = 50 } = {}, today) {
  const vehicles = (st(doc, 'finance-vehicles').vehicles || []).filter((v) => (vehicleId ? v.id === vehicleId : true));
  if (vehicleId && !vehicles.length) throw new InputError(`no vehicle "${vehicleId}" (finance_fuel without vehicleId lists them)`);
  return {
    note:
      'km/L is measured from one full tank to the next (partial fills between them count) and shown on the fill-up whose fuel was burned, so a full tank has no kmPerL until the next full tank is logged (the newest one never has it). ' +
      'costPerKmBRL compares fuels fairly: a dearer litre can be cheaper per km. `missing` lists what a fill-up lacks; finance_update_fuel completes it. Few measured km = weak evidence, say so. ' +
      'tank.now is an estimate for today (last level minus the km driven since). In a fill-up, tank has the level before and after: basis measured = filled to the top; assumed = taken as filled to the top, nobody said; estimated = worked out from the km; overLiters = more litres than the tank holds, so a typo or a wrong size. No tank: its size is not known, set tankLiters with finance_save_vehicle.',
    vehicles: vehicles.map((v) => {
      const fills = fillUps(doc, v);
      const eco = fuelEconomy(fills);
      const { tank, levels } = tankView(v, odometerPoints(readings(doc, v)), fills, eco, today);
      return compact({ ...summary(v, doc, eco), tank, totalFillUps: fills.length, fillUps: [...fills].reverse().slice(0, limit).map((f) => fillView(f, eco, levels)) });
    }),
  };
}

// ── Writing ───────────────────────────────────────────────────────────────

function vehiclesState(data) {
  data['finance-vehicles'] ||= { state: { vehicles: [], expenses: [] }, version: 1 };
  const s = data['finance-vehicles'].state;
  s.vehicles ||= [];
  s.expenses ||= [];
  return s;
}

function pickVehicle(data, vehicleId) {
  const { vehicles } = vehiclesState(data);
  if (vehicleId) {
    const v = vehicles.find((x) => x.id === vehicleId);
    if (!v) throw new InputError(`no vehicle "${vehicleId}" (finance_fuel lists them)`);
    return v;
  }
  const inUse = vehicles.filter((v) => !v.sold);
  if (inUse.length === 1) return inUse[0];
  if (!inUse.length) throw new InputError('no vehicle in use: add one in Finança → Garagem first');
  throw new InputError(`which vehicle? Give vehicleId: ${inUse.map((v) => `${v.name} = ${v.id}`).join(', ')}`);
}

/** Litres and total from any two of litres / total / price per litre. */
function amounts({ liters, totalBRL, pricePerLiterBRL }) {
  const total = totalBRL ?? (liters && pricePerLiterBRL ? liters * pricePerLiterBRL : undefined);
  const l = liters ?? (totalBRL && pricePerLiterBRL ? totalBRL / pricePerLiterBRL : undefined);
  if (!total || !l) throw new InputError('give two of liters, totalBRL and pricePerLiterBRL');
  if (pricePerLiterBRL && Math.abs(l * pricePerLiterBRL - total) > Math.max(0.5, total * 0.02)) {
    throw new InputError(`${l} L at R$ ${pricePerLiterBRL}/L is R$ ${round(l * pricePerLiterBRL)}, not R$ ${total}: check the numbers with the person`);
  }
  return { liters: round(l, 3), amount: cents(total) };
}

/** Where the money goes in the budget: the vehicle's own category, else the fuel one. */
function budgetTarget(data, vehicle) {
  const { categories = [], subcategories = [] } = st(data, 'finance-categories');
  const cat =
    categories.find((c) => c.id === vehicle.budgetCategoryId) ||
    categories.find((c) => c.id === 'cat-combustivel') ||
    categories.find((c) => norm(c.name) === 'combustivel');
  if (!cat) throw new InputError('no budget category for fuel: connect one to the vehicle in Garagem, or pass addToBudget false');
  const sub = cat.id === vehicle.budgetCategoryId ? subcategories.find((s) => s.categoryId === cat.id && /gasolin|combust/i.test(s.name)) : undefined;
  return compact({ categoryId: cat.id, subcategoryId: sub?.id });
}

function result(data, vehicle, id, key) {
  const fills = fillUps(data, vehicle);
  const eco = fuelEconomy(fills);
  const fill = fills.find((f) => f.id === id);
  // The tank this fill-up closed: only now is it known how far it went.
  const used = eco.segments.find((s) => s.measuredBy === id);
  const previousTank = used && fillView(fills.find((f) => f.id === used.fillId), eco);
  return { [key]: fill && fillView(fill, eco), ...(previousTank ? { previousTank } : {}), vehicle: summary(vehicle, data, eco) };
}

function logFuel(data, input, personId) {
  const s = vehiclesState(data);
  const vehicle = pickVehicle(data, input.vehicleId);
  const { date, odometerKm, fuel, fullTank, note, budgetEntryId, addToBudget = true } = input;
  const existing = fillUps(data, vehicle);

  if (budgetEntryId) {
    const row = existing.find((f) => f.source === 'budget' && f.linkedEntryId === budgetEntryId);
    if (!row) throw new InputError(`"${budgetEntryId}" is not a paid fuel entry of ${vehicle.name}'s budget category (finance_fuel lists them as budget:<id>)`);
    if (input.totalBRL && Math.abs(cents(input.totalBRL) - row.amount) > 1) {
      throw new InputError(`that budget entry is R$ ${row.amount / 100}, not R$ ${input.totalBRL}: change it with finance_update_entry first`);
    }
    const { liters } = amounts({ ...input, liters: input.liters ?? (input.pricePerLiterBRL ? undefined : row.liters), totalBRL: row.amount / 100 });
    return updateFuel(data, compact({ id: row.id, odometerKm, fuel, fullTank, liters }), 'logged');
  }

  const { liters, amount } = amounts(input);
  checkOdometer(data, vehicle, date, odometerKm);
  if (existing.some((f) => f.date === date && f.odometer === odometerKm)) {
    throw new InputError(`a fill-up at ${odometerKm} km on ${date} is already logged (finance_update_fuel changes it)`);
  }
  const same = addToBudget && existing.find((f) => f.source === 'budget' && f.date === date && f.amount === amount && !f.odometer);
  if (same) {
    throw new InputError(`"${same.title}" for the same amount is already in the budget on ${date}: pass budgetEntryId "${same.linkedEntryId}" to complete it instead of counting it twice`);
  }

  const title = TITLES[fuel];
  const expense = compact({ id: newId(), vehicleId: vehicle.id, date, type: 'combustivel', title, amount, odometer: odometerKm, liters, fullTank, fuelKind: fuel, note, status: 'done' });
  if (addToBudget) {
    data['finance-entries'] ||= { state: { entries: [], monthConfigs: [] }, version: 2 };
    const es = data['finance-entries'].state;
    const entry = compact({
      id: newId(),
      addedBy: personId,
      ...budgetTarget(data, vehicle),
      year: Number(date.slice(0, 4)),
      month: Number(date.slice(5, 7)),
      name: `${vehicle.name} · ${title}`,
      plannedAmount: amount,
      actualAmount: amount,
      isPaid: true,
      paidDate: date,
      isQuickExpense: true,
    });
    es.entries = [...(es.entries || []), entry];
    expense.linkedEntryId = entry.id;
  }
  s.expenses = [...s.expenses, expense];
  return result(data, vehicle, expense.id, 'logged');
}

function findFill(data, id) {
  for (const vehicle of vehiclesState(data).vehicles) {
    const fill = fillUps(data, vehicle).find((f) => f.id === id);
    if (fill) return { vehicle, fill };
  }
  throw new InputError(`no fill-up with id "${id}" (finance_fuel lists them)`);
}

function updateFuel(data, { id, date, odometerKm, fuel, fullTank, liters, totalBRL, note }, key = 'updated', { today, people } = {}) {
  const { vehicle, fill } = findFill(data, id);
  if (odometerKm !== undefined || date) {
    const km = odometerKm ?? fill.odometer;
    if (km) checkOdometer(data, vehicle, date || fill.date, km, id);
  }
  if (fill.source === 'budget') {
    if (date || totalBRL !== undefined || note !== undefined) {
      throw new InputError(`this fill-up is a budget entry: change its date, amount or comment with finance_update_entry (entryId "${fill.linkedEntryId}")`);
    }
    const before = vehicle.budgetExtras?.[fill.linkedEntryId] || {};
    vehicle.budgetExtras = {
      ...(vehicle.budgetExtras || {}),
      [fill.linkedEntryId]: { ...before, type: 'combustivel', ...compact({ odometer: odometerKm, fuelKind: fuel, fullTank, liters }) },
    };
    return result(data, vehicle, id, key);
  }
  const e = vehiclesState(data).expenses.find((x) => x.id === id);
  if (fuel) {
    // A title typed by hand stays; the automatic one follows the fuel.
    if (AUTO_TITLES.has(e.title)) e.title = TITLES[fuel];
    e.fuelKind = fuel;
  }
  if (date) e.date = date;
  if (odometerKm !== undefined) e.odometer = odometerKm;
  if (fullTank !== undefined) e.fullTank = fullTank;
  if (liters !== undefined) e.liters = liters;
  if (totalBRL !== undefined) e.amount = cents(totalBRL);
  if (note === null) delete e.note;
  else if (note !== undefined) e.note = note;
  const entry = (st(data, 'finance-entries').entries || []).find((x) => x.id === e.linkedEntryId);
  if (entry) {
    entry.year = Number(e.date.slice(0, 4));
    entry.month = Number(e.date.slice(5, 7));
    entry.paidDate = e.date;
    entry.plannedAmount = e.amount;
    entry.actualAmount = e.amount;
    entry.name = `${vehicle.name} · ${e.title}`;
    // Moved to a card since: its parcelas and faturas follow, like saveExpense.
    if (today && entry.creditCardId) {
      cards.setSource(data, entry, {}, people);
      cards.followFaturas(data, today);
    }
  }
  return result(data, vehicle, id, key);
}

/** Removes a fill-up and, unless told not to, the budget spending created with it. */
function deleteFuel(data, { id, deleteBudgetEntry = true }, ctx) {
  const { vehicle, fill } = findFill(data, id);
  if (fill.source === 'budget') throw new InputError(`this fill-up is a budget entry: delete it with finance_delete_entry (entryId "${fill.linkedEntryId}")`);
  const s = vehiclesState(data);
  const hasEntry = (st(data, 'finance-entries').entries || []).some((x) => x.id === fill.linkedEntryId);
  if (deleteBudgetEntry && hasEntry) deleteEntry(data, { entryId: fill.linkedEntryId }, ctx);
  s.expenses = s.expenses.filter((e) => e.id !== id);
  return { deleted: fillView(fill, { segments: [] }), budgetEntryDeleted: deleteBudgetEntry && hasEntry, vehicle: summary(vehicle, data, fuelEconomy(fillUps(data, vehicle))) };
}

module.exports = { FUEL_KINDS, fuelEconomy, fillUps, fuelLog, logFuel, updateFuel, deleteFuel };
