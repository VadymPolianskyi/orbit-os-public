import type { BodySnapshot, Person } from '../types';

const KEYS = ['weightKg', 'weightDate', 'heightCm', 'birthYear', 'gender', 'bodyFatPct'] as const;

/** Validate a fitness `body-profile` payload; unknown/invalid fields are dropped. */
export function parseBodyProfile(raw: unknown): BodySnapshot | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const out: BodySnapshot = {};
  for (const k of ['weightKg', 'heightCm', 'birthYear', 'bodyFatPct'] as const) {
    const v = r[k];
    if (typeof v === 'number' && Number.isFinite(v) && v > 0) out[k] = v;
  }
  if (typeof r.weightDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.weightDate)) out.weightDate = r.weightDate;
  if (r.gender === 'male' || r.gender === 'female') out.gender = r.gender;
  return out;
}

/** Only the fields that differ from what the person already has — nothing to write when equal. */
export function bodyChanges(person: Person, incoming: BodySnapshot): Partial<BodySnapshot> {
  const out: Partial<BodySnapshot> = {};
  for (const k of KEYS) {
    const v = incoming[k];
    if (v !== undefined && v !== person[k]) (out as Record<string, unknown>)[k] = v;
  }
  return out;
}
