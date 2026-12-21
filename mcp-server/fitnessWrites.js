// Fitness changes ChatGPT may make in the signed-in person's own document (sync-server
// refuses writes to the other person's): edit / delete logged food, log / edit / delete
// workouts, and a read-only check of food calories. Each mutation works on the raw
// document `{ "<storage key>": {state, version} }` and keeps the store's version.

const { InputError } = require('./data');

const round = (n, d = 1) => (Number.isFinite(n) ? Math.round(n * 10 ** d) / 10 ** d : n);
const compact = (obj) => Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined && v !== null && v !== ''));
let counter = 0;
const newId = () => `${Date.now()}-${Math.random().toString(36).slice(2)}-mcp${counter++}`;

const ACTIVITY_TYPES = ['gym', 'muaythai', 'surfing', 'running', 'walking', 'hiking', 'cycling', 'swimming', 'hiit', 'yoga', 'other'];

function list(data, key, field, version) {
  data[key] ||= { state: { [field]: [] }, version };
  const state = data[key].state;
  state[field] ||= [];
  return state;
}

function findById(rows, id, what) {
  const row = rows.find((r) => r.id === id);
  if (!row) throw new InputError(`no ${what} with id "${id}" (fitness_log lists them with their ids)`);
  return row;
}

/** Apply `changes` to a row; `null` clears an optional field. */
function patch(row, changes, cleared = []) {
  for (const [k, v] of Object.entries(changes)) {
    if (v === undefined) continue;
    if (v === null) {
      if (!cleared.includes(k)) throw new InputError(`${k} cannot be cleared`);
      delete row[k];
    } else row[k] = v;
  }
}

// ── Food ──────────────────────────────────────────────────────────────────

const FOOD_FIELDS = ['date', 'meal', 'name', 'calories', 'protein', 'carbs', 'fat', 'grams', 'category', 'note'];

/**
 * Edit a logged food. Changing `grams` of an entry that keeps its per-100 g values
 * (picked from the catalog) rescales calories and macros, as the app's editor does,
 * unless those are given too. `per100g` corrects the per-100 g values themselves and
 * recomputes the entry from them.
 */
function updateFood(data, { id, per100g, ...changes }) {
  const state = list(data, 'fitness-food', 'entries', 2);
  const entry = findById(state.entries, id, 'food entry');
  const before = { ...entry };
  const given = Object.fromEntries(Object.entries(changes).filter(([k, v]) => FOOD_FIELDS.includes(k) && v !== undefined));
  if (typeof given.name === 'string') given.name = given.name.trim();
  if (per100g) entry.per100g = { ...(entry.per100g || {}), ...per100g };
  const base = entry.per100g;
  const grams = given.grams ?? entry.grams;
  if (base && grams && (per100g || given.grams !== undefined)) {
    const f = grams / 100;
    if (given.calories === undefined && base.calories !== undefined) given.calories = base.calories * f;
    for (const m of ['protein', 'carbs', 'fat']) if (given[m] === undefined && base[m] !== undefined) given[m] = round(base[m] * f);
  }
  if (given.calories !== undefined && given.calories !== null) given.calories = Math.round(given.calories);
  patch(entry, given, ['protein', 'carbs', 'fat', 'grams', 'category', 'note']);
  if (given.category) delete entry.categoryBreakdown; // a single category replaces a mixed-dish split
  return { before: strip(before), after: strip(entry) };
}

function deleteFood(data, { id }) {
  const state = list(data, 'fitness-food', 'entries', 2);
  const entry = findById(state.entries, id, 'food entry');
  state.entries = state.entries.filter((e) => e.id !== id);
  return { deleted: strip(entry) };
}

const strip = ({ categoryBreakdown, ...e }) => e;

/**
 * Food entries whose calories don't add up: against their own per-100 g values ×
 * grams, and against the macros (4 kcal/g protein and carbs, 9 kcal/g fat).
 * A hint for review, not a verdict: fibre, alcohol and rounding move the macro sum.
 */
function checkFood(doc, { from, to, tolerancePct = 15 } = {}) {
  const entries = (doc?.['fitness-food']?.state?.entries || []).filter(
    (e) => (!from || e.date >= from.slice(0, 10)) && (!to || e.date.slice(0, to.length) <= to)
  );
  const issues = [];
  for (const e of entries) {
    const problems = [];
    const cal = e.calories || 0;
    if (!(cal > 0)) problems.push('no calories');
    if (e.per100g?.calories !== undefined && e.grams) {
      const expected = Math.round((e.per100g.calories * e.grams) / 100);
      if (Math.abs(expected - cal) > Math.max(10, (expected * tolerancePct) / 100)) {
        problems.push(`calories ${cal} but ${e.grams} g × ${e.per100g.calories} kcal/100 g = ${expected}`);
      }
    }
    const hasMacros = [e.protein, e.carbs, e.fat].some((x) => x !== undefined);
    if (hasMacros) {
      const fromMacros = Math.round(4 * (e.protein || 0) + 4 * (e.carbs || 0) + 9 * (e.fat || 0));
      if (e.meal !== 'alcohol' && Math.abs(fromMacros - cal) > Math.max(25, (cal * tolerancePct) / 100)) {
        problems.push(`calories ${cal} but macros give ${fromMacros} (4P + 4C + 9F)`);
      }
    }
    if (e.grams && cal / e.grams > 9.5) problems.push(`${round((cal / e.grams) * 100, 0)} kcal per 100 g is more than pure fat`);
    if (problems.length) issues.push(compact({ id: e.id, date: e.date, meal: e.meal, name: e.name, grams: e.grams, calories: cal, protein: e.protein, carbs: e.carbs, fat: e.fat, per100g: e.per100g, problems }));
  }
  return {
    note:
      'Entries whose numbers do not add up. Also judge names and amounts with your own nutrition knowledge (a wrong product value is not caught by arithmetic). ' +
      'Propose fixes to the person and apply the ones they accept with fitness_update_food (per100g corrects the product values and recomputes the entry).',
    checked: entries.length,
    issues,
  };
}

// ── Workouts ──────────────────────────────────────────────────────────────

const exercisesOk = (exercises) => exercises?.map((x) => ({ name: x.name.trim(), sets: (x.sets || []).map((s) => compact(s)) }));

function logWorkout(data, input) {
  const state = list(data, 'fitness-workouts', 'sessions', 1);
  const session = compact({
    id: newId(),
    date: input.date,
    type: input.type,
    name: (input.name || input.type).trim(),
    durationMin: Math.round(input.durationMin),
    caloriesBurned: input.caloriesBurned !== undefined ? Math.round(input.caloriesBurned) : undefined,
    note: input.note,
    exercises: exercisesOk(input.exercises),
  });
  state.sessions = [...state.sessions, session];
  return { added: session };
}

function updateWorkout(data, { id, ...changes }) {
  const state = list(data, 'fitness-workouts', 'sessions', 1);
  const s = findById(state.sessions, id, 'workout');
  const before = { ...s };
  const given = { ...changes };
  if (given.exercises) given.exercises = exercisesOk(given.exercises);
  if (typeof given.durationMin === 'number') given.durationMin = Math.round(given.durationMin);
  if (typeof given.caloriesBurned === 'number') {
    given.caloriesBurned = Math.round(given.caloriesBurned);
    given.caloriesEstimated = null; // now a real figure
  }
  patch(s, given, ['caloriesBurned', 'caloriesEstimated', 'note', 'exercises']);
  return { before, after: s };
}

function deleteWorkout(data, { id }) {
  const state = list(data, 'fitness-workouts', 'sessions', 1);
  const s = findById(state.sessions, id, 'workout');
  state.sessions = state.sessions.filter((x) => x.id !== id);
  return { deleted: s };
}

module.exports = { ACTIVITY_TYPES, updateFood, deleteFood, checkFood, logWorkout, updateWorkout, deleteWorkout };
