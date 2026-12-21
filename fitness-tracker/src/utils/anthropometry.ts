import type { BodyEntry, SkinfoldSite, Skinfolds } from '../types';
import { t } from '../i18n';

export const SKINFOLD_SITES: { key: SkinfoldSite; label: string }[] = [
  { key: 'triceps', get label() { return t('health.sf.triceps'); } },
  { key: 'midaxillary', get label() { return t('health.sf.mid'); } },
  { key: 'chest', get label() { return t('health.sf.chest'); } },
  { key: 'abdominal', get label() { return t('health.sf.abd'); } },
  { key: 'suprailiac', get label() { return t('health.sf.supra'); } },
  { key: 'subscapular', get label() { return t('health.sf.sub'); } },
  { key: 'thigh', get label() { return t('health.sf.thigh'); } },
];

const round = (n: number, digits = 2) => Number(n.toFixed(digits));

/** Total of every skinfold that was measured, in mm; undefined when none were. */
export function skinfoldSum(skinfolds?: Skinfolds): number | undefined {
  const values = Object.values(skinfolds ?? {}).filter((v): v is number => typeof v === 'number');
  return values.length ? round(values.reduce((a, b) => a + b, 0)) : undefined;
}

/** Fat mass in kg from weight and body-fat percentage. */
export function fatMassKg(weightKg: number, bodyFatPct: number): number {
  return round((weightKg * bodyFatPct) / 100);
}

/** Lean (fat-free) mass in kg. */
export function leanMassKg(weightKg: number, bodyFatPct: number): number {
  return round(weightKg - fatMassKg(weightKg, bodyFatPct));
}

export function waistHipRatio(waistCm: number, hipsCm: number): number {
  return round(waistCm / hipsCm);
}

/** Arm muscle area (AMB), cm²: (arm − π·triceps)² / 4π, with the triceps fold in cm. */
export function armMuscleArea(armCm: number, tricepsMm: number): number {
  const corrected = armCm - Math.PI * (tricepsMm / 10);
  return round((corrected * corrected) / (4 * Math.PI));
}

/** Arm fat area (AGB), cm²: arm·triceps / 2 − π·triceps² / 4, with the triceps fold in cm. */
export function armFatArea(armCm: number, tricepsMm: number): number {
  const t = tricepsMm / 10;
  return round((armCm * t) / 2 - (Math.PI * t * t) / 4);
}

export interface DerivedBody {
  fatMass?: number;
  leanMass?: number;
  leanPct?: number;
  waistHip?: number;
  skinfoldSum?: number;
  armMuscleArea?: number;
  armFatArea?: number;
}

/** Everything that can be computed from what an entry holds; fields it can't support stay undefined. */
export function deriveBody(e: BodyEntry): DerivedBody {
  const out: DerivedBody = {};
  if (e.weight != null && e.bodyFat != null) {
    out.fatMass = fatMassKg(e.weight, e.bodyFat);
    out.leanMass = leanMassKg(e.weight, e.bodyFat);
    out.leanPct = round(100 - e.bodyFat);
  }
  if (e.waist != null && e.hips != null) out.waistHip = waistHipRatio(e.waist, e.hips);
  out.skinfoldSum = skinfoldSum(e.skinfolds);
  const tri = e.skinfolds?.triceps;
  if (e.arm != null && tri != null) {
    out.armMuscleArea = armMuscleArea(e.arm, tri);
    out.armFatArea = armFatArea(e.arm, tri);
  }
  return out;
}

const NOTE = 'Relatório antropométrico — Dr. Thor Gomes Schmidt'; // i18n-ignore (stored note)

/** The two assessments from the clinic's comparative report (28/08/2026 and 06/11/2026). */
export const CLINIC_REPORT_ENTRIES: Omit<BodyEntry, 'id'>[] = [
  {
    date: '2026-08-28', weight: 90.3, bodyFat: 16.73, bodyDensity: 1.06,
    chest: 103, waist: 85, hips: 107, thigh: 57, arm: 39,
    skinfolds: { triceps: 11, midaxillary: 13, chest: 3, abdominal: 29, suprailiac: 22, subscapular: 20, thigh: 19 },
    note: NOTE,
  },
  {
    date: '2026-11-06', weight: 90.5, bodyFat: 15.64, bodyDensity: 1.06,
    chest: 103, waist: 84, hips: 107, thigh: 56, arm: 40,
    skinfolds: { triceps: 10, midaxillary: 13, chest: 5, abdominal: 26, suprailiac: 17, subscapular: 19, thigh: 19 },
    note: NOTE,
  },
];

/**
 * Adds the report's assessments to a list of body entries. A date that already has an entry is
 * completed rather than duplicated — only fields the entry doesn't have are filled in, so nothing
 * the user typed is overwritten — and running it twice changes nothing.
 */
export function mergeReportEntries(
  entries: BodyEntry[],
  report: Omit<BodyEntry, 'id'>[],
  newId: () => string,
): BodyEntry[] {
  const out = [...entries];
  for (const row of report) {
    const i = out.findIndex((e) => e.date === row.date);
    if (i === -1) {
      out.push({ id: newId(), ...row });
      continue;
    }
    const existing = out[i];
    const merged: BodyEntry = { ...existing };
    for (const [key, value] of Object.entries(row) as [keyof BodyEntry, unknown][]) {
      if (key === 'skinfolds') {
        merged.skinfolds = { ...(value as Skinfolds), ...existing.skinfolds };
      } else if (key === 'note') {
        merged.note = existing.note ?? row.note;
      } else if (existing[key] == null) {
        (merged as unknown as Record<string, unknown>)[key] = value;
      }
    }
    out[i] = merged;
  }
  return out;
}
