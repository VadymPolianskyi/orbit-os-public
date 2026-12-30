const fs = require('fs');
const path = require('path');
const hw = require('../hobbiesWrites');
const gw = require('../goalsWrites');
const { CATALOG, NAMES } = require('../hobbyCatalog');

const TODAY = '2026-12-30';
const add = (data, ...hobbies) => hw.saveHobbies(data, { hobbies }).saved;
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
