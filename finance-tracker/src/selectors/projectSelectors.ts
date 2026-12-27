import type { Project, ProjectCost, ProjectFile, ProjectListItem, ProjectStage, Ym } from '../types/projects';

// Everything a big plan's screens show, computed from its rows (pages/Projects.tsx,
// pages/ProjectDetail.tsx). mcp-server/financeProjects.js has a port of these rules.

export const ymIndex = (ym: Ym): number => Number(ym.slice(0, 4)) * 12 + Number(ym.slice(5, 7)) - 1;
export const ymFromIndex = (i: number): Ym => `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`;
export const addMonths = (ym: Ym, n: number): Ym => ymFromIndex(ymIndex(ym) + n);

export interface Money {
  estimate: number;
  paid: number;
  remaining: number;
  /** What it will cost in the end: paid + remaining. */
  forecast: number;
}

export function costMoney(c: ProjectCost): Money {
  const paid = c.payments.reduce((s, p) => s + p.amount, 0);
  const remaining = c.settled ? 0 : Math.max(0, c.estimate - paid);
  return { estimate: c.estimate, paid, remaining, forecast: paid + remaining };
}

export function sumMoney(costs: ProjectCost[]): Money {
  return costs.map(costMoney).reduce(
    (a, m) => ({
      estimate: a.estimate + m.estimate,
      paid: a.paid + m.paid,
      remaining: a.remaining + m.remaining,
      forecast: a.forecast + m.forecast,
    }),
    { estimate: 0, paid: 0, remaining: 0, forecast: 0 }
  );
}

export interface ProjectMoney extends Money {
  /** Still to be kept for surprises: a share of what is not paid yet. */
  reserve: number;
  /** forecast + reserve: compare this with the budget. */
  total: number;
  /** budget − total; undefined without a budget. */
  left?: number;
}

export function projectMoney(p: Project): ProjectMoney {
  const m = sumMoney(p.stages.flatMap((s) => s.costs));
  const reserve = Math.round((m.remaining * (p.reservePct ?? 0)) / 100);
  const total = m.forecast + reserve;
  return { ...m, reserve, total, ...(p.budget ? { left: p.budget - total } : {}) };
}

/** Dated stages by start (then end), undated ones after them, ties in the order they were added. */
export function sortedStages(p: Project): ProjectStage[] {
  return p.stages
    .map((s, i) => ({ s, i }))
    .sort((a, b) => {
      if (!a.s.start || !b.s.start) return a.s.start ? -1 : b.s.start ? 1 : a.i - b.i;
      return a.s.start.localeCompare(b.s.start) || (a.s.end ?? '').localeCompare(b.s.end ?? '') || a.i - b.i;
    })
    .map((x) => x.s);
}

export type StageTiming = 'done' | 'doing' | 'late' | 'startLate' | 'planned' | 'undated';

/** The stage's state against today: a stage past its end is late, one past its start should have begun. */
export function stageTiming(s: ProjectStage, now: Ym): StageTiming {
  if (s.status === 'done') return 'done';
  if (s.end && s.end < now) return 'late';
  if (s.status === 'doing') return 'doing';
  if (!s.start) return 'undated';
  return s.start < now ? 'startLate' : 'planned';
}

const checkItems = (lists: ProjectStage['lists']): ProjectListItem[] =>
  lists.filter((l) => l.kind === 'check').flatMap((l) => l.items);

export function checkProgress(content: { lists: ProjectStage['lists'] }): { done: number; total: number } {
  const items = checkItems(content.lists);
  return { done: items.filter((i) => i.done).length, total: items.length };
}

/** 0–1. Done is 1; otherwise its ticked items (a stage without a checklist counts only when done). */
export function stageProgress(s: ProjectStage): number {
  if (s.status === 'done') return 1;
  const { done, total } = checkProgress(s);
  return total ? done / total : 0;
}

/** Average of the stages, each weighing the same. */
export function projectProgress(p: Project): number {
  return p.stages.length ? p.stages.reduce((a, s) => a + stageProgress(s), 0) / p.stages.length : 0;
}

/** First and last month of anything dated in the plan; null when nothing is. */
export function projectRange(p: Project): { start: Ym; end: Ym } | null {
  const yms = p.stages.flatMap((s) => [
    ...(s.start && s.end ? [s.start, s.end] : []),
    ...s.costs.flatMap((c) => [...(c.month ? [c.month] : []), ...c.payments.map((x) => x.date.slice(0, 7))]),
  ]);
  if (!yms.length) return null;
  yms.sort();
  return { start: yms[0], end: yms[yms.length - 1] };
}

export interface MonthMoney {
  ym: Ym;
  paid: number;
  toPay: number;
}

/**
 * Money per month: payments on their date; what is still to pay in the cost's month, or spread
 * evenly over its stage's months. Nothing can be paid in the past, so whatever is still open
 * from earlier months falls on `now`. `undated` is what has no month at all.
 */
export function moneyByMonth(p: Project, now: Ym): { months: Map<Ym, MonthMoney>; undated: number } {
  const months = new Map<Ym, MonthMoney>();
  let undated = 0;
  const at = (ym: Ym) => {
    let m = months.get(ym);
    if (!m) months.set(ym, (m = { ym, paid: 0, toPay: 0 }));
    return m;
  };
  for (const s of p.stages) {
    for (const c of s.costs) {
      for (const x of c.payments) at(x.date.slice(0, 7)).paid += x.amount;
      const { remaining } = costMoney(c);
      if (!remaining) continue;
      if (c.month) {
        at(c.month < now ? now : c.month).toPay += remaining;
      } else if (s.start && s.end) {
        const from = Math.max(ymIndex(s.start), ymIndex(now));
        const n = Math.max(1, ymIndex(s.end) - from + 1);
        const share = Math.floor(remaining / n);
        for (let i = 0; i < n; i++) at(ymFromIndex(from + i)).toPay += i === n - 1 ? remaining - share * (n - 1) : share;
      } else undated += remaining;
    }
  }
  return { months, undated };
}

export interface SourceUse {
  id: string | null;
  used: number;
  /** Paid + still to pay from this source. */
  needed: number;
}

/** Per source (null = none chosen): a payment counts where it was paid from, the rest where the cost says. */
export function moneyBySource(p: Project): Map<string | null, SourceUse> {
  const known = new Set(p.sources.map((s) => s.id));
  const out = new Map<string | null, SourceUse>();
  const at = (raw: string | undefined) => {
    const id = raw && known.has(raw) ? raw : null;
    let u = out.get(id);
    if (!u) out.set(id, (u = { id, used: 0, needed: 0 }));
    return u;
  };
  for (const c of p.stages.flatMap((s) => s.costs)) {
    for (const x of c.payments) {
      const u = at(x.sourceId ?? c.sourceId);
      u.used += x.amount;
      u.needed += x.amount;
    }
    const { remaining } = costMoney(c);
    if (remaining) at(c.sourceId).needed += remaining;
  }
  return out;
}

export type NextStep =
  | { kind: 'task'; key: string; stageId?: string; listId: string; itemId: string; text: string; due?: string; late: boolean }
  | { kind: 'cost'; key: string; stageId: string; text: string; month?: Ym; amount: number; late: boolean }
  | { kind: 'start'; key: string; stageId: string; text: string; month: Ym; late: boolean };

/**
 * "What should I do now": open tasks that are due soon or belong to a stage under way, costs to
 * pay up to next month, and stages about to start. Late first, then by date, undated last.
 */
export function nextSteps(p: Project, today: string): NextStep[] {
  const now = today.slice(0, 7);
  const soon = addMonths(now, 1);
  const out: NextStep[] = [];
  const tasks = (content: { lists: ProjectStage['lists'] }, active: boolean, stageId?: string) => {
    for (const l of content.lists) {
      if (l.kind !== 'check') continue;
      for (const i of l.items) {
        if (i.done || !(active || (i.due && i.due.slice(0, 7) <= soon))) continue;
        out.push({ kind: 'task', key: i.id, stageId, listId: l.id, itemId: i.id, text: i.text, due: i.due, late: !!i.due && i.due < today });
      }
    }
  };
  tasks(p, true);
  for (const s of p.stages) {
    if (s.status !== 'done') {
      tasks(s, s.status === 'doing' || (!!s.start && s.start <= now), s.id);
      if (s.status === 'planned' && s.start && s.start <= soon) {
        out.push({ kind: 'start', key: `start-${s.id}`, stageId: s.id, text: s.name, month: s.start, late: s.start < now });
      }
    }
    for (const c of s.costs) {
      const { remaining } = costMoney(c);
      const month = c.month ?? s.end;
      if (!remaining || !month || month > soon) continue;
      out.push({ kind: 'cost', key: c.id, stageId: s.id, text: c.name, month, amount: remaining, late: month < now });
    }
  }
  const when = (n: NextStep) => (n.kind === 'task' ? n.due : `${n.month}-99`) ?? '9999';
  return out.sort((a, b) => Number(b.late) - Number(a.late) || when(a).localeCompare(when(b)));
}

/** The picture on the plan's card: the chosen one, else the newest image anywhere in it. */
export function coverFile(p: Project): ProjectFile | undefined {
  const images = [...p.files, ...p.stages.flatMap((s) => s.files)].filter((f) => f.mime.startsWith('image/'));
  return images.find((f) => f.id === p.coverFileId) ?? images.sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
}
