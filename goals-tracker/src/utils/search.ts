import type { RoadmapGoal } from './roadmapTree';
import type { Habit, Hobby } from '../types';
import { t as tr } from '../i18n';

// The index behind the ⌘K palette: every goal, sub-goal, task and habit as a flat,
// searchable list, each knowing where selecting it should take the user.

export type SearchKind = 'goal' | 'subgoal' | 'task' | 'habit' | 'hobby';

export interface SearchEntry {
  key: string;
  kind: SearchKind;
  id: string; // the thing itself
  title: string;
  context: string; // "Goal › Sub-goal" — where it lives
  icon: string;
  goalId?: string; // root goal (unset for habits and hobbies)
  focusId?: string; // what to open in the map: the entry itself for a sub-goal, its sub-goal for a task
}

export function buildSearchIndex(goals: RoadmapGoal[], habits: Habit[], hobbies: Hobby[] = []): SearchEntry[] {
  const out: SearchEntry[] = [];

  const walk = (goal: RoadmapGoal, nodes: RoadmapGoal['subGoals'], trail: string[]) => {
    for (const sg of nodes) {
      out.push({ key: `s:${sg.id}`, kind: 'subgoal', id: sg.id, title: sg.title, context: trail.join(' › '), icon: sg.icon ?? '📌', goalId: goal.id, focusId: sg.id });
      for (const t of sg.tasks) {
        out.push({ key: `t:${t.id}`, kind: 'task', id: t.id, title: t.title, context: [...trail, sg.title].join(' › '), icon: '✔️', goalId: goal.id, focusId: sg.id });
      }
      walk(goal, sg.subGoals, [...trail, sg.title]);
    }
  };

  for (const g of goals) {
    out.push({ key: `g:${g.id}`, kind: 'goal', id: g.id, title: g.title, context: '', icon: g.icon ?? '🎯', goalId: g.id });
    walk(g, g.subGoals, [g.title]);
  }
  for (const h of habits) {
    out.push({ key: `h:${h.id}`, kind: 'habit', id: h.id, title: h.name, context: h.type === 'avoid' ? tr('shared.search.habitAvoid') : tr('shared.kind.habit'), icon: h.emoji });
  }
  for (const h of hobbies) {
    out.push({ key: `y:${h.id}`, kind: 'hobby', id: h.id, title: h.name, context: tr(`hobbies.status.${h.status}`), icon: h.emoji });
  }
  return out;
}

/** 0 = no match. Whole title > starts with > a word starts with > contains > letters in order. */
export function scoreMatch(query: string, text: string): number {
  const q = query.trim().toLowerCase();
  if (!q) return 1;
  const t = text.toLowerCase();
  if (t === q) return 100;
  if (t.startsWith(q)) return 80;
  if (t.includes(` ${q}`)) return 60;
  if (t.includes(q)) return 40;
  let i = 0;
  for (const ch of t) if (ch === q[i]) i++;
  return i === q.length ? 10 : 0;
}

const KIND_ORDER: Record<SearchKind, number> = { goal: 0, subgoal: 1, task: 2, habit: 3, hobby: 4 };

/** Best matches first (title matters more than context); with no query, goals first in their given order. */
export function searchEntries(entries: SearchEntry[], query: string, limit = 30): SearchEntry[] {
  const q = query.trim();
  if (!q) return entries.filter((e) => e.kind === 'goal').slice(0, limit);
  return entries
    .map((e, i) => ({ e, i, score: Math.max(scoreMatch(q, e.title) * 2, scoreMatch(q, e.context)) }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || KIND_ORDER[a.e.kind] - KIND_ORDER[b.e.kind] || a.i - b.i)
    .slice(0, limit)
    .map((x) => x.e);
}
