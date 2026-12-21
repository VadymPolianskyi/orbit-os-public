import { describe, expect, it } from 'vitest';
import {
  GOAL_TYPES_BY_HORIZON,
  allowedDirections,
  defaultDirection,
  evaluateGoal,
  goalHorizon,
  goalPeriodLabel,
} from './goals';
import type { Goal, GoalType } from '../types';

const goal = (type: GoalType, target: number, direction: Goal['direction'], baseline?: number): Goal => ({
  id: 'g',
  type,
  target,
  direction,
  startDate: '2026-01-01',
  ...(baseline != null ? { baseline } : {}),
});

describe('goal metadata', () => {
  it('every type is listed under exactly the horizon goalHorizon() reports', () => {
    for (const [horizon, types] of Object.entries(GOAL_TYPES_BY_HORIZON)) {
      for (const t of types) expect(goalHorizon(t)).toBe(horizon);
    }
  });

  it('period labels follow the horizon', () => {
    expect(goalPeriodLabel('daily_protein')).toBe('today');
    expect(goalPeriodLabel('weekly_workouts')).toBe('this week');
    expect(goalPeriodLabel('weight_target')).toBe('all-time');
  });

  it('the default direction is always one the form allows', () => {
    for (const types of Object.values(GOAL_TYPES_BY_HORIZON)) {
      for (const t of types) {
        for (const bodyGoal of [undefined, 'muscle', 'lose_weight'] as const) {
          expect(allowedDirections(t)).toContain(defaultDirection(t, bodyGoal));
        }
      }
    }
  });

  it('calorie intake direction follows the body goal', () => {
    expect(defaultDirection('daily_calories', 'muscle')).toBe('min');
    expect(defaultDirection('daily_calories', 'lose_weight')).toBe('max');
    expect(defaultDirection('daily_calories')).toBe('max');
    expect(defaultDirection('weight_target')).toBe('reach');
  });
});

describe('evaluateGoal — min ("at least")', () => {
  it('daily: partial progress is in_progress with the remaining amount', () => {
    const p = evaluateGoal(goal('daily_protein', 150, 'min'), 75);
    expect(p).toMatchObject({ pct: 50, rawPct: 50, status: 'in_progress', statusLabel: 'In progress' });
    expect(p.detail).toBe('75 of 150 g today — 75 g to go.');
  });

  it('daily: meeting and exceeding the target is achieved, pct capped', () => {
    expect(evaluateGoal(goal('daily_protein', 150, 'min'), 150)).toMatchObject({ pct: 100, status: 'achieved' });
    expect(evaluateGoal(goal('daily_protein', 150, 'min'), 200)).toMatchObject({ pct: 100, rawPct: 133, status: 'achieved' });
  });

  it('weekly: count units inflect ("1 session to go")', () => {
    const p = evaluateGoal(goal('weekly_workouts', 4, 'min'), 3);
    expect(p).toMatchObject({ pct: 75, status: 'in_progress' });
    expect(p.detail).toBe('3 of 4 sessions this week — 1 session to go.');
  });

  it('long-term: scored against the target', () => {
    const p = evaluateGoal(goal('total_workouts', 100, 'min'), 40);
    expect(p).toMatchObject({ pct: 40, status: 'in_progress' });
    expect(p.detail).toContain('all-time');
  });

  it('daily goals treat absent logs as a real zero', () => {
    expect(evaluateGoal(goal('daily_protein', 150, 'min'), 0, false)).toMatchObject({ pct: 0, status: 'in_progress' });
  });
});

describe('evaluateGoal — max ("at most", a budget)', () => {
  it('daily: under budget is in_progress, never achieved', () => {
    const p = evaluateGoal(goal('daily_fat', 80, 'max'), 60);
    expect(p).toMatchObject({ pct: 75, status: 'in_progress' });
    expect(p.detail).toBe('60 of 80 g today — 20 g left.');
  });

  it('daily: nothing eaten yet is 0%, not 100% (original bug)', () => {
    expect(evaluateGoal(goal('daily_calories', 3200, 'max'), 0)).toMatchObject({ pct: 0, status: 'in_progress' });
  });

  it('daily: exceeding the budget is over with an honest rawPct', () => {
    const p = evaluateGoal(goal('daily_fat', 80, 'max'), 88);
    expect(p).toMatchObject({ pct: 100, rawPct: 110, status: 'over', statusLabel: 'Over' });
    expect(p.detail).toContain('8 g over budget');
  });

  it('weekly: rest-day ceiling', () => {
    expect(evaluateGoal(goal('weekly_rest_days', 2, 'max'), 1)).toMatchObject({ pct: 50, status: 'in_progress' });
    expect(evaluateGoal(goal('weekly_rest_days', 2, 'max'), 3)).toMatchObject({ rawPct: 150, status: 'over' });
  });

  it('weekly: exactly at the budget is still in_progress, not over', () => {
    expect(evaluateGoal(goal('weekly_rest_days', 2, 'max'), 2)).toMatchObject({ pct: 100, status: 'in_progress' });
  });

  it('long-term: staying under a ceiling is achieved (a standing state)', () => {
    const p = evaluateGoal(goal('body_fat', 15, 'max'), 12);
    expect(p).toMatchObject({ pct: 80, status: 'achieved' });
    expect(p.detail).toContain('under the 15 % limit');
  });

  it('long-term: above the ceiling is over', () => {
    const p = evaluateGoal(goal('body_fat', 15, 'max'), 18);
    expect(p).toMatchObject({ pct: 100, status: 'over' });
    expect(p.detail).toContain('3 % over the 15 % limit');
  });
});

describe('evaluateGoal — reach (from a baseline)', () => {
  it('gaining towards a higher target reads partial progress, not success (original bug)', () => {
    const p = evaluateGoal(goal('weight_target', 90, 'reach', 85), 88.9);
    expect(p).toMatchObject({ pct: 78, status: 'in_progress' });
    expect(p.detail).toBe('85 → 90 kg: now 88.9, gained 3.9 of 5 kg.');
  });

  it('losing towards a lower target', () => {
    const p = evaluateGoal(goal('weight_target', 80, 'reach', 90), 85);
    expect(p).toMatchObject({ pct: 50, status: 'in_progress' });
    expect(p.detail).toContain('lost 5 of 10 kg');
  });

  it('reaching or passing the target is achieved', () => {
    expect(evaluateGoal(goal('weight_target', 80, 'reach', 90), 80)).toMatchObject({ pct: 100, status: 'achieved' });
    expect(evaluateGoal(goal('weight_target', 80, 'reach', 90), 78)).toMatchObject({ pct: 100, rawPct: 120, status: 'achieved' });
    expect(evaluateGoal(goal('weight_target', 90, 'reach', 85), 91)).toMatchObject({ status: 'achieved' });
  });

  it('no movement yet', () => {
    const p = evaluateGoal(goal('waist_target', 80, 'reach', 90), 90);
    expect(p).toMatchObject({ pct: 0, status: 'in_progress' });
    expect(p.detail).toBe('90 → 80 cm: still at 90.');
  });

  it('moving the wrong way clamps to 0% and says so, with the verb matching the real movement', () => {
    const gainWanted = evaluateGoal(goal('weight_target', 90, 'reach', 85), 84);
    expect(gainWanted).toMatchObject({ pct: 0, rawPct: 0, status: 'in_progress' });
    expect(gainWanted.detail).toBe('85 → 90 kg: now 84 — lost 1 kg, moving away from the target.');

    const lossWanted = evaluateGoal(goal('body_fat', 15, 'reach', 20), 22);
    expect(lossWanted.pct).toBe(0);
    expect(lossWanted.detail).toContain('gained 2 %, moving away');
  });

  it('missing baseline falls back to closeness to the target', () => {
    const p = evaluateGoal(goal('weight_target', 80, 'reach'), 84);
    expect(p).toMatchObject({ pct: 95, status: 'in_progress' });
    expect(p.detail).toContain('no starting value recorded');
    expect(evaluateGoal(goal('weight_target', 80, 'reach'), 80.02).status).toBe('achieved');
    // Far enough away that the closeness score would go negative — clamped at 0.
    expect(evaluateGoal(goal('weight_target', 80, 'reach'), 200).pct).toBe(0);
  });

  it('a baseline equal to the target is treated like a missing one (no divide-by-zero)', () => {
    const p = evaluateGoal(goal('weight_target', 80, 'reach', 80), 82);
    expect(Number.isFinite(p.pct)).toBe(true);
    expect(p.detail).toContain('no starting value recorded');
  });

  it('reach also works on a daily horizon (from zero)', () => {
    expect(evaluateGoal(goal('daily_protein', 100, 'reach', 0), 50)).toMatchObject({ pct: 50, status: 'in_progress' });
  });
});

describe('evaluateGoal — no data / bad target', () => {
  it('a long-term goal with no measurements is no_data, never scored as 0 kg', () => {
    for (const direction of ['reach', 'min', 'max'] as const) {
      const p = evaluateGoal(goal('weight_target', 80, direction, 90), 0, false);
      expect(p).toMatchObject({ pct: 0, rawPct: 0, status: 'no_data', statusLabel: 'No data' });
    }
  });

  it('a target of zero or below is no_data for every horizon', () => {
    for (const type of ['daily_calories', 'weekly_workouts', 'weight_target'] as const) {
      for (const target of [0, -5]) {
        const p = evaluateGoal(goal(type, target, 'min'), 10);
        expect(p.status).toBe('no_data');
        expect(p.detail).toBe('Set a target above zero.');
      }
    }
  });
});
