// Big plans ("build a house"): the document side of the finance_project* tools. The shapes are
// finance-tracker/src/types/projects.ts and the sums a port of its projectSelectors.ts: keep them
// in step. Plans are separate from the budget: nothing here touches finance-entries.
const { InputError, st, cents, reais, round, compact, sum, newId, slice, byId, patch, need, positive } = require('./lib');

const NOTE =
  'Big plans keep their own costs and payments, apart from the monthly budget: none of this is in finance_month or finance_budget. ' +
  'forecast = paid + stillToPay; reserve = reservePct of what is still to pay; total = forecast + reserve; left = budget - total. BRL.';

const idx = (ym) => Number(ym.slice(0, 4)) * 12 + Number(ym.slice(5, 7)) - 1;
const fromIdx = (i) => `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`;

const projectsOf = (data) => slice(data, 'finance-projects', { projects: [] }).projects;
const findProject = (data, id) => byId(st(data, 'finance-projects').projects, id, 'plan', 'finance_projects');
const findStage = (p, id) => byId(p.stages, id, 'stage in this plan', 'finance_projects');
/** Where notes, lists, links and files go: the stage, or the plan itself. */
const holderOf = (p, stageId) => (stageId ? findStage(p, stageId) : p);

// ── Sums ──

function costMoney(c) {
  const paid = sum(c.payments || [], (x) => x.amount);
  const remaining = c.settled ? 0 : Math.max(0, c.estimate - paid);
  return { estimate: c.estimate, paid, remaining, forecast: paid + remaining };
}
function sumMoney(costs) {
  const all = costs.map(costMoney);
  return Object.fromEntries(['estimate', 'paid', 'remaining', 'forecast'].map((k) => [k, sum(all, (m) => m[k])]));
}
function projectMoney(p) {
  const m = sumMoney(p.stages.flatMap((s) => s.costs));
  const reserve = Math.round((m.remaining * (p.reservePct || 0)) / 100);
  const total = m.forecast + reserve;
  return { ...m, reserve, total, left: p.budget ? p.budget - total : undefined };
}
const moneyBRL = (m) =>
  compact({ estimateBRL: reais(m.estimate), paidBRL: reais(m.paid), stillToPayBRL: reais(m.remaining), forecastBRL: reais(m.forecast), reserveBRL: reais(m.reserve), totalBRL: reais(m.total), leftBRL: reais(m.left) });

function timing(s, now) {
  if (s.status === 'done') return 'done';
  if (s.end && s.end < now) return 'late';
  if (s.status === 'doing') return 'doing';
  if (!s.start) return 'no dates';
  return s.start < now ? 'should have started' : 'planned';
}
function progress(p) {
  const one = (s) => {
    if (s.status === 'done') return 1;
    const items = s.lists.filter((l) => l.kind === 'check').flatMap((l) => l.items);
    return items.length ? items.filter((i) => i.done).length / items.length : 0;
  };
  return p.stages.length ? sum(p.stages, one) / p.stages.length : 0;
}
function byMonth(p, now) {
  const months = {};
  let undated = 0;
  const at = (ym) => (months[ym] ||= { paid: 0, toPay: 0 });
  for (const s of p.stages) {
    for (const c of s.costs) {
      for (const x of c.payments) at(x.date.slice(0, 7)).paid += x.amount;
      const { remaining } = costMoney(c);
      if (!remaining) continue;
      if (c.month) at(c.month < now ? now : c.month).toPay += remaining;
      else if (s.start && s.end) {
        const from = Math.max(idx(s.start), idx(now));
        const n = Math.max(1, idx(s.end) - from + 1);
        const share = Math.floor(remaining / n);
        for (let i = 0; i < n; i++) at(fromIdx(from + i)).toPay += i === n - 1 ? remaining - share * (n - 1) : share;
      } else undated += remaining;
    }
  }
  return { months, undated };
}

// ── Reading ──

const contentView = (h) => ({
  notes: h.notes,
  lists: h.lists,
  links: h.links,
  files: h.files.map(({ id, name, mime, caption, createdAt, addedBy }) => compact({ fileId: id, name, mime, caption, createdAt, addedBy })),
});
const costView = (c) =>
  compact({
    id: c.id, name: c.name, ...moneyBRL(costMoney(c)), month: c.month, place: c.place, sourceId: c.sourceId, note: c.note, settled: c.settled,
    payments: c.payments.map((x) => compact({ id: x.id, date: x.date, amountBRL: reais(x.amount), sourceId: x.sourceId, note: x.note })),
  });
const stageView = (s, now) =>
  compact({ id: s.id, name: s.name, start: s.start, end: s.end, status: s.status, timing: timing(s, now), description: s.description, money: moneyBRL(sumMoney(s.costs)), costs: s.costs.map(costView), ...contentView(s) });

function projectSummary(p, now) {
  const dated = p.stages.filter((s) => s.start && s.end);
  return compact({
    id: p.id, name: p.name, icon: p.icon, archived: p.archived,
    start: dated.map((s) => s.start).sort()[0], end: dated.map((s) => s.end).sort().at(-1),
    progressPct: round(progress(p) * 100, 0), budgetBRL: reais(p.budget), money: moneyBRL(projectMoney(p)),
    stages: p.stages.map((s) => compact({ id: s.id, name: s.name, start: s.start, end: s.end, timing: timing(s, now) })),
  });
}

/** finance-tracker's HOUSE_PARTS (types/projects.ts), in building order: keep in step. */
const HOUSE_PARTS = [
  'land', 'design', 'permits', 'site', 'foundation', 'structure', 'walls', 'roof', 'windows', 'utilities',
  'climate', 'veranda', 'finish', 'driveway', 'fence', 'furniture', 'garden', 'carport', 'pool',
];
/** The house drawing's parts with the stage that builds each; undefined when the plan has no drawing. */
const houseView = (p) =>
  p.house &&
  HOUSE_PARTS.flatMap((part) => {
    const row = p.house.find((r) => r.id === part);
    const s = row && p.stages.find((x) => x.id === row.stageId);
    return s ? [compact({ part, stageId: s.id, stage: s.name, start: s.start, end: s.end, status: s.status })] : [];
  });

function projectsView(data, { projectId }, now) {
  const all = st(data, 'finance-projects').projects || [];
  if (!projectId) return { note: NOTE, plans: all.map((p) => projectSummary(p, now)) };
  const p = findProject(data, projectId);
  const { months, undated } = byMonth(p, now);
  return {
    note: NOTE,
    plan: {
      ...projectSummary(p, now),
      description: p.description, reservePct: p.reservePct, coverFileId: p.coverFileId,
      sources: p.sources.map((s) => compact({ id: s.id, name: s.name, amountBRL: reais(s.amount), note: s.note })),
      ...contentView(p),
      house: houseView(p),
      stages: p.stages.map((s) => stageView(s, now)),
      byMonth: Object.keys(months).sort().map((ym) => ({ month: ym, paidBRL: reais(months[ym].paid), toPayBRL: reais(months[ym].toPay) })),
      noMonthYetBRL: reais(undated),
    },
  };
}

// ── Writing ──

const webUrl = (raw) => {
  let u;
  try {
    u = new URL(raw);
  } catch {
    throw new InputError(`"${raw}" is not a web address`);
  }
  if (!['http:', 'https:'].includes(u.protocol)) throw new InputError('links must start with http:// or https://');
  return u.href;
};
const newItem = (i) => compact({ id: newId(), text: i.text, done: i.done || undefined, due: i.due });

/** Adds notes, lists (or items to a list that has `listId`) and links to a plan or a stage. */
function addInto(holder, { notes = [], lists = [], links = [] }, { date, by }) {
  for (const n of notes) holder.notes.push(compact({ id: newId(), title: n.title, text: n.text, createdAt: date, addedBy: by }));
  for (const l of lists) {
    const items = (l.items || []).map(newItem);
    if (l.listId) byId(holder.lists, l.listId, 'list there', 'finance_projects').items.push(...items);
    else {
      if (!l.name) throw new InputError('a new list needs a name');
      holder.lists.push({ id: newId(), name: l.name, kind: l.kind || 'check', items });
    }
  }
  for (const l of links) {
    const url = webUrl(l.url);
    holder.links.push({ id: newId(), url, title: l.title || new URL(url).hostname.replace(/^www\./, '') });
  }
}

function resolveSource(p, a) {
  if (a.sourceId) byId(p.sources, a.sourceId, 'money source in this plan', 'finance_projects');
  if (!a.sourceName) return a.sourceId;
  const same = p.sources.find((s) => s.name.toLowerCase() === a.sourceName.toLowerCase());
  if (same) return same.id;
  const s = { id: newId(), name: a.sourceName };
  p.sources.push(s);
  return s.id;
}

function saveCostInto(p, stage, a) {
  const fields = { name: a.name, month: a.month, place: a.place, note: a.note, sourceId: resolveSource(p, a), estimate: a.estimateBRL === undefined ? undefined : cents(a.estimateBRL) };
  if (a.settled !== undefined) fields.settled = a.settled || null;
  if (a.costId) return patch(byId(stage.costs, a.costId, 'cost in this stage', 'finance_projects'), fields, ['name', 'estimate']);
  need(a, ['name', 'estimateBRL'], 'cost');
  const cost = patch({ id: newId(), payments: [] }, fields);
  stage.costs.push(cost);
  return cost;
}

function saveStageInto(p, a, ctx) {
  let stage;
  if (a.stageId) stage = findStage(p, a.stageId);
  else {
    need(a, ['name'], 'stage');
    stage = { id: newId(), status: 'planned', costs: [], notes: [], lists: [], links: [], files: [] };
    p.stages.push(stage);
  }
  // One month given for a stage without dates is both its start and its end.
  const start = a.start === undefined && !stage.start ? a.end : a.start;
  const end = a.end === undefined && !stage.end ? a.start : a.end;
  patch(stage, { name: a.name, start, end, status: a.status, description: a.description }, ['name', 'status']);
  if (!stage.start !== !stage.end) throw new InputError('a stage has both a start and an end month, or neither');
  if (stage.start && stage.start > stage.end) throw new InputError(`"${stage.name}" would end (${stage.end}) before it starts (${stage.start})`);
  for (const c of a.costs || []) saveCostInto(p, stage, c);
  addInto(stage, a, ctx);
  return stage;
}

function saveProject(data, a, ctx) {
  const list = projectsOf(data);
  let p;
  if (a.projectId) p = findProject(data, a.projectId);
  else {
    need(a, ['name'], 'plan');
    p = { id: newId(), color: '#2563eb', icon: '🏠', createdAt: ctx.date, sources: [], stages: [], notes: [], lists: [], links: [], files: [] };
    list.push(p);
  }
  if (a.coverFileId) byId([...p.files, ...p.stages.flatMap((s) => s.files)], a.coverFileId, 'file in this plan', 'finance_projects');
  patch(
    p,
    {
      name: a.name, icon: a.icon, color: a.color, description: a.description, reservePct: a.reservePct, coverFileId: a.coverFileId,
      budget: a.budgetBRL === undefined || a.budgetBRL === null ? a.budgetBRL : cents(a.budgetBRL),
      archived: a.archived === undefined ? undefined : a.archived || null,
    },
    ['name', 'icon', 'color']
  );
  for (const s of a.sources || []) {
    const fields = { name: s.name, note: s.note, amount: s.amountBRL === undefined || s.amountBRL === null ? s.amountBRL : cents(s.amountBRL) };
    if (s.sourceId) patch(byId(p.sources, s.sourceId, 'money source in this plan', 'finance_projects'), fields, ['name']);
    else {
      need(s, ['name'], 'money source');
      p.sources.push(patch({ id: newId() }, fields));
    }
  }
  for (const s of a.stages || []) saveStageInto(p, s, ctx);
  addInto(p, a, ctx);
  return { plan: projectSummary(p, ctx.date.slice(0, 7)) };
}

function saveStage(data, a, ctx) {
  const p = findProject(data, a.projectId);
  return { stage: stageView(saveStageInto(p, a, ctx), ctx.date.slice(0, 7)), planMoney: moneyBRL(projectMoney(p)) };
}

/** Links parts of the house drawing to stages; stageId null takes a part out. The rest is kept. */
function saveHouse(data, { projectId, parts }) {
  const p = findProject(data, projectId);
  const rows = new Map((p.house || []).map((r) => [r.id, r]));
  for (const { part, stageId } of parts) {
    if (stageId === null) rows.delete(part);
    else rows.set(part, { id: part, stageId: findStage(p, stageId).id });
  }
  p.house = HOUSE_PARTS.filter((x) => rows.has(x)).map((x) => rows.get(x));
  return { house: houseView(p) };
}

function findCost(p, costId) {
  for (const stage of p.stages) {
    const cost = stage.costs.find((c) => c.id === costId);
    if (cost) return { stage, cost };
  }
  throw new InputError(`no cost with id "${costId}" in this plan (finance_projects lists them)`);
}

function saveCost(data, a) {
  const p = findProject(data, a.projectId);
  let stage;
  if (a.costId) {
    const found = findCost(p, a.costId);
    stage = found.stage;
    if (a.stageId && a.stageId !== stage.id) {
      const to = findStage(p, a.stageId);
      stage.costs = stage.costs.filter((c) => c.id !== a.costId);
      to.costs.push(found.cost);
      stage = to;
    }
  } else {
    need(a, ['stageId'], 'cost');
    stage = findStage(p, a.stageId);
  }
  return { stage: stage.name, cost: costView(saveCostInto(p, stage, a)), planMoney: moneyBRL(projectMoney(p)) };
}

function payCost(data, a, ctx) {
  const p = findProject(data, a.projectId);
  const { cost } = findCost(p, a.costId);
  const sourceId = resolveSource(p, a);
  cost.payments.push(compact({ id: newId(), date: a.date || ctx.date, amount: positive(a.amountBRL), sourceId, note: a.note }));
  if (a.settled !== undefined) patch(cost, { settled: a.settled || null });
  return { cost: costView(cost), planMoney: moneyBRL(projectMoney(p)) };
}

function addContent(data, a, ctx) {
  const holder = holderOf(findProject(data, a.projectId), a.stageId);
  addInto(holder, a, ctx);
  return { in: holder.name, ...contentView(holder) };
}

const HOLDER_LIST = { note: 'notes', list: 'lists', link: 'links', file: 'files' };

/** Finds a row by id anywhere in the plan: [the array it is in, its index]. */
function locate(p, kind, id) {
  const holders = [p, ...p.stages];
  const lists =
    kind === 'stage' ? [p.stages]
    : kind === 'source' ? [p.sources]
    : kind === 'cost' ? p.stages.map((s) => s.costs)
    : kind === 'payment' ? p.stages.flatMap((s) => s.costs.map((c) => c.payments))
    : kind === 'item' ? holders.flatMap((h) => h.lists.map((l) => l.items))
    : holders.map((h) => h[HOLDER_LIST[kind]]);
  for (const list of lists) {
    const i = list.findIndex((x) => x.id === id);
    if (i !== -1) return [list, i];
  }
  throw new InputError(`no ${kind} with id "${id}" in this plan (finance_projects lists them)`);
}

const EDITABLE = {
  note: { fields: ['title', 'text'], required: ['text'] },
  list: { fields: ['name'], required: ['name'] },
  item: { fields: ['text', 'due', 'done'], required: ['text'] },
  link: { fields: ['title', 'url'], required: ['title', 'url'] },
  file: { fields: ['name', 'caption'], required: ['name'] },
};

function updateItem(data, { projectId, kind, id, ...changes }) {
  const p = findProject(data, projectId);
  const [list, i] = locate(p, kind, id);
  const { fields, required } = EDITABLE[kind];
  const wrong = Object.keys(changes).filter((k) => changes[k] !== undefined && !fields.includes(k));
  if (wrong.length) throw new InputError(`a ${kind} has no ${wrong.join(', ')} (only ${fields.join(', ')})`);
  if (changes.url) changes.url = webUrl(changes.url);
  if (changes.done === false) changes.done = null;
  return { [kind]: patch(list[i], changes, required) };
}

const filesIn = (x) => [...(x.files || []), ...(x.stages || []).flatMap((s) => s.files)].map((f) => f.id);

/** Removes a row; `fileIds` are the files nothing shows anymore (the caller puts them in the trash). */
function deleteItem(data, { projectId, kind, id }) {
  const p = findProject(data, projectId);
  if (kind === 'plan') {
    const s = slice(data, 'finance-projects', { projects: [] });
    s.projects = s.projects.filter((x) => x.id !== p.id);
    return { deleted: p.name, fileIds: filesIn(p) };
  }
  const [list, i] = locate(p, kind, id);
  const [gone] = list.splice(i, 1);
  if (kind === 'source') {
    for (const c of p.stages.flatMap((s) => s.costs)) for (const x of [c, ...c.payments]) if (x.sourceId === id) delete x.sourceId;
  }
  const fileIds = kind === 'file' ? [id] : kind === 'stage' ? filesIn(gone) : [];
  if (fileIds.includes(p.coverFileId)) delete p.coverFileId;
  return { deleted: gone.name || gone.title || gone.text || kind, fileIds };
}

/** Rows for uploaded files; `saved` is what sync-server answered for each. */
function addFiles(data, { projectId, stageId }, saved, { date, by }) {
  const holder = holderOf(findProject(data, projectId), stageId);
  const rows = saved.map((f) => compact({ id: f.id, name: f.name, mime: f.mime, size: f.size, caption: f.caption, createdAt: date, addedBy: by }));
  holder.files.push(...rows);
  return { attachedTo: holder.name, files: rows.map((r) => compact({ fileId: r.id, name: r.name, mime: r.mime, caption: r.caption })) };
}

function findFile(data, { projectId, fileId }) {
  const [list, i] = locate(findProject(data, projectId), 'file', fileId);
  return list[i];
}

module.exports = {
  projectsView, saveProject, saveStage, saveHouse, saveCost, payCost, addContent, updateItem, deleteItem, addFiles, findFile, findProject, holderOf,
  EDITABLE, HOUSE_PARTS,
};
