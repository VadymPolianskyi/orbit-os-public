// What hobbies cost and the payments in Finança behind them. Ports of goals-tracker's utils/hobbyCosts.ts,
// utils/hobbyBills.ts and utils/hobbyPlan.ts (keep in step). A payment made from a hobby is never written
// to Finança from here: it is marked `pending`, and Finança makes it when Orbit is next open, by its own rules.
const { InputError, st, byId, compact, round, newId, parseYm, ymKey, ymIndex, fromIndex, daysInMonth } = require('./lib');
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

const indexOf = (ym) => {
  const { year, month } = parseYm(ym);
  return ymIndex(year, month);
};
const monthAt = (i) => {
  const { year, month } = fromIndex(i);
  return ymKey(year, month);
};

/** How many times the hobby falls in a month: its fixed days on the calendar, or its rhythm. */
function sessionsIn(h, ym) {
  if (!h.slots.length) return h.rhythm.per === 'month' ? h.rhythm.times : h.rhythm.times * WEEKS_PER_MONTH;
  const { year, month } = parseYm(ym);
  let n = 0;
  for (let d = 1; d <= daysInMonth(year, month); d++) n += h.slots.filter((s) => s.day === new Date(Date.UTC(year, month - 1, d)).getUTCDay()).length;
  return n;
}

/** What a cost takes in one month; a payment in Finança counts what Finança bills that month. */
function costIn(h, c, ym, bills) {
  const live = c.bill && !c.bill.pending && bills.get(c.bill.id);
  if (live) return live.amounts[ym] ?? 0;
  const since = indexOf(ym) - indexOf(c.firstOn);
  if (since < 0 || (c.lastOn && ym > monthOf(c.lastOn))) return 0;
  if (c.every === 'once') return since === 0 ? c.amount : 0;
  if (c.every === 'session') return c.amount * sessionsIn(h, ym);
  return since % STEP[c.every] === 0 ? c.amount : 0;
}

/** Month by month from this one, the hobbies that cost something in each, biggest first. */
function forecast(hobbies, today, count, bills) {
  const from = indexOf(today);
  return Array.from({ length: count }, (_, i) => {
    const month = monthAt(from + i);
    const parts = hobbies
      .map((h) => ({ name: h.name, amount: costsOf(h).reduce((sum, c) => sum + costIn(h, c, month, bills), 0) }))
      .filter((p) => p.amount > 0)
      .sort((a, b) => b.amount - a.amount);
    return { month, total: parts.reduce((sum, p) => sum + p.amount, 0), parts };
  });
}

/** What one time comes to, everything regular included. */
function costPerSession(h, today) {
  const monthly = costPerMonth(h, today);
  const times = h.slots.length ? h.slots.length * WEEKS_PER_MONTH : sessionsIn(h, monthOf(today));
  return monthly > 0 && times > 0 ? monthly / times : null;
}

/** What is still to be spent to start: the blockers left and the one-off costs ahead. */
const costToStart = (h, today) =>
  h.blockers.reduce((sum, b) => sum + (b.done ? 0 : b.cost || 0), 0) + costsOf(h).reduce((sum, c) => sum + (c.every === 'once' && c.firstOn >= today ? c.amount : 0), 0);

/** Finança's payments as finance-tracker's billsForGoals tells them: the reais of the months ahead, and whether this month is paid. */
function financeBills(finance, today) {
  const { year, month } = parseYm(today);
  const entries = st(finance, 'finance-entries').entries || [];
  const covers = (t, y, m) => {
    const list = t.recurringMonthsByYear?.[y] ?? t.recurringMonths ?? [];
    return (!list.length || list.includes(m)) && (!t.recurringYears?.length || t.recurringYears.includes(y)) && !t.skippedMonths?.[y]?.includes(m);
  };
  return new Map(
    (st(finance, 'finance-templates').templates || [])
      .filter((t) => t.isRecurring && !t.linkedCreditCardId && !t.paysCardId)
      .map((t) => {
        const amounts = {};
        for (let i = 0; i < 13; i++) {
          const at = fromIndex(ymIndex(year, month) + i);
          if (covers(t, at.year, at.month)) amounts[ymKey(at.year, at.month)] = templateMonthAmount(t, at.year, at.month) / 100;
        }
        const mine = entries.filter((e) => e.templateId === t.id && e.year === year && e.month === month);
        return [t.id, { amounts, paidThisMonth: mine.length > 0 && mine.every((e) => e.isPaid) }];
      })
  );
}

/** What Finança would be asked for; two that read the same need no message. */
function orderKey(h, c) {
  if (!c.bill?.own) return null;
  return JSON.stringify([c.bill.id, c.title ? `${h.name}: ${c.title}` : h.name, c.amount, c.every, c.firstOn, c.bill.since, c.lastOn && monthOf(c.lastOn), c.bill.categoryId, c.every === 'session' ? h.slots.map((s) => s.day) : 0]);
}

let stamps = 0;
const newStamp = () => `${new Date().toISOString()}#mcp${++stamps}`;

/** What Finança is asked to remove, when Orbit is next open: the payments these costs made there. */
const removalsOf = (costs) => costs.filter((c) => c.bill?.own).map((c) => ({ id: c.bill.id, stamp: newStamp() }));

/** stampBills: every payment of ours that reads differently from before is marked to be sent. */
function stampBills(before, h) {
  const old = new Map((before ? costsOf(before) : []).map((c) => [c.id, orderKey(before, c)]));
  for (const c of h.costs || []) {
    const key = orderKey(h, c);
    if (!key || old.get(c.id) === key) continue;
    if (c.every === 'session' && !h.slots.length) throw new InputError(`"${h.name}" is paid each time in Finança, so it needs fixed days (slots)`);
    c.bill.pending = newStamp();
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

/** A payment id nobody uses: not one that stayed in Finança, nor one on its way out. */
function freeBillId(costId, finance, removals) {
  const own = `hobby-${costId}`;
  const taken = removals.some((r) => r.id === own) || (st(finance, 'finance-templates').templates || []).some((t) => t.id === own);
  return taken ? `hobby-${newId()}` : own;
}

function saveCost(was, input, { finance, today, removals }) {
  const { id, title, amountBRL, every, firstOn, lastOn, financeCategoryId, financeBillId, disconnectFinance } = input;
  let old = was;
  if (disconnectFinance) {
    if (!was?.bill) throw new InputError(`the cost "${was?.title || title || id}" has no payment in Finança to disconnect`);
    if (disconnectFinance === 'removePayment') {
      if (!was.bill.own) throw new InputError(`"${was.title}" follows a payment that was in Finança already: disconnect it with keepPayment, and delete the payment in Finança if it is not needed`);
      removals.push(...removalsOf([was]));
    }
    const { bill: _bill, ...rest } = was;
    old = rest;
  }
  if (financeBillId && financeCategoryId) throw new InputError('a cost is paid by a payment already in Finança (financeBillId) or by a new one (financeCategoryId), not both');
  if (financeBillId && financeBillId !== old?.bill?.id) {
    if (old?.bill?.own) throw new InputError(`"${old.title}" already has its own payment in Finança: add disconnectFinance to follow another one instead`);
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
    const id = c.bill ? c.bill.id : was?.bill?.own ? `hobby-${newId()}` : freeBillId(c.id, finance, removals);
    c.bill = { ...(c.bill || { id, own: true, since: monthOf(today) }), categoryId: financeCategoryId };
  }
  return c;
}

/** The hobby's whole list of costs, as sent. A payment made in Finança never goes unnoticed: what becomes of it has to be said. */
function saveCosts(h, list, { leftOutPayments, ...context }) {
  const old = costsOf(h);
  const kept = new Set(list.map((c) => c.id));
  const lost = old.filter((c) => c.bill?.own && !kept.has(c.id));
  if (lost.length && !leftOutPayments) {
    const names = lost.map((c) => `"${c.title || h.name}" (id "${c.id}")`).join(', ');
    throw new InputError(`${names} left out of the costs has a payment in Finança: ask the person, then send leftOutPayments (removePayment or keepPayment), or send the cost back with a lastOn to stop it`);
  }
  if (leftOutPayments === 'removePayment') context.removals.push(...removalsOf(lost));
  h.costs = list.map((c) => saveCost(old.find((o) => o.id === c.id), c, context));
  delete h.monthlyCost;
}

const costView = (c, bills) =>
  compact({
    id: c.id, title: c.title, amountBRL: c.amount, every: c.every, firstOn: c.firstOn, lastOn: c.lastOn,
    finance: c.bill && compact({
      billId: c.bill.id,
      payment: c.bill.own ? 'made from this cost' : 'already in Finança, followed',
      categoryId: c.bill.categoryId,
      waiting: c.bill.pending ? 'goes to Finança when Orbit is next open' : undefined,
      refused: c.bill.error,
      paidThisMonth: c.bill.pending ? undefined : bills.get(c.bill.id)?.paidThisMonth,
    }),
  });

const moneyView = (h, today, bills) => ({
  costs: costsOf(h).map((c) => costView(c, bills)),
  costPerMonthBRL: round(costPerMonth(h, today)),
  costPerTimeBRL: round(costPerSession(h, today) ?? undefined),
  costToStartBRL: ['now', 'past'].includes(stageOf(h)) ? undefined : round(costToStart(h, today)) || undefined,
});

/** The Costs page: the year ahead for what is done now and what has a start date, and what the rest needs to start. */
function costsAhead(hobbies, today, bills) {
  const at = (...stages) => hobbies.filter((h) => stages.includes(stageOf(h)));
  const months = forecast(at('now', 'planned'), today, 12, bills);
  return {
    next12MonthsBRL: round(months.reduce((sum, m) => sum + m.total, 0)),
    byMonth: months.map((m) => ({ month: m.month, totalBRL: round(m.total), hobbies: m.parts.map((p) => ({ name: p.name, amountBRL: round(p.amount) })) })),
    plannedIncluded: at('planned').map((h) => h.name),
    toStartTheOthersBRL: round(at('planned', 'next', 'later').reduce((sum, h) => sum + costToStart(h, today), 0)),
  };
}

const usesFinance = (hobbies) => (hobbies || []).some((h) => h.costs?.some((c) => c.bill));

module.exports = { COST_EVERY, stageOf, costPerMonth, saveCosts, stampBills, removalsOf, moneyView, costsAhead, financeBills, usesFinance, forecast, costPerSession, costToStart };
