import { describe, expect, it } from 'vitest';
import { planWorkoutImport, type PendingWorkout } from './workoutSync';
import type { WorkoutSession } from '../types';

const pending = (over: Partial<PendingWorkout> = {}): PendingWorkout => ({
  id: 'srv-1',
  externalId: 'hk-1',
  type: 'running',
  name: 'Running',
  date: '2026-08-12',
  durationMin: 30,
  caloriesBurned: 320,
  ...over,
});

const session = (over: Partial<WorkoutSession> = {}): WorkoutSession => ({
  id: 'local-1',
  date: '2026-08-12',
  type: 'running',
  name: 'Running',
  durationMin: 30,
  ...over,
});

describe('planWorkoutImport', () => {
  it('imports a new workout, carrying the server id and externalId, and acks it', () => {
    const plan = planWorkoutImport([pending()], []);
    expect(plan.toAdd).toEqual([
      {
        date: '2026-08-12',
        type: 'running',
        name: 'Running',
        durationMin: 30,
        caloriesBurned: 320,
        caloriesEstimated: false,
        syncId: 'srv-1',
        externalId: 'hk-1',
      },
    ]);
    expect(plan.toAck).toEqual(['srv-1']);
  });

  it('does not re-import after a failed ack (session already carries the server id) but still re-acks', () => {
    const plan = planWorkoutImport([pending()], [session({ syncId: 'srv-1' })]);
    expect(plan.toAdd).toEqual([]);
    expect(plan.toAck).toEqual(['srv-1']);
  });

  it('skips a workout whose externalId was already imported under a different server id', () => {
    const plan = planWorkoutImport([pending({ id: 'srv-2' })], [session({ syncId: 'srv-1', externalId: 'hk-1' })]);
    expect(plan.toAdd).toEqual([]);
    expect(plan.toAck).toEqual(['srv-2']);
  });

  it('dedupes repeats within the same pending batch', () => {
    const plan = planWorkoutImport([pending(), pending(), pending({ id: 'srv-3' })], []);
    expect(plan.toAdd.map((s) => s.syncId)).toEqual(['srv-1']);
    expect(plan.toAck).toEqual(['srv-1', 'srv-3']);
  });

  it('imports workouts without an externalId, deduping on the server id alone', () => {
    const plan = planWorkoutImport(
      [pending({ id: 'a', externalId: null }), pending({ id: 'b', externalId: undefined })],
      [session({ syncId: 'a' })]
    );
    expect(plan.toAdd.map((s) => s.syncId)).toEqual(['b']);
    expect(plan.toAdd[0]).not.toHaveProperty('externalId');
  });

  it('ignores manually logged sessions with no sync ids', () => {
    const plan = planWorkoutImport([pending()], [session()]);
    expect(plan.toAdd).toHaveLength(1);
  });
});
