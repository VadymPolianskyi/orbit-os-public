import { nanoid } from 'nanoid';
import { costsOf } from './hobbyCosts';
import type { ExperienceUnit, Hobby, HobbyBlocker, HobbyCost, HobbyExperience, HobbySchool, HobbySlot } from '../types';
import type { HobbyData } from '../store/hobbyStore';

// The hobby form keeps numbers as the text being typed; this turns them into a hobby and back.

/** A typed number above 0, or undefined for blank, zero, negative or nonsense. */
export function positive(text: string): number | undefined {
  const n = Number(text.trim().replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

export interface ExperienceRow { id: string; amount: string; unit: ExperienceUnit; when: string; note: string }
export interface BlockerRow { id: string; title: string; done: boolean; cost: string }
export interface SlotRow { id: string; day: number; time: string; minutes: string }

export interface HobbyDraft extends Omit<HobbyData, 'experience' | 'blockers' | 'slots' | 'rhythm' | 'monthlyCost' | 'costs' | 'school'> {
  costs: HobbyCost[]; // edited whole, in their own dialog
  school: Required<HobbySchool>;
  times: string;
  per: 'week' | 'month';
  minutes: string;
  experience: ExperienceRow[];
  blockers: BlockerRow[];
  slots: SlotRow[];
}

export const newExperienceRow = (): ExperienceRow => ({ id: nanoid(), amount: '', unit: 'lesson', when: '', note: '' });
export const newBlockerRow = (): BlockerRow => ({ id: nanoid(), title: '', done: false, cost: '' });
export const newSlotRow = (minutes: string): SlotRow => ({ id: nanoid(), day: 1, time: '', minutes });

export function toDraft(h: Hobby | HobbyData): HobbyDraft {
  const { rhythm, monthlyCost: _old, ...rest } = h;
  void _old; // costsOf reads it
  return {
    ...rest,
    costs: 'id' in h ? costsOf(h) : (h.costs ?? []),
    school: { name: '', program: '', link: '', contact: '', ...h.school },
    times: rhythm.times.toString(),
    per: rhythm.per,
    minutes: rhythm.minutes.toString(),
    experience: h.experience.map((e) => ({ id: e.id, amount: e.amount.toString(), unit: e.unit, when: e.when ?? '', note: e.note ?? '' })),
    blockers: h.blockers.map((b) => ({ id: b.id, title: b.title, done: b.done, cost: b.cost?.toString() ?? '' })),
    slots: h.slots.map((s) => ({ id: s.id, day: s.day, time: s.time ?? '', minutes: s.minutes.toString() })),
  };
}

const text = (s: string | undefined) => s?.trim() || undefined;

export function schoolFrom(s: HobbySchool): HobbySchool | undefined {
  const school = { name: text(s.name), program: text(s.program), link: text(s.link), contact: text(s.contact) };
  return Object.values(school).some(Boolean) ? school : undefined;
}

/** A typed address as a link that can be opened, or null: only http(s), "https://" optional. */
export function webLink(link: string | undefined): string | null {
  const typed = text(link);
  if (!typed) return null;
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(typed) ? typed : `https://${typed}`);
    return ['http:', 'https:'].includes(url.protocol) && url.hostname.includes('.') ? url.href : null;
  } catch {
    return null;
  }
}

/** Rows left blank are dropped; a blank frequency falls back to once, an hour. */
export function fromDraft(d: HobbyDraft): HobbyData {
  const minutes = positive(d.minutes) ?? 60;
  return {
    name: d.name.trim(),
    emoji: d.emoji,
    color: d.color,
    status: d.status,
    wish: d.wish,
    energy: d.energy,
    effort: d.effort,
    cost: d.cost,
    costs: d.costs.length > 0 ? d.costs : undefined,
    monthlyCost: undefined,
    school: schoolFrom(d.school),
    startsOn: d.status === 'return' || d.status === 'try' ? d.startsOn || undefined : undefined,
    later: (d.status === 'return' || d.status === 'try') && d.later && !d.startsOn ? true : undefined,
    health: d.health,
    together: d.together,
    rhythm: { times: positive(d.times) ?? 1, per: d.per, minutes },
    slots: d.slots.map((s): HobbySlot => ({ id: s.id, day: s.day, time: text(s.time), minutes: positive(s.minutes) ?? minutes })),
    experience: d.experience.flatMap((e): HobbyExperience[] => {
      const amount = positive(e.amount);
      return amount === undefined ? [] : [{ id: e.id, amount, unit: e.unit, when: text(e.when), note: text(e.note) }];
    }),
    blockers: d.blockers.flatMap((b): HobbyBlocker[] => {
      const title = text(b.title);
      return title === undefined ? [] : [{ id: b.id, title, done: b.done, cost: positive(b.cost) }];
    }),
    level: text(d.level),
    target: text(d.target),
    notes: text(d.notes),
    linkedGoalId: d.linkedGoalId || undefined,
  };
}
