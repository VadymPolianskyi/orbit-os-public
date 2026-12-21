import { describe, expect, it } from 'vitest';
import {
  armFatArea, armMuscleArea, CLINIC_REPORT_ENTRIES, deriveBody, fatMassKg, leanMassKg, mergeReportEntries, skinfoldSum,
} from './anthropometry';
import type { BodyEntry } from '../types';

const [aug, nov] = CLINIC_REPORT_ENTRIES.map((e) => ({ id: 'x', ...e })) as BodyEntry[];

describe('derived values match the clinic report', () => {
  it('28/08/2026', () => {
    expect(deriveBody(aug)).toMatchObject({
      fatMass: 15.11, leanMass: 75.19, leanPct: 83.27, waistHip: 0.79,
      skinfoldSum: 117, armMuscleArea: 100.54, armFatArea: 20.5,
    });
  });
  it('06/11/2026', () => {
    const d = deriveBody(nov);
    expect(d).toMatchObject({ leanPct: 84.36, waistHip: 0.79, skinfoldSum: 109, armMuscleArea: 108.11, armFatArea: 19.21 });
    expect(d.fatMass).toBeCloseTo(14.16, 1);
    expect(d.leanMass).toBeCloseTo(76.34, 1);
  });
});

describe('formulas', () => {
  it('fat + lean mass add back to the weight', () => {
    expect(fatMassKg(80, 20) + leanMassKg(80, 20)).toBe(80);
  });
  it('arm areas follow the standard equations', () => {
    expect(armMuscleArea(30, 10)).toBeCloseTo(((30 - Math.PI) ** 2) / (4 * Math.PI), 2);
    expect(armFatArea(30, 10)).toBeCloseTo(15 - Math.PI / 4, 2);
  });
  it('skinfoldSum ignores missing sites and is undefined with none', () => {
    expect(skinfoldSum({ triceps: 10, abdominal: 20.5 })).toBe(30.5);
    expect(skinfoldSum({})).toBeUndefined();
    expect(skinfoldSum(undefined)).toBeUndefined();
  });
  it('derives nothing an entry cannot support', () => {
    expect(deriveBody({ id: 'a', date: '2026-01-01', weight: 80 })).toEqual({ skinfoldSum: undefined });
  });
});

describe('mergeReportEntries', () => {
  const ids = () => { let n = 0; return () => `id${++n}`; };

  it('adds both assessments to an empty log', () => {
    const out = mergeReportEntries([], CLINIC_REPORT_ENTRIES, ids());
    expect(out.map((e) => e.date)).toEqual(['2026-08-28', '2026-11-06']);
    expect(out.map((e) => e.id)).toEqual(['id1', 'id2']);
  });

  it('is idempotent', () => {
    const once = mergeReportEntries([], CLINIC_REPORT_ENTRIES, ids());
    expect(mergeReportEntries(once, CLINIC_REPORT_ENTRIES, ids())).toEqual(once);
  });

  it('completes an existing entry without overwriting what is there, and keeps unrelated ones', () => {
    const existing: BodyEntry[] = [
      { id: 'mine', date: '2026-11-06', weight: 90.1, waist: 83, note: 'morning', skinfolds: { triceps: 9 } },
      { id: 'other', date: '2026-10-01', weight: 91 },
    ];
    const out = mergeReportEntries(existing, CLINIC_REPORT_ENTRIES, ids());
    expect(out).toHaveLength(3);
    const merged = out.find((e) => e.id === 'mine')!;
    expect(merged).toMatchObject({ weight: 90.1, waist: 83, note: 'morning', bodyFat: 15.64, hips: 107, arm: 40 });
    expect(merged.skinfolds).toMatchObject({ triceps: 9, abdominal: 26 });
    expect(out.find((e) => e.id === 'other')).toEqual(existing[1]);
  });
});
