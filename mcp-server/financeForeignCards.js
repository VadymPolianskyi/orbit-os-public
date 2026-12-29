// Cards in another currency (Finança → Wallets, 💳 tabs), e.g. a hryvnia credit card. Mirrors
// finance-tracker's foreignWalletStore.ts, foreignWalletActions.ts and, for the figures,
// foreignWalletSelectors.ts (keep in step). The card's record holds the starting balance, limit,
// rate and top-ups; spends, interest and payments from the account are budget entries pointing
// at it (paidFromWallet / walletTransferTo), with the card's own amount in nativePaidAmount.

const { InputError, st, cents, reais, compact, sum, newId, ymKey, parseYm, slice, byId, patch, need, positive, checkCategory } = require('./lib');
const R = require('./financeRules');
const C = require('./financeCards');

const PREFIX = 'fxw-';
const CURRENCIES = ['UAH', 'USD', 'EUR', 'GBP'];
const KINDS = ['spend', 'payment', 'interest', 'topUp'];
const isForeignId = (id) => !!id?.startsWith(PREFIX);
const cardIdOf = (e) => [e.paidFromWallet, e.walletTransferTo].find(isForeignId);
const cardsState = (data) => slice(data, 'finance-foreign-wallets', { wallets: [] });
const cardsOf = (doc) => st(doc, 'finance-foreign-wallets').wallets || [];

/** The card asked for; without an id, the only one there is. Never guessed between several. */
function findCard(doc, cardId) {
  const cards = cardsOf(doc);
  if (cardId) return byId(cards, cardId, 'card in another currency', 'finance_foreign_cards');
  if (cards.length === 1) return cards[0];
  throw new InputError(cards.length ? `which card? ${cards.map((c) => `${c.name} (${c.id})`).join(', ')}` : 'there is no card in another currency yet: add it with finance_save_foreign_card');
}

// ── Figures (foreignWalletSelectors.ts) ───────────────────────────────────

/** Everything that moved the card since its opening date, oldest first; delta > 0 is money in. */
function cardRows(card, entries) {
  const rows = (card.topUps || []).map((x) => ({ id: x.id, date: x.date, kind: 'topUp', name: x.note, delta: x.amount }));
  for (const e of entries) {
    if (!e.isPaid) continue; // a bill planned on the card, not charged yet
    const native = e.nativePaidAmount ?? 0;
    const base = { id: e.id, date: R.dateOf(e), time: e.paidTime, name: e.name, entry: e };
    if (e.walletTransferTo === card.id) rows.push({ ...base, kind: 'payment', delta: native });
    else if (e.paidFromWallet === card.id) rows.push({ ...base, kind: e.cardInterest ? 'interest' : 'spend', delta: -native });
  }
  return rows
    .filter((r) => r.date >= card.openingDate)
    .sort((a, b) => a.date.localeCompare(b.date) || (a.time ?? '').localeCompare(b.time ?? '') || a.id.localeCompare(b.id));
}

const daysBetween = (from, to) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

/** Interest estimated since the last charge: each day's debt × the monthly rate × 12 ÷ 365. */
function accruedInterest(card, rows, today) {
  if (!card.monthlyRate) return 0;
  const start = rows.filter((r) => r.kind === 'interest' && r.date <= today).at(-1)?.date ?? card.openingDate;
  if (start >= today) return 0;
  const daily = (card.monthlyRate / 100) * (12 / 365);
  let from = start;
  let balance = card.openingBalance + sum(rows.filter((r) => r.date <= start), (r) => r.delta);
  let total = 0;
  const step = (to) => {
    total += Math.max(0, -balance) * daily * daysBetween(from, to);
    from = to;
  };
  for (const r of rows) {
    if (r.date <= start) continue;
    if (r.date > today) break;
    step(r.date);
    balance += r.delta;
  }
  step(today);
  return Math.round(total);
}

const totalOf = (rows, ...kinds) => sum(rows.filter((r) => kinds.includes(r.kind)), (r) => Math.abs(r.delta));
const balanceOf = (card, rows) => card.openingBalance + sum(rows, (r) => r.delta);

/** `rate` is reais per 1 unit; without one the answer has no figures in reais for the balance. */
function cardView(doc, card, { month, today, rate }) {
  const rows = cardRows(card, st(doc, 'finance-entries').entries || []);
  const balance = balanceOf(card, rows);
  const owed = Math.max(0, -balance);
  const key = month || today.slice(0, 7);
  const inMonth = rows.filter((r) => r.date.startsWith(key));
  const cats = st(doc, 'finance-categories');
  const at = parseYm(key);
  const recurring = (st(doc, 'finance-templates').templates || [])
    .filter((t) => t.paidFromWallet === card.id)
    .map((t) => {
      const e = (st(doc, 'finance-entries').entries || []).find((x) => x.templateId === t.id && x.year === at.year && x.month === at.month);
      return compact({ templateId: t.id, name: t.name, amount: reais(t.nativePlannedAmount), amountBRL: reais(t.plannedAmount), dueDay: t.dueDayOfMonth, entryId: e?.id, paidThisMonth: !!e?.isPaid });
    });
  return compact({
    cardId: card.id,
    name: card.name,
    currency: card.currency,
    owed: reais(owed),
    holds: balance > 0 ? reais(balance) : undefined,
    balanceBRL: rate ? reais(Math.round(balance * rate)) : undefined,
    rateToBRL: rate,
    creditLimit: reais(card.creditLimit),
    available: card.creditLimit === undefined ? undefined : reais(card.creditLimit + balance),
    start: { date: card.openingDate, balance: reais(card.openingBalance) },
    interest: compact({
      monthlyRatePercent: card.monthlyRate,
      estimatedNotChargedYet: card.monthlyRate ? reais(accruedInterest(card, rows, today)) : undefined,
      estimatedPerMonthAtThisDebt: card.monthlyRate ? reais(Math.round((owed * card.monthlyRate) / 100)) : undefined,
      chargedInTotal: reais(totalOf(rows, 'interest')),
    }),
    recurring: recurring.length ? recurring : undefined,
    month: {
      month: key,
      spent: reais(totalOf(inMonth, 'spend')),
      interest: reais(totalOf(inMonth, 'interest')),
      paidIn: reais(totalOf(inMonth, 'payment', 'topUp')),
      movements: inMonth.reverse().map((r) =>
        compact({
          id: r.id,
          kind: r.kind,
          date: r.date,
          time: r.time,
          name: r.name,
          amount: reais(Math.abs(r.delta)),
          amountBRL: r.entry ? reais(R.amountOf(r.entry)) : undefined,
          bill: r.entry && !r.entry.isQuickExpense ? true : undefined,
          subcategory: r.kind === 'spend' ? cats.subcategories?.find((c) => c.id === r.entry.subcategoryId)?.name : undefined,
          category: r.kind === 'spend' ? cats.categories?.find((c) => c.id === r.entry.categoryId)?.name : undefined,
          addedBy: r.entry?.addedBy,
        })
      ),
    },
  });
}

function cardsView(doc, { cardId, month }, { today, rates }) {
  const cards = cardId ? [findCard(doc, cardId)] : cardsOf(doc);
  return {
    note:
      'Amounts are in each card\'s own currency unless the name ends in BRL. kind: spend and interest raise the debt and never leave the Brazilian account (they count in their category); ' +
      'payment came from the Brazilian account and counts in that month\'s Resto; topUp came from elsewhere and changes only the card. ' +
      'recurring = payments charged to the card every month (finance_add_recurring / finance_update_recurring with foreignCardId): each month is confirmed with finance_pay_entry, and only then adds to the debt. bill = such a payment, or another planned bill paid with the card: undone with finance_unpay_entry. ' +
      'Interest "estimated" uses the monthly rate on each day\'s debt and knows no grace period or fees: only recorded interest is in what is owed.',
    ratesUnavailable: rates ? undefined : true,
    cards: cards.map((c) => cardView(doc, c, { month, today, rate: rates?.[c.currency] })),
  };
}

// ── Changes ───────────────────────────────────────────────────────────────

const interestSubcategoryId = (cardId) => `sub-interest-${cardId}`;

/** The card's own category (interest, payments of old debt) with fixed ids, named like the card (ensureForeignCategory). */
function ensureCategory(data, card) {
  const s = slice(data, 'finance-categories', { categories: [], subcategories: [] }, 3);
  const id = `cat-wallet-${card.id}`;
  const mine = s.categories.find((c) => c.id === id);
  if (mine) Object.assign(mine, { name: card.name, color: card.color });
  else s.categories.push({ id, name: card.name, color: card.color, icon: '💳' });
  const subId = interestSubcategoryId(card.id);
  if (!s.subcategories.some((x) => x.id === subId)) s.subcategories.push({ id: subId, categoryId: id, name: 'Juros' });
  return id;
}

/** Entries or recurring payments belong to the card. */
const pointsAt = (data, card) => [...entriesOf(data), ...(st(data, 'finance-templates').templates || [])].some((x) => cardIdOf(x) === card.id);
const entriesOf = (data) => C.entriesState(data).entries;

function saveCard(data, { cardId, name, currency, startOwed, startHolds, startDate, creditLimit, monthlyRatePercent, color }, today) {
  if (startOwed !== undefined && startHolds !== undefined) throw new InputError('give startOwed or startHolds, not both');
  if (startDate && startDate > today) throw new InputError('startDate cannot be in the future');
  const openingBalance = startOwed !== undefined ? 0 - cents(startOwed) : startHolds !== undefined ? cents(startHolds) : undefined;
  const s = cardsState(data);
  let card;
  if (cardId) {
    card = findCard(data, cardId);
    const used = card.topUps?.length || pointsAt(data, card);
    if (currency && currency !== card.currency && used) throw new InputError(`"${card.name}" already has movements in ${card.currency}: its currency cannot change`);
  } else {
    need({ name }, ['name'], 'card');
    if (openingBalance === undefined) throw new InputError('a new card needs what is owed on it now (startOwed, 0 if nothing) or the money on it (startHolds)');
    card = { id: `${PREFIX}${newId()}`, name: name.trim(), color: '#0891b2', currency: 'UAH', openingBalance, openingDate: today, topUps: [] };
    s.wallets.push(card);
  }
  patch(
    card,
    { name: name?.trim(), color, currency, openingBalance, openingDate: startDate, creditLimit: creditLimit == null ? creditLimit : cents(creditLimit), monthlyRate: monthlyRatePercent },
    ['name', 'color', 'currency', 'openingBalance', 'openingDate']
  );
  ensureCategory(data, card);
  const all = cardRows({ ...card, openingDate: '' }, entriesOf(data));
  const left = all.filter((r) => r.date < card.openingDate).length;
  return compact({
    [cardId ? 'updated' : 'added']: cardView(data, card, { today }),
    warning: left ? `${left} movements are before ${card.openingDate} and no longer count in the card: the starting balance must already include them.` : undefined,
  });
}

function checkDate(card, date, today) {
  if (date > today) throw new InputError('the date cannot be in the future');
  if (date < card.openingDate) throw new InputError(`"${card.name}" starts on ${card.openingDate} and its starting balance already has what came before: use a later date, or change the start with finance_save_foreign_card`);
}

const after = (data, card, today) => {
  const v = cardView(data, card, { today });
  return compact({ card: v.name, currency: v.currency, owed: v.owed, holds: v.holds, available: v.available });
};

/** A spend, interest, a payment from the account, or money from elsewhere. `rates` fills in the reais when they are not given. */
function addMovement(data, { cardId, kind, amount, amountBRL, date, time, name, categoryId, subcategoryId }, personId, { today, rates }) {
  const card = findCard(data, cardId);
  checkDate(card, date, today);
  const native = positive(amount, 'amount');
  if (kind !== 'spend' && (categoryId || subcategoryId)) throw new InputError('only a spend has a category');
  if (kind === 'topUp') {
    if (amountBRL !== undefined) throw new InputError('a topUp does not touch the Brazilian account, so it has no amountBRL; money sent from the account is a payment');
    const x = compact({ id: newId(), date, amount: native, note: name?.trim() });
    card.topUps = [...(card.topUps || []), x];
    return { added: { id: x.id, kind, date, amount: reais(native) }, now: after(data, card, today) };
  }
  if (kind === 'spend') {
    need({ name, categoryId }, ['name', 'categoryId'], 'spend');
    checkCategory(data, categoryId, subcategoryId);
  }
  const rate = rates?.[card.currency];
  if (amountBRL === undefined && !rate) throw new InputError('no exchange rate available right now: give amountBRL');
  const brl = amountBRL !== undefined ? positive(amountBRL) : positive((native * rate) / 100);
  const own = ensureCategory(data, card);
  const e = compact({
    id: newId(),
    addedBy: personId,
    ...parseYm(date),
    categoryId: kind === 'spend' ? categoryId : own,
    subcategoryId: kind === 'interest' ? interestSubcategoryId(card.id) : subcategoryId,
    name: name?.trim() || (kind === 'interest' ? `${card.name}: juros` : `→ ${card.name}`),
    plannedAmount: brl,
    actualAmount: brl,
    currency: card.currency,
    nativePaidAmount: native,
    isPaid: true,
    paidDate: date,
    paidTime: time,
    isQuickExpense: true,
    walletTransferTo: kind === 'payment' ? card.id : undefined,
    paidFromWallet: kind === 'payment' ? undefined : card.id,
    cardInterest: kind === 'interest' ? true : undefined,
  });
  entriesOf(data).push(e);
  return {
    added: compact({ id: e.id, kind, name: e.name, date, amount: reais(native), amountBRL: reais(brl), brlFromTodaysRate: amountBRL === undefined ? rate : undefined }),
    now: after(data, card, today),
  };
}

/** Corrects a movement. A new amount without amountBRL keeps the rate the movement had. */
function updateMovement(data, { movementId, amount, amountBRL, date, name, categoryId, subcategoryId }, { today }) {
  const native = amount === undefined ? undefined : positive(amount, 'amount');
  const holder = cardsOf(data).find((c) => c.topUps?.some((x) => x.id === movementId));
  if (holder) {
    if (amountBRL !== undefined || categoryId || subcategoryId) throw new InputError('a topUp has only an amount, a date and a name');
    if (date) checkDate(holder, date, today);
    const x = holder.topUps.find((y) => y.id === movementId);
    patch(x, { amount: native, date, note: name?.trim() });
    return { updated: compact({ id: x.id, kind: 'topUp', date: x.date, name: x.note, amount: reais(x.amount) }), now: after(data, holder, today) };
  }
  const e = entriesOf(data).find((x) => x.id === movementId && x.isPaid && cardIdOf(x));
  if (!e) throw new InputError(`no movement with id "${movementId}" on a card in another currency (finance_foreign_cards lists them)`);
  const card = findCard(data, cardIdOf(e));
  const kind = e.walletTransferTo ? 'payment' : e.cardInterest ? 'interest' : 'spend';
  if (kind !== 'spend' && (categoryId || subcategoryId)) throw new InputError('only a spend has a category');
  if (date) {
    checkDate(card, date, today);
    // A planned bill stays in the month it was planned for.
    Object.assign(e, e.isQuickExpense ? parseYm(date) : {}, { paidDate: date });
  }
  if (categoryId || subcategoryId !== undefined) {
    const cat = categoryId || e.categoryId;
    checkCategory(data, cat, subcategoryId || undefined);
    if (subcategoryId === null || (cat !== e.categoryId && !subcategoryId)) delete e.subcategoryId;
    else if (subcategoryId) e.subcategoryId = subcategoryId;
    e.categoryId = cat;
  }
  if (name) e.name = name.trim();
  if (native !== undefined || amountBRL !== undefined) {
    const brl = amountBRL !== undefined ? positive(amountBRL) : e.nativePaidAmount > 0 ? Math.max(1, Math.round((R.amountOf(e) * native) / e.nativePaidAmount)) : undefined;
    if (brl === undefined) throw new InputError('this movement has no rate of its own: give amountBRL too');
    Object.assign(e, e.isQuickExpense ? { plannedAmount: brl } : {}, { actualAmount: brl, nativePaidAmount: native ?? e.nativePaidAmount });
  }
  return {
    updated: compact({ id: e.id, kind, name: e.name, date: R.dateOf(e), month: ymKey(e.year, e.month), categoryId: e.categoryId, amount: reais(e.nativePaidAmount), amountBRL: reais(R.amountOf(e)) }),
    now: after(data, card, today),
  };
}

/** Pays a whole planned bill with the card (finance_pay_entry): it adds to the debt and leaves Resto alone. */
function payBill(data, e, { foreignCardId, nativeAmount, amountBRL, date }, { today, rates }) {
  const card = findCard(data, foreignCardId);
  if (e.actualAmount) throw new InputError(`"${e.name}" already has a partial payment from the account: undo it first`);
  if (e.linkedCreditCardId || e.paysCardId) throw new InputError(`"${e.name}" is a card's fatura: it is paid from the account`);
  if (e.currency && e.currency !== card.currency) throw new InputError(`"${e.name}" is paid in ${e.currency}, and ${card.name} is in ${card.currency}`);
  checkDate(card, date, today);
  const rate = rates?.[card.currency];
  const native = nativeAmount !== undefined ? positive(nativeAmount, 'nativeAmount') : e.nativePlannedAmount;
  if (!(native > 0)) throw new InputError(`give nativeAmount, the ${card.currency} charged`);
  const brl = amountBRL !== undefined ? positive(amountBRL) : rate ? positive((native * rate) / 100) : e.plannedAmount;
  Object.assign(e, { isPaid: true, actualAmount: brl, paidDate: date, paidFromWallet: card.id, currency: card.currency, nativePaidAmount: native });
  return after(data, card, today);
}

function deleteTopUp(data, id) {
  const card = cardsOf(data).find((c) => c.topUps?.some((x) => x.id === id));
  if (!card) throw new InputError(`no topUp with id "${id}" (finance_foreign_cards lists them; a spend, payment or interest is deleted with finance_delete_entry)`);
  card.topUps = card.topUps.filter((x) => x.id !== id);
  return { deleted: id, card: card.name };
}

/** Only while nothing points at it, as in the app: its movements would be left with no card. */
function deleteCard(data, id) {
  const card = findCard(data, id);
  if (card.topUps?.length || pointsAt(data, card)) throw new InputError(`"${card.name}" has movements or recurring payments: only a card with none can be deleted`);
  const s = cardsState(data);
  s.wallets = s.wallets.filter((c) => c !== card);
  return { deleted: card.name };
}

module.exports = { CURRENCIES, KINDS, cardIdOf, cardRows, accruedInterest, balanceOf, cardsView, saveCard, addMovement, updateMovement, findCard, payBill, isForeignId, deleteTopUp, deleteCard };
