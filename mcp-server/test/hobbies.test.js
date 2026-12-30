const fs = require('fs');
const path = require('path');
const hw = require('../hobbiesWrites');
const gw = require('../goalsWrites');
const { CATALOG, NAMES } = require('../hobbyCatalog');

const TODAY = '2026-12-30';
const FINANCE = {
  'finance-categories': { state: { categories: [{ id: 'fun', name: 'Fun' }] } },
  'finance-templates': {
    state: {
      templates: [
        { id: 'trainer', name: 'Trainer', plannedAmount: 50000, dueDayOfMonth: 10, isRecurring: true, recurringMonths: [] },
        { id: 'fatura', name: 'Card', plannedAmount: 100, isRecurring: true, recurringMonths: [], paysCardId: 'c' },
      ],
    },
  },
};
const add = (data, ...hobbies) => hw.saveHobbies(data, { hobbies }, { finance: FINANCE, today: TODAY }).saved;
const state = (data) => data['goals-hobbies'].state;

describe('hobbies', () => {
  test('several in one call; what was not said is typical and named as such', () => {
    const data = {};
    const [run, sail, chess] = add(
      data,
      { name: 'Running', status: 'active', energy: 40 },
      { name: 'vela', status: 'return', experience: [{ amount: 3, unit: 'lesson' }] },
      { name: 'Chess', status: 'try', blockers: [{ title: 'Buy a board' }] }
    );
    expect(data['goals-hobbies'].version).toBe(1);
    expect(run.hobby).toMatchObject({ ...CATALOG.running, energy: 40, name: 'Running', slots: [], experience: [], blockers: [] });
    expect(run.typicalValuesFor).not.toContain('energy');
    expect(run.typicalValuesFor).toContain('effort');
    expect(sail.hobby).toMatchObject({ emoji: CATALOG.sailing.emoji, name: 'vela', experience: [{ amount: 3, unit: 'lesson', id: expect.any(String) }] });
    expect(chess.hobby).toMatchObject({ emoji: '⭐', blockers: [{ title: 'Buy a board', done: false, id: expect.any(String) }] });
    expect(new Set(state(data).hobbies.map((h) => h.id)).size).toBe(3);
  });

  test('a hobby never shares its health or rhythm with the catalog', () => {
    const data = {};
    const [{ hobby }] = add(data, { name: 'Yoga', status: 'past' });
    hobby.health.mind = 1;
    hobby.rhythm.times = 99;
    expect(CATALOG.yoga).toMatchObject({ health: { mind: 3 }, rhythm: { times: 2 } });
  });

  test('refuses a name already there, a new one without status, unknown ids and goals', () => {
    const data = {};
    const [{ hobby }] = add(data, { name: 'Tennis', status: 'past' });
    expect(() => add(data, { name: ' tennis ', status: 'try' })).toThrow(new RegExp(`already there.*${hobby.id}`));
    expect(() => add(data, { name: 'Chess', status: 'try' }, { name: 'chess', status: 'try' })).toThrow(/already there/);
    expect(() => add({}, { name: 'Chess' })).toThrow(/needs a status/);
    expect(() => add({}, { status: 'try' })).toThrow(/needs a name/);
    expect(() => add(data, { id: 'nope', wish: 5 })).toThrow(/no hobby/);
    expect(() => add(data, { id: hobby.id, linkedGoalId: 'nope' })).toThrow(/no goal/);
  });

  test('an edit changes only what is given; rows keep their ids; null clears', () => {
    const data = {};
    const [{ hobby }] = add(data, { name: 'Cycling', status: 'try', target: 'Tour', blockers: [{ title: 'Buy bikes' }, { title: 'Helmet' }] });
    const before = structuredClone(hobby);
    const [first, second] = before.blockers;
    const [res] = add(data, { id: hobby.id, target: null, blockers: [{ ...first, done: true }, second] });
    const { target, ...rest } = before;
    expect(target).toBe('Tour');
    expect(res).toEqual({ action: 'updated', hobby: { ...rest, blockers: [{ ...first, done: true }, second] } });
  });

  test('times done, preferences, and a delete that takes the sessions along', () => {
    const data = {};
    const [{ hobby: a }, { hobby: b }] = add(data, { name: 'Gym', status: 'active' }, { name: 'Dance', status: 'try' });
    const { logged } = hw.logSession(data, { hobbyId: a.id, date: TODAY, minutes: 50 });
    hw.logSession(data, { hobbyId: a.id, date: '2026-11-30' });
    hw.logSession(data, { hobbyId: b.id, date: TODAY });
    hw.setPreferences(data, { weeklyHours: 5, monthlyBudgetBRL: 300, weights: { wish: 0 } });
    hw.setPreferences(data, { monthlyBudgetBRL: null });
    const v = hw.hobbiesView(data, TODAY);
    expect(v.hobbies[0]).toMatchObject({ timesDone: 2, timesThisMonth: 1, hoursPerWeek: 3 });
    expect(v.limits).toEqual({ weeklyHours: 5 });
    expect(v.weights).toEqual({ wish: 0, health: 2, together: 2, ease: 1, cheap: 1, ready: 1 });
    expect(v.doingNow).toMatchObject({ energyPct: 30, hoursPerWeek: 3, healthCoveragePct: { strength: 100, cardio: 50, flexibility: 0 } });
    expect(v.whatNext.map((h) => h.name)).toEqual(['Dance']);
    hw.deleteSession(data, { id: logged.id });
    expect(hw.deleteHobby(data, { id: a.id })).toMatchObject({ sessionsDeleted: 1 });
    expect(state(data).sessions.map((s) => s.hobbyId)).toEqual([b.id]);
  });

  test('an open blocker lowers the rank, and an empty document reads fine', () => {
    const data = {};
    const same = { status: 'try', wish: 3, energy: 10, effort: 3, cost: 3 };
    add(data, { ...same, name: 'A', blockers: [{ title: 'x' }] }, { ...same, name: 'B' });
    expect(hw.hobbiesView(data, TODAY).whatNext.map((h) => h.name)).toEqual(['B', 'A']);
    expect(hw.hobbiesView({}, TODAY)).toMatchObject({ hobbies: [], whatNext: [], doingNow: { energyPct: 0 } });
  });

  test('a linked hobby loses a deleted goal, and follows a converted one', () => {
    const data = {};
    const g = gw.createGoal(data, { title: 'G' }).created;
    const top = gw.createGoal(data, { title: 'Top' }).created;
    const [{ hobby }] = add(data, { name: 'Sailing', status: 'return', linkedGoalId: g.id });
    expect(hw.hobbiesView(data, TODAY).hobbies[0].linkedGoal).toBe('G');
    gw.convertGoal(data, { id: g.id, goalId: top.id });
    expect(hobby.linkedGoalId).toBe(top.id);
    expect(gw.outline(data).unplacedGoals[0].linkedHobbies).toEqual(['Sailing']);
    gw.deleteGoal(data, { id: top.id });
    expect(hobby).not.toHaveProperty('linkedGoalId');
  });

  test('the plan: a start date, the backlog, and what starting or leaving it clears', () => {
    const data = {};
    const [{ hobby }] = add(data, { name: 'Dance', status: 'try', startsOn: '2027-02-01' });
    const view = () => hw.hobbiesView(data, TODAY);
    expect(view().hobbies[0]).toMatchObject({ stage: 'planned', startsOn: '2027-02-01' });
    add(data, { id: hobby.id, later: true });
    expect(hobby).not.toHaveProperty('startsOn');
    expect(view()).toMatchObject({ hobbies: [{ stage: 'later' }], whatNext: [] });
    add(data, { id: hobby.id, later: false });
    expect(view().hobbies[0].stage).toBe('next');
    add(data, { id: hobby.id, startsOn: '2027-03-01' }, { id: hobby.id, status: 'active' });
    expect(hobby).not.toHaveProperty('startsOn');
    expect(() => add(data, { id: hobby.id, startsOn: '2027-03-01' })).toThrow(/return or try/);
    expect(() => add(data, { name: 'Golf', status: 'try', later: true, startsOn: '2027-03-01' })).toThrow(/not both/);
  });

  test('the school changes part by part', () => {
    const data = {};
    const [{ hobby }] = add(data, { name: 'Sailing', status: 'return', school: { name: 'Club', program: 'Beginner' } });
    add(data, { id: hobby.id, school: { program: '', link: 'example.com' } });
    expect(hobby.school).toEqual({ name: 'Club', link: 'example.com' });
    add(data, { id: hobby.id, school: null });
    expect(hobby).not.toHaveProperty('school');
  });

  test('costs per month; one saved before costs existed is still read', () => {
    const data = {};
    const [{ hobby }] = add(data, { name: 'Gym', status: 'active', slots: [{ day: 1 }, { day: 3 }], costs: [{ title: 'Fee', amountBRL: 120, every: 'quarter', firstOn: '2026-12-10' }, { title: 'Shoes', amountBRL: 300, every: 'once', firstOn: '2027-01-05' }] });
    expect(hw.hobbiesView(data, TODAY)).toMatchObject({ hobbies: [{ costPerMonthBRL: 40 }], doingNow: { monthlyCostBRL: 40 } });
    delete hobby.costs;
    hobby.monthlyCost = 90;
    const [old] = hw.hobbiesView(data, TODAY).hobbies[0].costs;
    expect(old).toMatchObject({ amountBRL: 90, every: 'month' });
    add(data, { id: hobby.id, costs: [{ id: old.id, title: 'Fee' }] });
    expect(hobby).toMatchObject({ costs: [{ id: old.id, title: 'Fee', amount: 90 }] });
    expect(hobby).not.toHaveProperty('monthlyCost');
    expect(() => add(data, { id: hobby.id, costs: [{ title: 'x', every: 'month', firstOn: TODAY }] })).toThrow(/amountBRL/);
  });

  test('a cost that makes a payment in Finança waits for it, and again only when something it says changes', () => {
    const data = {};
    const [{ hobby }] = add(data, { name: 'Gym', status: 'active', costs: [{ title: 'Fee', amountBRL: 120, every: 'month', firstOn: '2027-01-10', financeCategoryId: 'fun' }] });
    const c = () => hobby.costs[0];
    expect(c().bill).toEqual({ id: `hobby-${c().id}`, own: true, since: '2026-12', categoryId: 'fun', pending: expect.any(String) });
    delete c().bill.pending; // Finança confirmed it
    add(data, { id: hobby.id, wish: 5, costs: [{ id: c().id }] });
    expect(c().bill).not.toHaveProperty('pending');
    add(data, { id: hobby.id, name: 'Crossfit' });
    expect(c().bill.pending).toEqual(expect.any(String));
    delete c().bill.pending;
    add(data, { id: hobby.id, costs: [{ id: c().id, lastOn: '2027-03-31' }] });
    expect(c()).toMatchObject({ amount: 120, lastOn: '2027-03-31', bill: { pending: expect.any(String) } });
    expect(() => add(data, { id: hobby.id, costs: [] })).toThrow(/leftOutPayments.*lastOn to stop/);
    expect(() => add(data, { id: hobby.id, costs: [{ id: c().id, every: 'session' }] })).toThrow(/fixed days/);
    expect(hw.deleteHobby(data, { id: hobby.id }).stillInFinanca).toEqual([c().bill.id]);
  });

  test('a cost can follow a payment already in Finança; it is changed there, not here', () => {
    const data = {};
    const [{ hobby }] = add(data, { name: 'Gym', status: 'active', costs: [{ financeBillId: 'trainer' }] });
    expect(hobby.costs).toEqual([{ id: expect.any(String), title: 'Trainer', amount: 500, every: 'month', firstOn: '2026-12-10', bill: { id: 'trainer', own: false } }]);
    const { id } = hobby.costs[0];
    add(data, { id: hobby.id, costs: [{ id, title: 'PT', amountBRL: 500 }] });
    expect(hobby.costs[0]).toMatchObject({ title: 'PT', bill: { id: 'trainer' } });
    expect(() => add(data, { id: hobby.id, costs: [{ id, amountBRL: 600 }] })).toThrow(/change it there/);
    expect(() => add(data, { id: hobby.id, costs: [{ financeBillId: 'fatura' }] })).toThrow(/card/);
    expect(() => add(data, { id: hobby.id, costs: [{ financeBillId: 'nope' }] })).toThrow(/no recurring payment/);
    expect(() => add(data, { id: hobby.id, costs: [{ amountBRL: 5, every: 'month', firstOn: TODAY, financeCategoryId: 'nope' }] })).toThrow(/no category/);
  });

  describe('ending a payment in Finança', () => {
    const setup = (cost = {}) => {
      const data = {};
      const [{ hobby }] = add(data, { name: 'Gym', status: 'active', costs: [{ title: 'Fee', amountBRL: 120, every: 'month', firstOn: '2027-01-10', financeCategoryId: 'fun', ...cost }, { title: 'Shoes', amountBRL: 300, every: 'once', firstOn: '2027-02-01' }] });
      delete hobby.costs[0].bill.pending;
      const [fee, shoes] = hobby.costs;
      return { data, hobby, fee, shoes, bill: fee.bill.id };
    };
    const leaving = (bill) => [{ id: bill, stamp: expect.stringContaining('#mcp') }];

    test('a cost left out takes its payment along, or leaves it there', () => {
      const a = setup();
      add(a.data, { id: a.hobby.id, costs: [{ id: a.shoes.id }], leftOutPayments: 'removePayment' });
      expect(a.hobby.costs).toEqual([a.shoes]);
      expect(state(a.data).billRemovals).toEqual(leaving(a.bill));
      const b = setup();
      add(b.data, { id: b.hobby.id, costs: [{ id: b.shoes.id }], leftOutPayments: 'keepPayment' });
      expect(state(b.data).billRemovals).toEqual([]);
    });

    test('a cost can stay without its payment, and get a new one that the removal does not hit', () => {
      const { data, hobby, fee, shoes, bill } = setup();
      const costs = (first) => [{ id: fee.id, ...first }, { id: shoes.id }];
      add(data, { id: hobby.id, costs: costs({ disconnectFinance: 'removePayment' }) });
      expect(hobby.costs[0]).toEqual({ id: fee.id, title: 'Fee', amount: 120, every: 'month', firstOn: '2027-01-10' });
      expect(state(data).billRemovals).toEqual(leaving(bill));
      expect(() => add(data, { id: hobby.id, costs: costs({ disconnectFinance: 'keepPayment' }) })).toThrow(/no payment/);
      add(data, { id: hobby.id, costs: costs({ financeCategoryId: 'fun' }) });
      expect(hobby.costs[0].bill).toMatchObject({ own: true, pending: expect.any(String) });
      expect(hobby.costs[0].bill.id).not.toBe(bill);
    });

    test('from its own payment to one already in Finança; that one is never removed from here', () => {
      const { data, hobby, fee, shoes, bill } = setup();
      const send = (first) => add(data, { id: hobby.id, costs: [{ id: fee.id, ...first }, { id: shoes.id }] });
      expect(() => send({ financeBillId: 'trainer' })).toThrow(/disconnectFinance/);
      send({ disconnectFinance: 'removePayment', financeBillId: 'trainer' });
      expect(hobby.costs[0]).toMatchObject({ amount: 500, bill: { id: 'trainer', own: false } });
      expect(state(data).billRemovals).toEqual(leaving(bill));
      expect(() => send({ disconnectFinance: 'removePayment' })).toThrow(/in Finança already/);
      send({ disconnectFinance: 'keepPayment' });
      expect(hobby.costs[0]).not.toHaveProperty('bill');
      expect(state(data).billRemovals).toHaveLength(1);
    });

    test('deleting the hobby removes its payments only when asked', () => {
      const a = setup();
      expect(hw.deleteHobby(a.data, { id: a.hobby.id })).toMatchObject({ stillInFinanca: [a.bill] });
      expect(state(a.data).billRemovals).toEqual([]);
      const b = setup();
      expect(hw.deleteHobby(b.data, { id: b.hobby.id, financePayments: 'removePayment' })).toMatchObject({ leavingFinanca: [b.bill] });
      expect(state(b.data).billRemovals).toEqual(leaving(b.bill));
    });
  });

  test('the Costs page figures are the app\'s, with Finança\'s own amounts where it pays', async () => {
    const data = {};
    const cost = (every, more) => ({ title: every, amountBRL: 90, every, firstOn: '2026-11-10', ...more });
    const saved = add(
      data,
      { name: 'Gym', status: 'active', slots: [{ day: 1 }, { day: 4 }], costs: [cost('session'), cost('quarter'), cost('half', { lastOn: '2027-06-30' }), { financeBillId: 'trainer' }] },
      { name: 'Dance', status: 'try', startsOn: '2027-02-01', rhythm: { times: 2, per: 'week', minutes: 60 }, costs: [cost('session', { firstOn: '2027-02-05' }), cost('once', { firstOn: '2027-02-01' }), cost('year')], blockers: [{ title: 'Shoes', cost: 200 }, { title: 'Partner', cost: 50, done: true }] },
      { name: 'Sailing', status: 'return', later: true, costs: [cost('month'), cost('once', { firstOn: '2027-05-01' })] },
      { name: 'Chess', status: 'past', costs: [cost('month')] }
    ).map((x) => x.hobby);
    const finance = structuredClone(FINANCE);
    const trainer = finance['finance-templates'].state.templates[0];
    Object.assign(trainer, { monthlyAmounts: { 2027: { 3: 70000 } }, skippedMonths: { 2027: [1] } });
    finance['finance-entries'] = { state: { entries: [{ templateId: 'trainer', year: 2026, month: 12, isPaid: true }] } };
    const view = hw.hobbiesView(data, TODAY, finance);

    const app = await import(path.join(__dirname, '../../goals-tracker/src/utils/hobbyCosts.ts'));
    const { startCost } = await import(path.join(__dirname, '../../goals-tracker/src/utils/hobbies.ts'));
    const months = app.monthsFrom('2026-12', 12);
    const bills = { trainer: Object.fromEntries(months.filter((m) => m !== '2027-01').map((m) => [m, m === '2027-03' ? 700 : 500])) };
    const year = app.forecast(saved.slice(0, 2), '2026-12', 12, bills);
    expect(view.costsAhead.byMonth.map((m) => [m.month, m.hobbies.map((h) => h.name)])).toEqual(year.map((m) => [m.month, m.parts.map((p) => p.hobby.name)]));
    view.costsAhead.byMonth.forEach((m, i) => expect(m.totalBRL).toBeCloseTo(year[i].total, 1));
    expect(view.costsAhead.next12MonthsBRL).toBeCloseTo(year.reduce((s, m) => s + m.total, 0), 1);
    expect(view.costsAhead.plannedIncluded).toEqual(['Dance']);
    expect(view.costsAhead.toStartTheOthersBRL).toBe(saved.slice(1, 3).reduce((s, h) => s + startCost(h) + app.oneOffAhead(h, TODAY), 0));
    saved.forEach((h, i) => expect(view.hobbies[i].costPerTimeBRL).toBeCloseTo(app.costPerSession(h, TODAY), 1));
    expect(view.hobbies.map((h) => h.costToStartBRL)).toEqual([undefined, 290, 90, undefined]);
    expect(view.hobbies[0].costs[3].finance).toMatchObject({ billId: 'trainer', paidThisMonth: true });
  });

  // The app sends Finança whatever carries `pending`: what is written here has to be a hobby it accepts.
  test('what is saved is what the app would have saved', async () => {
    const data = {};
    add(data, { name: 'Chess', status: 'try', startsOn: '2027-02-01', slots: [{ day: 2 }], school: { name: 'Club' }, costs: [{ title: 'Class', amountBRL: 80, every: 'session', firstOn: '2027-02-10', financeCategoryId: 'fun' }, { financeBillId: 'trainer' }] });
    const [hobby] = state(data).hobbies;
    const app = (f) => import(path.join(__dirname, '../../goals-tracker/src/utils', f));
    const { billsToSend } = await app('hobbyBills.ts');
    const { bill } = hobby.costs[0];
    const gone = structuredClone(data);
    hw.deleteHobby(gone, { id: hobby.id, financePayments: 'removePayment' });
    expect(billsToSend([], state(gone).billRemovals)).toEqual([{ op: 'remove', id: bill.id, stamp: expect.any(String) }]);
    expect(billsToSend([hobby], [])).toEqual([
      { op: 'save', stamp: hobby.costs[0].bill.pending, order: { id: hobby.costs[0].bill.id, name: 'Chess: Class', amount: 80, every: 'session', from: '2027-02', since: '2026-12', payDay: 10, categoryId: 'fun', weekdays: [2] } },
    ]);
    const { costPerMonth } = await app('hobbyCosts.ts');
    expect(hw.hobbiesView(data, TODAY).hobbies[0].costPerMonthBRL).toBeCloseTo(costPerMonth(hobby, TODAY), 2);
  });

  test('the catalog is the same as the app\'s', () => {
    const app = (p) => fs.readFileSync(path.join(__dirname, '../../goals-tracker/src', p), 'utf8');
    const block = /const PRESETS = (\{[\s\S]*?\n\}) satisfies/.exec(app('data/hobbyPresets.ts'))[1];
    const rhythm = (per) => (times, minutes) => ({ times, per, minutes });
    expect(CATALOG).toEqual(new Function('week', 'month', `return ${block}`)(rhythm('week'), rhythm('month')));
    const names = {};
    for (const [, k, v] of app('i18n/dict/hobbies.ts').matchAll(/'hobbies\.preset\.(\w+)': '([^']+)'/g)) (names[k] ||= []).push(v);
    expect(NAMES).toEqual(names);
  });
});
