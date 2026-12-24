// The month as Finança's Dashboard, Carteiras and Cartões pages show it, and what feeds it:
// money sent to a wallet, what its person earned, the salary and its receipts. Mirrors
// finance-tracker's walletActions.ts, financialStore (setMonthConfig, addSalaryReceipt,
// setSalaryUSD), utils/usdSalary.ts and the Dashboard selectors (ported in financeRules.js).

const { InputError, st, cents, reais, round, compact, sum, newId, ymKey, parseYm, ymIndex, fromIndex, daysInMonth, byId, positive } = require('./lib');
const R = require('./financeRules');
const C = require('./financeCards');

const entryLine = (e, r) =>
  compact({
    id: e.id,
    date: e.paidDate?.slice(0, 10),
    time: e.paidTime,
    dueDay: e.isPaid ? undefined : e.dueDayOfMonth,
    name: e.name,
    category: r.categories.find((c) => c.id === e.categoryId)?.name || e.categoryId,
    amountBRL: reais(R.amountOf(e)),
    comment: e.comment,
    addedBy: e.addedBy,
  });

// ── Month summary (Resto) ─────────────────────────────────────────────────

function summarize(r, ctx, year, month, today) {
  const key = ymKey(year, month);
  const entries = r.entries.filter((e) => e.year === year && e.month === month);
  const config = r.configs.find((c) => c.year === year && c.month === month);
  const m = R.monthResto(config, entries, ctx.savings.filter((s) => s.year === year && s.month === month), ctx.net.get(key) || 0, { year, month }, today);
  const current = year === today.year && month === today.month;
  const daysLeft = daysInMonth(year, month) - today.day + 1;
  const open = entries.filter((e) => !e.isPaid && R.isCountable(e)).sort((a, b) => (a.dueDayOfMonth ?? 99) - (b.dueDayOfMonth ?? 99));
  const overdue = (e) => m.over || (current && e.dueDayOfMonth !== undefined && e.dueDayOfMonth < today.day);
  return { key, entries, config, m, current, daysLeft, open, overdue };
}

function monthRow({ key, config, m, current, daysLeft }) {
  return compact({
    month: key,
    status: m.over ? 'over' : current ? 'current' : 'future',
    plannedSalaryBRL: reais(m.plannedSalary),
    receivedSalaryBRL: reais(m.actualSalary),
    salaryStillExpectedBRL: m.stillExpected ? reais(m.stillExpected) : undefined,
    salaryComplete: config?.salaryComplete,
    plannedBillsBRL: reais(m.planned),
    paidBillsBRL: reais(m.paid),
    billsStillToPayBRL: reais(m.unpaid),
    oneOffSpendingBRL: reais(m.quickSpent),
    plannedSavingsBRL: reais(m.plannedSavings),
    reallySavedBRL: reais(m.saved),
    netIntoCaixinhasBRL: m.caixinhaNet ? reais(m.caixinhaNet) : undefined,
    restoBRL: reais(m.resto),
    perDayBRL: current ? reais(m.resto / Math.max(1, daysLeft)) : undefined,
    untrackedBRL: m.untracked ? reais(m.untracked) : undefined,
    keptLeftoverBRL: reais(config?.keptLeftover),
  });
}

const context = (r, today) => {
  const plan = R.caixinhaPlan(r, today);
  return { plan, net: R.caixinhaNetByMonth(r, today, plan), savings: R.resolveMonthSavings(r) };
};

const RESTO_NOTE =
  'restoBRL is what the month leaves: salary (received + still expected) − bills (paid amount, or the plan while unpaid) − savings − one-off spending − net money put into caixinhas. ' +
  'Card charges and spends from someone\'s wallet are not in it: the card\'s fatura and the transfer to the wallet are. perDayBRL = Resto over the days left. ' +
  'untrackedBRL (finished months) = Resto nobody can explain, minus what was said to have stayed in the account.';

/** One month in full: Resto and its parts, what is due, the salary receipts, the wallets, the card bills. */
function monthSummary(doc, { month }, today) {
  const r = R.read(doc);
  const { year, month: mm } = parseYm(month);
  const ctx = context(r, today);
  const x = summarize(r, ctx, year, mm, today);
  return compact({
    note: RESTO_NOTE,
    ...monthRow(x),
    salaryUSD: r.salaryUSD ? reais(r.salaryUSD) : undefined,
    salaryRate: x.config?.plannedRate,
    receipts: (x.config?.receipts || []).map((s) => compact({ id: s.id, date: s.date, amountBRL: reais(s.amountBRL), amountUSD: s.amountUSD, sentToInvestments: s.syncedToInvestment })),
    unpaidBills: x.open.map((e) =>
      compact({ id: e.id, name: e.name, dueDay: e.dueDayOfMonth, amountBRL: reais(e.plannedAmount), alreadyPaidBRL: e.actualAmount ? reais(e.actualAmount) : undefined, overdue: x.overdue(e) || undefined, heldInCaixinhasBRL: ctx.plan.cover.has(e.id) ? reais(ctx.plan.cover.get(e.id)) : undefined })
    ),
  });
}

/** Per month: the Resto row (finance_months adds the split by category). */
function restoRows(doc, months, today) {
  const r = R.read(doc);
  const ctx = context(r, today);
  return new Map(months.map((key) => [key, monthRow(summarize(r, ctx, parseYm(key).year, parseYm(key).month, today))]));
}

// ── Carteiras ─────────────────────────────────────────────────────────────

function walletView(doc, { person, month }, today, people) {
  const r = R.read(doc);
  const who = C.walletPerson(people, person);
  const transfers = r.entries.filter((e) => e.walletTransferTo === who);
  const spends = r.entries.filter((e) => e.paidFromWallet === who);
  const earnings = r.earnings.filter((e) => e.person === who);
  const totals = (t, s, e) => ({
    sent: sum(t.filter((x) => !R.isWalletReturn(x)), R.amountOf),
    returned: -sum(t.filter(R.isWalletReturn), R.amountOf) || 0,
    spent: sum(s, R.amountOf),
    earned: sum(e, (x) => x.amount),
  });
  const all = totals(transfers, spends, earnings);
  const months = [...new Set([...transfers, ...spends].map((e) => ymKey(e.year, e.month)).concat(earnings.map((e) => e.date.slice(0, 7))))].sort().reverse();
  const key = month || ymKey(today.year, today.month);
  const pick = (k) => {
    const inMonth = (e) => ymKey(e.year, e.month) === k;
    return [transfers.filter(inMonth), spends.filter(inMonth), earnings.filter((e) => e.date.startsWith(k))];
  };
  const [t, s, e] = pick(key);
  const m = totals(t, s, e);
  const cats = new Map();
  for (const x of s) cats.set(x.categoryId, (cats.get(x.categoryId) || 0) + R.amountOf(x));
  const newest = (a, b) => R.dateOf(b).localeCompare(R.dateOf(a));
  return {
    note:
      'A wallet is money sent to a person\'s own card/account. Sending counts in that month\'s Resto; their spends do not (the money had already left), they only count in their own categories. ' +
      'Money sent back (returnedBRL) returns to the Resto of the month it came back in; it is not spending. ' +
      'balanceBRL = sent + earned − spent − returned, over all time. notDetailedBRL = sent this month, not sent back and not explained by a logged spend.',
    person: who,
    balanceBRL: reais(all.sent + all.earned - all.spent - all.returned),
    allTime: { sentBRL: reais(all.sent), earnedBRL: reais(all.earned), spentBRL: reais(all.spent), returnedBRL: reais(all.returned) },
    month: {
      month: key,
      sentBRL: reais(m.sent),
      earnedBRL: reais(m.earned),
      spentBRL: reais(m.spent),
      returnedBRL: reais(m.returned),
      notDetailedBRL: reais(Math.max(0, m.sent - m.returned - m.spent)),
      byCategoryBRL: Object.fromEntries([...cats].sort((a, b) => b[1] - a[1]).map(([id, c]) => [r.categories.find((x) => x.id === id)?.name || id, reais(c)])),
      transfers: t.filter((x) => !R.isWalletReturn(x)).sort(newest).map((x) => entryLine(x, r)),
      returns: t.filter(R.isWalletReturn).sort(newest).map((x) => ({ ...entryLine(x, r), amountBRL: reais(-R.amountOf(x)) })),
      spends: s.sort(newest).map((x) => entryLine(x, r)),
      earnings: e.sort((a, b) => b.date.localeCompare(a.date)).map((x) => compact({ id: x.id, date: x.date, amountBRL: reais(x.amount), from: x.note, addedBy: x.addedBy })),
    },
    months: months.map((k) => {
      const n = totals(...pick(k));
      return { month: k, sentBRL: reais(n.sent), earnedBRL: reais(n.earned), spentBRL: reais(n.spent), returnedBRL: reais(n.returned) };
    }),
  };
}

/** A move between the account and a wallet, under that person's own category; back = a negative one. */
function walletMove(data, { person, amountBRL, date, note }, personId, people, back) {
  const who = C.walletPerson(people, person);
  const first = (people.find((p) => p.id === who)?.name || who[0].toUpperCase() + who.slice(1)).split(' ')[0];
  const categoryId = `cat-wallet-${who}`;
  data['finance-categories'] ||= { state: { categories: [], subcategories: [] }, version: 3 };
  const cats = data['finance-categories'].state;
  if (!cats.categories.some((c) => c.id === categoryId)) cats.categories.push({ id: categoryId, name: `Carteira ${first}`, color: '#db2777', icon: '👛' });
  const amount = positive(amountBRL) * (back ? -1 : 1);
  const e = {
    id: newId(),
    addedBy: personId,
    ...parseYm(date),
    categoryId,
    name: note?.trim() || `${back ? '←' : '→'} ${first}`,
    plannedAmount: amount,
    actualAmount: amount,
    isPaid: true,
    paidDate: date,
    isQuickExpense: true,
    walletTransferTo: who,
  };
  C.entriesState(data).entries.push(e);
  return { id: e.id, who, balanceBRL: walletView(data, { person: who, month: date.slice(0, 7) }, parseYm(date), people).balanceBRL };
}

/** Money sent from the account to a person's wallet (addWalletTransfer). */
function sendToWallet(data, a, personId, people) {
  const { id, who, balanceBRL } = walletMove(data, a, personId, people, false);
  return { sent: { id, to: who, amountBRL: a.amountBRL, date: a.date }, balanceBRL };
}

/** Money a person sent back from their wallet to the account (addWalletReturn). */
function returnFromWallet(data, a, personId, people) {
  const { id, who, balanceBRL } = walletMove(data, a, personId, people, true);
  return compact({
    returned: { id, from: who, amountBRL: a.amountBRL, date: a.date },
    balanceBRL,
    warning: balanceBRL < 0 ? 'More came back than the wallet held as far as was logged: money sent or earned may be missing.' : undefined,
  });
}

function addEarning(data, { person, amountBRL, date, from }, personId, people) {
  const s = C.entriesState(data);
  const x = { id: newId(), person: C.walletPerson(people, person), date, amount: positive(amountBRL), note: from.trim(), addedBy: personId };
  s.walletEarnings = [...(s.walletEarnings || []), x];
  return { added: { id: x.id, person: x.person, date, amountBRL: reais(x.amount), from: x.note } };
}

// ── Cards ─────────────────────────────────────────────────────────────────

/** Each card's faturas from a month on: the bill, every charge in it, what is not itemized, and free limit. */
function cardStatements(doc, { cardId, month, months = 2 }, today) {
  const r = R.read(doc);
  if (cardId) C.findCard(doc, cardId);
  const start = month ? parseYm(month) : today;
  const cards = r.cards
    .filter((c) => !cardId || c.id === cardId)
    .map((card) => ({
      ...compact({ cardId: card.id, card: card.name, closingDay: card.closingDay, dueDay: card.dueDay, limitBRL: reais(card.creditLimit) }),
      faturas: Array.from({ length: months }, (_, i) => {
        const { year, month: mm } = fromIndex(ymIndex(start.year, start.month) + i);
        const f = R.faturaSummary(card.id, year, mm, r.entries, r.cards);
        return compact({
          month: ymKey(year, mm),
          billEntryId: f.bill?.id,
          bill: f.bill?.name,
          billBRL: f.bill ? reais(f.billed) : undefined,
          paid: f.bill ? !!f.bill.isPaid : undefined,
          chargesBRL: reais(f.tracked),
          notItemizedBRL: f.unlogged ? reais(f.unlogged) : undefined,
          paidAheadForLaterBRL: f.advancedOut ? reais(f.advancedOut) : undefined,
          paidAheadEarlierBRL: f.creditIn ? reais(f.creditIn) : undefined,
          charges: f.charges.map((c) =>
            compact({ id: c.entry.id, kind: c.kind, name: c.entry.name, date: c.entry.paidDate, installment: c.installment, installmentPlanId: c.entry.installmentPlanId, amountBRL: reais(c.amount) })
          ),
        });
      }),
    }));
  return {
    note:
      'A fatura is the card\'s bill, paid from the account in its month. charges are the purchases, parcelas and subscriptions known to be in it; notItemizedBRL is the rest of the bill. ' +
      'Pay a fatura with finance_pay_entry (billEntryId). A new purchase on the card: finance_add_spending with creditCardId.',
    cards,
  };
}

// ── Salary ────────────────────────────────────────────────────────────────

function configOf(data, year, month) {
  const s = C.entriesState(data);
  s.monthConfigs ||= [];
  let c = s.monthConfigs.find((x) => x.year === year && x.month === month);
  if (!c) s.monthConfigs.push((c = { year, month, plannedSalary: 0 }));
  return c;
}

const configView = (c) =>
  compact({
    month: ymKey(c.year, c.month),
    plannedSalaryBRL: reais(c.plannedSalary),
    receivedSalaryBRL: reais(c.actualSalary),
    salaryComplete: c.salaryComplete,
    keptLeftoverBRL: reais(c.keptLeftover),
    receipts: c.receipts?.map((r) => compact({ id: r.id, date: r.date, amountBRL: reais(r.amountBRL), amountUSD: r.amountUSD })),
  });

function setSalary(data, { month, plannedBRL, salaryUSD, complete, keptLeftoverBRL }, today) {
  if ([plannedBRL, salaryUSD, complete, keptLeftoverBRL].every((x) => x === undefined)) throw new InputError('nothing to change');
  const { year, month: mm } = month ? parseYm(month) : today;
  const s = C.entriesState(data);
  let usd;
  if (salaryUSD !== undefined) {
    s.salaryUSD = salaryUSD > 0 ? cents(salaryUSD) : 0;
    if (!s.salaryUSD) for (const c of s.monthConfigs || []) delete c.plannedSalaryUSD, delete c.plannedRate;
    else {
      const rate = st(data, 'finance-investment-savings').usdRate?.brlPerUsd;
      if (rate > 0) {
        configOf(data, today.year, today.month);
        for (const c of s.monthConfigs) {
          if (ymIndex(c.year, c.month) < ymIndex(today.year, today.month)) continue;
          Object.assign(c, { plannedSalary: Math.round(s.salaryUSD * rate), plannedSalaryUSD: s.salaryUSD, plannedRate: rate });
        }
      }
      usd = { salaryUSD: reais(s.salaryUSD), rateBRLPerUSD: rate, note: rate > 0 ? 'This month and the later ones follow it at this rate.' : 'Finança applies it as soon as it has a dollar rate from Investments.' };
    }
  }
  const c = configOf(data, year, mm);
  if (plannedBRL !== undefined) {
    if (s.salaryUSD > 0 && ymIndex(year, mm) >= ymIndex(today.year, today.month)) {
      throw new InputError('the expected salary follows a salary in dollars: change salaryUSD, or set it to 0 first to type reais');
    }
    c.plannedSalary = cents(plannedBRL);
  }
  if (complete !== undefined) {
    if (complete) c.salaryComplete = true;
    else delete c.salaryComplete;
  }
  if (keptLeftoverBRL !== undefined) {
    if (keptLeftoverBRL === null) delete c.keptLeftover;
    else c.keptLeftover = cents(keptLeftoverBRL);
  }
  return { updated: configView(c), dollars: usd };
}

const total = (c) => sum(c.receipts, (r) => r.amountBRL);

/** Salary that landed (addSalaryReceipt); a legacy single figure becomes the first receipt. */
function addReceipt(data, { month, date, amountBRL, amountUSD, rate, toInvestments }) {
  if (toInvestments && !(amountUSD > 0)) throw new InputError('toInvestments needs amountUSD, the dollars it was worth');
  const { year, month: mm } = parseYm(month || date);
  const c = configOf(data, year, mm);
  const receipts = c.receipts || [];
  if (!receipts.length && c.actualSalary > 0) receipts.push({ id: newId(), date: `${ymKey(year, mm)}-01`, amountBRL: c.actualSalary });
  const r = compact({ id: newId(), date, amountBRL: positive(amountBRL), amountUSD, rate: rate ?? (amountUSD ? round(amountBRL / amountUSD, 4) : undefined), syncedToInvestment: toInvestments || undefined });
  receipts.push(r);
  c.receipts = receipts;
  c.actualSalary = total(c);
  return { added: r.id, ...configView(c) };
}

function deleteReceipt(data, id) {
  const c = (C.entriesState(data).monthConfigs || []).find((x) => x.receipts?.some((r) => r.id === id));
  if (!c) throw new InputError(`no salary receipt with id "${id}" (finance_month lists them)`);
  const gone = byId(c.receipts, id, 'salary receipt');
  c.receipts = c.receipts.filter((r) => r !== gone);
  if (c.receipts.length) c.actualSalary = total(c);
  else delete c.actualSalary;
  return { deleted: { date: gone.date, amountBRL: reais(gone.amountBRL) }, note: gone.syncedToInvestment ? 'Its income record in Investments stays: delete it with investment_delete if it is wrong too.' : undefined, ...configView(c) };
}

module.exports = { monthSummary, restoRows, RESTO_NOTE, walletView, sendToWallet, returnFromWallet, addEarning, cardStatements, setSalary, addReceipt, deleteReceipt };
