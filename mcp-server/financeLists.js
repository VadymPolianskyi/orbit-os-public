// Finança's shopping list and Garagem, mirroring finance-tracker: shoppingStore,
// vehicleStore, vehicleBudgetLink.ts (an expense and its one-off spending in the budget),
// vehicleBudgetFeed.ts (the budget's car category read as expenses) and vehicleSelectors.ts
// (km, next revision, costs, consumption). Keep in step with them.

const { InputError, st, reais, round, compact, sum, norm, newId, parseYm, slice, byId, patch, need, positive, checkCategory } = require('./lib');
const C = require('./financeCards');
const { refundedByEntry } = require('./financeRules');
const fw = require('./financeWrites');

// ── Shopping list ─────────────────────────────────────────────────────────

const PRIORITIES = ['urgent', 'need', 'want'];
const itemsState = (data) => slice(data, 'finance-shopping', { items: [] });
const itemView = ({ estimate, actualAmount, ...x }) => compact({ ...x, estimateBRL: reais(estimate), paidBRL: reais(actualAmount) });

function shoppingView(doc, { status } = {}) {
  const items = (st(doc, 'finance-shopping').items || []).filter((x) => !status || x.status === status);
  const rank = (x) => ['open', 'bought', 'dropped'].indexOf(x.status) * 10 + PRIORITIES.indexOf(x.priority);
  return {
    note: 'linkedEntryId is the budget entry that paid for a bought item. Categories: finance_reference.',
    openTotalBRL: reais(sum(items.filter((x) => x.status === 'open'), (x) => x.estimate)),
    items: items.sort((a, b) => rank(a) - rank(b)).map(itemView),
  };
}

/** Adds or edits an item. status: open puts it back, dropped takes it off, bought closes it (with what it cost). */
function saveItem(data, { itemId, name, categoryId, subcategoryId, estimateBRL, priority, note, link, status, paidBRL, boughtDate, entryId }) {
  const s = itemsState(data);
  let x;
  if (itemId) x = byId(s.items, itemId, 'shopping item', 'finance_shopping');
  else {
    need({ name, categoryId, estimateBRL }, ['name', 'categoryId', 'estimateBRL'], 'shopping item');
    x = { id: newId(), priority: 'need', createdAt: boughtDate, status: 'open' };
  }
  if (categoryId || subcategoryId) checkCategory(data, categoryId || x.categoryId, subcategoryId || undefined);
  if (link && !/^https?:\/\//i.test(link)) throw new InputError('link must be an http(s) address');
  patch(x, { name: name?.trim(), categoryId, subcategoryId: subcategoryId === undefined && categoryId && categoryId !== x.categoryId ? null : subcategoryId, priority, note, link, estimate: estimateBRL === undefined ? undefined : Math.round(estimateBRL * 100) }, ['name', 'categoryId', 'priority']);
  if (entryId) fw.findEntry(data, entryId);
  if (status === 'bought') {
    const entry = entryId && fw.findEntry(data, entryId);
    Object.assign(x, { status, boughtDate: entry?.paidDate || boughtDate, actualAmount: paidBRL !== undefined ? positive(paidBRL, 'paidBRL') : entry ? entry.actualAmount ?? entry.plannedAmount : x.actualAmount ?? x.estimate });
  } else if (status) {
    x.status = status;
    if (status === 'open') for (const k of ['actualAmount', 'boughtDate', 'linkedEntryId']) delete x[k];
  }
  if (entryId !== undefined) patch(x, { linkedEntryId: entryId });
  if (!itemId) s.items.push(x);
  return { [itemId ? 'updated' : 'added']: itemView(x) };
}

/**
 * Where an item is probably filed: as the same thing was last time, on the list or in the
 * budget (the app's QuickAddBar guess); otherwise in "Outros".
 */
function guessItem(data, name) {
  const { categories = [], subcategories = [] } = st(data, 'finance-categories');
  const known = (x) => categories.some((c) => c.id === x.categoryId);
  const past = [...itemsState(data).items].reverse().find((x) => norm(x.name) === norm(name) && known(x));
  const entry = !past && (st(data, 'finance-entries').entries || []).filter((e) => norm(e.name) === norm(name) && known(e)).sort((a, b) => (b.year - a.year) * 12 + b.month - a.month)[0];
  const hit = past || entry;
  const other = categories.find((c) => c.id === 'cat-outros') || categories.find((c) => norm(c.name) === 'outros');
  if (!hit && !other) throw new InputError(`"${name}" needs a categoryId (finance_reference)`);
  const sub = hit && subcategories.find((s) => s.id === hit.subcategoryId && s.categoryId === hit.categoryId);
  return { categoryId: hit ? hit.categoryId : other.id, subcategoryId: sub?.id, estimate: past ? past.actualAmount ?? past.estimate : undefined, fallback: !hit };
}

/** Several things to buy, a name being enough; one already open on the list is not added again. */
function addItems(data, { items }, date) {
  const s = itemsState(data);
  const names = new Map((st(data, 'finance-categories').categories || []).map((c) => [c.id, c.name]));
  const added = [];
  const alreadyThere = [];
  for (const i of items) {
    if (!i.name.trim()) throw new InputError('an item needs a name');
    const open = s.items.find((x) => x.status === 'open' && norm(x.name) === norm(i.name));
    if (open) {
      alreadyThere.push(itemView(open));
      continue;
    }
    if (i.subcategoryId && !i.categoryId) throw new InputError(`"${i.name}": subcategoryId needs its categoryId`);
    const g = i.categoryId ? { ...guessKnown(s, i.name), categoryId: i.categoryId, subcategoryId: i.subcategoryId } : guessItem(data, i.name);
    const estimateBRL = i.estimateBRL ?? reais(g.estimate) ?? 0;
    const { added: x } = saveItem(data, { name: i.name, categoryId: g.categoryId, subcategoryId: g.subcategoryId, estimateBRL, priority: i.priority, note: i.note, link: i.link, boughtDate: date });
    added.push(compact({ ...x, category: names.get(g.categoryId), categoryGuessed: i.categoryId ? undefined : true, categoryUnknown: g.fallback, estimateMissing: estimateBRL === 0 || undefined, estimateFromLastTime: (i.estimateBRL === undefined && g.estimate > 0) || undefined }));
  }
  return compact({
    note: 'categoryUnknown (filed under Outros) and estimateMissing can be fixed with finance_save_shopping_item (itemId): a category and an estimate are what let the item count in a plan (finance_category_plan).',
    added,
    alreadyOnTheList: alreadyThere.length ? alreadyThere : undefined,
  });
}
/** The price paid last time, for an item whose category is given. */
function guessKnown(s, name) {
  const past = [...s.items].reverse().find((x) => norm(x.name) === norm(name));
  return { estimate: past ? past.actualAmount ?? past.estimate : undefined };
}

/** Bought now: closes the item and logs the spending that paid for it, linked. */
function buyItem(data, { itemId, paidBRL, date, ...source }, personId, ctx) {
  const x = byId(itemsState(data).items, itemId, 'shopping item', 'finance_shopping');
  if (x.status === 'bought') throw new InputError(`"${x.name}" is already bought`);
  const amountBRL = paidBRL ?? reais(x.estimate);
  const r = fw.addSpending(data, { name: x.name, amountBRL, categoryId: x.categoryId, subcategoryId: x.subcategoryId, date, ...source }, personId, ctx);
  Object.assign(x, { status: 'bought', boughtDate: date, actualAmount: positive(amountBRL), linkedEntryId: r.added.id });
  return { bought: itemView(x), spending: r.added, firstFatura: r.firstFatura };
}

function deleteItem(data, id) {
  const s = itemsState(data);
  const x = byId(s.items, id, 'shopping item', 'finance_shopping');
  s.items = s.items.filter((y) => y !== x);
  return { deleted: itemView(x) };
}

// ── Garagem: reading ──────────────────────────────────────────────────────

const EXPENSE_TYPES = ['revisao', 'manutencao', 'pecas', 'pneus', 'bateria', 'combustivel', 'ipva', 'licenciamento', 'seguro', 'multa', 'lavagem', 'estacionamento', 'pedagio', 'acessorios', 'outro'];
const RULES = [
  [/gasolin|etanol|alcool|combust|diesel|posto|abastec/, 'combustivel'],
  [/ipva/, 'ipva'],
  [/licenc|detran|crlv/, 'licenciamento'],
  [/revis/, 'revisao'],
  [/bateria/, 'bateria'],
  [/pneu|roda|alinhamento|balanceamento/, 'pneus'],
  [/multa|infra/, 'multa'],
  [/lavag|lava jato|lavar/, 'lavagem'],
  [/estacion/, 'estacionamento'],
  [/pedag/, 'pedagio'],
  [/seguro/, 'seguro'],
  [/oleo|filtro|pastilha|freio|amortec|mecanic|oficina|manuten/, 'manutencao'],
  [/acessor|capa|tapete|suporte/, 'acessorios'],
];
const typeFromText = (...texts) => {
  for (const x of texts) for (const [re, type] of RULES) if (re.test(norm(x))) return type;
  return 'outro';
};
const litersFromText = (text) => {
  const m = /(\d+(?:[.,]\d+)?)\s*(?:l|lt|lts|litros?)\b/i.exec(text);
  const v = m ? Number(m[1].replace(',', '.')) : NaN;
  return v > 0 && v < 200 ? v : undefined;
};

/** The entries of the vehicle's budget category, read as its expenses (never copied). */
function budgetFeed(v, doc, own) {
  if (!v.budgetCategoryId) return [];
  const entries = st(doc, 'finance-entries').entries || [];
  const subName = new Map((st(doc, 'finance-categories').subcategories || []).map((s) => [s.id, s.name]));
  const linked = new Set(own.map((e) => e.linkedEntryId).filter(Boolean));
  const purchases = new Set(entries.map((e) => e.purchaseInstallmentPlanId).filter(Boolean));
  const refunded = refundedByEntry(entries);
  return entries
    .filter(
      (e) =>
        e.categoryId === v.budgetCategoryId &&
        !v.budgetExcludedSubcategoryIds?.includes(e.subcategoryId) &&
        !v.budgetExcludedEntryIds?.includes(e.id) &&
        !linked.has(e.id) &&
        !e.linkedCreditCardId &&
        !e.refundOf &&
        !(refunded.get(e.id) >= (e.actualAmount ?? e.plannedAmount)) &&
        !(e.installmentPlanId && purchases.has(e.installmentPlanId))
    )
    .map((e) => {
      const paid = e.isPaid || (e.actualAmount ?? 0) > 0;
      const x = v.budgetExtras?.[e.id] || {};
      const type = x.type ?? typeFromText(e.name, subName.get(e.subcategoryId));
      return {
        id: `budget:${e.id}`,
        vehicleId: v.id,
        date: e.paidDate ?? `${e.year}-${String(e.month).padStart(2, '0')}-${String(Math.min(e.dueDayOfMonth ?? 1, 28)).padStart(2, '0')}`,
        type,
        title: e.name,
        amount: (paid ? e.actualAmount ?? e.plannedAmount : e.plannedAmount) - (refunded.get(e.id) || 0),
        odometer: x.odometer,
        liters: x.liters ?? (type === 'combustivel' ? litersFromText(`${e.name} ${e.comment ?? ''}`) : undefined),
        fullTank: x.fullTank,
        note: e.comment,
        status: paid ? 'done' : 'planned',
        linkedEntryId: e.id,
        source: 'budget',
      };
    });
}

const DAY = 864e5;
const time = (iso) => Date.parse(`${iso.slice(0, 10)}T00:00:00Z`);
const iso = (t) => new Date(t).toISOString().slice(0, 10);
const days = (a, b) => Math.round((time(b) - time(a)) / DAY);
function addMonths(date, n) {
  const [y, m, d] = date.split('-').map(Number);
  const last = new Date(Date.UTC(y, m + n, 0)).getUTCDate();
  return iso(Date.UTC(y, m - 1 + n, Math.min(d, last)));
}

/** Every known (date, km), by date and never going down. */
function odometer(v, expenses) {
  const raw = [
    { date: v.purchaseDate, km: v.purchaseOdometer },
    ...(v.odometerLog || []),
    ...expenses.filter((e) => e.status === 'done' && e.odometer > 0).map((e) => ({ date: e.date, km: e.odometer })),
  ].sort((a, b) => a.date.localeCompare(b.date) || a.km - b.km);
  const out = [];
  for (const p of raw) {
    const prev = out[out.length - 1];
    if (prev && p.km < prev.km) continue;
    if (prev?.date === p.date) out[out.length - 1] = p;
    else out.push(p);
  }
  return out;
}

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

/** The next service, by km or by time, whichever comes first (nextRevision). */
function nextRevision(v, expenses, points, today) {
  if (v.sold) return undefined;
  const last = expenses.filter((e) => e.type === 'revisao' && e.status === 'done' && (e.source !== 'budget' || e.odometer > 0)).sort((a, b) => a.date.localeCompare(b.date)).pop();
  const lastDate = last?.date ?? v.purchaseDate;
  const lastKm = last?.odometer ?? v.purchaseOdometer;
  const every = v.revisionEveryKm;
  const dueKm = Math.round(lastKm / every) * every + every;
  const dueDate = addMonths(lastDate, v.revisionEveryMonths);
  const reading = points[points.length - 1];
  const currentKm = Math.max(reading.km, lastKm);
  const pace = kmPerDay(points);
  const kmLeft = dueKm - currentKm;
  const daysLeft = days(today, dueDate);
  const byKmDate = pace > 0 ? iso(time(reading.date) + (kmLeft / pace) * DAY) : null;
  const dueBy = byKmDate && byKmDate < dueDate ? byKmDate : dueDate;
  const used = Math.max((currentKm - lastKm) / Math.max(1, dueKm - lastKm), days(lastDate, today) / Math.max(1, days(lastDate, dueDate)));
  return compact({
    status: kmLeft <= 0 || daysLeft < 0 ? 'overdue' : used >= 0.85 || days(today, dueBy) <= 30 ? 'soon' : 'ok',
    dueKm,
    dueDate,
    expectedBy: dueBy,
    kmLeft,
    daysLeft,
    lastDate,
    lastKm,
    estimatedKmToday: pace === null ? undefined : Math.round(currentKm + pace * Math.max(0, days(reading.date, today))),
  });
}

/** Consumption, full tank to full tank (fuelEconomy). */
function fuel(expenses) {
  const fills = expenses.filter((e) => e.type === 'combustivel' && e.status === 'done').sort((a, b) => a.date.localeCompare(b.date) || (a.odometer ?? 0) - (b.odometer ?? 0));
  let anchor = null;
  let liters = 0;
  let km = 0;
  let used = 0;
  for (const f of fills) {
    if (!(f.odometer > 0 && f.liters > 0)) continue;
    if (anchor) liters += f.liters;
    if (!f.fullTank) continue;
    if (anchor && liters > 0 && f.odometer > anchor.odometer) {
      km += f.odometer - anchor.odometer;
      used += liters;
    }
    anchor = f;
    liters = 0;
  }
  const priced = fills.filter((e) => e.liters > 0 && e.amount > 0);
  if (!fills.length) return undefined;
  return compact({
    fillUps: fills.length,
    kmPerLiter: used ? round(km / used) : undefined,
    pricePerLiterBRL: priced.length ? round(sum(priced, (e) => e.amount) / sum(priced, (e) => e.liters) / 100) : undefined,
  });
}

const expenseView = ({ amount, source, vehicleId, ...e }) => compact({ ...e, amountBRL: reais(amount), fromBudget: source === 'budget' || undefined });

function garageView(doc, { vehicleId, year } = {}, today) {
  const { vehicles = [], expenses: all = [] } = st(doc, 'finance-vehicles');
  if (vehicleId) byId(vehicles, vehicleId, 'vehicle', 'finance_garage');
  return {
    note:
      'expenses with fromBudget are the entries of the vehicle\'s budget category, read live: amount and date are changed in the budget (finance_update_entry with linkedEntryId), type / km / litres with finance_save_vehicle_expense. ' +
      'planned expenses are not counted in the costs. Revisions go by milestone (every N km) or time, whichever comes first.',
    vehicles: vehicles
      .filter((v) => !vehicleId || v.id === vehicleId)
      .map((v) => {
        const expenses = [...all.filter((e) => e.vehicleId === v.id), ...budgetFeed(v, doc, all)];
        const points = odometer(v, expenses);
        const done = expenses.filter((e) => e.status === 'done');
        const total = sum(done, (e) => e.amount);
        const end = v.sold && v.soldDate ? v.soldDate : today;
        const months = Math.max(1, days(v.purchaseDate, end) / 30.4375);
        const km = points[points.length - 1].km - v.purchaseOdometer;
        const byType = {};
        for (const e of done) byType[e.type] = (byType[e.type] || 0) + e.amount;
        const { odometerLog, purchasePrice, salePrice, budgetExtras, budgetExcludedEntryIds, fipe, catalogId, ...rest } = v;
        return compact({
          ...rest,
          purchasePriceBRL: reais(purchasePrice),
          salePriceBRL: reais(salePrice),
          currentKm: points[points.length - 1].km,
          lastKmReading: points[points.length - 1].date,
          nextRevision: nextRevision(v, expenses, points, today),
          costs: compact({
            totalBRL: reais(total),
            last12MonthsBRL: reais(sum(done.filter((e) => e.date > addMonths(today, -12) && e.date <= today), (e) => e.amount)),
            perMonthBRL: reais(total / months),
            perKmBRL: km > 0 ? round(total / km / 100) : undefined,
            plannedBRL: reais(sum(expenses.filter((e) => e.status === 'planned'), (e) => e.amount)) || undefined,
            byTypeBRL: Object.fromEntries(Object.entries(byType).sort((a, b) => b[1] - a[1]).map(([k, c]) => [k, reais(c)])),
          }),
          fuel: fuel(expenses),
          odometer: points,
          expenses: expenses.filter((e) => !year || e.date.startsWith(String(year))).sort((a, b) => b.date.localeCompare(a.date)).map(expenseView),
        });
      }),
  };
}

// ── Garagem: changes ──────────────────────────────────────────────────────

const vehiclesState = (data) => slice(data, 'finance-vehicles', { vehicles: [], expenses: [] });

function saveVehicle(data, { vehicleId, odometerKm, odometerDate, purchasePriceBRL, salePriceBRL, ...input }) {
  const s = vehiclesState(data);
  if (input.budgetCategoryId) checkCategory(data, input.budgetCategoryId);
  const c = (n) => (n === undefined || n === null ? n : Math.round(n * 100));
  const fields = { ...input, purchasePrice: c(purchasePriceBRL), salePrice: c(salePriceBRL) };
  const required = ['name', 'kind', 'make', 'model', 'year', 'color', 'purchaseDate', 'purchaseOdometer', 'revisionEveryKm', 'revisionEveryMonths'];
  let v;
  if (vehicleId) v = patch(byId(s.vehicles, vehicleId, 'vehicle', 'finance_garage'), fields, required);
  else {
    need(input, ['name', 'make', 'model', 'year', 'purchaseDate'], 'vehicle');
    const kind = input.kind || 'car';
    v = patch({ id: newId(), kind, color: '#94a3b8', purchaseOdometer: 0, revisionEveryKm: kind === 'moto' ? 4000 : 10000, revisionEveryMonths: 12, odometerLog: [] }, fields, required);
    s.vehicles.push(v);
  }
  if (odometerKm !== undefined) v.odometerLog = [...(v.odometerLog || []), { date: odometerDate, km: odometerKm }];
  return { [vehicleId ? 'updated' : 'added']: { id: v.id, name: v.name, odometerKm } };
}

function deleteVehicle(data, id) {
  const s = vehiclesState(data);
  const v = byId(s.vehicles, id, 'vehicle', 'finance_garage');
  const n = s.expenses.filter((e) => e.vehicleId === id).length;
  s.vehicles = s.vehicles.filter((x) => x !== v);
  s.expenses = s.expenses.filter((e) => e.vehicleId !== id);
  return { deleted: { id, name: v.name }, expensesRemoved: n, note: 'Its spendings in the budget stay.' };
}

/** The budget category a type of expense goes under, by id and then by name. */
function budgetTarget(data, type) {
  const { categories = [], subcategories = [] } = st(data, 'finance-categories');
  const [catId, catName, subId, subName] = ['revisao', 'manutencao', 'pecas', 'pneus', 'bateria', 'acessorios'].includes(type)
    ? ['cat-transporte', 'Transporte', 'sub-manutencao-carro', 'Manutenção do carro']
    : type === 'combustivel'
      ? ['cat-combustivel', 'Combustível']
      : type === 'seguro'
        ? ['cat-seguros', 'Seguros', 'sub-seguro-carro', 'Seguro do carro']
        : ['cat-transporte', 'Transporte'];
  const cat = categories.find((c) => c.id === catId) || categories.find((c) => norm(c.name) === norm(catName));
  if (!cat) throw new InputError(`no "${catName}" category in the budget: give categoryId`);
  const sub = subId && subcategories.find((s) => s.categoryId === cat.id && (s.id === subId || norm(s.name) === norm(subName)));
  return { categoryId: cat.id, subcategoryId: sub?.id };
}

/**
 * Adds or edits a vehicle expense (saveVehicleExpense). `inBudget` also logs it as a one-off
 * spending, which then follows the expense; false unlinks it (the spending stays). An id
 * "budget:…" is a budget entry shown in the Garagem: only its type, km and litres live here.
 */
function saveExpense(data, { expenseId, vehicleId, amountBRL, inBudget, categoryId, subcategoryId, hide, ...input }, personId, { today, people }) {
  const s = vehiclesState(data);
  if (expenseId?.startsWith('budget:')) {
    const entryId = expenseId.slice(7);
    fw.findEntry(data, entryId);
    const extra = ['title', 'date', 'note', 'status'].filter((k) => input[k] !== undefined).concat(amountBRL !== undefined ? ['amountBRL'] : [], inBudget !== undefined ? ['inBudget'] : []);
    if (extra.length) throw new InputError(`${extra.join(', ')} of a budget entry is changed with finance_update_entry (entry ${entryId})`);
    const v = byId(s.vehicles, vehicleId, 'vehicle', 'finance_garage');
    if (hide !== undefined) {
      const ids = new Set(v.budgetExcludedEntryIds || []);
      if (hide) ids.add(entryId);
      else ids.delete(entryId);
      v.budgetExcludedEntryIds = [...ids];
    }
    const { type, odometer: km, liters, fullTank } = input;
    v.budgetExtras = { ...v.budgetExtras, [entryId]: patch({ ...v.budgetExtras?.[entryId] }, { type, odometer: km, liters, fullTank }) };
    return { updated: { id: expenseId, ...v.budgetExtras[entryId], hidden: hide } };
  }
  if (hide !== undefined) throw new InputError('hide is for an expense read from the budget; delete this one instead');
  const amount = amountBRL === undefined ? undefined : Math.round(amountBRL * 100);
  let e;
  if (expenseId) e = patch(byId(s.expenses, expenseId, 'vehicle expense', 'finance_garage'), { ...input, amount }, ['type', 'title', 'date', 'status', 'amount']);
  else {
    need({ vehicleId, type: input.type, title: input.title }, ['vehicleId', 'type', 'title'], 'vehicle expense');
    e = patch({ id: newId(), vehicleId, date: today.date, amount: 0, status: 'done' }, { ...input, amount }, ['date', 'type', 'title']);
    s.expenses.push(e);
  }
  const v = byId(s.vehicles, e.vehicleId, 'vehicle', 'finance_garage');
  let entry = e.linkedEntryId && C.entriesState(data).entries.find((x) => x.id === e.linkedEntryId);
  if (!entry) delete e.linkedEntryId;
  if (inBudget === false) delete e.linkedEntryId;
  else if (inBudget || entry) {
    if (e.status !== 'done' || !(e.amount > 0)) throw new InputError('only a done expense with an amount goes into the budget');
    const target = categoryId ? { categoryId, subcategoryId } : entry && !input.type ? { categoryId: entry.categoryId, subcategoryId: entry.subcategoryId } : budgetTarget(data, e.type);
    checkCategory(data, target.categoryId, target.subcategoryId);
    if (!entry) {
      entry = { id: newId(), addedBy: personId, isPaid: true, isQuickExpense: true };
      C.entriesState(data).entries.push(entry);
      e.linkedEntryId = entry.id;
    }
    Object.assign(entry, { ...parseYm(e.date), name: `${v.name} · ${e.title}`, plannedAmount: e.amount, actualAmount: e.amount, paidDate: e.date });
    patch(entry, { categoryId: target.categoryId, subcategoryId: target.subcategoryId ?? null });
    if (entry.creditCardId) {
      C.setSource(data, entry, {}, people);
      C.followFaturas(data, today);
    }
  }
  return { [expenseId ? 'updated' : 'added']: { vehicle: v.name, ...expenseView(e) } };
}

function deleteExpense(data, id, alsoInBudget, ctx) {
  const s = vehiclesState(data);
  if (id.startsWith('budget:')) throw new InputError('this expense is a budget entry: delete it with finance_delete_entry, or hide it here (finance_save_vehicle_expense with hide)');
  const e = byId(s.expenses, id, 'vehicle expense', 'finance_garage');
  s.expenses = s.expenses.filter((x) => x !== e);
  const entry = e.linkedEntryId && C.entriesState(data).entries.some((x) => x.id === e.linkedEntryId) ? e.linkedEntryId : undefined;
  if (alsoInBudget && entry) fw.deleteEntry(data, { entryId: entry }, ctx);
  return { deleted: expenseView(e), budgetEntry: entry ? (alsoInBudget ? 'deleted too' : `kept (${entry})`) : undefined };
}

module.exports = { PRIORITIES, shoppingView, addItems, saveItem, buyItem, deleteItem, EXPENSE_TYPES, garageView, saveVehicle, deleteVehicle, saveExpense, deleteExpense };
