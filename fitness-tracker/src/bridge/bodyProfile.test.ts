import { describe, expect, it } from 'vitest';
import { buildBodyProfile } from './bodyProfile';
import type { BodyEntry } from '../types';

const entry = (date: string, o: Partial<BodyEntry> = {}): BodyEntry => ({ id: date, date, ...o });

describe('buildBodyProfile', () => {
  it('is empty with no entries and a default profile', () => {
    expect(buildBodyProfile([], { height: 0 })).toEqual({});
  });

  it('takes the most recent weight by date, regardless of array order', () => {
    const entries = [entry('2026-12-01', { weight: 84 }), entry('2026-12-10', { weight: 82.4 }), entry('2026-11-20', { weight: 85 })];
    expect(buildBodyProfile(entries, { height: 0 })).toEqual({ weightKg: 82.4, weightDate: '2026-12-10' });
  });

  it('skips newer entries without a weight (e.g. a tape-measure-only day)', () => {
    const entries = [entry('2026-12-01', { weight: 84 }), entry('2026-12-12', { waist: 88 })];
    expect(buildBodyProfile(entries, { height: 0 })).toMatchObject({ weightKg: 84, weightDate: '2026-12-01' });
  });

  it('takes body fat from its own most recent entry, which may differ from the weight\'s', () => {
    const entries = [entry('2026-11-06', { weight: 85, bodyFat: 18.2 }), entry('2026-12-10', { weight: 82.4 })];
    expect(buildBodyProfile(entries, { height: 0 })).toEqual({ weightKg: 82.4, weightDate: '2026-12-10', bodyFatPct: 18.2 });
  });

  it('ignores zero, negative and non-finite readings', () => {
    const entries = [entry('2026-12-10', { weight: 0, bodyFat: NaN }), entry('2026-12-11', { weight: -1 })];
    expect(buildBodyProfile(entries, { height: 0 })).toEqual({});
  });

  it('includes height, birth year and gender from the profile, leaving unset ones out', () => {
    expect(buildBodyProfile([], { height: 180, birthYear: 1990, gender: 'male', name: 'x', activityLevel: 'moderate' })).toEqual({
      heightCm: 180,
      birthYear: 1990,
      gender: 'male',
    });
    expect(buildBodyProfile([], { height: 165 })).toEqual({ heightCm: 165 });
  });
});
