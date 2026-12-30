// Goals roadmap management for ChatGPT, in the signed-in person's own `goals/<person>`
// document. Mirrors goals-tracker's store actions (`src/store/goalStore.ts`) and its
// rules (CLAUDE.md § Key data model): flat arrays linked by ids, sub-goals nest through
// `parentId` under a root `goalId`, tasks hang off sub-goals only, a goal sits on a path
// with a `priority` (both or neither), goal `dependsOn` may point at any goal, a
// sub-goal's only at its siblings. Status of goals / sub-goals is derived (outline).

const { InputError } = require('./data');
const { relinkGoal } = require('./hobbiesWrites');

const KEY = 'goals-roadmap';
const VERSION = 2; // goals-tracker GOAL_STORE_VERSION
const STATUSES = ['not-started', 'in-progress', 'completed'];
const IMPORTANCE = ['low', 'medium', 'high', 'urgent'];

let counter = 0;
const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}m${counter++}`;
const nowIso = () => new Date().toISOString();
const compact = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== ''));

function road(data) {
  data[KEY] ||= { state: {}, version: VERSION };
  const s = data[KEY].state;
  for (const k of ['paths', 'goals', 'subGoals', 'tasks', 'timeEntries']) s[k] ||= [];
  return s;
}

function find(rows, id, what, hint = 'goals_outline lists them') {
  const r = rows.find((x) => x.id === id);
  if (!r) throw new InputError(`no ${what} with id "${id}" (${hint})`);
  return r;
}

/** Copy given fields; `null` deletes an optional field. */
function patch(row, changes, clearable) {
  for (const [k, v] of Object.entries(changes)) {
    if (v === undefined) continue;
    if (v === null) {
      if (!clearable.includes(k)) throw new InputError(`${k} cannot be cleared`);
      delete row[k];
    } else row[k] = v;
  }
}

const trimTags = (tags) => (tags ? [...new Set(tags.map((t) => t.trim()).filter(Boolean))] : tags);
const nextPriority = (s, pathId, exceptId) =>
  s.goals.reduce((m, g) => (g.id !== exceptId && g.pathId === pathId && g.priority !== undefined ? Math.max(m, g.priority) : m), -1) + 1;

// ── Dependencies ──────────────────────────────────────────────────────────

function reaches(start, target, edges) {
  const seen = new Set();
  const stack = [start];
  while (stack.length) {
    const id = stack.pop();
    if (id === target) return true;
    if (seen.has(id)) continue;
    seen.add(id);
    stack.push(...(edges(id) || []));
  }
  return false;
}

function checkGoalDeps(s, goalId, deps) {
  if (!deps) return deps;
  const uniq = [...new Set(deps)];
  for (const d of uniq) {
    if (d === goalId) throw new InputError('a goal cannot depend on itself');
    find(s.goals, d, 'goal');
    // d must not (transitively) wait on goalId, or the two would wait on each other.
    if (goalId && reaches(d, goalId, (id) => s.goals.find((g) => g.id === id)?.dependsOn)) {
      throw new InputError(`"${s.goals.find((g) => g.id === d).title}" already waits on this goal: that would be a loop`);
    }
  }
  return uniq.length ? uniq : null;
}

function checkSubDeps(s, sub, deps) {
  if (!deps) return deps;
  const uniq = [...new Set(deps)];
  for (const d of uniq) {
    if (d === sub.id) throw new InputError('a sub-goal cannot depend on itself');
    const other = find(s.subGoals, d, 'sub-goal');
    if (other.goalId !== sub.goalId || other.parentId !== sub.parentId) {
      throw new InputError(`"${other.title}" is not a sibling: a sub-goal can only depend on sub-goals with the same parent`);
    }
    if (reaches(d, sub.id, (id) => s.subGoals.find((x) => x.id === id)?.dependsOn)) {
      throw new InputError(`"${other.title}" already waits on this sub-goal: that would be a loop`);
    }
  }
  return uniq.length ? uniq : null;
}

function descendants(s, id) {
  const out = new Set();
  const stack = [id];
  while (stack.length) {
    const cur = stack.pop();
    for (const sg of s.subGoals) if (sg.parentId === cur && !out.has(sg.id)) {
      out.add(sg.id);
      stack.push(sg.id);
    }
  }
  return out;
}

// ── Paths ─────────────────────────────────────────────────────────────────

function createPath(data, { name, icon }) {
  const s = road(data);
  const order = s.paths.reduce((m, p) => Math.max(m, p.order ?? -1), -1) + 1;
  const path = compact({ id: newId(), name: name.trim(), icon, order, createdAt: nowIso() });
  s.paths.push(path);
  return { created: path };
}

function updatePath(data, { id, name, icon, position }) {
  const s = road(data);
  const p = find(s.paths, id, 'path');
  patch(p, { name: name?.trim(), icon }, ['icon']);
  if (position !== undefined) {
    const ordered = [...s.paths].sort((a, b) => a.order - b.order).filter((x) => x.id !== id);
    ordered.splice(Math.max(0, Math.min(position - 1, ordered.length)), 0, p);
    ordered.forEach((x, i) => (x.order = i));
  }
  return { updated: p };
}

function deletePath(data, { id }) {
  const s = road(data);
  const p = find(s.paths, id, 'path');
  s.paths = s.paths.filter((x) => x.id !== id);
  const unplaced = [];
  for (const g of s.goals) if (g.pathId === id) {
    delete g.pathId;
    delete g.priority;
    delete g.pathOffset;
    unplaced.push(g.title);
  }
  return { deleted: p, goalsNowUnplaced: unplaced };
}

// ── Goals ─────────────────────────────────────────────────────────────────

const GOAL_CLEAR = ['description', 'targetDate', 'color', 'icon', 'tags', 'importance', 'statusOverride', 'dependsOn'];

function place(s, g, pathId, position) {
  if (pathId === null) {
    delete g.pathId;
    delete g.priority;
    delete g.pathOffset;
    return;
  }
  if (pathId !== undefined && pathId !== g.pathId) {
    find(s.paths, pathId, 'path');
    g.pathId = pathId;
    g.priority = nextPriority(s, pathId, g.id);
    delete g.pathOffset;
  }
  if (position !== undefined) {
    if (!g.pathId) throw new InputError('position needs the goal to be on a path (give pathId)');
    const onPath = s.goals.filter((x) => x.pathId === g.pathId && x.id !== g.id && x.priority !== undefined).sort((a, b) => a.priority - b.priority);
    onPath.splice(Math.max(0, Math.min(position - 1, onPath.length)), 0, g);
    onPath.forEach((x, i) => (x.priority = i));
  }
}

function createGoal(data, input) {
  const s = road(data);
  const g = compact({
    id: newId(),
    title: input.title.trim(),
    description: input.description,
    importance: input.importance,
    tags: trimTags(input.tags),
    targetDate: input.targetDate,
    icon: input.icon,
    color: input.color,
    createdAt: nowIso(),
  });
  const deps = checkGoalDeps(s, null, input.dependsOn);
  if (deps) g.dependsOn = deps;
  s.goals.push(g);
  place(s, g, input.pathId, input.position);
  return g;
}

function updateGoal(data, { id, pathId, position, ...changes }) {
  const s = road(data);
  const g = find(s.goals, id, 'goal');
  const before = JSON.parse(JSON.stringify(g));
  if (changes.dependsOn !== undefined && changes.dependsOn !== null) changes.dependsOn = checkGoalDeps(s, id, changes.dependsOn);
  if (changes.title) changes.title = changes.title.trim();
  if (changes.tags) changes.tags = trimTags(changes.tags);
  if (changes.statusOverride === 'completed' && !g.completedAt) g.completedAt = nowIso();
  if (changes.statusOverride === null || (changes.statusOverride && changes.statusOverride !== 'completed')) delete g.completedAt;
  patch(g, changes, GOAL_CLEAR);
  place(s, g, pathId, position);
  return { before, after: g };
}

/** The goal's files on sync-server: whoever removes the goal removes them too (the caller, after the save). */
const fileIdsOf = (g) => (g.attachments || []).map((a) => a.fileId).filter(Boolean);

function deleteGoal(data, { id }) {
  const s = road(data);
  const g = find(s.goals, id, 'goal');
  const subIds = new Set(s.subGoals.filter((x) => x.goalId === id).map((x) => x.id));
  const taskIds = new Set(s.tasks.filter((t) => subIds.has(t.subGoalId)).map((t) => t.id));
  s.goals = s.goals.filter((x) => x.id !== id);
  for (const other of s.goals) if (other.dependsOn?.includes(id)) {
    other.dependsOn = other.dependsOn.filter((d) => d !== id);
    if (!other.dependsOn.length) delete other.dependsOn;
  }
  s.subGoals = s.subGoals.filter((x) => !subIds.has(x.id));
  s.tasks = s.tasks.filter((t) => !taskIds.has(t.id));
  s.timeEntries = s.timeEntries.filter((e) => !subIds.has(e.targetId) && !taskIds.has(e.targetId));
  const habits = data['goals-habits']?.state?.habits;
  if (habits) for (const h of habits) if (h.linkedGoalId === id) delete h.linkedGoalId;
  relinkGoal(data, id);
  return { deleted: g.title, subGoalsDeleted: subIds.size, tasksDeleted: taskIds.size, fileIds: fileIdsOf(g) };
}

function addLink(data, { goalId, name, url }) {
  const s = road(data);
  const g = find(s.goals, goalId, 'goal');
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    throw new InputError('url must be a full link (https://…)');
  }
  if (!['http:', 'https:'].includes(parsed.protocol)) throw new InputError('only http(s) links');
  const a = { id: newId(), name: (name || parsed.hostname).trim(), kind: 'link', url: parsed.href, addedAt: nowIso() };
  g.attachments = [...(g.attachments || []), a];
  return { goal: g.title, added: a };
}

function removeAttachment(data, { goalId, attachmentId }) {
  const s = road(data);
  const g = find(s.goals, goalId, 'goal');
  const a = find(g.attachments || [], attachmentId, 'attachment on this goal');
  if (a.kind === 'file' && !a.fileId) throw new InputError(`"${a.name}" is still only in the browser it was added in: remove it in Goals, there`);
  g.attachments = g.attachments.filter((x) => x.id !== attachmentId);
  if (!g.attachments.length) delete g.attachments;
  return { goal: g.title, removed: a, fileIds: a.fileId ? [a.fileId] : [] };
}

/** Rows for files already stored (attachmentStorage.saveAttachmentFile). An unknown type gets none: it is only ever downloaded. */
function addFiles(data, { goalId }, saved) {
  const g = find(road(data).goals, goalId, 'goal');
  const rows = saved.map((f) => compact({ id: newId(), kind: 'file', name: f.name, mimeType: f.mime === 'application/octet-stream' ? undefined : f.mime, size: f.size, fileId: f.id, addedAt: nowIso() }));
  g.attachments = [...(g.attachments || []), ...rows];
  return { goal: g.title, attached: rows };
}

const findGoal = (doc, id) => find(doc?.[KEY]?.state?.goals || [], id, 'goal');

function findFile(doc, { goalId, attachmentId }) {
  const g = findGoal(doc, goalId);
  const a = find(g.attachments || [], attachmentId, 'attachment on this goal');
  if (a.kind !== 'file') throw new InputError(`"${a.name}" is a link: ${a.url}`);
  if (!a.fileId) throw new InputError(`"${a.name}" is still only in the browser it was added in; it reaches the server when Goals is opened there`);
  return a;
}

// ── Sub-goals ─────────────────────────────────────────────────────────────

const SUB_CLEAR = ['description', 'tags', 'importance', 'statusOverride', 'dependsOn', 'measure', 'targetDate', 'icon', 'color'];

function checkMeasure(m) {
  if (m && !(m.total > 0)) throw new InputError('measure.total must be more than zero');
  if (m && m.done < 0) throw new InputError('measure.done cannot be negative');
  return m ? compact({ done: m.done, total: m.total, unit: m.unit }) : m;
}

function nextOrder(s, goalId, parentId, exceptId) {
  return s.subGoals.filter((x) => x.goalId === goalId && x.parentId === parentId && x.id !== exceptId).reduce((m, x) => Math.max(m, x.order ?? -1), -1) + 1;
}

function resolveParent(s, { goalId, parentId }) {
  if (parentId) {
    const parent = find(s.subGoals, parentId, 'sub-goal');
    if (goalId && goalId !== parent.goalId) throw new InputError('parentId belongs to another goal');
    return { goalId: parent.goalId, parentId };
  }
  if (!goalId) throw new InputError('give goalId (a top-level sub-goal) or parentId (nested under a sub-goal)');
  find(s.goals, goalId, 'goal');
  return { goalId, parentId: undefined };
}

function createSubGoal(data, input) {
  const s = road(data);
  const { goalId, parentId } = resolveParent(s, input);
  const sg = compact({
    id: newId(),
    goalId,
    parentId,
    title: input.title.trim(),
    order: nextOrder(s, goalId, parentId),
    description: input.description,
    tags: trimTags(input.tags),
    importance: input.importance,
    targetDate: input.targetDate,
    measure: checkMeasure(input.measure),
    icon: input.icon,
    color: input.color,
    createdAt: nowIso(),
  });
  const deps = checkSubDeps(s, sg, input.dependsOn);
  if (deps) sg.dependsOn = deps;
  s.subGoals.push(sg);
  return sg;
}

function updateSubGoal(data, { id, goalId, parentId, position, ...changes }) {
  const s = road(data);
  const sg = find(s.subGoals, id, 'sub-goal');
  const before = JSON.parse(JSON.stringify(sg));
  if (goalId !== undefined || parentId !== undefined) {
    // Move: under another sub-goal (parentId), or to the top of a goal (goalId, parentId null).
    const target = parentId ? resolveParent(s, { parentId }) : resolveParent(s, { goalId: goalId || sg.goalId });
    if (target.parentId && (target.parentId === id || descendants(s, id).has(target.parentId))) {
      throw new InputError('cannot move a sub-goal inside itself');
    }
    if (target.goalId !== sg.goalId) {
      for (const d of descendants(s, id)) s.subGoals.find((x) => x.id === d).goalId = target.goalId;
    }
    // Siblings' links do not survive a move to another parent.
    for (const x of s.subGoals) if (x.dependsOn?.includes(id)) {
      x.dependsOn = x.dependsOn.filter((d) => d !== id);
      if (!x.dependsOn.length) delete x.dependsOn;
    }
    delete sg.dependsOn;
    delete sg.flowOffset;
    sg.goalId = target.goalId;
    if (target.parentId) sg.parentId = target.parentId;
    else delete sg.parentId;
    sg.order = nextOrder(s, sg.goalId, sg.parentId, id);
  }
  if (changes.measure) changes.measure = checkMeasure(changes.measure);
  if (changes.dependsOn !== undefined && changes.dependsOn !== null) changes.dependsOn = checkSubDeps(s, sg, changes.dependsOn);
  if (changes.title) changes.title = changes.title.trim();
  if (changes.tags) changes.tags = trimTags(changes.tags);
  patch(sg, changes, SUB_CLEAR);
  if (position !== undefined) {
    const sibs = s.subGoals.filter((x) => x.goalId === sg.goalId && x.parentId === sg.parentId && x.id !== id).sort((a, b) => a.order - b.order);
    sibs.splice(Math.max(0, Math.min(position - 1, sibs.length)), 0, sg);
    sibs.forEach((x, i) => (x.order = i));
  }
  return { before, after: sg };
}

function deleteSubGoal(data, { id }) {
  const s = road(data);
  const sg = find(s.subGoals, id, 'sub-goal');
  const gone = descendants(s, id);
  gone.add(id);
  const taskIds = new Set(s.tasks.filter((t) => gone.has(t.subGoalId)).map((t) => t.id));
  s.subGoals = s.subGoals.filter((x) => !gone.has(x.id));
  for (const x of s.subGoals) if (x.dependsOn?.some((d) => gone.has(d))) {
    x.dependsOn = x.dependsOn.filter((d) => !gone.has(d));
    if (!x.dependsOn.length) delete x.dependsOn;
  }
  s.tasks = s.tasks.filter((t) => !taskIds.has(t.id));
  s.timeEntries = s.timeEntries.filter((e) => !gone.has(e.targetId) && !taskIds.has(e.targetId));
  return { deleted: sg.title, subGoalsDeleted: gone.size, tasksDeleted: taskIds.size };
}

// ── Tasks ─────────────────────────────────────────────────────────────────

function createTask(data, { subGoalId, title, dueDate, note, status = 'not-started' }) {
  const s = road(data);
  find(s.subGoals, subGoalId, 'sub-goal');
  const t = compact({ id: newId(), subGoalId, title: title.trim(), status, dueDate, note, createdAt: nowIso() });
  if (status === 'completed') t.completedAt = nowIso();
  s.tasks.push(t);
  return t;
}

function updateTask(data, { id, subGoalId, ...changes }) {
  const s = road(data);
  const t = find(s.tasks, id, 'task');
  const before = { ...t };
  if (subGoalId) {
    find(s.subGoals, subGoalId, 'sub-goal');
    t.subGoalId = subGoalId;
  }
  if (changes.status && changes.status !== t.status) {
    if (changes.status === 'completed') t.completedAt = nowIso();
    else delete t.completedAt;
  }
  if (changes.title) changes.title = changes.title.trim();
  patch(t, changes, ['dueDate', 'note']);
  return { before, after: t };
}

function deleteTask(data, { id }) {
  const s = road(data);
  const t = find(s.tasks, id, 'task');
  s.tasks = s.tasks.filter((x) => x.id !== id);
  s.timeEntries = s.timeEntries.filter((e) => e.targetId !== id);
  return { deleted: t.title };
}

function logTime(data, { targetId, minutes, date, note }) {
  const s = road(data);
  const kind = s.tasks.some((t) => t.id === targetId) ? 'task' : s.subGoals.some((x) => x.id === targetId) ? 'subgoal' : null;
  if (!kind) throw new InputError(`no task or sub-goal with id "${targetId}" (time is logged on those)`);
  const e = compact({ id: newId(), kind, targetId, date, minutes: Math.round(minutes), note, createdAt: nowIso() });
  s.timeEntries.push(e);
  return { added: e };
}

/** Corrects a time entry: minutes, day or note. */
function updateTime(data, { id, ...changes }) {
  const e = find(road(data).timeEntries, id, 'time entry', 'goals_roadmap lists them');
  if (changes.minutes) changes.minutes = Math.round(changes.minutes);
  patch(e, changes, ['note']);
  return { updated: e };
}

function deleteTime(data, { id }) {
  const s = road(data);
  const e = find(s.timeEntries, id, 'time entry', 'goals_roadmap lists them');
  s.timeEntries = s.timeEntries.filter((x) => x !== e);
  return { deleted: e };
}

/** Turns a goal into a sub-goal of another, with everything under it (goalStore.convertGoalToSubGoal). */
function convertGoal(data, { id, goalId, parentId }) {
  const s = road(data);
  const g = find(s.goals, id, 'goal');
  if (goalId === id) throw new InputError('a goal cannot go under itself');
  const target = find(s.goals, goalId, 'goal');
  if (parentId && find(s.subGoals, parentId, 'sub-goal').goalId !== goalId) throw new InputError(`sub-goal "${parentId}" is not in "${target.title}"`);
  const order = s.subGoals.filter((x) => x.goalId === goalId && (x.parentId || undefined) === parentId).reduce((m, x) => Math.max(m, x.order), -1) + 1;
  for (const x of s.subGoals) if (x.goalId === id) Object.assign(x, { goalId, parentId: x.parentId || id });
  const { title, description, tags, importance, statusOverride, targetDate, icon, color, createdAt } = g;
  s.subGoals.push(compact({ id, goalId, parentId, order, title, description, tags, importance, statusOverride, targetDate, icon, color, createdAt }));
  s.goals = s.goals.filter((x) => x !== g);
  for (const other of s.goals) {
    if (!other.dependsOn?.includes(id)) continue;
    other.dependsOn = other.dependsOn.filter((d) => d !== id);
    if (!other.dependsOn.length) delete other.dependsOn;
  }
  for (const h of data['goals-habits']?.state?.habits || []) if (h.linkedGoalId === id) h.linkedGoalId = goalId;
  relinkGoal(data, id, goalId);
  return { moved: title, under: target.title, attachmentsLost: g.attachments?.length || undefined, fileIds: fileIdsOf(g) };
}

// ── Habits ────────────────────────────────────────────────────────────────

const HABIT_COLORS = ['#8b5cf6', '#ec4899', '#f97316', '#10b981', '#0ea5e9', '#f59e0b'];

function habitsState(data) {
  data['goals-habits'] ||= { state: {}, version: 1 };
  const s = data['goals-habits'].state;
  s.habits ||= [];
  s.logs ||= {};
  return s;
}

function saveHabit(data, { id, name, type, emoji, color }, today) {
  const s = habitsState(data);
  let h;
  if (id) h = find(s.habits, id, 'habit', 'goals_habits lists them');
  else {
    if (!name) throw new InputError('a new habit needs a name');
    s.habits.push((h = { id: newId(), created: today, type: 'do', emoji: '✅', color: HABIT_COLORS[s.habits.length % HABIT_COLORS.length] }));
  }
  patch(h, { name: name?.trim(), type, emoji, color }, []);
  return { [id ? 'updated' : 'added']: h };
}

/** deleteHabit: its marks go with it. */
function deleteHabit(data, { id }) {
  const s = habitsState(data);
  const h = find(s.habits, id, 'habit', 'goals_habits lists them');
  s.habits = s.habits.filter((x) => x !== h);
  let days = 0;
  for (const [date, log] of Object.entries(s.logs)) {
    if (!(id in log)) continue;
    days++;
    delete log[id];
    if (!Object.keys(log).length) delete s.logs[date];
  }
  return { deleted: h, daysOfMarksRemoved: days };
}

function linkHabit(data, { habitId, goalId }) {
  const habits = data['goals-habits']?.state?.habits || [];
  const h = find(habits, habitId, 'habit', 'goals_habits lists them');
  if (goalId) {
    const g = find(road(data).goals, goalId, 'goal');
    h.linkedGoalId = goalId;
    return { habit: h.name, linkedTo: g.title };
  }
  delete h.linkedGoalId;
  return { habit: h.name, linkedTo: null };
}

// ── A whole plan in one call ──────────────────────────────────────────────

/**
 * Creates a goal with nested sub-goals and tasks. Inside the plan, `dependsOn` names
 * sibling sub-goals by `key` (or title); the goal's own `dependsOn` takes existing goal ids.
 */
function createPlan(data, plan) {
  const goal = createGoal(data, plan);
  let subs = 0;
  let tasks = 0;
  const walk = (items, parentId) => {
    const made = [];
    if (items !== undefined && !Array.isArray(items)) throw new InputError('subGoals must be a list');
    for (const it of items || []) {
      if (!it || typeof it.title !== 'string' || !it.title.trim()) throw new InputError('every sub-goal in the plan needs a title');
      if (it.tasks !== undefined && !Array.isArray(it.tasks)) throw new InputError(`tasks of "${it.title}" must be a list`);
      for (const t of it.tasks || []) {
        if (!t || typeof t.title !== 'string' || !t.title.trim()) throw new InputError(`every task under "${it.title}" needs a title`);
        if (t.status && !STATUSES.includes(t.status)) throw new InputError(`task status must be one of ${STATUSES.join(', ')}`);
      }
      if (it.importance && !IMPORTANCE.includes(it.importance)) throw new InputError(`importance must be one of ${IMPORTANCE.join(', ')}`);
      const sg = createSubGoal(data, { ...it, dependsOn: undefined, goalId: goal.id, parentId });
      subs++;
      for (const t of it.tasks || []) {
        createTask(data, { ...t, subGoalId: sg.id });
        tasks++;
      }
      made.push({ it, sg });
      walk(it.subGoals, sg.id);
    }
    const s = road(data);
    for (const { it, sg } of made) {
      if (!it.dependsOn?.length) continue;
      const ids = it.dependsOn.map((ref) => {
        const hit = made.find((m) => m.it.key === ref || m.sg.title === ref);
        if (!hit) throw new InputError(`dependsOn "${ref}" is not a sibling key or title under the same parent`);
        return hit.sg.id;
      });
      const deps = checkSubDeps(s, sg, ids);
      if (deps) sg.dependsOn = deps;
    }
  };
  walk(plan.subGoals, undefined);
  return { created: { goalId: goal.id, title: goal.title, pathId: goal.pathId, subGoals: subs, tasks } };
}

// ── Read: the roadmap as an outline with derived status and progress ─────

/** goals-tracker `rollup()`: task-count-weighted progress, statusOverride wins, measure for bare leaves. */
function outline(doc, { goalId, includeCompleted = true } = {}) {
  const s = doc?.[KEY]?.state || {};
  const paths = s.paths || [];
  const subGoals = s.subGoals || [];
  const tasks = s.tasks || [];
  const minutes = new Map();
  for (const e of s.timeEntries || []) minutes.set(e.targetId, (minutes.get(e.targetId) || 0) + (e.minutes || 0));
  const goalTitle = new Map((s.goals || []).map((g) => [g.id, g.title]));
  const subTitle = new Map(subGoals.map((x) => [x.id, x.title]));
  const existing = new Set(subGoals.map((x) => x.id));

  const node = (sg) => {
    const own = tasks.filter((t) => t.subGoalId === sg.id);
    const children = subGoals
      .filter((c) => c.parentId === sg.id)
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
      .map(node);
    return finish(sg, own, children, 'subgoal');
  };
  const finish = (item, own, children, kind) => {
    let done = own.filter((t) => t.status === 'completed').length;
    let total = own.length;
    const statuses = own.map((t) => t.status);
    for (const c of children) {
      if (!c._counts) continue;
      done += c._counts.done;
      total += c._counts.total;
      statuses.push(c.status);
    }
    const hasStructure = total > 0;
    let status;
    if (item.statusOverride) status = item.statusOverride;
    else if (hasStructure) status = statuses.every((x) => x === 'completed') ? 'completed' : statuses.some((x) => x !== 'not-started') ? 'in-progress' : 'not-started';
    else if (kind === 'subgoal' && item.measure?.total > 0) {
      const f = Math.min(1, item.measure.done / item.measure.total);
      done = f;
      total = 1;
      status = f >= 1 ? 'completed' : f > 0 ? 'in-progress' : 'not-started';
    } else status = 'not-started';
    let counts = total > 0 ? { done, total } : null;
    if (!hasStructure && item.statusOverride === 'completed' && !(kind === 'subgoal' && item.measure)) counts = { done: 1, total: 1 };
    const time = (minutes.get(item.id) || 0) + own.reduce((m, t) => m + (minutes.get(t.id) || 0), 0) + children.reduce((m, c) => m + (c.minutesLogged || 0), 0);
    const out = compact({
      id: item.id,
      title: item.title,
      status,
      progressPct: counts ? Math.round((counts.done / counts.total) * 100) : undefined,
      description: item.description,
      importance: item.importance,
      tags: item.tags?.length ? item.tags : undefined,
      targetDate: item.targetDate,
      measure: item.measure,
      statusOverride: item.statusOverride,
      dependsOn: item.dependsOn?.map((d) => ({ id: d, title: (kind === 'goal' ? goalTitle : subTitle).get(d) || d })),
      minutesLogged: time || undefined,
      attachments: item.attachments,
      tasks: own.length
        ? own.map((t) => compact({ id: t.id, title: t.title, status: t.status, dueDate: t.dueDate, note: t.note, completedAt: t.completedAt }))
        : undefined,
      subGoals: children.length ? children : undefined,
    });
    Object.defineProperty(out, '_counts', { value: counts, enumerable: false });
    return out;
  };

  const habits = doc?.['goals-habits']?.state?.habits || [];
  const hobbies = doc?.['goals-hobbies']?.state?.hobbies || [];
  const goals = (s.goals || [])
    .filter((g) => !goalId || g.id === goalId)
    .map((g) => {
      const top = subGoals
        .filter((x) => x.goalId === g.id && (!x.parentId || !existing.has(x.parentId)))
        .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
        .map(node);
      const n = finish(g, [], top, 'goal');
      const placed = g.pathId && g.priority !== undefined && paths.some((p) => p.id === g.pathId);
      return {
        pathId: placed ? g.pathId : null,
        position: placed ? g.priority : null,
        node: compact({ ...n, linkedHabits: habits.filter((h) => h.linkedGoalId === g.id).map((h) => h.name), linkedHobbies: hobbies.filter((h) => h.linkedGoalId === g.id).map((h) => h.name), completedAt: g.completedAt }),
      };
    })
    .filter((x) => includeCompleted || x.node.status !== 'completed');

  const onPath = (pid) =>
    goals
      .filter((x) => x.pathId === pid)
      .sort((a, b) => a.position - b.position)
      .map((x, i) => ({ position: i + 1, ...x.node }));
  return {
    note:
      'Goal → sub-goals (nested) → tasks. status and progressPct are derived like the app (task-count weighted; statusOverride wins; a measure counts only on a sub-goal with nothing beneath). ' +
      'position = order on its path (1 = first). Goals on no path are "unplaced". Use the ids with the goals_* change tools.',
    paths: [...paths].sort((a, b) => a.order - b.order).map((p) => ({ id: p.id, name: p.name, icon: p.icon, goals: onPath(p.id) })),
    unplacedGoals: goals.filter((x) => !x.pathId).map((x) => x.node),
  };
}

module.exports = {
  addFiles,
  findFile,
  findGoal,
  STATUSES,
  IMPORTANCE,
  outline,
  createPath,
  updatePath,
  deletePath,
  createGoal: (data, input) => ({ created: createGoal(data, input) }),
  updateGoal,
  deleteGoal,
  addLink,
  removeAttachment,
  createSubGoal: (data, input) => ({ created: createSubGoal(data, input) }),
  updateSubGoal,
  deleteSubGoal,
  createTask: (data, input) => ({ created: createTask(data, input) }),
  updateTask,
  deleteTask,
  logTime,
  updateTime,
  deleteTime,
  convertGoal,
  saveHabit,
  deleteHabit,
  linkHabit,
  createPlan,
};
