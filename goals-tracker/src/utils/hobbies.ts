import { costPerMonth } from './hobbyCosts';
import type { HealthArea, Hobby, HobbyLimits, HobbySession, HobbyStatus, HobbyWeights, PriorityFactor } from '../types';

// The arithmetic behind the Hobbies page: how much room the hobbies take, which health areas
// they cover, and which one to take up next. All pure.

export const HOBBY_STATUSES: HobbyStatus[] = ['active', 'return', 'try', 'past'];
export const HEALTH_AREAS: HealthArea[] = ['strength', 'cardio', 'flexibility', 'coordination', 'mind'];
export const PRIORITY_FACTORS: PriorityFactor[] = ['wish', 'health', 'together', 'ease', 'cheap', 'ready'];

const WEEKS_PER_MONTH = 52 / 12;

/** Fixed slots say it exactly; without any, the rhythm ("2× a month") does. */
export function sessionsPerWeek(h: Hobby): number {
  if (h.slots.length > 0) return h.slots.length;
  return h.rhythm.per === 'week' ? h.rhythm.times : h.rhythm.times / WEEKS_PER_MONTH;
}

export function weeklyMinutes(h: Hobby): number {
  if (h.slots.length > 0) return h.slots.reduce((sum, s) => sum + s.minutes, 0);
  return sessionsPerWeek(h) * h.rhythm.minutes;
}

/** How many times a month it's meant to happen, for "3 of 9 this month". */
export const plannedPerMonth = (h: Hobby): number => Math.max(1, Math.round(sessionsPerWeek(h) * WEEKS_PER_MONTH));

/**
 * What fully covers a health area in a week: level × sessions = 6, i.e. two sessions of
 * something that helps it a lot. A rule of thumb for comparing hobbies, not medical advice.
 */
const FULL_DOSE = 6;

export type HealthCoverage = Record<HealthArea, number>; // 0–1 each

export function healthCoverage(hobbies: Hobby[]): HealthCoverage {
  const out = {} as HealthCoverage;
  for (const area of HEALTH_AREAS) {
    const dose = hobbies.reduce((sum, h) => sum + (h.health[area] ?? 0) * sessionsPerWeek(h), 0);
    out[area] = Math.min(1, dose / FULL_DOSE);
  }
  return out;
}

export interface HobbyMix {
  energy: number; // % — over 100 means more than there is
  minutes: number; // a week
  monthlyCost: number; // BRL
  health: HealthCoverage;
}

export function mixOf(hobbies: Hobby[], today: string): HobbyMix {
  return {
    energy: hobbies.reduce((sum, h) => sum + h.energy, 0),
    minutes: Math.round(hobbies.reduce((sum, h) => sum + weeklyMinutes(h), 0)),
    monthlyCost: hobbies.reduce((sum, h) => sum + costPerMonth(h, today), 0),
    health: healthCoverage(hobbies),
  };
}

export type Limit = 'energy' | 'time' | 'money';

/** Which of the person's limits this mix goes over. A limit that isn't set can't be broken. */
export function brokenLimits(mix: HobbyMix, limits: HobbyLimits): Limit[] {
  const out: Limit[] = [];
  if (mix.energy > 100) out.push('energy');
  if (limits.weeklyHours !== undefined && mix.minutes > limits.weeklyHours * 60) out.push('time');
  if (limits.monthlyBudget !== undefined && mix.monthlyCost > limits.monthlyBudget) out.push('money');
  return out;
}

export const openBlockers = (h: Hobby) => h.blockers.filter((b) => !b.done);

/** What it still costs to get started: the price of the blockers left. */
export const startCost = (h: Hobby): number => openBlockers(h).reduce((sum, b) => sum + (b.cost ?? 0), 0);

// ── What next ────────────────────────────────────────────────────────────────

export interface RankedHobby {
  hobby: Hobby;
  score: number; // 0–100
  parts: Record<PriorityFactor, number>; // 0–1 each, before weights
  fills: HealthArea[]; // areas it helps that the current hobbies leave under half covered
}

/** Each factor from 0 (against it) to 1 (for it), given what the current hobbies already cover. */
export function priorityParts(h: Hobby, covered: HealthCoverage): Record<PriorityFactor, number> {
  const gaps = HEALTH_AREAS.map((a) => ({ gap: 1 - covered[a], level: (h.health[a] ?? 0) / 3 }));
  const totalGap = gaps.reduce((sum, g) => sum + g.gap, 0);
  // Everything covered already: any help counts the same.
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

export function rankHobbies(hobbies: Hobby[], weights: HobbyWeights): RankedHobby[] {
  const covered = healthCoverage(hobbies.filter((h) => h.status === 'active'));
  const total = PRIORITY_FACTORS.reduce((sum, f) => sum + weights[f], 0);
  return hobbies
    .filter((h) => (h.status === 'return' || h.status === 'try') && !h.later)
    .map((hobby) => {
      const parts = priorityParts(hobby, covered);
      // With every weight at 0 nothing is preferred, so they all count the same.
      const sum = PRIORITY_FACTORS.reduce((s, f) => s + parts[f] * (total > 0 ? weights[f] : 1), 0);
      return {
        hobby,
        parts,
        score: Math.round((sum / (total > 0 ? total : PRIORITY_FACTORS.length)) * 100),
        fills: HEALTH_AREAS.filter((a) => (hobby.health[a] ?? 0) >= 2 && covered[a] < 0.5),
      };
    })
    .sort((a, b) => b.score - a.score || a.hobby.name.localeCompare(b.hobby.name));
}

// ── Practice ─────────────────────────────────────────────────────────────────

export interface Practice {
  thisMonth: number;
  total: number;
  last: string | null; // YYYY-MM-DD
}

export function practiceOf(hobbyId: string, sessions: HobbySession[], today: string): Practice {
  const own = sessions.filter((s) => s.hobbyId === hobbyId);
  return {
    thisMonth: own.filter((s) => s.date.slice(0, 7) === today.slice(0, 7)).length,
    total: own.length,
    last: own.reduce<string | null>((max, s) => (max === null || s.date > max ? s.date : max), null),
  };
}

// ── Week ─────────────────────────────────────────────────────────────────────

export interface WeekDay {
  day: number; // Date.getDay
  items: { hobby: Hobby; slotId: string; time?: string; minutes: number }[];
  minutes: number;
}

/** Monday to Sunday, each day's slots by time; those with no time go last. */
export function weekPlan(hobbies: Hobby[]): WeekDay[] {
  return [1, 2, 3, 4, 5, 6, 0].map((day) => {
    const items = hobbies
      .flatMap((hobby) => hobby.slots.filter((s) => s.day === day).map((s) => ({ hobby, slotId: s.id, time: s.time, minutes: s.minutes })))
      .sort((a, b) => (a.time ?? '99').localeCompare(b.time ?? '99') || a.hobby.name.localeCompare(b.hobby.name));
    return { day, items, minutes: items.reduce((sum, i) => sum + i.minutes, 0) };
  });
}
