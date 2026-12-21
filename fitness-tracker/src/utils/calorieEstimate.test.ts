import { describe, expect, it } from 'vitest';
import { ACTIVITY_MET, deriveKcalPerMetMin, estimateCalories } from './calorieEstimate';
import type { WorkoutSession } from '../types';

let n = 0;
const s = (type: WorkoutSession['type'], durationMin: number, caloriesBurned?: number): WorkoutSession => ({
  id: String(n++), date: '2026-09-01', type, name: type, durationMin, caloriesBurned,
});

describe('deriveKcalPerMetMin', () => {
  it('returns null with no qualifying sessions', () => {
    expect(deriveKcalPerMetMin([])).toEqual({ kcalPerMetMin: null, samples: [], minutes: 0 });
    expect(deriveKcalPerMetMin([s('gym', 60), s('gym', 0, 300), s('gym', 60, 0)]).kcalPerMetMin).toBeNull();
  });

  it('aggregates per activity and weights by minutes', () => {
    const r = deriveKcalPerMetMin([s('gym', 30, 240), s('gym', 30, 240), s('running', 30, 300)]);
    expect(r.minutes).toBe(90);
    expect(r.samples.map((x) => x.type)).toEqual(['gym', 'running']); // richest first
    expect(r.samples[0]).toMatchObject({ sessions: 2, minutes: 60, kcal: 480, kcalPerMin: 8, met: 6, kcalPerMetMin: 1.333 });
    expect(r.samples[1]).toMatchObject({ kcalPerMetMin: 1.02 });
    expect(r.kcalPerMetMin).toBeCloseTo((1.333 * 60 + 1.02 * 30) / 90, 6);
  });

  it('skips the excluded type so estimates never calibrate on themselves', () => {
    const r = deriveKcalPerMetMin([s('muaythai', 60, 2000), s('gym', 60, 480)], 'muaythai');
    expect(r.samples.map((x) => x.type)).toEqual(['gym']);
  });
});

describe('estimateCalories', () => {
  it('default basis: 75 kg fallback', () => {
    const e = estimateCalories('muaythai', 60, []);
    expect(e).toMatchObject({ basis: 'default', met: ACTIVITY_MET.muaythai, kcalPerMin: 13.5, total: 811, impliedWeightKg: 75, calibratedMinutes: 0 });
  });

  it('bodyweight basis when a weight is known but there are no logs', () => {
    const e = estimateCalories('muaythai', 60, [], 80);
    expect(e).toMatchObject({ basis: 'bodyweight', kcalPerMetMin: 1.4, total: 865, impliedWeightKg: 80 });
  });

  it('personal basis wins over bodyweight when watch data exists', () => {
    const e = estimateCalories('muaythai', 60, [s('gym', 60, 480)], 80);
    expect(e.basis).toBe('personal');
    expect(e.kcalPerMetMin).toBe(1.333);
    expect(e.total).toBe(Math.round(10.3 * 1.333 * 60));
    expect(e.calibratedMinutes).toBe(60);
  });

  it('ignores a zero/negative bodyweight', () => {
    expect(estimateCalories('gym', 30, [], 0).basis).toBe('default');
    expect(estimateCalories('gym', 30, [], -1).basis).toBe('default');
  });

  it('total is undefined without a positive duration', () => {
    expect(estimateCalories('gym', undefined, []).total).toBeUndefined();
    expect(estimateCalories('gym', 0, []).total).toBeUndefined();
  });
});
