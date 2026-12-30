// What hobbies cost and the payments in Finança behind them. Ports of goals-tracker's utils/hobbyCosts.ts,
// utils/hobbyBills.ts and utils/hobbyPlan.ts (keep in step). A payment made from a hobby is never written
// to Finança from here: it is marked `pending`, and Finança makes it when Orbit is next open, by its own rules.
const { InputError, st, byId, compact, round, newId, parseYm } = require('./lib');
const { templateMonthAmount } = require('./financeRules');

const COST_EVERY = ['month', 'session', 'once', 'quarter', 'half', 'year'];
const STEP = { month: 1, quarter: 3, half: 6, year: 12 };
const WEEKS_PER_MONTH = 52 / 12;
const monthOf = (ymd) => ymd.slice(0, 7);

function stageOf(h) {
  if (h.status === 'active') return 'now';
  if (h.status === 'past') return 'past';
  if (h.later) return 'later';
  return h.startsOn ? 'planned' : 'next';
}

function costsOf(h) {
  if (h.costs) return h.costs;
  return h.monthlyCost ? [{ id: `${h.id}-monthly`, title: '', amount: h.monthlyCost, every: 'month', firstOn: `${h.createdAt.slice(0, 7)}-01` }] : [];
}

/** A cost spread evenly over the months; one-off and ended ones count nothing. */
function costEachMonth(h, c, today) {
  if (c.every === 'once' || (c.lastOn && monthOf(today) > monthOf(c.lastOn))) return 0;
  if (c.every !== 'session') return c.amount / STEP[c.every];
  return c.amount * (h.slots.length ? h.slots.length * WEEKS_PER_MONTH : h.rhythm.per === 'month' ? h.rhythm.times : h.rhythm.times * WEEKS_PER_MONTH);
}
const costPerMonth = (h, today) => costsOf(h).reduce((sum, c) => sum + costEachMonth(h, c, today), 0);

/** What Finança would be asked for; two that read the same need no message. */
function orderKey(h, c) {
  if (!c.bill?.own) return null;
  return JSON.stringify([c.bill.id, c.title ? `${h.name}: ${c.title}` : h.name, c.amount, c.every, c.firstOn, c.bill.since, c.lastOn && monthOf(c.lastOn), c.bill.categoryId, c.every === 'session' ? h.slots.map((s) => s.day) : 0]);
}

let stamps = 0;
/** stampBills: every payment of ours that reads differently from before is marked to be sent. */
function stampBills(before, h) {
  const old = new Map((before ? costsOf(before) : []).map((c) => [c.id, orderKey(before, c)]));
  for (const c of h.costs || []) {
    const key = orderKey(h, c);
    if (!key || old.get(c.id) === key) continue;
    if (c.every === 'session' && !h.slots.length) throw new InputError(`"${h.name}" is paid each time in Finança, so it needs fixed days (slots)`);
    c.bill.pending = `${new Date().toISOString()}#mcp${++stamps}`;
    delete c.bill.error;
  }
}

function linkedTo(finance, billId, today) {
  const t = byId(st(finance, 'finance-templates').templates, billId, 'recurring payment', 'finance_reference');
  if (t.linkedCreditCardId || t.paysCardId) throw new InputError(`"${t.name}" pays a card's bill, not a hobby`);
  const { year, month } = parseYm(today);
  const amount = (t.lessons?.people?.length ? templateMonthAmount(t, year, month) : t.plannedAmount) / 100;
  if (!(amount > 0)) throw new InputError(`"${t.name}" has no amount in Finança`);
  const times = t.recurringMonths?.length || 12;
  const every = t.oneTime ? 'once' : times === 1 ? 'year' : times === 2 ? 'half' : times <= 4 ? 'quarter' : 'month';
  return { title: t.name, amount, every, firstOn: `${monthOf(today)}-${String(Math.min(t.dueDayOfMonth || 1, 28)).padStart(2, '0')}`, bill: { id: t.id, own: false } };
}

function saveCost(old, input, finance, today) {
  const { id, title, amountBRL, every, firstOn, lastOn, financeCategoryId, financeBillId } = input;
  if (financeBillId && financeCategoryId) throw new InputError('a cost is paid by a payment already in Finança (financeBillId) or by a new one (financeCategoryId), not both');
  if (financeBillId && financeBillId !== old?.bill?.id) {
    if (old?.bill?.own) throw new InputError(`"${old.title}" already has its own payment in Finança: disconnect it in Goals first`);
    return { ...linkedTo(finance, financeBillId, today), ...compact({ title: title?.trim() }), id: id || newId() };
  }
  if (old?.bill && !old.bill.own) {
    if (financeCategoryId || [amountBRL, every, firstOn, lastOn].some((v, i) => v !== undefined && v !== [old.amount, old.every, old.firstOn, old.lastOn][i]))
      throw new InputError(`"${old.title}" follows a payment in Finança: change it there (finance_update_recurring)`);
    return { ...old, ...compact({ title: title?.trim() }) };
  }
  const c = compact({ id: old?.id || id || newId(), amount: amountBRL ?? old?.amount, every: every ?? old?.every, firstOn: firstOn ?? old?.firstOn, lastOn: lastOn === undefined ? old?.lastOn : lastOn });
  c.title = title?.trim() ?? old?.title ?? '';
  for (const [field, value] of [['amountBRL', c.amount], ['every', c.every], ['firstOn', c.firstOn]]) if (!value) throw new InputError(`a cost needs ${field}`);
  if (c.lastOn && c.lastOn < c.firstOn) throw new InputError('a cost cannot end before its first payment');
  if (old?.bill) c.bill = { ...old.bill };
  if (financeCategoryId) {
    byId(st(finance, 'finance-categories').categories, financeCategoryId, 'category', 'finance_reference');
    if (!c.bill && c.every === 'once' && monthOf(c.firstOn) < monthOf(today)) throw new InputError('Finança takes payments from this month on, and this one is in the past');
    c.bill = { ...(c.bill || { id: `hobby-${c.id}`, own: true, since: monthOf(today) }), categoryId: financeCategoryId };
  }
  return c;
}

/** The hobby's whole list of costs, as sent. A payment made in Finança is never dropped by leaving its cost out. */
function saveCosts(h, list, finance, today) {
  const old = costsOf(h);
  const kept = new Set(list.map((c) => c.id));
  const lost = old.find((c) => c.bill?.own && !kept.has(c.id));
  if (lost) throw new InputError(`the cost "${lost.title || h.name}" (id "${lost.id}") has a payment in Finança: send it back with a lastOn to stop it, or remove it in Goals`);
  h.costs = list.map((c) => saveCost(old.find((o) => o.id === c.id), c, finance, today));
  delete h.monthlyCost;
}

const costView = (c) =>
  compact({
    id: c.id, title: c.title, amountBRL: c.amount, every: c.every, firstOn: c.firstOn, lastOn: c.lastOn,
    finance: c.bill && compact({
      billId: c.bill.id,
      payment: c.bill.own ? 'made from this cost' : 'already in Finança, followed',
      categoryId: c.bill.categoryId,
      waiting: c.bill.pending ? 'goes to Finança when Orbit is next open' : undefined,
      refused: c.bill.error,
    }),
  });

const moneyView = (h, today) => ({ costs: costsOf(h).map(costView), costPerMonthBRL: round(costPerMonth(h, today)) });

module.exports = { COST_EVERY, stageOf, costPerMonth, saveCosts, stampBills, moneyView };
