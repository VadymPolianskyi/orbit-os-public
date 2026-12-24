// What Finança is set up with: categories, credit cards, installment plans, recurring bills
// (delete, lessons), caixinhas and savings. Mirrors categoryStore, creditCardStore,
// installmentStore, templateStore, lessonSelectors.withAdjustment, caixinhaStore and
// savingsStore. `save…` creates without an id and edits with one; null clears a field.

const { InputError, st, cents, reais, compact, newId, ymKey, parseYm, ymIndex, fromIndex, slice, byId, patch, need, positive, checkCategory } = require('./lib');
const R = require('./financeRules');
const C = require('./financeCards');

const COLORS = ['#ef4444', '#f97316', '#f59e0b', '#10b981', '#3b82f6', '#8b5cf6', '#ec4899', '#6b7280'];
const nextColor = (list) => COLORS[list.length % COLORS.length];
const catsState = (data) => slice(data, 'finance-categories', { categories: [], subcategories: [] }, 3);
const cardsState = (data) => slice(data, 'finance-credit-cards', { cards: [] });
const templatesState = (data) => slice(data, 'finance-templates', { templates: [] }, 2);
const savingsState = (data) => slice(data, 'finance-savings', { goals: [], monthlySavings: [], targets: [], statsStart: null }, 5);
const sameName = (list, name, id) => {
  if (list.some((x) => x.id !== id && x.name.trim().toLowerCase() === name.trim().toLowerCase())) throw new InputError(`"${name}" already exists`);
};
/** Everything filed under a category: entries, recurring bills, installment plans. */
const filed = (data) => [C.entriesState(data).entries, templatesState(data).templates, C.plansState(data).plans];

// ── Categories ────────────────────────────────────────────────────────────

function saveCategory(data, { categoryId, name, icon, color }) {
  const s = catsState(data);
  if (name) sameName(s.categories, name, categoryId);
  if (!categoryId) {
    need({ name }, ['name'], 'category');
    const c = compact({ id: newId(), name: name.trim(), color: color || nextColor(s.categories), icon });
    s.categories.push(c);
    return { added: c };
  }
  return { updated: patch(byId(s.categories, categoryId, 'category', 'finance_reference'), { name: name?.trim(), icon, color }, ['name', 'color']) };
}

function saveSubcategory(data, { subcategoryId, categoryId, name }) {
  const s = catsState(data);
  if (!subcategoryId) {
    need({ categoryId }, ['categoryId'], 'subcategory');
    checkCategory(data, categoryId);
    sameName(s.subcategories.filter((x) => x.categoryId === categoryId), name);
    const x = { id: newId(), categoryId, name: name.trim() };
    s.subcategories.push(x);
    return { added: x };
  }
  const x = byId(s.subcategories, subcategoryId, 'subcategory', 'finance_reference');
  if (categoryId && categoryId !== x.categoryId) throw new InputError('to move what is in a subcategory to another category use finance_move_category');
  sameName(s.subcategories.filter((y) => y.categoryId === x.categoryId), name, x.id);
  x.name = name.trim();
  return { updated: x };
}

/** Refiles everything of a category (or one subcategory) under another. */
function moveCategory(data, { fromCategoryId, fromSubcategoryId, toCategoryId, toSubcategoryId }) {
  checkCategory(data, fromCategoryId, fromSubcategoryId);
  checkCategory(data, toCategoryId, toSubcategoryId);
  if (fromCategoryId === toCategoryId && fromSubcategoryId === toSubcategoryId) throw new InputError('pick a different destination');
  const counts = filed(data).map((list) => {
    const hit = list.filter((x) => x.categoryId === fromCategoryId && (!fromSubcategoryId || x.subcategoryId === fromSubcategoryId));
    for (const x of hit) {
      x.categoryId = toCategoryId;
      if (toSubcategoryId) x.subcategoryId = toSubcategoryId;
      else delete x.subcategoryId;
    }
    return hit.length;
  });
  return { moved: { entries: counts[0], recurringBills: counts[1], installmentPlans: counts[2] } };
}

function deleteCategory(data, id) {
  const s = catsState(data);
  const c = byId(s.categories, id, 'category', 'finance_reference');
  if (filed(data).some((l) => l.some((x) => x.categoryId === id))) throw new InputError(`"${c.name}" is in use: move what is in it first (finance_move_category)`);
  s.categories = s.categories.filter((x) => x !== c);
  s.subcategories = s.subcategories.filter((x) => x.categoryId !== id);
  if (s.categoryLimits) s.categoryLimits = s.categoryLimits.filter((x) => x.categoryId !== id);
  return { deleted: c };
}

function deleteSubcategory(data, id) {
  const s = catsState(data);
  const x = byId(s.subcategories, id, 'subcategory', 'finance_reference');
  if (filed(data).some((l) => l.some((e) => e.subcategoryId === id))) throw new InputError(`"${x.name}" is in use: move what is in it first (finance_move_category)`);
  s.subcategories = s.subcategories.filter((y) => y !== x);
  if (s.categoryLimits) s.categoryLimits = s.categoryLimits.filter((l) => l.subcategoryId !== id);
  return { deleted: x };
}

// ── Credit cards ──────────────────────────────────────────────────────────

const cardView = ({ creditLimit, ...c }) => compact({ ...c, creditLimitBRL: reais(creditLimit) });

function saveCard(data, { cardId, creditLimitBRL, ...input }, today) {
  const s = cardsState(data);
  if (input.name) sameName(s.cards, input.name, cardId);
  const fields = { ...input, creditLimit: creditLimitBRL === undefined || creditLimitBRL === null ? creditLimitBRL : cents(creditLimitBRL) };
  if (!cardId) {
    need(input, ['name'], 'card');
    const c = compact({ id: newId(), ...fields, color: input.color || nextColor(s.cards) });
    s.cards.push(c);
    return { added: cardView(c) };
  }
  const c = patch(byId(s.cards, cardId, 'credit card', 'finance_reference'), fields, ['name', 'color']);
  C.followFaturas(data, today);
  return { updated: cardView(c) };
}

/** deleteCard: entries, recurring bills and plans stay, no longer tied to it. */
function deleteCard(data, id) {
  const s = cardsState(data);
  const card = byId(s.cards, id, 'credit card', 'finance_reference');
  s.cards = s.cards.filter((c) => c !== card);
  let detached = 0;
  for (const x of filed(data).flat()) {
    if (![x.creditCardId, x.linkedCreditCardId, x.paysCardId].includes(id)) continue;
    detached++;
    if (x.creditCardId === id) delete x.paidOnCard;
    for (const k of ['creditCardId', 'linkedCreditCardId', 'paysCardId']) if (x[k] === id) delete x[k];
  }
  return { deleted: cardView(card), detached };
}

// ── Installment plans ─────────────────────────────────────────────────────

const planView = (p) =>
  compact({
    id: p.id,
    name: p.name,
    categoryId: p.categoryId,
    subcategoryId: p.subcategoryId,
    totalBRL: reais(p.totalAmount),
    monthlyBRL: reais(p.monthlyAmount),
    months: p.numberOfMonths,
    start: ymKey(p.startYear, p.startMonth),
    end: (({ year, month }) => ymKey(year, month))(fromIndex(ymIndex(p.startYear, p.startMonth) + p.numberOfMonths - 1)),
    dueDay: p.dueDayOfMonth,
    creditCardId: p.creditCardId,
    comment: p.comment,
  });

function savePlan(data, { planId, name, categoryId, subcategoryId, totalBRL, monthlyBRL, months, start, dueDay, creditCardId, color, comment }, today) {
  const s = C.plansState(data);
  let p;
  if (planId) p = byId(s.plans, planId, 'installment plan', 'finance_plans');
  else {
    need({ name, categoryId, months, start }, ['name', 'categoryId', 'months', 'start'], 'installment plan');
    if (totalBRL === undefined && monthlyBRL === undefined) throw new InputError('give totalBRL or monthlyBRL');
    p = { id: newId(), color: color || nextColor(s.plans) };
  }
  if (p.purchaseEntryId) throw new InputError(`"${p.name}" bills a card purchase: edit the purchase with finance_update_entry (entry ${p.purchaseEntryId})`);
  const cat = categoryId ?? p.categoryId;
  const sub = subcategoryId === null ? undefined : subcategoryId ?? (categoryId ? undefined : p.subcategoryId);
  checkCategory(data, cat, sub);
  if (creditCardId) C.findCard(data, creditCardId);
  patch(p, { name: name?.trim(), categoryId: cat, subcategoryId: sub ?? null, dueDayOfMonth: dueDay, creditCardId, color, comment, numberOfMonths: months }, ['name', 'color']);
  if (start) Object.assign(p, { startYear: parseYm(start).year, startMonth: parseYm(start).month });
  if (monthlyBRL !== undefined) p.monthlyAmount = positive(monthlyBRL, 'monthlyBRL');
  if (totalBRL !== undefined) p.totalAmount = positive(totalBRL, 'totalBRL');
  if (monthlyBRL === undefined && (totalBRL !== undefined || months)) p.monthlyAmount = Math.round((p.totalAmount ?? 0) / p.numberOfMonths);
  if (totalBRL === undefined && (monthlyBRL !== undefined || !p.totalAmount)) p.totalAmount = p.monthlyAmount * p.numberOfMonths;
  if (!planId) s.plans.push(p);
  C.syncPlanEntries(data, p);
  C.followFaturas(data, today);
  return { [planId ? 'updated' : 'added']: planView(p) };
}

function deletePlan(data, id, today) {
  const p = byId(C.plansState(data).plans, id, 'installment plan', 'finance_plans');
  const entries = C.entriesState(data).entries.filter((e) => e.installmentPlanId === id).length;
  C.removePlan(data, id);
  C.followFaturas(data, today);
  return { deleted: planView(p), entriesRemoved: entries, note: p.purchaseEntryId ? 'The purchase itself stays, now paid at once on the card.' : undefined };
}

// ── Recurring bills ───────────────────────────────────────────────────────

/** deleteTemplate: what it already created stays as ordinary entries. */
function deleteRecurring(data, id) {
  const s = templatesState(data);
  const t = byId(s.templates, id, 'recurring bill', 'finance_plans');
  s.templates = s.templates.filter((x) => x !== t);
  const own = C.entriesState(data).entries.filter((e) => e.templateId === id);
  for (const e of own) delete e.templateId;
  return { deleted: { id, name: t.name }, entriesKept: own.length, note: 'Months it had already created stay on the board as ordinary bills: delete the ones not wanted.' };
}

const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

function lessonsView(t, months) {
  return {
    id: t.id,
    name: t.name,
    prices: t.lessons.rates.map((r) => ({ from: r.from, perLessonBRL: reais(r.rate) })),
    people: t.lessons.people.map((p) => ({ personId: p.personId, name: p.name, weekdays: p.weekdays.map((d) => WEEKDAYS[d]) })),
    months: months.map((k) => {
      const m = R.lessonMonth(t.lessons, parseYm(k).year, parseYm(k).month);
      return { month: k, lessons: m.lessons, totalBRL: reais(m.total), people: m.people.map((p) => compact({ name: p.name, lessons: p.lessons, extraOrSkipped: p.delta || undefined, notes: p.notes.length ? p.notes : undefined, amountBRL: reais(p.amount) })) };
    }),
  };
}

/** A bill paid per lesson: weekdays per person, price from a month on, lessons skipped or added in a month. */
function setLessons(data, { templateId, people, perLessonBRL, priceFrom, adjust, stop }, today) {
  const t = byId(templatesState(data).templates, templateId, 'recurring bill', 'finance_plans');
  const month = ymKey(today.year, today.month);
  if (stop) delete t.lessons;
  else {
    if (!t.lessons) {
      if (!people?.length || !perLessonBRL) throw new InputError(`"${t.name}" is not paid per lesson yet: give people and perLessonBRL`);
      t.lessons = { rates: [], people: [] };
      delete t.monthlyAmounts;
    }
    const L = t.lessons;
    if (people) L.people = people.map((p) => ({ personId: p.personId, name: p.name, weekdays: [...new Set(p.weekdays.map((d) => WEEKDAYS.indexOf(d)))].sort() }));
    if (perLessonBRL !== undefined) {
      const from = priceFrom || (L.rates.length ? month : '2000-01');
      L.rates = [...L.rates.filter((r) => r.from !== from), { from, rate: positive(perLessonBRL, 'perLessonBRL') }].sort((a, b) => a.from.localeCompare(b.from));
    }
    for (const a of adjust || []) {
      const p = L.people.find((x) => x.personId === a.personId);
      if (!p) throw new InputError(`${a.personId} has no lessons in "${t.name}"`);
      const list = [...(L.adjustments?.[a.month] || [])];
      const have = list.find((x) => x.personId === a.personId);
      const delta = (have?.delta || 0) + a.lessons;
      const note = [have?.note, a.note].filter(Boolean).join(' · ');
      const next = list.filter((x) => x !== have);
      if (delta) next.push(compact({ personId: a.personId, delta, note }));
      L.adjustments = { ...L.adjustments, [a.month]: next };
      if (!next.length) delete L.adjustments[a.month];
      if (!Object.keys(L.adjustments).length) delete L.adjustments;
    }
  }
  // Unpaid months follow; a paid one keeps what was paid.
  let updated = 0;
  for (const e of C.entriesState(data).entries) {
    if (e.templateId !== t.id || e.isPaid) continue;
    const credit = (e.advanceCredits || []).reduce((a, c) => a + c.amount, 0);
    e.plannedAmount = Math.max(0, R.templateMonthAmount(t, e.year, e.month) - credit);
    updated++;
  }
  const months = [...new Set([month, ymKey(...Object.values(fromIndex(ymIndex(today.year, today.month) + 1))), ...(adjust || []).map((a) => a.month)])].sort();
  return { updated: t.lessons ? lessonsView(t, months) : { id: t.id, name: t.name, perLesson: false }, entriesUpdated: updated };
}

// ── Caixinhas ─────────────────────────────────────────────────────────────

function saveCaixinha(data, { caixinhaId, name, cardId, targetBRL, color, closed, date }) {
  const s = C.boxesState(data);
  if (cardId) C.findCard(data, cardId);
  const targetAmount = targetBRL === undefined || targetBRL === null ? targetBRL : positive(targetBRL, 'targetBRL');
  if (!caixinhaId) {
    need({ name }, ['name'], 'caixinha');
    const c = { ...compact({ id: newId(), name: name.trim(), color: color || nextColor(s.caixinhas), cardId, targetAmount }), createdAt: date, movements: [] };
    s.caixinhas.push(c);
    return { added: { id: c.id, name: c.name } };
  }
  const c = patch(byId(s.caixinhas, caixinhaId, 'caixinha', 'finance_caixinhas'), { name: name?.trim(), cardId, targetAmount, color }, ['name', 'color']);
  let returned;
  if (closed === true && !c.closedAt) {
    const balance = R.caixinhaBalance(c);
    if (balance > 0) {
      c.movements.push({ id: newId(), type: 'withdrawal', date, amount: balance, note: 'Sobra resgatada ao encerrar' });
      returned = reais(balance);
    }
    c.closedAt = date;
  } else if (closed === false) delete c.closedAt;
  return { updated: compact({ id: c.id, name: c.name, cardId: c.cardId, targetBRL: reais(c.targetAmount), closed: c.closedAt }), returnedToAccountBRL: returned };
}

function deleteCaixinha(data, id) {
  const s = C.boxesState(data);
  const c = byId(s.caixinhas, id, 'caixinha', 'finance_caixinhas');
  const moves = new Set(c.movements.map((m) => m.transferId).filter(Boolean));
  s.caixinhas = s.caixinhas.filter((x) => x !== c);
  for (const x of s.caixinhas) x.movements = (x.movements || []).filter((m) => !moves.has(m.transferId));
  return { deleted: { id, name: c.name, balanceBRL: reais(R.caixinhaBalance(c)), movements: c.movements.length } };
}

// ── Savings (Poupança) ────────────────────────────────────────────────────

function savingsView(doc, { from, to } = {}) {
  const r = R.read(doc);
  const rows = R.resolveMonthSavings(r);
  const inRange = (k) => (!from || k >= from.slice(0, 7)) && (!to || k <= to.slice(0, 7));
  const name = new Map(r.goals.map((g) => [g.id, g.name]));
  const saved = (ids) => rows.filter((x) => ids.includes(x.goalId) && x.isPaid && (!r.statsStart || ymKey(x.year, x.month) >= r.statsStart)).reduce((a, x) => a + (x.actualAmount || 0), 0);
  return {
    note:
      'plannedBRL is the plan; savedBRL is what really happened: the Investments sync for a savings wallet linked to one, else the movements logged in Finança (null = nothing yet). ' +
      'savedBRL of wallets and goals adds up from countingFrom on (all history when absent), at the reais paid; Finança revalues a wallet in dollars at today\'s rate, this does not.',
    countingFrom: r.statsStart ?? undefined,
    wallets: r.goals.map((g) => compact({ id: g.id, name: g.name, currency: g.currency, linkedInvestmentWalletIds: g.linkedWalletIds, hiddenYears: g.hiddenYears, savedBRL: reais(saved([g.id])) })),
    goals: r.targets.map((t) => {
      const s = saved(t.walletIds);
      return { id: t.id, name: t.name, targetBRL: reais(t.targetAmount), savedBRL: reais(s), progressPct: t.targetAmount ? Math.round((s / t.targetAmount) * 100) : undefined, walletIds: t.walletIds };
    }),
    investmentWallets: st(doc, 'finance-investment-savings').wallets || [],
    months: rows
      .filter((x) => inRange(ymKey(x.year, x.month)))
      .sort((a, b) => ymIndex(a.year, a.month) - ymIndex(b.year, b.month))
      .map((x) =>
        compact({
          month: ymKey(x.year, x.month),
          walletId: x.goalId,
          wallet: name.get(x.goalId) || x.goalId,
          plannedBRL: reais(x.plannedAmount),
          savedBRL: x.isPaid ? reais(x.actualAmount) : undefined,
          source: x.isPaid ? (x.fromSync ? 'Investments' : 'logged here') : undefined,
          comment: x.comment,
          movements: x.movements?.length
            ? x.movements.map((m) => compact({ id: m.id, date: m.date, type: m.type, amountBRL: reais(m.amount), nativeAmount: reais(m.nativeAmount), rate: m.rate, comment: m.comment }))
            : undefined,
        })
      ),
  };
}

const findWallet = (s, id) => byId(s.goals, id, 'savings wallet', 'finance_savings');

function saveSavingsWallet(data, { walletId, name, color, currency, linkedInvestmentWalletIds, hideInYear, showInYear }) {
  const s = savingsState(data);
  for (const id of linkedInvestmentWalletIds || []) byId(st(data, 'finance-investment-savings').wallets, id, 'Investments wallet', 'finance_savings');
  const fields = { name: name?.trim(), color, currency: currency === 'BRL' ? null : currency, linkedWalletIds: linkedInvestmentWalletIds?.length === 0 ? null : linkedInvestmentWalletIds };
  let g;
  if (walletId) g = findWallet(s, walletId);
  else {
    need({ name }, ['name'], 'savings wallet');
    s.goals.push((g = { id: newId(), color: nextColor(s.goals) }));
  }
  patch(g, fields, ['name', 'color']);
  if (hideInYear || showInYear) {
    const years = new Set(g.hiddenYears || []);
    if (hideInYear) years.add(hideInYear);
    if (showInYear) years.delete(showInYear);
    if (years.size) g.hiddenYears = [...years].sort();
    else delete g.hiddenYears;
  }
  return { [walletId ? 'updated' : 'added']: g };
}

function saveSavingsGoal(data, { goalId, name, targetBRL, walletIds, color }) {
  const s = savingsState(data);
  for (const id of walletIds || []) findWallet(s, id);
  let t;
  if (goalId) t = byId(s.targets, goalId, 'savings goal', 'finance_savings');
  else {
    need({ name, targetBRL }, ['name', 'targetBRL'], 'savings goal');
    s.targets.push((t = { id: newId(), color: nextColor(s.targets), walletIds: [] }));
  }
  patch(t, { name: name?.trim(), color, walletIds, targetAmount: targetBRL === undefined ? undefined : positive(targetBRL, 'targetBRL') }, ['name', 'color', 'walletIds']);
  return { [goalId ? 'updated' : 'added']: { id: t.id, name: t.name, targetBRL: reais(t.targetAmount), walletIds: t.walletIds } };
}

function savingRow(s, walletId, year, month) {
  let row = s.monthlySavings.find((x) => x.year === year && x.month === month && x.goalId === walletId);
  if (!row) s.monthlySavings.push((row = { id: newId(), year, month, goalId: walletId, plannedAmount: 0, isPaid: false }));
  return row;
}

/** The plan of a savings wallet for one or more months (negative = a planned withdrawal). */
function planSavings(data, { walletId, months, plannedBRL, comment, countingFrom }) {
  const s = savingsState(data);
  if (countingFrom !== undefined) s.statsStart = countingFrom;
  if (walletId) {
    findWallet(s, walletId);
    if (!months?.length) throw new InputError('which months? give months');
    for (const k of months) patch(savingRow(s, walletId, parseYm(k).year, parseYm(k).month), { plannedAmount: plannedBRL === undefined ? undefined : cents(plannedBRL), comment });
  } else if (countingFrom === undefined) throw new InputError('give walletId and months, or countingFrom');
  return compact({ walletId, months, plannedBRL, countingFrom: s.statsStart });
}

/** Money put into or taken out of a savings wallet (addSavingMovement). */
function addSavingMovement(data, { walletId, type, amountBRL, date, month, nativeAmount, comment }) {
  const s = savingsState(data);
  const g = findWallet(s, walletId);
  if (g.currency && !nativeAmount) throw new InputError(`"${g.name}" holds ${g.currency}: give nativeAmount too`);
  if (!g.currency && nativeAmount) throw new InputError(`"${g.name}" is in reais: nativeAmount is for a wallet in another currency`);
  const { year, month: mm } = parseYm(month || date);
  const row = savingRow(s, walletId, year, mm);
  const movements = row.movements || [];
  if (!movements.length && row.isPaid && row.actualAmount) {
    movements.push({ id: newId(), date: `${ymKey(year, mm)}-01`, amount: Math.abs(row.actualAmount), type: row.actualAmount < 0 ? 'withdrawal' : 'deposit', comment: 'Registrado antes do histórico' });
  }
  const amount = positive(amountBRL);
  const m = compact({ id: newId(), date, amount, type, comment, nativeAmount: nativeAmount ? cents(nativeAmount) : undefined, rate: nativeAmount ? amountBRL / nativeAmount : undefined });
  movements.push(m);
  Object.assign(row, { movements, actualAmount: R.netOfMovements(movements), isPaid: true });
  return {
    added: { id: m.id, wallet: g.name, type, amountBRL: reais(amount), date },
    monthNetBRL: reais(row.actualAmount),
    note: g.linkedWalletIds?.length ? 'This savings wallet follows Investments: a month with transactions there shows those, not this log.' : undefined,
  };
}

function deleteSavingMovement(data, id) {
  const row = savingsState(data).monthlySavings.find((x) => x.movements?.some((m) => m.id === id));
  if (!row) throw new InputError(`no savings movement with id "${id}" (finance_savings lists them)`);
  const m = byId(row.movements, id, 'savings movement');
  row.movements = row.movements.filter((x) => x !== m);
  if (row.movements.length) row.actualAmount = R.netOfMovements(row.movements);
  else {
    delete row.actualAmount;
    row.isPaid = false;
  }
  return { deleted: { date: m.date, type: m.type, amountBRL: reais(m.amount) } };
}

/** deleteGoal: its plans and log go with it, goals stop counting it. */
function deleteSavingsWallet(data, id) {
  const s = savingsState(data);
  const g = findWallet(s, id);
  const rows = s.monthlySavings.filter((x) => x.goalId === id).length;
  s.goals = s.goals.filter((x) => x !== g);
  s.monthlySavings = s.monthlySavings.filter((x) => x.goalId !== id);
  for (const t of s.targets) t.walletIds = t.walletIds.filter((w) => w !== id);
  return { deleted: { id, name: g.name }, monthsRemoved: rows };
}

function deleteSavingsGoal(data, id) {
  const s = savingsState(data);
  const t = byId(s.targets, id, 'savings goal', 'finance_savings');
  s.targets = s.targets.filter((x) => x !== t);
  return { deleted: { id, name: t.name } };
}

module.exports = {
  saveCategory, saveSubcategory, moveCategory, deleteCategory, deleteSubcategory, saveCard, deleteCard, savePlan, deletePlan, deleteRecurring,
  WEEKDAYS, setLessons, lessonsView, saveCaixinha, deleteCaixinha, savingsView, saveSavingsWallet, saveSavingsGoal, planSavings, addSavingMovement,
  deleteSavingMovement, deleteSavingsWallet, deleteSavingsGoal,
};
