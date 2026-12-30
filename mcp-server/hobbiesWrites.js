// Goals → Hobbies (`goals-hobbies`): what the person does, wants to return to, wants to try or
// tried before. The figures are ports of goals-tracker's utils/hobbies.ts (keep in step).
const { InputError, slice, st, byId, patch, compact, norm, round, newId } = require('./lib');
const { stageOf, costPerMonth, saveCosts, stampBills, removalsOf, moneyView, costsAhead, financeBills } = require('./hobbyCosts');
const { CATALOG, NAMES, week } = require('./hobbyCatalog');

const STATUSES = ['active', 'return', 'try', 'past'];
const HEALTH_AREAS = ['strength', 'cardio', 'flexibility', 'coordination', 'mind'];
const FACTORS = ['wish', 'health', 'together', 'ease', 'cheap', 'ready'];
const UNITS = ['lesson', 'session', 'hour', 'month', 'year', 'course'];
const TOGETHER = ['no', 'could', 'yes'];
const DEFAULT_WEIGHTS = { wish: 3, health: 2, together: 2, ease: 1, cheap: 1, ready: 1 };

const BLANK = { emoji: '⭐', color: '#a78bfa', wish: 3, energy: 15, effort: 3, cost: 3, health: {}, together: 'no', rhythm: week(1, 60) };
/** What a new hobby gets when the person didn't say: the answer names the ones filled in. */
const ESTIMATED = ['wish', 'energy', 'effort', 'cost', 'health', 'together', 'rhythm'];

const hobbiesState = (data) => slice(data, 'goals-hobbies', { hobbies: [], sessions: [], limits: {}, weights: { ...DEFAULT_WEIGHTS }, billRemovals: [] });

const catalogEntry = (name) => CATALOG[Object.keys(NAMES).find((k) => NAMES[k].some((n) => norm(n) === norm(name)))];

/** A list replaces the old one; a row sent with its id keeps it. */
const rows = (list) => list?.map((r) => ({ ...compact(r), id: r.id || newId() }));

/** hobbyPlan.moveFields: a start date and the backlog are only for a hobby not started, and never both. */
function setPlan(h, { status, startsOn, later }) {
  if (startsOn && later) throw new InputError(`"${h.name}": either a start date or the backlog (later), not both`);
  if ((startsOn || later) && h.status !== 'return' && h.status !== 'try') throw new InputError(`"${h.name}" needs status return or try to be planned or put off`);
  if (startsOn || status === 'active' || status === 'past') delete h.later;
  if (later || status === 'active' || status === 'past') delete h.startsOn;
  patch(h, { startsOn, later: later === false ? null : later });
}

function saveOne(data, s, input, { finance, today }) {
  const { id, name, experience, blockers, slots, linkedGoalId, startsOn, later, school, costs, leftOutPayments, ...fields } = input;
  if (linkedGoalId) byId(st(data, 'goals-roadmap').goals, linkedGoalId, 'goal', 'goals_outline');
  const title = name?.trim();
  if (name !== undefined && !title) throw new InputError('a hobby needs a name');
  const twin = title && s.hobbies.find((h) => h.id !== id && norm(h.name) === norm(title));
  if (twin) throw new InputError(`"${twin.name}" is already there: change it with its id "${twin.id}"`);

  let h;
  let typical;
  if (id) h = byId(s.hobbies, id, 'hobby', 'goals_hobbies');
  else {
    if (!title) throw new InputError('a new hobby needs a name');
    if (!fields.status) throw new InputError(`"${title}" needs a status: ${STATUSES.join(', ')}`);
    h = { ...structuredClone({ ...BLANK, ...catalogEntry(title) }), slots: [], experience: [], blockers: [], id: newId(), createdAt: new Date().toISOString() };
    s.hobbies.push(h);
    typical = ESTIMATED.filter((f) => fields[f] === undefined);
  }
  const before = id && structuredClone(h);
  patch(h, {
    ...fields,
    name: title,
    linkedGoalId,
    experience: rows(experience),
    blockers: rows(blockers)?.map((b) => ({ ...b, done: b.done ?? false })),
    slots: rows(slots)?.map((x) => ({ ...x, minutes: x.minutes ?? (fields.rhythm || h.rhythm).minutes })),
    school: school && compact({ ...h.school, ...school }),
  });
  if (school === null || (h.school && !Object.keys(h.school).length)) delete h.school;
  setPlan(h, { status: fields.status, startsOn, later });
  if (costs) saveCosts(h, costs, { finance, today, leftOutPayments, removals: s.billRemovals });
  stampBills(before, h);
  return { action: id ? 'updated' : 'added', hobby: h, ...(typical?.length ? { typicalValuesFor: typical } : {}) };
}

/** Several at once, all or nothing: any refusal throws before the save. */
function saveHobbies(data, { hobbies }, context) {
  const s = hobbiesState(data);
  return {
    saved: hobbies.map((h) => saveOne(data, s, h, context)),
    note: 'typicalValuesFor names what the person did not say: typical values, theirs to correct. A cost with bill.pending, and a payment to be removed, reach Finança the next time Orbit is open in a browser: say so.',
  };
}

function deleteHobby(data, { id, financePayments = 'keepPayment' }) {
  const s = hobbiesState(data);
  const h = byId(s.hobbies, id, 'hobby', 'goals_hobbies');
  const kept = s.sessions.filter((x) => x.hobbyId !== id);
  const sessionsDeleted = s.sessions.length - kept.length;
  s.hobbies = s.hobbies.filter((x) => x !== h);
  s.sessions = kept;
  const removals = removalsOf(h.costs || []);
  if (!removals.length) return { deleted: h, sessionsDeleted };
  const ids = removals.map((r) => r.id);
  if (financePayments === 'keepPayment') return { deleted: h, sessionsDeleted, stillInFinanca: ids, note: 'Its recurring payments stay in Finança until they are removed there.' };
  s.billRemovals.push(...removals);
  return { deleted: h, sessionsDeleted, leavingFinanca: ids, note: 'Its payments leave Finança the next time Orbit is open in a browser; what is already paid stays.' };
}

function logSession(data, { hobbyId, date, minutes }) {
  const s = hobbiesState(data);
  const h = byId(s.hobbies, hobbyId, 'hobby', 'goals_hobbies');
  const session = compact({ id: newId(), hobbyId, date, minutes });
  s.sessions.push(session);
  return { hobby: h.name, logged: session };
}

function deleteSession(data, { id }) {
  const s = hobbiesState(data);
  const deleted = byId(s.sessions, id, 'session', 'goals_hobbies');
  s.sessions = s.sessions.filter((x) => x !== deleted);
  return { deleted };
}

function setPreferences(data, { weeklyHours, monthlyBudgetBRL, weights }) {
  const s = hobbiesState(data);
  patch(s.limits, { weeklyHours, monthlyBudget: monthlyBudgetBRL });
  Object.assign(s.weights, compact(weights || {}));
  return { limits: s.limits, weights: s.weights };
}

/** goalStore.deleteGoal / convertGoal: a linked hobby loses the goal, or follows it to the one it went under. */
function relinkGoal(data, goalId, toGoalId) {
  for (const h of st(data, 'goals-hobbies').hobbies || []) {
    if (h.linkedGoalId !== goalId) continue;
    if (toGoalId) h.linkedGoalId = toGoalId;
    else delete h.linkedGoalId;
  }
}

// ── Reading (ports of utils/hobbies.ts) ───────────────────────────────────

const WEEKS_PER_MONTH = 52 / 12;
const FULL_DOSE = 6;

const sessionsPerWeek = (h) => (h.slots.length ? h.slots.length : h.rhythm.per === 'week' ? h.rhythm.times : h.rhythm.times / WEEKS_PER_MONTH);
const weeklyMinutes = (h) => (h.slots.length ? h.slots.reduce((sum, s) => sum + s.minutes, 0) : sessionsPerWeek(h) * h.rhythm.minutes);
const openBlockers = (h) => h.blockers.filter((b) => !b.done);

function healthCoverage(hobbies) {
  return Object.fromEntries(HEALTH_AREAS.map((a) => [a, Math.min(1, hobbies.reduce((sum, h) => sum + (h.health[a] || 0) * sessionsPerWeek(h), 0) / FULL_DOSE)]));
}

function priorityParts(h, covered) {
  const gaps = HEALTH_AREAS.map((a) => ({ gap: 1 - covered[a], level: (h.health[a] || 0) / 3 }));
  const totalGap = gaps.reduce((sum, g) => sum + g.gap, 0);
  const health = totalGap > 0.01 ? gaps.reduce((sum, g) => sum + g.gap * g.level, 0) / totalGap : gaps.reduce((sum, g) => sum + g.level, 0) / gaps.length;
  return {
    wish: (h.wish - 1) / 4,
    health,
    together: h.together === 'yes' ? 1 : h.together === 'could' ? 0.6 : 0,
    ease: 1 - (h.effort - 1) / 4,
    cheap: 1 - (h.cost - 1) / 4,
    ready: 1 / (1 + openBlockers(h).length),
  };
}

function rankHobbies(hobbies, weights) {
  const covered = healthCoverage(hobbies.filter((h) => h.status === 'active'));
  const total = FACTORS.reduce((sum, f) => sum + weights[f], 0);
  return hobbies
    .filter((h) => (h.status === 'return' || h.status === 'try') && !h.later)
    .map((h) => {
      const parts = priorityParts(h, covered);
      const score = FACTORS.reduce((sum, f) => sum + parts[f] * (total > 0 ? weights[f] : 1), 0) / (total > 0 ? total : FACTORS.length);
      return { id: h.id, name: h.name, score: Math.round(score * 100) };
    })
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
}

function hobbiesView(doc, today, finance = {}) {
  const s = st(doc, 'goals-hobbies');
  const hobbies = s.hobbies || [];
  const sessions = s.sessions || [];
  const weights = { ...DEFAULT_WEIGHTS, ...s.weights };
  const goals = st(doc, 'goals-roadmap').goals || [];
  const active = hobbies.filter((h) => h.status === 'active');
  const coverage = healthCoverage(active);
  const bills = financeBills(finance, today);
  return {
    hobbies: hobbies.map(({ costs: _costs, monthlyCost: _old, ...h }, i) => {
      const own = sessions.filter((x) => x.hobbyId === h.id).sort((a, b) => b.date.localeCompare(a.date));
      return compact({
        ...h,
        stage: stageOf(h),
        ...moneyView(hobbies[i], today, bills),
        linkedGoal: goals.find((g) => g.id === h.linkedGoalId)?.title,
        hoursPerWeek: round(weeklyMinutes(h) / 60, 1),
        timesDone: own.length,
        timesThisMonth: own.filter((x) => x.date.slice(0, 7) === today.slice(0, 7)).length,
        recentSessions: own.slice(0, 10).map(({ id, date, minutes }) => compact({ id, date, minutes })),
      });
    }),
    doingNow: {
      energyPct: active.reduce((sum, h) => sum + h.energy, 0),
      hoursPerWeek: round(active.reduce((sum, h) => sum + weeklyMinutes(h), 0) / 60, 1),
      monthlyCostBRL: round(active.reduce((sum, h) => sum + costPerMonth(h, today), 0)),
      healthCoveragePct: Object.fromEntries(HEALTH_AREAS.map((a) => [a, Math.round(coverage[a] * 100)])),
    },
    costsAhead: costsAhead(hobbies, today, bills),
    limits: compact({ weeklyHours: s.limits?.weeklyHours, monthlyBudgetBRL: s.limits?.monthlyBudget }),
    weights,
    whatNext: rankHobbies(hobbies, weights),
    note: 'status: active = doing now, return = wants to go back, try = wants to try, past = tried, no plans. stage is where it stands in the plan: later = backlog, next = no date yet, planned = has startsOn, now, past. costPerMonthBRL spreads regular costs evenly and leaves out one-off ones; costPerTimeBRL is that divided by the times it is done. costsAhead is what falls in each of the next 12 months, as Finança bills it where it is paid there, for what is done now and what has a start date; toStartTheOthersBRL is the blockers and one-off costs of everything not started. energy is % of the person\'s hobby energy (over 100 in total is too much). Health coverage and the whatNext score are rules of thumb for comparing hobbies, not medical advice. slots (day 0 = Sunday) replace rhythm once there are any.',
  };
}

module.exports = {
  STATUSES, HEALTH_AREAS, FACTORS, UNITS, TOGETHER,
  saveHobbies, deleteHobby, logSession, deleteSession, setPreferences, relinkGoal, hobbiesView,
};
