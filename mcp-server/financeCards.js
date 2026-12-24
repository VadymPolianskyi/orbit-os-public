// Card purchases and what hangs off them in Finança's shared document, mirroring
// finance-tracker: store/cardPurchase.ts (parcelas, paying a planned bill on a card),
// financialStore (syncInstallmentEntries, undoCardPayment, recordAdvance / undoAdvance),
// caixinhaStore (reservations that follow a card payment), faturaFollowsCharges.ts, and
// where a spending was paid from (account, card, someone's wallet).

const { InputError, st, sum, compact, newId, ymIndex, fromIndex, slice, byId } = require('./lib');
const R = require('./financeRules');

const MAX_INSTALLMENTS = 24;

const entriesState = (data) => slice(data, 'finance-entries', { entries: [], monthConfigs: [] }, 2);
const plansState = (data) => slice(data, 'finance-installments', { plans: [] });
const boxesState = (data) => slice(data, 'finance-caixinhas', { caixinhas: [] }, 2);
const cardsOf = (data) => st(data, 'finance-credit-cards').cards || [];
const findCard = (data, id) => byId(cardsOf(data), id, 'credit card', 'finance_reference');

/** Who has a wallet: everyone in the household. */
const walletPeople = (people) => (people?.length ? people.map((p) => p.id) : ['vadym', 'joyce']);

const WALLET_COLORS = { vadym: '#2563eb', joyce: '#db2777' }; // finance-tracker sync/people.ts personColor

/** The category a wallet's transfers are filed under, created once with a fixed id (walletActions.ensureWalletCategory). */
function ensureWalletCategory(data, people, who) {
  const first = (people?.find((p) => p.id === who)?.name || who[0].toUpperCase() + who.slice(1)).split(' ')[0];
  const id = `cat-wallet-${who}`;
  const s = slice(data, 'finance-categories', { categories: [], subcategories: [] }, 3);
  if (!s.categories.some((c) => c.id === id)) s.categories.push({ id, name: `Carteira ${first}`, color: WALLET_COLORS[who] || '#059669', icon: '👛' });
  return { id, first };
}

/** Whose wallet: said explicitly whenever there is more than one, never guessed. */
function walletPerson(people, person) {
  const wallets = walletPeople(people);
  const id = person || (wallets.length === 1 ? wallets[0] : undefined);
  if (!id) throw new InputError(`whose wallet? one of ${wallets.join(', ')}`);
  if (!wallets.includes(id)) throw new InputError(`${id} has no wallet (wallets: ${wallets.join(', ')})`);
  return id;
}

/** Each unpaid fatura keeps up with its card's charges, as the app does whenever it is open. */
function followFaturas(data, today) {
  const s = entriesState(data);
  const ch = R.faturaChanges(s.entries, cardsOf(data), today);
  for (const u of ch.updates) Object.assign(s.entries.find((e) => e.id === u.id), { plannedAmount: u.amount, faturaAuto: u.amount });
  const have = new Set(s.entries.map((e) => e.id));
  s.entries.push(...ch.creates.filter((e) => !have.has(e.id)));
}

// ── Installment plans ─────────────────────────────────────────────────────

/** The plan's entries, one per month: missing ones added, existing ones brought in line, others dropped. */
function syncPlanEntries(data, plan) {
  const s = entriesState(data);
  const start = ymIndex(plan.startYear, plan.startMonth);
  const wanted = new Map(Array.from({ length: plan.numberOfMonths }, (_, i) => [start + i, fromIndex(start + i)]));
  s.entries = s.entries.filter((e) => e.installmentPlanId !== plan.id || wanted.has(ymIndex(e.year, e.month)));
  const fields = { name: plan.name, categoryId: plan.categoryId, subcategoryId: plan.subcategoryId, dueDayOfMonth: plan.dueDayOfMonth, creditCardId: plan.creditCardId };
  for (const e of s.entries) {
    if (e.installmentPlanId !== plan.id) continue;
    wanted.delete(ymIndex(e.year, e.month));
    e.plannedAmount = plan.monthlyAmount;
    for (const [k, v] of Object.entries(fields)) {
      if (v === undefined) delete e[k];
      else e[k] = v;
    }
  }
  const ids = new Set(s.entries.map((e) => e.id));
  for (const { year, month } of wanted.values()) {
    const base = `inst-${plan.id}-${year}-${month}`;
    s.entries.push({
      ...compact({ id: ids.has(base) ? newId() : base, year, month, installmentPlanId: plan.id, ...fields, comment: plan.comment }),
      plannedAmount: plan.monthlyAmount,
      isPaid: false,
    });
  }
}

/** deletePlan: its parcelas go, a purchase it billed becomes à vista again, debts stop counting it. */
function removePlan(data, planId) {
  const s = plansState(data);
  s.plans = s.plans.filter((p) => p.id !== planId);
  const es = entriesState(data);
  es.entries = es.entries.filter((e) => e.installmentPlanId !== planId);
  for (const e of es.entries) if (e.purchaseInstallmentPlanId === planId) delete e.purchaseInstallmentPlanId;
  for (const d of st(data, 'finance-debts').debts || []) {
    if (!d.installmentPlanIds?.includes(planId)) continue;
    d.installmentPlanIds = d.installmentPlanIds.filter((id) => id !== planId);
    if (!d.installmentPlanIds.length) delete d.installmentPlanIds;
  }
}

function checkInstallments(n) {
  if (!Number.isInteger(n) || n < 1 || n > MAX_INSTALLMENTS) throw new InputError(`installments must be 1 to ${MAX_INSTALLMENTS}`);
}

/** The plan that bills a card purchase: one parcela per fatura, from the purchase's fatura on. */
function setPurchasePlan(data, e, { cardId, amount, installments, date }) {
  checkInstallments(installments);
  const card = findCard(data, cardId);
  const s = plansState(data);
  const existing = e.purchaseInstallmentPlanId && s.plans.find((p) => p.id === e.purchaseInstallmentPlanId);
  if (installments < 2) {
    if (e.purchaseInstallmentPlanId) removePlan(data, e.purchaseInstallmentPlanId);
    delete e.purchaseInstallmentPlanId;
    return;
  }
  const category = (st(data, 'finance-categories').categories || []).find((c) => c.id === e.categoryId);
  const start = R.faturaMonthFor(card, date);
  const fields = compact({
    name: e.name,
    categoryId: e.categoryId,
    subcategoryId: e.subcategoryId,
    totalAmount: amount,
    monthlyAmount: Math.round(amount / installments),
    startYear: start.year,
    startMonth: start.month,
    numberOfMonths: installments,
    dueDayOfMonth: card.dueDay,
    color: card.color ?? category?.color ?? '#8b5cf6',
    creditCardId: cardId,
    purchaseEntryId: e.id,
  });
  const plan = existing || { id: newId() };
  for (const k of ['subcategoryId', 'dueDayOfMonth']) delete plan[k];
  Object.assign(plan, fields);
  if (!existing) s.plans.push(plan);
  e.purchaseInstallmentPlanId = plan.id;
  syncPlanEntries(data, plan);
}

// ── A one-off spending: where it was paid from ────────────────────────────

const installmentsOf = (data, e) => (st(data, 'finance-installments').plans || []).find((p) => p.id === e.purchaseInstallmentPlanId)?.numberOfMonths ?? 1;

/**
 * Applies `paidWith` (account | card | wallet) to a one-off spending and keeps the
 * card's parcelas in step with its name, category, amount and date (saveCardPurchase).
 */
function setSource(data, e, { paidWith, creditCardId, installments, walletPerson: who }, people) {
  if (!paidWith && (creditCardId || installments)) paidWith = 'card';
  if (!paidWith && who) paidWith = 'wallet';
  paidWith ||= e.creditCardId ? 'card' : e.paidFromWallet ? 'wallet' : 'account';
  if (paidWith !== 'card' && (creditCardId || installments)) throw new InputError('creditCardId and installments go with paidWith: "card"');
  if (paidWith !== 'wallet' && who) throw new InputError('walletPerson goes with paidWith: "wallet"');
  if (paidWith === 'card') {
    const cardId = creditCardId || e.creditCardId;
    if (!cardId) throw new InputError('which card? give creditCardId (finance_reference lists them)');
    const n = installments ?? installmentsOf(data, e);
    checkInstallments(n);
    delete e.paidFromWallet;
    e.creditCardId = cardId;
    e.dueDayOfMonth = Number(R.dateOf(e).slice(8, 10));
    setPurchasePlan(data, e, { cardId, amount: R.amountOf(e), installments: n, date: R.dateOf(e) });
    return;
  }
  if (e.purchaseInstallmentPlanId) removePlan(data, e.purchaseInstallmentPlanId);
  delete e.purchaseInstallmentPlanId;
  delete e.creditCardId;
  if (paidWith === 'wallet') e.paidFromWallet = walletPerson(people, who || e.paidFromWallet);
  else delete e.paidFromWallet;
}

// ── A planned bill paid on a card, and undoing it ─────────────────────────

/** Money reserved for the bill now covers its card purchase; a shared guardado is split. */
function reservationsToPurchase(data, entryId) {
  const planned = new Map(entriesState(data).entries.map((e) => [e.id, e.plannedAmount]));
  for (const c of boxesState(data).caixinhas) {
    c.movements = (c.movements || []).flatMap((m) => {
      if (m.type !== 'deposit' || !m.forEntryIds?.includes(entryId)) return [m];
      const others = m.forEntryIds.filter((x) => x !== entryId);
      if (!others.length) {
        const { forEntryIds, ...rest } = m;
        return [{ ...rest, purchaseEntryId: entryId }];
      }
      let left = m.amount;
      let share = 0;
      for (const id of m.forEntryIds) {
        const take = Math.min(left, planned.get(id) ?? 0);
        if (take <= 0) continue;
        if (id === entryId) share = take;
        left -= take;
      }
      if (share > 0 && share < m.amount) {
        return [
          { ...m, amount: m.amount - share, forEntryIds: others },
          compact({ id: newId(), type: 'deposit', date: m.date, amount: share, note: m.note, purchaseEntryId: entryId }),
        ];
      }
      return [{ ...m, forEntryIds: others }];
    });
  }
}

function payOnCard(data, e, { creditCardId, installments = 1, amount, date }) {
  if (!creditCardId) throw new InputError('which card? give creditCardId (finance_reference lists them)');
  findCard(data, creditCardId);
  checkInstallments(installments);
  if (e.currency) throw new InputError(`"${e.name}" is paid in ${e.currency}, from the account`);
  if (e.actualAmount) throw new InputError(`"${e.name}" already has a partial payment from the account: undo it first`);
  if (R.faturaCardOf(e, cardsOf(data))) throw new InputError(`"${e.name}" is a card's fatura: it is paid from the account`);
  reservationsToPurchase(data, e.id);
  Object.assign(e, { creditCardId, paidOnCard: true, isPaid: true, actualAmount: amount, paidDate: date });
  setPurchasePlan(data, e, { cardId: creditCardId, amount, installments, date });
}

function undoCardPayment(data, e) {
  if (!e.paidOnCard) return;
  if (e.purchaseInstallmentPlanId) removePlan(data, e.purchaseInstallmentPlanId);
  for (const c of boxesState(data).caixinhas) {
    c.movements = (c.movements || []).map((m) => {
      if (m.type !== 'deposit' || m.purchaseEntryId !== e.id) return m;
      const { purchaseEntryId, ...rest } = m;
      return { ...rest, forEntryIds: [e.id] };
    });
  }
  for (const k of ['creditCardId', 'paidOnCard', 'purchaseInstallmentPlanId']) delete e[k];
}

// ── Faturas paid adiantado ────────────────────────────────────────────────

/** The part of a payment above the fatura's plan comes off the card's next faturas. */
function recordAdvance(data, e, extra) {
  const cards = cardsOf(data);
  const s = entriesState(data);
  const cardId = R.faturaCardOf(e, cards);
  if (!cardId) throw new InputError(`"${e.name}" is not a card's fatura, so there is no next one to take the extra off`);
  const { targets, left } = R.advanceTargets(e, cardId, extra, s.entries, cards);
  if (!targets.length) throw new InputError('there is no later unpaid fatura of this card to take the extra off');
  e.advancedTo = [...(e.advancedTo || []), ...targets];
  for (const t of targets) {
    const f = s.entries.find((x) => x.id === t.entryId);
    f.plannedAmount = Math.max(0, f.plannedAmount - t.amount);
    f.advanceCredits = [...(f.advanceCredits || []), { fromEntryId: e.id, amount: t.amount }];
  }
  return { targets, left };
}

function undoAdvance(data, e) {
  if (!e.advancedTo?.length) return;
  delete e.advancedTo;
  for (const f of entriesState(data).entries) {
    const mine = (f.advanceCredits || []).filter((c) => c.fromEntryId === e.id);
    if (!mine.length) continue;
    f.plannedAmount += sum(mine, (c) => c.amount);
    f.advanceCredits = f.advanceCredits.filter((c) => c.fromEntryId !== e.id);
    if (!f.advanceCredits.length) delete f.advanceCredits;
  }
}

/** Money caixinhas paid toward an entry goes back into them; returns how much. */
function returnCaixinhaPayments(data, entryId) {
  let returned = 0;
  for (const c of st(data, 'finance-caixinhas').caixinhas || []) {
    c.movements = (c.movements || []).filter((m) => {
      if (m.type !== 'payment' || m.entryId !== entryId) return true;
      returned += m.amount;
      return false;
    });
  }
  return returned;
}

module.exports = {
  MAX_INSTALLMENTS, entriesState, plansState, boxesState, cardsOf, findCard, walletPeople, walletPerson, ensureWalletCategory, followFaturas, syncPlanEntries, removePlan,
  setSource, payOnCard, undoCardPayment, recordAdvance, undoAdvance, returnCaixinhaPayments,
};
