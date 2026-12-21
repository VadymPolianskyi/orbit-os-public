// Finança changes ChatGPT may make in the shared document, mirroring finance-tracker's
// store actions (financialStore.recordPayment / resetPayment / deleteEntry,
// caixinhaStore.addMovement / transfer / deleteMovement). Amounts come in reais and are
// stored as integer centavos. Anything with app-only side effects (card purchases with
// parcelas, paying on a card, adiantado, tax forecasts) is refused with a pointer to the app.

const { InputError } = require('./data');

const st = (doc, key) => doc?.[key]?.state || {};
const cents = (brl) => Math.round(Number(brl) * 100);
const reais = (c) => (Number.isFinite(c) ? Math.round(c) / 100 : undefined);
const compact = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== ''));
let counter = 0;
const newId = () => `${Date.now()}-${Math.random().toString(36).slice(2)}-mcp${counter++}`;

function entriesState(data) {
  data['finance-entries'] ||= { state: { entries: [], monthConfigs: [] }, version: 2 };
  const s = data['finance-entries'].state;
  s.entries ||= [];
  return s;
}
function caixinhasState(data) {
  data['finance-caixinhas'] ||= { state: { caixinhas: [] }, version: 2 };
  const s = data['finance-caixinhas'].state;
  s.caixinhas ||= [];
  return s;
}
const findEntry = (data, id) => {
  const e = entriesState(data).entries.find((x) => x.id === id);
  if (!e) throw new InputError(`no budget entry with id "${id}" (finance_entries lists them)`);
  return e;
};
const findCaixinha = (data, id) => {
  const c = caixinhasState(data).caixinhas.find((x) => x.id === id);
  if (!c) throw new InputError(`no caixinha with id "${id}" (finance_caixinhas lists them)`);
  return c;
};

function checkCategory(data, categoryId, subcategoryId) {
  const cats = st(data, 'finance-categories');
  const category = (cats.categories || []).find((c) => c.id === categoryId);
  if (!category) throw new InputError(`unknown categoryId "${categoryId}" (finance_reference lists them)`);
  if (subcategoryId) {
    const sub = (cats.subcategories || []).find((s) => s.id === subcategoryId);
    if (!sub || sub.categoryId !== category.id) throw new InputError(`subcategory "${subcategoryId}" is not in ${category.name}`);
  }
}

const positive = (brl, what = 'amountBRL') => {
  const c = cents(brl);
  if (!(c > 0)) throw new InputError(`${what} must be more than zero`);
  return c;
};

function view(e) {
  return compact({
    id: e.id,
    month: `${e.year}-${String(e.month).padStart(2, '0')}`,
    name: e.name,
    categoryId: e.categoryId,
    subcategoryId: e.subcategoryId,
    plannedBRL: reais(e.plannedAmount),
    paidBRL: reais(e.actualAmount),
    paid: !!e.isPaid,
    paidDate: e.paidDate,
    dueDay: e.dueDayOfMonth,
    currency: e.currency,
    nativePlanned: e.currency ? reais(e.nativePlannedAmount) : undefined,
    nativePaid: e.currency ? reais(e.nativePaidAmount) : undefined,
    comment: e.comment,
    addedBy: e.addedBy,
  });
}

// ── Budget entries ────────────────────────────────────────────────────────

/** A planned bill on the board (unpaid), e.g. "Dentista 350 in January". */
function addPlanned(data, input, personId) {
  checkCategory(data, input.categoryId, input.subcategoryId);
  const [y, m] = input.month.split('-').map(Number);
  const e = compact({
    id: newId(),
    addedBy: personId,
    year: y,
    month: m,
    categoryId: input.categoryId,
    subcategoryId: input.subcategoryId,
    name: input.name.trim(),
    plannedAmount: positive(input.amountBRL),
    isPaid: false,
    dueDayOfMonth: input.dueDay,
    comment: input.comment,
  });
  entriesState(data).entries.push(e);
  return { added: view(e) };
}

const APP_ONLY = (e) =>
  e.paidOnCard
    ? 'it was paid on a card (with parcelas)'
    : e.advancedTo?.length || e.advanceCredits?.length
      ? 'it is part of a fatura paid adiantado'
      : e.purchaseInstallmentPlanId
        ? 'it is a card purchase in parcelas'
        : e.isTaxPrediction
          ? 'it is a generated tax forecast'
          : null;

function caixinhaBalance(c) {
  return (c.movements || []).reduce((s, m) => s + (m.type === 'deposit' ? m.amount : -m.amount), 0);
}

/**
 * Records a payment toward a planned entry (recordPayment): adds `amountBRL` on top of
 * what was already paid; it closes once the total reaches the plan, or with `complete`.
 * `fromCaixinhas` says how much of it came out of which caixinha (payment movements).
 */
function payEntry(data, { entryId, amountBRL, date, complete = false, nativeAmount, fromCaixinhas = [] }) {
  const e = findEntry(data, entryId);
  if (e.isPaid) throw new InputError(`"${e.name}" is already paid (use finance_unpay_entry first to redo it)`);
  if (e.creditCardId) throw new InputError(`"${e.name}" is a card charge: it is paid through the card's fatura`);
  if (e.isQuickExpense) throw new InputError(`"${e.name}" is a one-off spending, already paid`);
  const now = amountBRL === undefined ? Math.max(0, (e.plannedAmount || 0) - (e.actualAmount || 0)) : positive(amountBRL);
  if (!(now > 0)) throw new InputError('nothing left to pay: give amountBRL');
  const total = (e.actualAmount || 0) + now;
  let done;
  if (e.currency) {
    if (nativeAmount === undefined) {
      throw new InputError(`"${e.name}" is paid in ${e.currency}: give nativeAmount (the ${e.currency} sent) as well as amountBRL`);
    }
    e.nativePaidAmount = (e.nativePaidAmount || 0) + Math.round(nativeAmount * 100);
    done = complete || e.nativePaidAmount >= (e.nativePlannedAmount || 0);
  } else done = complete || total >= (e.plannedAmount || 0);
  let fromBoxes = 0;
  for (const { caixinhaId, amountBRL: a } of fromCaixinhas) {
    const c = findCaixinha(data, caixinhaId);
    const amt = positive(a, 'fromCaixinhas.amountBRL');
    if (amt > caixinhaBalance(c)) throw new InputError(`caixinha "${c.name}" has only R$ ${reais(caixinhaBalance(c))}`);
    c.movements.push({ id: newId(), type: 'payment', date, amount: amt, entryId: e.id });
    fromBoxes += amt;
  }
  if (fromBoxes > now) throw new InputError('more taken from caixinhas than the payment itself');
  e.actualAmount = total;
  e.paidDate = date;
  e.isPaid = done;
  return { paid: view(e), fromCaixinhasBRL: fromBoxes ? reais(fromBoxes) : undefined };
}

/** Back to unpaid (resetPayment); money a caixinha paid toward it returns to the caixinha. */
function unpayEntry(data, { entryId }) {
  const e = findEntry(data, entryId);
  const why = APP_ONLY(e);
  if (why) throw new InputError(`"${e.name}" can only be un-paid in the app: ${why}`);
  if (e.isQuickExpense) throw new InputError(`"${e.name}" is a one-off spending: delete it instead`);
  e.isPaid = false;
  delete e.actualAmount;
  delete e.paidDate;
  delete e.nativePaidAmount;
  let returned = 0;
  for (const c of caixinhasState(data).caixinhas) {
    const keep = [];
    for (const m of c.movements || []) {
      if (m.type === 'payment' && m.entryId === e.id) returned += m.amount;
      else keep.push(m);
    }
    c.movements = keep;
  }
  return { unpaid: view(e), returnedToCaixinhasBRL: returned ? reais(returned) : undefined };
}

/** Edits an entry's name, amount, category, month, due day or comment. */
function updateEntry(data, { entryId, name, amountBRL, categoryId, subcategoryId, month, dueDay, comment, paidDate }) {
  const e = findEntry(data, entryId);
  const why = APP_ONLY(e);
  if (why && (amountBRL !== undefined || month !== undefined)) throw new InputError(`change "${e.name}" in the app: ${why}`);
  const before = view(e);
  const prevPlanned = e.plannedAmount;
  if (categoryId || subcategoryId !== undefined) {
    const cat = categoryId || e.categoryId;
    checkCategory(data, cat, subcategoryId === null ? undefined : subcategoryId ?? (categoryId ? undefined : e.subcategoryId));
    e.categoryId = cat;
    if (subcategoryId === null || (categoryId && subcategoryId === undefined)) delete e.subcategoryId;
    else if (subcategoryId) e.subcategoryId = subcategoryId;
  }
  if (name) e.name = name.trim();
  if (amountBRL !== undefined) {
    const c = positive(amountBRL);
    e.plannedAmount = c;
    // A one-off spending, or a fully paid bill whose amount is being corrected, moves both.
    if (e.isQuickExpense || (e.isPaid && e.actualAmount === prevPlanned)) e.actualAmount = c;
  }
  if (month) {
    const [y, m] = month.split('-').map(Number);
    if (e.templateId && (y !== e.year || m !== e.month)) {
      throw new InputError(`"${e.name}" comes from a recurring bill: move it in the app (the template would recreate it)`);
    }
    e.year = y;
    e.month = m;
  }
  if (dueDay !== undefined) {
    if (dueDay === null) delete e.dueDayOfMonth;
    else e.dueDayOfMonth = dueDay;
  }
  if (comment !== undefined) {
    if (comment === null) delete e.comment;
    else e.comment = comment;
  }
  if (paidDate) {
    if (!e.isPaid && !e.actualAmount) throw new InputError('paidDate is only for a paid entry');
    e.paidDate = paidDate;
  }
  return { before, after: view(e) };
}

/** deleteEntry: a recurring month is skipped so it is not recreated; caixinha payments return. */
function deleteEntry(data, { entryId }) {
  const e = findEntry(data, entryId);
  const why = APP_ONLY(e);
  if (why) throw new InputError(`delete "${e.name}" in the app: ${why}`);
  if (e.installmentPlanId) throw new InputError(`"${e.name}" is a parcela of an installment plan: change the plan in the app`);
  if (e.walletTransferTo || e.paidFromWallet) throw new InputError(`"${e.name}" is tied to a wallet: delete it in the app`);
  const s = entriesState(data);
  s.entries = s.entries.filter((x) => x.id !== e.id);
  if (e.templateId) {
    const t = (st(data, 'finance-templates').templates || []).find((x) => x.id === e.templateId);
    if (t) {
      t.skippedMonths ||= {};
      const list = new Set(t.skippedMonths[e.year] || []);
      list.add(e.month);
      t.skippedMonths[e.year] = [...list].sort((a, b) => a - b);
    }
  }
  let returned = 0;
  for (const c of caixinhasState(data).caixinhas) {
    c.movements = (c.movements || []).filter((m) => {
      if (m.type === 'payment' && m.entryId === e.id) {
        returned += m.amount;
        return false;
      }
      return true;
    });
    for (const m of c.movements) if (m.forEntryIds?.includes(e.id)) {
      m.forEntryIds = m.forEntryIds.filter((id) => id !== e.id);
      if (!m.forEntryIds.length) delete m.forEntryIds;
    }
  }
  return { deleted: view(e), recurringMonthSkipped: !!e.templateId, returnedToCaixinhasBRL: returned ? reais(returned) : undefined };
}

// ── Caixinhas ─────────────────────────────────────────────────────────────

function caixinhasView(doc) {
  const names = new Map((st(doc, 'finance-entries').entries || []).map((e) => [e.id, e.name]));
  const cards = new Map((st(doc, 'finance-credit-cards').cards || []).map((c) => [c.id, c.name]));
  const caixinhas = (st(doc, 'finance-caixinhas').caixinhas || []).map((c) => {
    const movs = c.movements || [];
    const withdrawnFrom = (id) => movs.filter((m) => m.type === 'withdrawal' && m.fromDepositId === id).reduce((s, m) => s + m.amount, 0);
    // What is still set aside: each reserved guardado less what was resgatado from it and
    // what this caixinha already paid toward the bills it was for. Never above the balance.
    const paidFor = (ids) => movs.filter((m) => m.type === 'payment' && ids.includes(m.entryId)).reduce((s, m) => s + m.amount, 0);
    const reservedRaw = movs
      .filter((m) => m.type === 'deposit' && (m.forEntryIds || m.faturaYm || m.purchaseEntryId || m.installmentPlanId))
      .reduce((s, m) => s + Math.max(0, m.amount - withdrawnFrom(m.id) - paidFor([...(m.forEntryIds || []), m.purchaseEntryId].filter(Boolean))), 0);
    const balance = caixinhaBalance(c);
    const reserved = Math.max(0, Math.min(reservedRaw, balance));
    return compact({
      id: c.id,
      name: c.name,
      card: c.cardId ? cards.get(c.cardId) || c.cardId : undefined,
      balanceBRL: reais(balance),
      reservedBRL: reais(reserved),
      freeBRL: reais(balance - reserved),
      targetBRL: reais(c.targetAmount),
      closed: c.closedAt ? true : undefined,
      movements: movs.map((m) =>
        compact({
          id: m.id,
          type: m.type === 'deposit' ? 'guardado' : m.type === 'withdrawal' ? 'resgate' : m.type,
          date: m.date,
          amountBRL: reais(m.amount),
          note: m.note,
          paidEntry: m.entryId ? names.get(m.entryId) || m.entryId : undefined,
          reservedFor: compact({
            fatura: m.faturaYm,
            entries: m.forEntryIds?.map((id) => names.get(id) || id),
            cardPurchase: m.purchaseEntryId ? names.get(m.purchaseEntryId) || m.purchaseEntryId : undefined,
            installmentPlanId: m.installmentPlanId,
          }),
          fromDepositId: m.fromDepositId,
          transfer: m.transferId ? true : undefined,
        })
      ),
    });
  });
  return {
    note:
      'A caixinha is a Nubank pot set aside for a card\'s faturas or for planned bills; it is not savings. balance = guardado − resgatado − paid; reservedBRL is set aside for something (an estimate: the app\'s fatura plan is finer), freeBRL is livre. ' +
      'A guardado can be reserved for a fatura month, planned entries, a card purchase or an installment plan; the rest is livre. ' +
      'Paying a bill with caixinha money: finance_pay_entry with fromCaixinhas.',
    caixinhas,
  };
}

function guardar(data, { caixinhaId, amountBRL, date, note, forEntryIds, faturaYm, purchaseEntryId, installmentPlanId }) {
  const c = findCaixinha(data, caixinhaId);
  if (c.closedAt) throw new InputError(`caixinha "${c.name}" is closed (reopen it in the app)`);
  const purposes = [forEntryIds?.length, faturaYm, purchaseEntryId, installmentPlanId].filter(Boolean).length;
  if (purposes > 1) throw new InputError('one purpose per guardado: forEntryIds, faturaYm, purchaseEntryId or installmentPlanId');
  for (const id of forEntryIds || []) {
    const e = findEntry(data, id);
    if (e.isPaid || e.creditCardId || e.isQuickExpense) throw new InputError(`"${e.name}" is not an unpaid planned bill`);
  }
  if (purchaseEntryId) {
    const e = findEntry(data, purchaseEntryId);
    if (!e.creditCardId) throw new InputError(`"${e.name}" is not a card purchase`);
  }
  if (installmentPlanId && !(st(data, 'finance-installments').plans || []).some((p) => p.id === installmentPlanId)) {
    throw new InputError(`no installment plan "${installmentPlanId}" (finance_plans lists them)`);
  }
  const m = compact({ id: newId(), type: 'deposit', date, amount: positive(amountBRL), note, forEntryIds, faturaYm, purchaseEntryId, installmentPlanId });
  c.movements = [...(c.movements || []), m];
  return { caixinha: c.name, guardado: { id: m.id, amountBRL: reais(m.amount), date }, balanceBRL: reais(caixinhaBalance(c)) };
}

function resgatar(data, { caixinhaId, amountBRL, date, note, fromDepositId }) {
  const c = findCaixinha(data, caixinhaId);
  const amt = positive(amountBRL);
  if (amt > caixinhaBalance(c)) throw new InputError(`caixinha "${c.name}" has only R$ ${reais(caixinhaBalance(c))}`);
  if (fromDepositId && !(c.movements || []).some((m) => m.id === fromDepositId && m.type === 'deposit')) {
    throw new InputError(`no guardado "${fromDepositId}" in "${c.name}"`);
  }
  const m = compact({ id: newId(), type: 'withdrawal', date, amount: amt, note, fromDepositId });
  c.movements = [...(c.movements || []), m];
  return { caixinha: c.name, resgatado: { id: m.id, amountBRL: reais(amt), date }, balanceBRL: reais(caixinhaBalance(c)) };
}

function transfer(data, { fromCaixinhaId, toCaixinhaId, amountBRL, date }) {
  if (fromCaixinhaId === toCaixinhaId) throw new InputError('pick two different caixinhas');
  const from = findCaixinha(data, fromCaixinhaId);
  const to = findCaixinha(data, toCaixinhaId);
  const amt = positive(amountBRL);
  if (amt > caixinhaBalance(from)) throw new InputError(`caixinha "${from.name}" has only R$ ${reais(caixinhaBalance(from))}`);
  const transferId = newId();
  from.movements.push({ id: newId(), type: 'withdrawal', date, amount: amt, transferId, note: `Movido para ${to.name}` });
  to.movements = [...(to.movements || []), { id: newId(), type: 'deposit', date, amount: amt, transferId, note: `Vindo de ${from.name}` }];
  return { moved: reais(amt), from: { name: from.name, balanceBRL: reais(caixinhaBalance(from)) }, to: { name: to.name, balanceBRL: reais(caixinhaBalance(to)) } };
}

/** deleteMovement: a transfer goes with its other half; a guardado can't leave the balance below zero. */
function deleteMovement(data, { caixinhaId, movementId }) {
  const c = findCaixinha(data, caixinhaId);
  const m = (c.movements || []).find((x) => x.id === movementId);
  if (!m) throw new InputError(`no movement "${movementId}" in "${c.name}"`);
  if (m.type === 'deposit' && !m.transferId && caixinhaBalance(c) - m.amount < 0) {
    throw new InputError(`deleting this guardado would leave "${c.name}" below zero: money from it was already used`);
  }
  for (const box of caixinhasState(data).caixinhas) {
    box.movements = (box.movements || [])
      .filter((x) => x.id !== movementId && !(m.transferId && x.transferId === m.transferId))
      .map((x) => {
        if (x.fromDepositId !== movementId) return x;
        const { fromDepositId, ...rest } = x;
        return rest;
      });
  }
  return { deleted: { type: m.type, amountBRL: reais(m.amount), date: m.date }, balanceBRL: reais(caixinhaBalance(c)) };
}

module.exports = { addPlanned, payEntry, unpayEntry, updateEntry, deleteEntry, caixinhasView, guardar, resgatar, transfer, deleteMovement };
