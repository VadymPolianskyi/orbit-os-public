// Finança changes ChatGPT may make to budget entries and caixinha movements in the shared
// document, mirroring finance-tracker's store actions (financialStore.recordPayment /
// resetPayment / moveEntry / deleteEntry, caixinhaStore.addMovement / transfer /
// deleteMovement). Cards, parcelas and adiantado live in financeCards.js. Amounts come in
// reais and are stored as integer centavos.

const { InputError, st, reais, compact, newId, ymKey, parseYm, byId, positive, checkCategory, norm, daysInMonth } = require('./lib');
const R = require('./financeRules');
const C = require('./financeCards');
const FC = require('./financeForeignCards');
const { entryRow, financeNames } = require('./data');

const entriesState = C.entriesState;
const caixinhasState = C.boxesState;
const findEntry = (data, id) => byId(entriesState(data).entries, id, 'budget entry', 'finance_entries');
const findCaixinha = (data, id) => byId(caixinhasState(data).caixinhas, id, 'caixinha', 'finance_caixinhas');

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
    paidTime: e.paidTime,
    dueDay: e.dueDayOfMonth,
    currency: e.currency,
    nativePlanned: e.currency ? reais(e.nativePlannedAmount) : undefined,
    nativePaid: e.currency ? reais(e.nativePaidAmount) : undefined,
    creditCardId: e.creditCardId,
    installmentPlanId: e.purchaseInstallmentPlanId || e.installmentPlanId,
    paidFromWallet: e.paidFromWallet,
    sentToWallet: R.isWalletReturn(e) ? undefined : e.walletTransferTo,
    returnedFromWallet: R.isWalletReturn(e) ? e.walletTransferTo : undefined,
    refundOf: e.refundOf,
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

const caixinhaBalance = R.caixinhaBalance;

/** "Registrar gasto": a paid one-off spending from the account, on a card (à vista or parcelado) or from a wallet. */
function addSpending(data, input, personId, { today, people }) {
  checkCategory(data, input.categoryId, input.subcategoryId);
  const amount = positive(input.amountBRL);
  const e = compact({
    id: newId(),
    addedBy: personId,
    ...parseYm(input.date),
    categoryId: input.categoryId,
    subcategoryId: input.subcategoryId,
    name: input.name.trim(),
    plannedAmount: amount,
    actualAmount: amount,
    isPaid: true,
    paidDate: input.date,
    paidTime: input.time,
    isQuickExpense: true,
    comment: input.comment,
  });
  entriesState(data).entries.push(e);
  C.setSource(data, e, input, people);
  if (e.creditCardId) C.followFaturas(data, today);
  return { added: entryRow(e, financeNames(data)), firstFatura: e.creditCardId ? firstFatura(data, e) : undefined };
}

function firstFatura(data, e) {
  const { year, month } = R.faturaMonthFor(C.findCard(data, e.creditCardId), R.dateOf(e));
  return ymKey(year, month);
}

/**
 * Records a payment toward a planned entry (recordPayment): adds `amountBRL` on top of
 * what was already paid; it closes once the total reaches the plan, or with `complete`.
 * `fromCaixinhas` says how much of it came out of which caixinha (payment movements).
 * paidWith card / wallet pays it whole, on a card (in parcelas) or from someone's wallet.
 */
function payEntry(data, input, { today, people, rates } = {}) {
  const { entryId, amountBRL, date, complete = false, nativeAmount, fromCaixinhas = [], creditCardId, installments, extraToNextFaturas } = input;
  const e = findEntry(data, entryId);
  const paidWith = input.paidWith || (input.foreignCardId ? 'foreignCard' : creditCardId || installments ? 'card' : input.walletPerson ? 'wallet' : 'account');
  if (e.isPaid) throw new InputError(`"${e.name}" is already paid (use finance_unpay_entry first to redo it)`);
  if (e.creditCardId) throw new InputError(`"${e.name}" is a card charge: it is paid through the card's fatura`);
  if (e.isQuickExpense) throw new InputError(`"${e.name}" is a one-off spending, already paid`);
  const planned = e.plannedAmount || 0;
  // A recurring payment connected to a card in another currency is charged to it, unless told otherwise.
  const connected = FC.isForeignId(e.paidFromWallet) && !input.paidWith && paidWith === 'account' ? e.paidFromWallet : undefined;
  if (paidWith === 'foreignCard' || connected) {
    if (fromCaixinhas.length || extraToNextFaturas) throw new InputError('fromCaixinhas and extraToNextFaturas are for a payment from the account');
    const iso = `${today.year}-${String(today.month).padStart(2, '0')}-${String(today.day).padStart(2, '0')}`;
    const card = FC.payBill(data, e, { foreignCardId: input.foreignCardId || connected, nativeAmount, amountBRL, date }, { today: iso, rates });
    return { paid: view(e), foreignCard: card };
  }
  const now = amountBRL === undefined ? Math.max(0, planned - (e.actualAmount || 0)) : positive(amountBRL);
  if (!(now > 0)) throw new InputError('nothing left to pay: give amountBRL');
  if (paidWith !== 'account') {
    if (fromCaixinhas.length || extraToNextFaturas) throw new InputError('fromCaixinhas and extraToNextFaturas are for a payment from the account');
    if (paidWith === 'card') {
      C.payOnCard(data, e, { creditCardId, installments, amount: now, date });
      C.followFaturas(data, today);
      return { paid: view(e), firstFatura: firstFatura(data, e) };
    }
    if (e.currency) throw new InputError(`"${e.name}" is paid in ${e.currency}, from the account`);
    if (e.actualAmount) throw new InputError(`"${e.name}" already has a partial payment from the account: undo it first`);
    Object.assign(e, { isPaid: true, actualAmount: now, paidDate: date, paidFromWallet: C.walletPerson(people, input.walletPerson) });
    return { paid: view(e) };
  }
  const total = (e.actualAmount || 0) + now;
  let done;
  if (e.currency) {
    if (nativeAmount === undefined) {
      throw new InputError(`"${e.name}" is paid in ${e.currency}: give nativeAmount (the ${e.currency} sent) as well as amountBRL`);
    }
    e.nativePaidAmount = (e.nativePaidAmount || 0) + Math.round(nativeAmount * 100);
    done = complete || e.nativePaidAmount >= (e.nativePlannedAmount || 0);
  } else done = complete || total >= planned;
  let fromBoxes = 0;
  for (const { caixinhaId, amountBRL: a } of fromCaixinhas) {
    const c = findCaixinha(data, caixinhaId);
    const amt = positive(a, 'fromCaixinhas.amountBRL');
    if (amt > caixinhaBalance(c)) throw new InputError(`caixinha "${c.name}" has only R$ ${reais(caixinhaBalance(c))}`);
    c.movements.push({ id: newId(), type: 'payment', date, amount: amt, entryId: e.id });
    fromBoxes += amt;
  }
  if (fromBoxes > now) throw new InputError('more taken from caixinhas than the payment itself');
  delete e.paidFromWallet; // connected to a card, but paid from the account this month
  e.actualAmount = total;
  e.paidDate = date;
  e.isPaid = done;
  let advanced;
  if (extraToNextFaturas) {
    if (total <= planned) throw new InputError('nothing was paid above the plan, so there is no extra for the next faturas');
    const { targets, left } = C.recordAdvance(data, e, total - planned);
    const all = entriesState(data).entries;
    advanced = {
      tookOff: targets.map((x) => ({ entryId: x.entryId, month: monthOf(all.find((y) => y.id === x.entryId)), amountBRL: reais(x.amount) })),
      notUsedBRL: left ? reais(left) : undefined,
    };
  }
  return { paid: view(e), fromCaixinhasBRL: fromBoxes ? reais(fromBoxes) : undefined, advanced };
}

const monthOf = (e) => ymKey(e.year, e.month);

const REFUND_FOLLOWS = ['name', 'categoryId', 'subcategoryId', 'creditCardId', 'paidFromWallet', 'addedBy'];

/** The day an entry happened: paid date, else its due day (refundSelectors.refundableSince). */
function refundableSince(e) {
  if (e.paidDate) return e.paidDate.slice(0, 10);
  return `${ymKey(e.year, e.month)}-${String(Math.min(e.dueDayOfMonth ?? 1, daysInMonth(e.year, e.month))).padStart(2, '0')}`;
}

/** Why this entry can't be estornado (refundSelectors.canRefund), or nothing when it can. */
function notRefundable(e, entries, todayISO) {
  if (FC.isForeignId(e.paidFromWallet)) return 'is on a card in another currency: correct or delete it with finance_update_foreign_card_movement or finance_delete_entry';
  if (e.linkedCreditCardId || e.paysCardId) return 'is a card\'s fatura: refund the purchase on it';
  if (e.walletTransferTo) return 'is money sent to a wallet: use finance_return_from_wallet';
  // A planned card charge is never ticked paid: it is real once its day has come.
  if (!e.isPaid && !(e.creditCardId && refundableSince(e) <= todayISO)) return 'is not paid yet: there is nothing to give back';
  if (e.installmentPlanId && entries.some((x) => x.purchaseInstallmentPlanId === e.installmentPlanId)) return 'is a parcela: refund the purchase itself';
  return undefined;
}

/**
 * Estorno (refundEntry / updateRefund): money back from a purchase, all of it or part, on the day it came
 * back. With an estorno's own id, corrects it. The purchase is not changed.
 */
function refundEntry(data, { entryId, amountBRL, date, comment }, { today }) {
  const given = findEntry(data, entryId);
  const { entries } = entriesState(data);
  const refund = given.refundOf ? given : undefined;
  const purchase = refund ? entries.find((e) => e.id === refund.refundOf) : given;
  const todayISO = `${ymKey(today.year, today.month)}-${String(today.day).padStart(2, '0')}`;
  const why = !refund && notRefundable(purchase, entries, todayISO);
  if (why) throw new InputError(`"${purchase.name}" ${why}`);
  // An estorno whose purchase is gone can still be corrected, with nothing to compare it to.
  const current = refund ? -refund.plannedAmount : 0;
  const max = purchase ? R.amountOf(purchase) - (R.refundedByEntry(entries).get(purchase.id) || 0) + current : Infinity;
  if (!(max > 0)) throw new InputError(`all of "${purchase.name}" was already refunded`);
  const amount = amountBRL === undefined ? current || max : positive(amountBRL);
  if (amount > max) throw new InputError(`only R$ ${reais(max)} of "${purchase.name}" can still be refunded`);
  const day = date || refund?.paidDate || todayISO;
  if (purchase && day < refundableSince(purchase)) throw new InputError(`the money can't come back before the purchase (${refundableSince(purchase)})`);

  const row = refund || compact({ id: newId(), ...Object.fromEntries(REFUND_FOLLOWS.map((k) => [k, purchase[k]])) });
  Object.assign(row, { ...parseYm(day), dueDayOfMonth: Number(day.slice(8, 10)), paidDate: day, plannedAmount: -amount, actualAmount: -amount });
  if (!refund) Object.assign(row, { isPaid: true, isQuickExpense: true, refundOf: purchase.id });
  if (comment !== undefined) row.comment = comment?.trim();
  if (!row.comment) delete row.comment;
  // Paid in dollars: the dollars come back in the same proportion.
  if (purchase?.currency && purchase.nativePaidAmount && R.amountOf(purchase) > 0) {
    Object.assign(row, { currency: purchase.currency, nativePaidAmount: -Math.round((purchase.nativePaidAmount * amount) / R.amountOf(purchase)) });
  }
  if (!refund) entries.push(row);
  if (row.creditCardId) C.followFaturas(data, today);
  return {
    [refund ? 'updated' : 'refunded']: view(row),
    purchase: purchase && { id: purchase.id, name: purchase.name, amountBRL: reais(R.amountOf(purchase)), stillRefundableBRL: reais(max - amount) },
    goesTo: row.creditCardId ? `credit on the card, from the fatura of ${firstFatura(data, row)}` : row.paidFromWallet ? 'back to the wallet' : 'back to the account',
  };
}

/** An estorno goes with its purchase: alone it would be money from nowhere. */
function dropRefunds(data, id) {
  const s = entriesState(data);
  s.entries = s.entries.filter((x) => x.refundOf !== id);
}

/** Back to unpaid (resetPayment): caixinha money returns, a card or wallet payment and an adiantado are undone. */
function unpayEntry(data, { entryId }, { today } = {}) {
  const e = findEntry(data, entryId);
  if (e.isQuickExpense) throw new InputError(`"${e.name}" is a one-off spending: delete it instead`);
  const wasOnCard = e.paidOnCard;
  // Un-paid, it has nothing to give back; a planned card charge exists ticked or not.
  if (!e.creditCardId || wasOnCard) dropRefunds(data, e.id);
  C.undoCardPayment(data, e);
  const returned = C.returnCaixinhaPayments(data, e.id);
  C.undoAdvance(data, e);
  e.isPaid = false;
  for (const k of ['actualAmount', 'paidDate', 'paidTime', 'nativePaidAmount']) delete e[k];
  // Back to what its recurring payment says (a card in another currency), else to the account.
  const wasForeign = FC.isForeignId(e.paidFromWallet);
  const t = e.templateId && (st(data, 'finance-templates').templates || []).find((x) => x.id === e.templateId);
  for (const k of wasForeign ? ['paidFromWallet', 'currency'] : ['paidFromWallet']) {
    if (t?.[k]) e[k] = t[k];
    else delete e[k];
  }
  if (wasOnCard && today) C.followFaturas(data, today);
  return { unpaid: view(e), returnedToCaixinhasBRL: returned ? reais(returned) : undefined };
}

/** A card in another currency (finance-tracker ForeignWallet, ids 'fxw-…') keeps its own amount beside the reais: financeForeignCards.js changes both. */
function refuseForeignCard(e) {
  if (e.isPaid && [e.paidFromWallet, e.walletTransferTo].some(FC.isForeignId)) {
    throw new InputError(`"${e.name}" belongs to a card in another currency: change it with finance_update_foreign_card_movement, or delete it with finance_delete_entry`);
  }
}

/** Edits an entry; a one-off spending's card, parcelas or wallet follow the change. */
function updateEntry(data, input, { today, people } = {}) {
  const { entryId, name, amountBRL, categoryId, subcategoryId, month, dueDay, comment, paidDate, paidTime, addedBy } = input;
  const e = findEntry(data, entryId);
  if (e.refundOf) throw new InputError(`"${e.name}" is an estorno (refund): change it with finance_refund_entry, or delete it with finance_delete_entry`);
  const source = input.paidWith || input.creditCardId || input.installments || input.walletPerson;
  if (source || amountBRL !== undefined || paidDate || month) refuseForeignCard(e);
  if (e.installmentPlanId && (name || amountBRL !== undefined || categoryId)) {
    throw new InputError(`"${e.name}" is a parcela: change the whole plan with finance_save_installment_plan`);
  }
  if (e.paidOnCard && (amountBRL !== undefined || paidDate)) throw new InputError(`"${e.name}" was paid on a card: undo the payment and pay it again`);
  if (source && !e.isQuickExpense) throw new InputError('how a planned bill is paid is set by finance_pay_entry (undo the payment first to change it)');
  if (source && e.walletTransferTo) throw new InputError(`"${e.name}" is money moved between the account and a wallet: it has no other way to be paid`);
  const before = view(e);
  const wasOnCard = !!e.creditCardId;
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
    // Money sent back from a wallet is stored negative; its amount is given positive like any other.
    const c = positive(amountBRL) * (R.isWalletReturn(e) ? -1 : 1);
    e.plannedAmount = c;
    // A one-off spending, or a fully paid bill whose amount is being corrected, moves both.
    if (e.isQuickExpense || (e.isPaid && e.actualAmount === prevPlanned)) e.actualAmount = c;
    const refunded = R.refundedByEntry(entriesState(data).entries).get(e.id) || 0;
    if (refunded && R.amountOf(e) < refunded) throw new InputError(`R$ ${reais(refunded)} of "${e.name}" was already refunded: the amount cannot be lower`);
  }
  if (paidDate) {
    if (!e.isPaid && !e.actualAmount) throw new InputError('paidDate is only for a paid entry');
    e.paidDate = paidDate;
    // A one-off spending belongs to the month it was made in.
    if (e.isQuickExpense && !month) Object.assign(e, parseYm(paidDate));
  }
  if (paidTime !== undefined) {
    if (!e.paidDate) throw new InputError('paidTime is only for a paid entry');
    if (paidTime === null) delete e.paidTime;
    else e.paidTime = paidTime;
  }
  let detached;
  if (month) {
    const to = parseYm(month);
    if (to.year !== e.year || to.month !== e.month) {
      if (e.advancedTo?.length || e.advanceCredits?.length) throw new InputError(`"${e.name}" is part of a fatura paid adiantado: undo that payment first`);
      if (e.templateId) detached = 'the recurring bill it came from: that bill still creates its own entry in the original month (skip it with finance_update_recurring)';
      if (e.installmentPlanId) detached = 'its installment plan';
      Object.assign(e, to);
      delete e.templateId;
      delete e.installmentPlanId;
    }
  }
  if (dueDay !== undefined) {
    if (dueDay === null) delete e.dueDayOfMonth;
    else e.dueDayOfMonth = dueDay;
  }
  if (comment !== undefined) {
    if (comment === null) delete e.comment;
    else e.comment = comment;
  }
  if (addedBy) e.addedBy = addedBy;
  if (e.isQuickExpense && !e.walletTransferTo && (source || e.creditCardId)) C.setSource(data, e, input, people);
  // Its estornos keep what they share with it (financialStore REFUND_FOLLOWS).
  for (const x of entriesState(data).entries) {
    if (x.refundOf !== e.id) continue;
    for (const k of REFUND_FOLLOWS) {
      if (e[k] === undefined) delete x[k];
      else x[k] = e[k];
    }
  }
  if (today && (wasOnCard || e.creditCardId)) C.followFaturas(data, today);
  return { before, after: view(e), detachedFrom: detached };
}

const isTaxEntry = (data, e) => {
  const cat = (st(data, 'finance-categories').categories || []).find((c) => c.id === e.categoryId);
  if (e.refundOf) return false;
  return e.isTaxPrediction || (norm(cat?.name) === 'impostos' && norm(e.name) === 'receita federal');
};

/**
 * deleteEntry with every cascade: a recurring month (or tax forecast) is skipped so it is not
 * recreated, a parcelado purchase takes its parcelas, caixinha money and adiantados return,
 * and the shopping list, Garagem and reservations stop pointing at it.
 */
function deleteEntry(data, { entryId }, { today } = {}) {
  const e = findEntry(data, entryId);
  if (e.installmentPlanId) throw new InputError(`"${e.name}" is a parcela of an installment plan: change or delete the plan (finance_save_installment_plan, finance_delete)`);
  const s = entriesState(data);
  if (e.purchaseInstallmentPlanId) C.removePlan(data, e.purchaseInstallmentPlanId);
  C.undoAdvance(data, e);
  const returned = C.returnCaixinhaPayments(data, e.id);
  s.entries = s.entries.filter((x) => x.id !== e.id);
  dropRefunds(data, e.id);
  for (const x of s.entries) {
    if (!x.advancedTo?.some((a) => a.entryId === e.id)) continue;
    x.advancedTo = x.advancedTo.filter((a) => a.entryId !== e.id);
  }
  const skip = (holder, key) => {
    const list = new Set((holder[key] ||= {})[e.year] || []);
    list.add(e.month);
    holder[key][e.year] = [...list].sort((a, b) => a - b);
  };
  const t = e.templateId && (st(data, 'finance-templates').templates || []).find((x) => x.id === e.templateId);
  if (t) skip(t, 'skippedMonths');
  const tax = isTaxEntry(data, e);
  if (tax) skip(s, 'skippedTaxMonths');
  for (const c of st(data, 'finance-caixinhas').caixinhas || []) {
    for (const m of c.movements || []) {
      if (!m.forEntryIds?.includes(e.id)) continue;
      m.forEntryIds = m.forEntryIds.filter((id) => id !== e.id);
      if (!m.forEntryIds.length) delete m.forEntryIds;
    }
  }
  for (const list of [st(data, 'finance-shopping').items, st(data, 'finance-vehicles').expenses]) {
    for (const x of list || []) if (x.linkedEntryId === e.id) delete x.linkedEntryId;
  }
  if (today && e.creditCardId) C.followFaturas(data, today);
  return { deleted: view(e), recurringMonthSkipped: !!e.templateId, taxMonthSkipped: tax || undefined, returnedToCaixinhasBRL: returned ? reais(returned) : undefined };
}

// ── Caixinhas ─────────────────────────────────────────────────────────────

function caixinhasView(doc, today) {
  const r = R.read(doc);
  const names = new Map(r.entries.map((e) => [e.id, e.name]));
  const cards = new Map(r.cards.map((c) => [c.id, c.name]));
  const plan = R.caixinhaPlan(r, today);
  const caixinhas = r.caixinhas.map((c) => {
    const movs = c.movements || [];
    const balance = caixinhaBalance(c);
    const reserved = plan.reserved.get(c.id) || 0;
    return compact({
      id: c.id,
      name: c.name,
      card: c.cardId ? cards.get(c.cardId) || c.cardId : undefined,
      cardId: c.cardId,
      balanceBRL: reais(balance),
      reservedBRL: reais(reserved),
      freeBRL: reais(balance - reserved),
      targetBRL: reais(c.targetAmount),
      color: c.color,
      closed: c.closedAt,
      willPay: plan.takes.get(c.id)?.map((x) => compact({ month: ymKey(x.year, x.month), bill: x.entry?.name || `Fatura ${cards.get(x.cardId) || ''}`.trim(), entryId: x.entry?.id, amountBRL: reais(x.amount) })),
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
          leftBRL: m.type === 'deposit' && R.withdrawnFrom(c, m.id) ? reais(Math.max(0, m.amount - R.withdrawnFrom(c, m.id))) : undefined,
          fromDepositId: m.fromDepositId,
          transfer: m.transferId ? true : undefined,
        })
      ),
    });
  });
  return {
    note:
      'A caixinha is a Nubank pot set aside for a card\'s faturas or for planned bills; it is not savings. balance = guardado − resgatado − paid; reservedBRL is set aside for something, freeBRL is livre, willPay is the bills it will pay and how much of each. ' +
      'A guardado can be reserved for a fatura month, planned entries, a card purchase or an installment plan; the rest is livre. leftBRL is what is left of a guardado after the resgates taken from it. ' +
      'Paying a bill with caixinha money: finance_pay_entry with fromCaixinhas.',
    caixinhas,
  };
}

/** The one thing a guardado is set aside for, checked. */
function reservation(data, { forEntryIds, faturaYm, purchaseEntryId, installmentPlanId }) {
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
  return compact({ forEntryIds: forEntryIds?.length ? forEntryIds : undefined, faturaYm, purchaseEntryId, installmentPlanId });
}

function guardar(data, { caixinhaId, amountBRL, date, note, forEntryIds, faturaYm, purchaseEntryId, installmentPlanId }) {
  const c = findCaixinha(data, caixinhaId);
  if (c.closedAt) throw new InputError(`caixinha "${c.name}" is closed (reopen it with finance_save_caixinha)`);
  const purpose = reservation(data, { forEntryIds, faturaYm, purchaseEntryId, installmentPlanId });
  const m = compact({ id: newId(), type: 'deposit', date, amount: positive(amountBRL), note, ...purpose });
  c.movements = [...(c.movements || []), m];
  return { caixinha: c.name, guardado: { id: m.id, amountBRL: reais(m.amount), date }, balanceBRL: reais(caixinhaBalance(c)) };
}

/** Edits a guardado or resgate: amount, date, note, or what it is reserved for (reserveFor null = livre). */
function updateMovement(data, { caixinhaId, movementId, amountBRL, date, note, reserveFor }, { today } = {}) {
  const c = findCaixinha(data, caixinhaId);
  const m = byId(c.movements, movementId, 'movement', 'finance_caixinhas');
  if (reserveFor !== undefined) {
    if (m.type !== 'deposit' || m.transferId) throw new InputError('only a guardado can be reserved');
    for (const k of ['forEntryIds', 'faturaYm', 'purchaseEntryId', 'installmentPlanId']) delete m[k];
    if (reserveFor) Object.assign(m, reservation(data, reserveFor));
  }
  if (amountBRL !== undefined) {
    const amt = positive(amountBRL);
    if (m.type === 'withdrawal' && !m.transferId && amt > m.amount) {
      // What it took already doesn't count against itself.
      const all = c.movements;
      c.movements = all.filter((x) => x !== m);
      try {
        checkResgate(data, c, { amount: amt, fromDepositId: m.fromDepositId, today: today || parseYm(m.date) });
      } finally {
        c.movements = all;
      }
    }
    for (const box of caixinhasState(data).caixinhas) for (const x of box.movements || []) if (x === m || (m.transferId && x.transferId === m.transferId)) x.amount = amt;
  }
  if (date) for (const box of caixinhasState(data).caixinhas) for (const x of box.movements || []) if (x === m || (m.transferId && x.transferId === m.transferId)) x.date = date;
  if (note !== undefined) {
    if (note) m.note = note;
    else delete m.note;
  }
  for (const box of caixinhasState(data).caixinhas) if (caixinhaBalance(box) < 0) throw new InputError(`that would leave "${box.name}" below zero`);
  return { updated: compact({ ...m, amount: undefined, amountBRL: reais(m.amount) }), balanceBRL: reais(caixinhaBalance(c)) };
}

/**
 * How much a resgate can take (CaixinhaMovementModal limitOf): what is left of the guardado it comes
 * from, or what is livre. More than that would come out of money still shown as reserved elsewhere.
 */
function checkResgate(data, c, { amount, fromDepositId, today }) {
  const balance = caixinhaBalance(c);
  if (amount > balance) throw new InputError(`caixinha "${c.name}" has only R$ ${reais(balance)}`);
  const r = R.read(data);
  const plan = R.caixinhaPlan(r, today);
  const ctx = R.reservationContext(r);
  const free = Math.max(0, balance - (plan.reserved.get(c.id) || 0));
  const reserved = c.movements.filter((m) => m.type === 'deposit' && R.reservationOf(m, c, ctx)).map((m) => ({ m, left: m.amount - R.withdrawnFrom(c, m.id) })).filter((x) => x.left > 0);
  const from = fromDepositId && c.movements.find((m) => m.id === fromDepositId);
  let limit = free;
  if (from) limit = Math.min(balance, from.amount - R.withdrawnFrom(c, from.id), R.reservationOf(from, c, ctx) ? Infinity : free);
  else if (!reserved.length) limit = balance;
  if (amount <= limit) return;
  const others = reserved.filter((x) => x.m !== from).map((x) => `${x.m.id} (R$ ${reais(x.left)}, ${x.m.note || x.m.date})`).join(', ');
  throw new InputError(
    `only R$ ${reais(Math.max(0, limit))} of "${c.name}" ${from ? 'is left in that guardado' : 'is livre'}` + (others ? `; the rest is set aside in ${others}: give fromDepositId to take it from one of them` : '')
  );
}

function resgatar(data, { caixinhaId, amountBRL, date, note, fromDepositId }, { today = parseYm(date) } = {}) {
  const c = findCaixinha(data, caixinhaId);
  const amt = positive(amountBRL);
  if (fromDepositId && !(c.movements || []).some((m) => m.id === fromDepositId && m.type === 'deposit')) {
    throw new InputError(`no guardado "${fromDepositId}" in "${c.name}"`);
  }
  checkResgate(data, c, { amount: amt, fromDepositId, today });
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

module.exports = { view, findEntry, addPlanned, addSpending, updateMovement, payEntry, unpayEntry, refundEntry, updateEntry, deleteEntry, caixinhasView, guardar, resgatar, transfer, deleteMovement };
