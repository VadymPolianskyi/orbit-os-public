// Finança's money rules, ported from finance-tracker (the suite shares no code: keep in step):
//   monthSelectors.ts (Resto), walletSelectors.ts (Carteiras), caixinhaSelectors.ts (what is in
//   a card's fatura, reservations, the caixinha flow), cardBillSelectors.ts, lessonSelectors.ts,
//   goalProgressSelectors.resolveMonthSavings, store/faturaFollowsCharges.ts.
// Pure: amounts in centavos, no document writes.

const { st, sum, norm, ymKey, parseYm, ymIndex, fromIndex, nextMonthOf, daysInMonth } = require('./lib');

const CARD_PAYMENT_SUBCATEGORY_ID = 'sub-cartao-credito';

const amountOf = (e) => e.actualAmount ?? e.plannedAmount ?? 0;
const dateOf = (e) => e.paidDate?.slice(0, 10) ?? `${ymKey(e.year, e.month)}-01`;

/** Everything the rules need, read once from a document. */
function read(doc) {
  const fe = st(doc, 'finance-entries');
  const sv = st(doc, 'finance-savings');
  return {
    entries: fe.entries || [],
    configs: fe.monthConfigs || [],
    earnings: fe.walletEarnings || [],
    cards: st(doc, 'finance-credit-cards').cards || [],
    caixinhas: st(doc, 'finance-caixinhas').caixinhas || [],
    plans: st(doc, 'finance-installments').plans || [],
    templates: st(doc, 'finance-templates').templates || [],
    goals: sv.goals || [],
    targets: sv.targets || [],
    monthlySavings: sv.monthlySavings || [],
    statsStart: sv.statsStart ?? null,
    synced: st(doc, 'finance-investment-savings').months || {},
    categories: st(doc, 'finance-categories').categories || [],
    subcategories: st(doc, 'finance-categories').subcategories || [],
  };
}

// ── What counts in the month ──────────────────────────────────────────────

/** Money that leaves the account: not a card charge, a legacy card bill, or a spend from someone's wallet. */
const isCountable = (e) => !e.creditCardId && !e.linkedCreditCardId && !e.paidFromWallet;

// ── Wallets (Carteiras) ───────────────────────────────────────────────────

/** Money the person sent back to the account: a transfer with a negative amount. */
const isWalletReturn = (e) => !!e.walletTransferTo && amountOf(e) < 0;

/** Transfer id → the part no logged spend explains (oldest first; money sent back uses them up too, and counts 0). */
function walletRemainders(entries) {
  const out = new Map();
  const byDate = (a, b) => dateOf(a).localeCompare(dateOf(b)) || a.id.localeCompare(b.id);
  for (const person of new Set(entries.map((e) => e.walletTransferTo).filter(Boolean))) {
    const moves = entries.filter((e) => e.walletTransferTo === person).sort(byDate);
    const returns = moves.filter(isWalletReturn);
    // A bill planned on a card in another currency spends nothing until it is paid.
    let spent = sum(entries.filter((e) => e.paidFromWallet === person && (e.isPaid || !person.startsWith('fxw-'))), amountOf) - sum(returns, amountOf);
    for (const e of returns) out.set(e.id, 0);
    for (const tr of moves) {
      if (isWalletReturn(tr)) continue;
      const used = Math.min(amountOf(tr), spent);
      spent -= used;
      out.set(tr.id, amountOf(tr) - used);
    }
  }
  return out;
}

// ── Lessons ───────────────────────────────────────────────────────────────

function lessonMonth(s, year, month) {
  const key = ymKey(year, month);
  const sorted = [...(s.rates || [])].sort((a, b) => a.from.localeCompare(b.from));
  let rate = sorted[0]?.rate ?? 0;
  for (const r of sorted) if (r.from <= key) rate = r.rate;
  const counts = [0, 0, 0, 0, 0, 0, 0];
  for (let d = 1; d <= daysInMonth(year, month); d++) counts[new Date(Date.UTC(year, month - 1, d)).getUTCDay()]++;
  const adj = s.adjustments?.[key] ?? [];
  const people = (s.people || []).map((p) => {
    const scheduled = sum(p.weekdays, (d) => counts[d]);
    const mine = adj.filter((a) => a.personId === p.personId);
    const delta = sum(mine, (a) => a.delta);
    const lessons = Math.max(0, scheduled + delta);
    return { personId: p.personId, name: p.name, scheduled, delta, notes: mine.map((a) => a.note).filter(Boolean), lessons, amount: lessons * rate };
  });
  return { rate, people, lessons: sum(people, (p) => p.lessons), total: sum(people, (p) => p.amount) };
}

/** What a recurring bill costs in a month: counted lessons, that month's own amount, or the default. */
function templateMonthAmount(t, year, month) {
  if (t.lessons?.people?.length) return lessonMonth(t.lessons, year, month).total;
  return t.monthlyAmounts?.[year]?.[month] ?? t.plannedAmount ?? 0;
}

// ── Cards and faturas ─────────────────────────────────────────────────────

const isPayable = (e) => !e.creditCardId && !e.linkedCreditCardId && !e.isQuickExpense;

/** The card whose fatura this entry pays, if any. */
function faturaCardOf(e, cards) {
  if (e.paysCardId) return e.paysCardId;
  if (!isPayable(e)) return undefined;
  const name = norm(e.name).replace(/[^a-z0-9]+$/, '');
  if (!name.includes('fatura') && e.subcategoryId !== CARD_PAYMENT_SUBCATEGORY_ID) return undefined;
  return cards.find((c) => name === norm(c.name) || name.endsWith(` ${norm(c.name)}`))?.id;
}

/** The month whose fatura a purchase on `card` made on `date` is paid in. */
function faturaMonthFor(card, date) {
  const { year, month } = parseYm(date);
  const day = Number(date.slice(8, 10));
  if (!card?.closingDay) return nextMonthOf(year, month);
  const closes = day <= card.closingDay ? { year, month } : nextMonthOf(year, month);
  return card.dueDay !== undefined && card.dueDay > card.closingDay ? closes : nextMonthOf(closes.year, closes.month);
}

function chargeFaturaMonth(e, card) {
  if (e.installmentPlanId || !card?.closingDay) return { year: e.year, month: e.month };
  const day = String(Math.min(28, Math.max(1, e.dueDayOfMonth ?? 1))).padStart(2, '0');
  return faturaMonthFor(card, e.paidDate ?? `${ymKey(e.year, e.month)}-${day}`);
}

function planOrder(entries) {
  const byPlan = new Map();
  for (const e of entries) if (e.installmentPlanId) byPlan.set(e.installmentPlanId, [...(byPlan.get(e.installmentPlanId) || []), e]);
  for (const list of byPlan.values()) list.sort((a, b) => ymIndex(a.year, a.month) - ymIndex(b.year, b.month));
  return byPlan;
}

// ── Estornos ──────────────────────────────────────────────────────────────
// An estorno (money back from a cancelled purchase) is an entry of its own: a paid one-off
// with a negative amount, dated the day of the return, `refundOf` the purchase.

/** Purchase id → how much of it came back (refundSelectors.refundedByEntry). */
function refundedByEntry(entries) {
  const out = new Map();
  for (const e of entries) if (e.refundOf) out.set(e.refundOf, (out.get(e.refundOf) || 0) - amountOf(e));
  return out;
}

const isFaturaCharge = (e, cardId) => e.creditCardId === cardId && !e.linkedCreditCardId && !e.purchaseInstallmentPlanId;

/**
 * Which faturas a card's estornos are credited in (caixinhaSelectors.cardRefunds): parcelas
 * still to come are cancelled first, each in its own fatura; the rest is credit from the
 * fatura open on the day on, rolling to the next ones when it is more than the charges.
 * credits: ymIndex → charges with a negative amount; covered: entry id → amount cancelled;
 * cancelled: estorno id → how much of it cancelled parcelas still to come.
 */
function cardRefunds(cardId, entries, cards) {
  const credits = new Map();
  const covered = new Map();
  const cancelled = new Map();
  const refunds = entries.filter((e) => e.refundOf && isFaturaCharge(e, cardId));
  if (!refunds.length) return { credits, covered, cancelled };
  refunds.sort((a, b) => (a.paidDate ?? '').localeCompare(b.paidDate ?? '') || a.id.localeCompare(b.id));
  const card = cards.find((c) => c.id === cardId);
  const monthOf = (e) => {
    const m = chargeFaturaMonth(e, card);
    return ymIndex(m.year, m.month);
  };
  const byId = new Map(entries.map((e) => [e.id, e]));
  const byPlan = planOrder(entries);
  const room = new Map();
  for (const e of entries) if (!e.refundOf && isFaturaCharge(e, cardId)) room.set(monthOf(e), (room.get(monthOf(e)) ?? 0) + e.plannedAmount);
  for (const f of cardFaturas(cardId, entries, cards)) {
    const i = ymIndex(f.year, f.month);
    const known = Math.max(0, (room.get(i) ?? 0) - sum(f.advanceCredits || [], (c) => c.amount));
    const auto = f.faturaAuto !== undefined && f.faturaAuto === f.plannedAmount;
    room.set(i, auto ? known : Math.max(known, amountOf(f)));
  }
  for (const r of refunds) {
    let left = -r.plannedAmount;
    const first = monthOf(r);
    const credit = (i, amount) => {
      if (amount <= 0) return;
      left -= amount;
      room.set(i, (room.get(i) ?? 0) - amount);
      if (!credits.has(i)) credits.set(i, []);
      const mine = credits.get(i).find((c) => c.entry.id === r.id);
      if (mine) mine.amount -= amount;
      else credits.get(i).push({ entry: r, kind: 'estorno', amount: -amount });
    };
    const cancel = (e) => {
      const amount = Math.min(left, e.plannedAmount - (covered.get(e.id) ?? 0));
      if (amount <= 0) return;
      covered.set(e.id, (covered.get(e.id) ?? 0) + amount);
      credit(monthOf(e), amount);
    };
    const purchase = byId.get(r.refundOf);
    if (purchase?.purchaseInstallmentPlanId) {
      for (const p of byPlan.get(purchase.purchaseInstallmentPlanId) || []) if (monthOf(p) >= first) cancel(p);
      cancelled.set(r.id, -r.plannedAmount - left);
    } else if (purchase?.creditCardId === cardId && monthOf(purchase) === first) cancel(purchase);
    for (const i of [...room.keys()].filter((x) => x >= first).sort((a, b) => a - b)) credit(i, Math.min(left, room.get(i)));
    credit(first, left);
  }
  return { credits, covered, cancelled };
}

/** Parcela id and estorno id → the amount of it that cancelled the other (finance-tracker cancelledByRefunds). */
function cancelledByRefunds(entries, cards) {
  const out = new Map();
  const parcelas = new Set(entries.filter((e) => e.installmentPlanId).map((e) => e.id));
  for (const c of cards) {
    const { covered, cancelled } = cardRefunds(c.id, entries, cards);
    for (const [id, amount] of covered) if (parcelas.has(id)) out.set(id, amount);
    for (const [id, amount] of cancelled) out.set(id, amount);
  }
  return out;
}

/** Every known charge of a card's fatura, biggest first. A parcelado purchase is carried by its parcelas. */
function faturaCharges(cardId, year, month, entries, cards) {
  const card = cards.find((c) => c.id === cardId);
  const target = ymIndex(year, month);
  let byPlan;
  const out = [];
  for (const e of entries) {
    if (e.refundOf || !isFaturaCharge(e, cardId)) continue;
    const own = ymIndex(e.year, e.month);
    if (own < target - 2 || own > target) continue;
    const fm = chargeFaturaMonth(e, card);
    if (ymIndex(fm.year, fm.month) !== target) continue;
    const charge = { entry: e, kind: e.installmentPlanId ? 'parcela' : e.templateId ? 'recorrente' : e.isQuickExpense ? 'compra' : 'outro', amount: e.plannedAmount };
    if (e.installmentPlanId) {
      byPlan ||= planOrder(entries);
      const list = byPlan.get(e.installmentPlanId);
      charge.installment = `${list.indexOf(e) + 1}/${list.length}`;
    }
    out.push(charge);
  }
  out.push(...(cardRefunds(cardId, entries, cards).credits.get(target) || []));
  return out.sort((a, b) => b.amount - a.amount);
}

const cardFaturas = (cardId, entries, cards) =>
  entries.filter((e) => faturaCardOf(e, cards) === cardId).sort((a, b) => ymIndex(a.year, a.month) - ymIndex(b.year, b.month));

const owedOn = (e) => (e.isPaid ? 0 : Math.max(0, e.plannedAmount - (e.actualAmount ?? 0)));

/** Paying a fatura above its plan "adiantado": which later unpaid faturas the extra comes off. */
function advanceTargets(fatura, cardId, extra, entries, cards) {
  const from = ymIndex(fatura.year, fatura.month);
  const targets = [];
  let left = extra;
  for (const f of cardFaturas(cardId, entries, cards)) {
    if (left <= 0) break;
    if (f.id === fatura.id || f.isPaid || ymIndex(f.year, f.month) <= from) continue;
    const amount = Math.min(left, owedOn(f));
    if (amount <= 0) continue;
    targets.push({ entryId: f.id, amount });
    left -= amount;
  }
  return { targets, left };
}

/** One card's fatura for one month, as the Cartões tab reads it. */
function faturaSummary(cardId, year, month, entries, cards) {
  const charges = faturaCharges(cardId, year, month, entries, cards);
  const bill =
    cardFaturas(cardId, entries, cards).find((f) => f.year === year && f.month === month) ??
    entries.find((e) => e.year === year && e.month === month && e.linkedCreditCardId === cardId);
  const tracked = sum(charges, (c) => c.amount);
  const billed = bill ? (bill.isPaid || (bill.actualAmount ?? 0) > 0 ? amountOf(bill) : bill.plannedAmount) : 0;
  const advancedOut = sum(bill?.advancedTo || [], (a) => a.amount);
  const creditIn = sum(bill?.advanceCredits || [], (a) => a.amount);
  const covers = Math.max(0, billed - advancedOut + creditIn);
  return { bill, charges, tracked, billed, advancedOut, creditIn, unlogged: Math.max(0, covers - Math.max(0, tracked)) };
}

/** An unpaid fatura keeps up with the charges logged on its card (store/faturaFollowsCharges.ts). */
function faturaChanges(entries, cards, today) {
  const out = { updates: [], creates: [] };
  for (const card of cards) {
    const faturas = cardFaturas(card.id, entries, cards);
    if (!faturas.length) continue;
    const target = (y, m, credits = 0) => Math.max(0, sum(faturaCharges(card.id, y, m, entries, cards), (c) => c.amount) - credits);
    for (const f of faturas) {
      if (f.isPaid || (f.actualAmount ?? 0) > 0) continue;
      const want = target(f.year, f.month, sum(f.advanceCredits || [], (c) => c.amount));
      const auto = f.faturaAuto !== undefined && f.faturaAuto === f.plannedAmount;
      const next = auto ? want : Math.max(f.plannedAmount, want);
      if (next !== f.plannedAmount) out.updates.push({ id: f.id, amount: next });
    }
    if (faturas.some((f) => f.templateId)) continue;
    const model = faturas[faturas.length - 1];
    const has = new Set(faturas.map((f) => ymIndex(f.year, f.month)));
    const months = new Set();
    for (const e of entries) if (e.creditCardId === card.id) for (let d = 0; d <= 2; d++) months.add(ymIndex(e.year, e.month) + d);
    for (const i of [...months].sort((a, b) => a - b)) {
      if (i < ymIndex(today.year, today.month) || has.has(i)) continue;
      const { year, month } = fromIndex(i);
      const amount = target(year, month);
      if (amount <= 0) continue;
      has.add(i);
      out.creates.push({
        id: `fatura-${card.id}-${year}-${month}`,
        year,
        month,
        categoryId: model.categoryId,
        ...(model.subcategoryId ? { subcategoryId: model.subcategoryId } : {}),
        name: model.name,
        plannedAmount: amount,
        faturaAuto: amount,
        isPaid: false,
        ...(card.dueDay ?? model.dueDayOfMonth ? { dueDayOfMonth: card.dueDay ?? model.dueDayOfMonth } : {}),
        paysCardId: card.id,
      });
    }
  }
  return out;
}

// ── Caixinhas: reservations, what each bill takes, and the Resto flow ─────

const caixinhaBalance = (c) => sum(c.movements || [], (m) => (m.type === 'deposit' ? m.amount : -m.amount));

/** How much was resgatado out of this guardado (caixinhaSelectors.withdrawnFrom). */
const withdrawnFrom = (c, depositId) => sum(c.movements.filter((m) => m.type === 'withdrawal' && m.fromDepositId === depositId), (m) => m.amount);

/** What a guardado is reserved for, spread over the bills it pays. null = livre. */
function reservationOf(deposit, c, ctx) {
  if (deposit.type !== 'deposit') return null;
  const amount = Math.max(0, deposit.amount - withdrawnFrom(c, deposit.id));
  const spread = (list, cardId, extra = () => ({})) => {
    const slices = [];
    let left = amount;
    for (const e of list) {
      const take = Math.min(left, e.plannedAmount);
      if (take <= 0) continue;
      slices.push({ year: e.year, month: e.month, amount: take, ...extra(e) });
      left -= take;
    }
    return { cardId, slices };
  };
  const orphan = { cardId: undefined, slices: [], orphan: true };
  // Money reserved for what an estorno cancelled is livre again.
  const net = (list) => list.map((e) => ({ ...e, plannedAmount: Math.max(0, e.plannedAmount - (ctx.covered.get(e.id) ?? 0)) }));
  if (deposit.forEntryIds?.length) {
    const list = deposit.forEntryIds.map((id) => ctx.byId.get(id)).filter(Boolean);
    return list.length ? { ...spread(list, undefined, (e) => ({ entryId: e.id })), entries: true } : orphan;
  }
  if (deposit.faturaYm) return { cardId: c.cardId, slices: amount > 0 ? [{ ...parseYm(deposit.faturaYm), amount }] : [] };
  const from = (list, cardId) => {
    const f = faturaMonthFor(ctx.cards.find((x) => x.id === cardId), deposit.date);
    return list.filter((p) => ymIndex(p.year, p.month) >= ymIndex(f.year, f.month));
  };
  if (deposit.purchaseEntryId) {
    const p = ctx.byId.get(deposit.purchaseEntryId);
    if (!p) return orphan;
    const cardId = p.creditCardId ?? c.cardId;
    const parcelas = p.purchaseInstallmentPlanId ? ctx.byPlan.get(p.purchaseInstallmentPlanId) || [] : [];
    if (parcelas.length) return spread(net(deposit.date === p.paidDate ? parcelas : from(parcelas, cardId)), cardId);
    const fm = p.creditCardId ? faturaMonthFor(ctx.cards.find((x) => x.id === cardId), p.paidDate ?? deposit.date) : { year: p.year, month: p.month };
    const kept = ctx.covered.has(p.id) ? Math.min(amount, net([p])[0].plannedAmount) : amount;
    return { cardId, slices: kept > 0 ? [{ ...fm, amount: kept }] : [] };
  }
  if (deposit.installmentPlanId) {
    const parcelas = ctx.byPlan.get(deposit.installmentPlanId) || [];
    if (!parcelas.length) return orphan;
    const cardId = parcelas[0].creditCardId ?? c.cardId;
    return spread(net(from(parcelas, cardId)), cardId);
  }
  return null;
}

const reservationContext = ({ entries, cards }) => ({
  byId: new Map(entries.map((e) => [e.id, e])),
  byPlan: planOrder(entries),
  cards,
  covered: new Map(cards.flatMap((c) => [...cardRefunds(c.id, entries, cards).covered])),
});

/**
 * Walks each caixinha's reservations month by month, per card (caixinhaPlan): what each
 * unpaid bill will take from each caixinha, and how much of its balance is spoken for.
 */
function caixinhaPlan({ caixinhas, entries, cards }, today) {
  const ctx = reservationContext({ entries, cards });
  const takes = new Map();
  const cover = new Map(); // unpaid entry id → total held for it
  const reserved = new Map();
  const owedLeft = new Map();
  const todayIdx = ymIndex(today.year, today.month);
  for (const c of caixinhas) {
    if (c.closedAt) continue;
    const res = (c.movements || []).map((m) => reservationOf(m, c, ctx)).filter(Boolean);
    let budget = caixinhaBalance(c);
    let held = 0;
    const mine = [];
    const take = (e, amount, at) => {
      if (e) {
        owedLeft.set(e.id, (owedLeft.get(e.id) ?? owedOn(e)) - amount);
        cover.set(e.id, (cover.get(e.id) || 0) + amount);
      }
      budget -= amount;
      held += amount;
      mine.push({ ...at, amount, entry: e });
    };
    for (const r of res) {
      if (!r.entries) continue;
      for (const sl of r.slices) {
        const e = ctx.byId.get(sl.entryId);
        if (!e || e.isPaid || budget <= 0) continue;
        const paidHere = sum(c.movements.filter((m) => m.type === 'payment' && m.entryId === e.id), (m) => m.amount);
        const amount = Math.min(Math.max(0, sl.amount - paidHere), owedLeft.get(e.id) ?? owedOn(e), budget);
        if (amount > 0) take(e, amount, { year: e.year, month: e.month });
      }
    }
    for (const cardId of new Set(res.filter((r) => !r.orphan && r.cardId).map((r) => r.cardId))) {
      const slicesAt = new Map();
      for (const r of res) if (r.cardId === cardId) for (const s of r.slices) slicesAt.set(ymIndex(s.year, s.month), (slicesAt.get(ymIndex(s.year, s.month)) || 0) + s.amount);
      const faturas = cardFaturas(cardId, entries, cards);
      const paidAt = new Map();
      for (const mv of c.movements) {
        const f = mv.type === 'payment' && mv.entryId ? ctx.byId.get(mv.entryId) : undefined;
        if (!f || faturaCardOf(f, cards) !== cardId) continue;
        paidAt.set(ymIndex(f.year, f.month), (paidAt.get(ymIndex(f.year, f.month)) || 0) + mv.amount);
      }
      const idxs = [...slicesAt.keys(), ...paidAt.keys()];
      if (!idxs.length) continue;
      const first = Math.min(...idxs);
      const last = Math.max(...slicesAt.keys(), first, ...faturas.map((f) => ymIndex(f.year, f.month)));
      let pool = 0;
      for (let i = first; i <= last; i++) {
        pool = Math.max(0, pool + (slicesAt.get(i) || 0) - (paidAt.get(i) || 0));
        if (pool <= 0 || budget <= 0) continue;
        const here = faturas.filter((f) => ymIndex(f.year, f.month) === i);
        const fatura = here.find((f) => !f.isPaid);
        let amount = 0;
        if (fatura) amount = Math.min(owedLeft.get(fatura.id) ?? owedOn(fatura), pool, budget);
        else if (!here.length && i >= todayIdx) amount = Math.min(pool, budget);
        if (amount <= 0) continue;
        pool -= amount;
        take(fatura, amount, { ...fromIndex(i), cardId });
      }
      const rest = Math.min(pool, budget);
      held += rest;
      budget -= rest;
    }
    takes.set(c.id, mine.sort((a, b) => ymIndex(a.year, a.month) - ymIndex(b.year, b.month)));
    reserved.set(c.id, held);
  }
  return { takes, cover, reserved };
}

/** What Resto subtracts for caixinhas each month, keyed YYYY-MM. */
function caixinhaNetByMonth(r, today, plan = caixinhaPlan(r, today)) {
  const out = new Map();
  const add = (key, n) => out.set(key, (out.get(key) || 0) + n);
  const byIdMap = new Map(r.entries.map((e) => [e.id, e]));
  for (const c of r.caixinhas) {
    for (const m of c.movements || []) {
      if (m.type === 'payment') {
        const e = m.entryId ? byIdMap.get(m.entryId) : undefined;
        add(e ? ymKey(e.year, e.month) : m.date.slice(0, 7), -m.amount);
      } else add(m.date.slice(0, 7), m.type === 'deposit' ? m.amount : -m.amount);
    }
  }
  for (const [id, total] of plan.cover) {
    const e = byIdMap.get(id);
    if (e) add(ymKey(e.year, e.month), -total);
  }
  return out;
}

// ── Savings ───────────────────────────────────────────────────────────────

const netOfMovements = (movements) => sum(movements, (m) => (m.type === 'withdrawal' ? -m.amount : m.amount));

/** What really happened in one savings wallet × month: the Investments sync for a connected wallet, else the log. */
function walletMonthActual(goal, row, synced) {
  const movements = row?.movements || [];
  const linked = goal.linkedWalletIds || [];
  let deposits = 0;
  let net = 0;
  if (synced && linked.length) {
    let transactions = [];
    for (const d of synced.byDestination || []) {
      if (!linked.includes(d.walletId)) continue;
      deposits += d.depositsBRL;
      net += d.netBRL;
      if (!d.transactions) transactions = null;
      else if (transactions) transactions.push(...d.transactions);
    }
    if (transactions) {
      // A logged movement carries the reais really paid for a foreign transfer; the sync only estimates them.
      const unused = movements.filter((m) => !m.forTxId && (m.nativeAmount ?? 0) > 0);
      for (const t of transactions.sort((a, b) => a.date.localeCompare(b.date))) {
        const pinned = movements.find((m) => m.forTxId === t.id);
        if (!pinned && (!t.currency || t.nativeAmount === undefined)) continue;
        const i = pinned ? -1 : unused.findIndex((m) => m.type === t.type && Math.abs((m.nativeAmount ?? 0) - t.nativeAmount) <= 1);
        if (!pinned && i === -1) continue;
        const delta = (pinned ?? unused.splice(i, 1)[0]).amount - t.amountBRL;
        if (t.type === 'deposit') {
          deposits += delta;
          net += delta;
        } else net -= delta;
      }
    }
    if (deposits !== 0 || Math.max(0, deposits - net) !== 0) return { realized: net, fromSync: true };
  }
  return { realized: movements.length ? netOfMovements(movements) : null, fromSync: false };
}

/** Every savings row with its real result, plus rows only the Investments sync knows about. */
function resolveMonthSavings({ goals, monthlySavings, synced }) {
  const goalById = new Map(goals.map((g) => [g.id, g]));
  const seen = new Set();
  const out = monthlySavings.map((row) => {
    const key = ymKey(row.year, row.month);
    seen.add(`${row.goalId}|${key}`);
    const goal = goalById.get(row.goalId);
    if (!goal) return row;
    const { realized, fromSync } = walletMonthActual(goal, row, synced[key]);
    return { ...row, actualAmount: realized ?? undefined, isPaid: realized !== null, fromSync };
  });
  for (const s of Object.values(synced)) {
    for (const goal of goals) {
      if (!goal.linkedWalletIds?.length || seen.has(`${goal.id}|${s.month}`)) continue;
      const { realized } = walletMonthActual(goal, undefined, s);
      if (realized !== null) out.push({ ...parseYm(s.month), goalId: goal.id, plannedAmount: 0, actualAmount: realized, isPaid: true, fromSync: true });
    }
  }
  return out;
}

// ── Resto ─────────────────────────────────────────────────────────────────

/** Money left over after spending and savings (monthSelectors.monthResto + untrackedOf). */
function monthResto(config, monthEntries, savings, caixinhaNet, { year, month }, today) {
  const over = ymIndex(year, month) < ymIndex(today.year, today.month);
  const countable = monthEntries.filter(isCountable);
  const board = countable.filter((e) => !e.isQuickExpense);
  const planned = sum(board, (e) => e.plannedAmount);
  const paid = sum(board.filter((e) => e.isPaid), amountOf);
  const unpaid = sum(board.filter((e) => !e.isPaid), (e) => e.plannedAmount);
  const quickSpent = sum(countable.filter((e) => e.isQuickExpense && e.isPaid), amountOf);
  const plannedSalary = config?.plannedSalary ?? 0;
  const actualSalary = config?.actualSalary;
  const stillExpected = actualSalary === undefined || over || config?.salaryComplete ? 0 : Math.max(0, plannedSalary - actualSalary);
  const effectiveSalary = (actualSalary ?? plannedSalary) + stillExpected;
  const plannedSavings = sum(savings, (x) => x.plannedAmount);
  const saved = sum(savings.filter((x) => x.isPaid), amountOf);
  const savingsExpected = sum(savings, (x) => (x.isPaid ? amountOf(x) : x.plannedAmount));
  const projected = effectiveSalary - planned - plannedSavings - quickSpent - caixinhaNet;
  const real = effectiveSalary - paid - unpaid - savingsExpected - quickSpent - caixinhaNet;
  const resto = actualSalary !== undefined ? real : projected;
  const untracked = over && config && actualSalary !== undefined ? Math.max(0, real - Math.max(0, config.keptLeftover ?? 0)) : 0;
  return { over, planned, paid, unpaid, quickSpent, plannedSalary, actualSalary, stillExpected, effectiveSalary, plannedSavings, saved, caixinhaNet, resto, untracked };
}

/** Fatura payment id → the part its logged charges explain (finance-tracker itemisedFaturas). */
function itemisedFaturas(entries, cards) {
  const byCard = new Map(cards.map((c) => [c.id, c]));
  const known = new Map();
  for (const e of entries) {
    if (e.refundOf || !e.creditCardId || !isFaturaCharge(e, e.creditCardId)) continue;
    const fm = chargeFaturaMonth(e, byCard.get(e.creditCardId));
    const key = `${e.creditCardId}|${ymKey(fm.year, fm.month)}`;
    known.set(key, (known.get(key) ?? 0) + (e.plannedAmount || 0));
  }
  for (const c of cards) {
    for (const [i, list] of cardRefunds(c.id, entries, cards).credits) {
      const fm = fromIndex(i);
      const key = `${c.id}|${ymKey(fm.year, fm.month)}`;
      known.set(key, (known.get(key) ?? 0) + sum(list, (x) => x.amount));
    }
  }
  const out = new Map();
  for (const e of entries) {
    const cardId = faturaCardOf(e, cards);
    if (!cardId) continue;
    const key = `${cardId}|${ymKey(e.year, e.month)}`;
    const left = known.get(key) ?? 0;
    const used = Math.min(left, Math.max(e.plannedAmount || 0, e.actualAmount ?? 0));
    if (used <= 0) continue;
    out.set(e.id, used);
    known.set(key, left - used);
  }
  return out;
}

module.exports = {
  read, amountOf, dateOf, isCountable, isPayable, isWalletReturn, walletRemainders, lessonMonth, templateMonthAmount, faturaCardOf, faturaMonthFor,
  chargeFaturaMonth, faturaCharges, cardRefunds, cancelledByRefunds, refundedByEntry, itemisedFaturas, cardFaturas, owedOn, advanceTargets, faturaSummary, faturaChanges, planOrder, caixinhaBalance, caixinhaPlan, reservationContext, reservationOf, withdrawnFrom,
  caixinhaNetByMonth, netOfMovements, walletMonthActual, resolveMonthSavings, monthResto,
};
