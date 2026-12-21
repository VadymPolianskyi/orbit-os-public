import type { LessonSchedule, SpendingTemplate } from '../types';

export const ymStr = (year: number, month: number) => `${year}-${String(month).padStart(2, '0')}`;

/** How many times each weekday (0 = Sunday) falls in the month. */
export function weekdayCounts(year: number, month: number): number[] {
  const counts = [0, 0, 0, 0, 0, 0, 0];
  const days = new Date(year, month, 0).getDate();
  for (let d = 1; d <= days; d++) counts[new Date(year, month - 1, d).getDay()]++;
  return counts;
}

/** The price per lesson that month: the latest rate starting on or before it (else the earliest one). */
export function lessonRate(s: LessonSchedule, year: number, month: number): number {
  const key = ymStr(year, month);
  const sorted = [...s.rates].sort((a, b) => a.from.localeCompare(b.from));
  let rate = sorted[0]?.rate ?? 0;
  for (const r of sorted) if (r.from <= key) rate = r.rate;
  return rate;
}

export interface LessonPersonMonth {
  personId: string;
  name: string;
  scheduled: number; // lessons the weekdays give
  delta: number; // + extra / − skipped
  notes: string[];
  lessons: number; // scheduled + delta, never below 0
  amount: number; // centavos
}

export interface LessonMonth {
  rate: number;
  people: LessonPersonMonth[];
  lessons: number;
  total: number;
}

export function lessonMonth(s: LessonSchedule, year: number, month: number): LessonMonth {
  const rate = lessonRate(s, year, month);
  const counts = weekdayCounts(year, month);
  const adj = s.adjustments?.[ymStr(year, month)] ?? [];
  const people = s.people.map((p) => {
    const scheduled = p.weekdays.reduce((n, d) => n + counts[d], 0);
    const mine = adj.filter((a) => a.personId === p.personId);
    const delta = mine.reduce((n, a) => n + a.delta, 0);
    const lessons = Math.max(0, scheduled + delta);
    return { personId: p.personId, name: p.name, scheduled, delta, notes: mine.map((a) => a.note ?? '').filter(Boolean), lessons, amount: lessons * rate };
  });
  return { rate, people, lessons: people.reduce((n, p) => n + p.lessons, 0), total: people.reduce((n, p) => n + p.amount, 0) };
}

/** Adds `delta` lessons for one person in a month (merging into what's there); drops the row once it nets to zero. */
export function withAdjustment(s: LessonSchedule, year: number, month: number, personId: string, delta: number, note?: string): LessonSchedule {
  const key = ymStr(year, month);
  const list = [...(s.adjustments?.[key] ?? [])];
  const i = list.findIndex((a) => a.personId === personId);
  if (i >= 0) {
    const next = list[i].delta + delta;
    const notes = [list[i].note, note].filter(Boolean).join(' · ') || undefined;
    if (next === 0) list.splice(i, 1);
    else list[i] = { personId, delta: next, note: notes };
  } else if (delta !== 0) list.push({ personId, delta, note: note || undefined });
  const adjustments = { ...(s.adjustments ?? {}) };
  if (list.length) adjustments[key] = list;
  else delete adjustments[key];
  return { ...s, adjustments: Object.keys(adjustments).length ? adjustments : undefined };
}

/** Clears every adjustment of one month. */
export function withoutAdjustments(s: LessonSchedule, year: number, month: number): LessonSchedule {
  const adjustments = { ...(s.adjustments ?? {}) };
  delete adjustments[ymStr(year, month)];
  return { ...s, adjustments: Object.keys(adjustments).length ? adjustments : undefined };
}

export const isLessonTemplate = (t: Pick<SpendingTemplate, 'lessons'>) => !!t.lessons && t.lessons.people.length > 0;
