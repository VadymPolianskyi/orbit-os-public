import type { BodyEntry, Gender, Profile } from '../types';

/** What Saúde needs for dose personalisation — see root CLAUDE.md § 8. Every field is optional. */
export interface BodyProfileSnapshot {
  weightKg?: number;
  weightDate?: string; // YYYY-MM-DD of the entry the weight came from
  heightCm?: number;
  birthYear?: number;
  gender?: Gender;
  bodyFatPct?: number;
}

function latestWith(entries: BodyEntry[], key: 'weight' | 'bodyFat'): BodyEntry | undefined {
  let best: BodyEntry | undefined;
  for (const e of entries) {
    const v = e[key];
    if (typeof v !== 'number' || !Number.isFinite(v) || v <= 0) continue;
    if (!best || e.date > best.date) best = e;
  }
  return best;
}

/**
 * Latest weight and latest body fat (each from the most recent entry that has it — they
 * can come from different days), plus height/birth year/gender from the Profile. Unset or
 * zero values are left out rather than sent as 0 (the Profile's default height is 0).
 */
export function buildBodyProfile(entries: BodyEntry[], profile: Profile): BodyProfileSnapshot {
  const out: BodyProfileSnapshot = {};
  const w = latestWith(entries, 'weight');
  if (w) {
    out.weightKg = w.weight;
    out.weightDate = w.date;
  }
  const bf = latestWith(entries, 'bodyFat');
  if (bf) out.bodyFatPct = bf.bodyFat;
  if (profile.height > 0) out.heightCm = profile.height;
  if (profile.birthYear) out.birthYear = profile.birthYear;
  if (profile.gender === 'male' || profile.gender === 'female') out.gender = profile.gender;
  return out;
}
