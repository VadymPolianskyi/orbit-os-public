// Fitness planning ChatGPT may do for a person, mirroring fitness-tracker's stores:
// bodyStore (profile, goalTargets = daily calorie/protein targets from a date on, body entries)
// and goalStore (goals, and the plan shown at the top of Goals). Versions are kept as they are.

const { InputError } = require('./data');

const compact = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== ''));
let counter = 0;
const newId = () => `${Date.now()}-${Math.random().toString(36).slice(2)}-mcp${counter++}`;

const GOAL_TYPES = [
  'daily_calories', 'daily_protein', 'daily_carbs', 'daily_fat', 'daily_calories_burned', 'daily_active_minutes',
  'weekly_workouts', 'weekly_active_minutes', 'weekly_calories_burned', 'weekly_rest_days',
  'weight_target', 'body_fat', 'waist_target', 'total_workouts',
];
const BODY_FIELDS = ['weight', 'bodyFat', 'chest', 'waist', 'hips', 'thigh', 'arm', 'bodyDensity'];
const SKINFOLD_SITES = ['triceps', 'midaxillary', 'chest', 'abdominal', 'suprailiac', 'subscapular', 'thigh'];

function body(data) {
  data['fitness-body'] ||= { state: { entries: [], profile: { height: 0 }, goalTargets: [] }, version: 2 };
  const s = data['fitness-body'].state;
  s.entries ||= [];
  s.profile ||= { height: 0 };
  s.goalTargets ||= [];
  return s;
}
function goalsSlice(data) {
  data['fitness-goals'] ||= { state: { goals: [] }, version: 1 };
  const s = data['fitness-goals'].state;
  s.goals ||= [];
  return s;
}

/** utils/goals.ts allowedDirections / defaultDirection. */
function allowedDirections(type) {
  if (['weight_target', 'body_fat', 'waist_target'].includes(type)) return ['reach', 'min', 'max'];
  if (type === 'total_workouts') return ['min'];
  return ['min', 'max'];
}
function defaultDirection(type, bodyGoal) {
  if (type === 'daily_calories') return bodyGoal === 'muscle' ? 'min' : 'max';
  if (['daily_carbs', 'daily_fat', 'weekly_rest_days'].includes(type)) return 'max';
  if (['weight_target', 'body_fat', 'waist_target'].includes(type)) return 'reach';
  return 'min';
}

/** The calorie/protein target from `from` on (bodyStore.setGoalTarget: one row per date). */
function setTargets(data, { from, calories, protein }) {
  if (calories === undefined && protein === undefined) throw new InputError('give calories and/or protein');
  const s = body(data);
  const row = s.goalTargets.find((g) => g.date === from);
  const fields = compact({ calorieGoal: calories, proteinGoal: protein });
  if (row) Object.assign(row, fields);
  else s.goalTargets.push({ id: newId(), date: from, ...fields });
  s.goalTargets.sort((a, b) => (a.date < b.date ? -1 : 1));
  return { target: { from, calories: row?.calorieGoal ?? calories, protein: row?.proteinGoal ?? protein }, note: 'Days before it keep the targets they had.' };
}

function setProfile(data, patch) {
  const p = body(data).profile;
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined) continue;
    if (v === null) delete p[k];
    else p[k] = v;
  }
  return { profile: p };
}

function addGoal(data, { type, target, direction, startDate, baseline, note }) {
  const s = goalsSlice(data);
  const dir = direction || defaultDirection(type, body(data).profile.bodyGoal);
  if (!allowedDirections(type).includes(dir)) throw new InputError(`${type} can be ${allowedDirections(type).join(' or ')}`);
  const g = compact({ id: newId(), type, target, direction: dir, startDate, baseline, note: note?.trim() });
  s.goals.push(g);
  return { added: g };
}

function updateGoal(data, { goalId, ...patch }) {
  const g = goalsSlice(data).goals.find((x) => x.id === goalId);
  if (!g) throw new InputError(`no fitness goal with id "${goalId}" (fitness_profile lists them)`);
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined) continue;
    if (v === null) delete g[k];
    else g[k] = typeof v === 'string' ? v.trim() : v;
  }
  if (!allowedDirections(g.type).includes(g.direction)) throw new InputError(`${g.type} can be ${allowedDirections(g.type).join(' or ')}`);
  return { updated: g };
}

function deleteGoal(data, { goalId }) {
  const s = goalsSlice(data);
  const g = s.goals.find((x) => x.id === goalId);
  if (!g) throw new InputError(`no fitness goal with id "${goalId}"`);
  s.goals = s.goals.filter((x) => x !== g);
  return { deleted: g };
}

/** One goal per type for the macro targets: updated if there is one, else added. */
function upsertDaily(data, type, target) {
  const s = goalsSlice(data);
  const g = s.goals.find((x) => x.type === type);
  if (g) {
    g.target = target;
    return g;
  }
  return addGoal(data, { type, target, startDate: new Date().toISOString().slice(0, 10) }).added;
}

/**
 * The diet plan: advice text shown at the top of Goals, and the numbers set where the app
 * reads them: calories/protein as the daily target from `from` on, carbs/fat as daily goals.
 */
function setPlan(data, { text, from, calories, protein, carbs, fat, by }, now = new Date()) {
  const s = goalsSlice(data);
  if (calories !== undefined || protein !== undefined) setTargets(data, { from, calories, protein });
  if (carbs !== undefined) upsertDaily(data, 'daily_carbs', carbs);
  if (fat !== undefined) upsertDaily(data, 'daily_fat', fat);
  s.plan = compact({ text: text.trim(), updatedAt: now.toISOString(), by, calories, protein, carbs, fat });
  return { plan: s.plan, note: 'Shown at the top of Fitness → Goals; calories and protein apply from `from` on, carbs and fat as daily goals.' };
}

function clearPlan(data) {
  const s = goalsSlice(data);
  const had = !!s.plan;
  delete s.plan;
  return { removed: had, note: 'Only the text: targets and goals stay.' };
}

function checkBodyValues(m) {
  for (const k of BODY_FIELDS) if (m[k] !== undefined && m[k] !== null && !(m[k] > 0)) throw new InputError(`${k} must be more than zero`);
  if (m.bodyFat > 75) throw new InputError('bodyFat is a percentage');
}

/** Every measurement the Body page has; one entry per day (a second log fills in that day's). */
function logMeasurements(data, { date, skinfolds, note, ...m }) {
  const vals = compact(Object.fromEntries(BODY_FIELDS.map((k) => [k, m[k]])));
  if (!Object.keys(vals).length && !skinfolds && !note) throw new InputError(`give at least one of ${BODY_FIELDS.join(', ')}, skinfolds or note`);
  checkBodyValues(vals);
  const s = body(data);
  let e = s.entries.find((x) => x.date === date);
  const added = !e;
  if (!e) {
    e = { id: newId(), date };
    s.entries.push(e);
  }
  Object.assign(e, vals);
  if (skinfolds) e.skinfolds = { ...(e.skinfolds || {}), ...compact(skinfolds) };
  if (note !== undefined) e.note = note.trim();
  return { [added ? 'added' : 'updated']: e };
}

function updateMeasurement(data, { id, skinfolds, ...patch }) {
  const e = body(data).entries.find((x) => x.id === id);
  if (!e) throw new InputError(`no body entry with id "${id}" (fitness_log kinds body lists them)`);
  checkBodyValues(patch);
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined) continue;
    if (v === null) delete e[k];
    else e[k] = typeof v === 'string' ? v.trim() : v;
  }
  if (skinfolds === null) delete e.skinfolds;
  else if (skinfolds) e.skinfolds = { ...(e.skinfolds || {}), ...compact(skinfolds) };
  return { updated: e };
}

function deleteMeasurement(data, { id }) {
  const s = body(data);
  const e = s.entries.find((x) => x.id === id);
  if (!e) throw new InputError(`no body entry with id "${id}"`);
  s.entries = s.entries.filter((x) => x !== e);
  return { deleted: e, note: 'Progress photos of that day (kept on the device) are not touched.' };
}

module.exports = {
  GOAL_TYPES, BODY_FIELDS, SKINFOLD_SITES,
  setTargets, setProfile, addGoal, updateGoal, deleteGoal, setPlan, clearPlan,
  logMeasurements, updateMeasurement, deleteMeasurement,
};
