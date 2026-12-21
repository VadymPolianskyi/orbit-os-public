// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { looksLikeMuayThai, migrateMuayThai, useWorkoutStore } from './workoutStore';
import { migrateGoalDirections, useGoalStore } from './goalStore';
import { migrateBodyState, migrateBodyV2, useBodyStore } from './bodyStore';
import { backfillCategoryFields } from './foodStore';
import { migrateRecipes, useRecipeStore } from './recipeStore';
import { migrateSupplements, useSupplementStore } from './supplementStore';
import type { FoodEntry, Goal, Recipe, WorkoutSession } from '../types';

beforeEach(() => {
  localStorage.clear();
  useWorkoutStore.setState({ sessions: [] });
  useGoalStore.setState({ goals: [] });
  useRecipeStore.setState({ recipes: [] });
  useSupplementStore.setState({ entries: [] });
});

const session = (over: Partial<WorkoutSession>): WorkoutSession => ({
  id: 'w', date: '2026-08-01', type: 'other', name: '', durationMin: 60, ...over,
});

describe('looksLikeMuayThai', () => {
  it.each(['Muay Thai', 'muaythai class', 'Muay-Thai sparring', 'Thai boxing', 'thai-box', 'Boxe tailandês'])('matches %s', (name) => {
    expect(looksLikeMuayThai({ name })).toBe(true);
  });
  it('matches on the note too', () => {
    expect(looksLikeMuayThai({ name: 'Evening class', note: 'muay thai pads' })).toBe(true);
  });
  it.each(['Boxing', 'MT', 'Thai food walk', 'Gym'])('does not match %s', (name) => {
    expect(looksLikeMuayThai({ name })).toBe(false);
  });
});

describe('migrateMuayThai', () => {
  it('retypes matching sessions and leaves others alone', () => {
    const out = migrateMuayThai([
      session({ id: 'a', type: 'other', name: 'Muay Thai', caloriesBurned: 700 }),
      session({ id: 'b', type: 'gym', name: 'Legs', caloriesBurned: 400 }),
    ]);
    expect(out.map((s) => s.type)).toEqual(['muaythai', 'gym']);
    expect(out[0].caloriesBurned).toBe(700);
    expect(out[0].caloriesEstimated).toBeUndefined();
  });

  it('estimates missing calories, calibrated on the watch-tracked sessions', () => {
    const out = migrateMuayThai([
      session({ id: 'mt', type: 'gym', name: 'Muay Thai', durationMin: 60 }),
      session({ id: 'g', type: 'gym', name: 'Push', durationMin: 60, caloriesBurned: 480 }),
    ]);
    const mt = out.find((s) => s.id === 'mt')!;
    expect(mt).toMatchObject({ type: 'muaythai', caloriesEstimated: true });
    // gym: 8 kcal/min ÷ MET 6 = 1.333 kcal/MET-min × MET 10.3 × 60 min
    expect(mt.caloriesBurned).toBe(Math.round(10.3 * 1.333 * 60));
  });

  it('does not calibrate on a Muay Thai session still typed gym (retype happens first)', () => {
    const out = migrateMuayThai([
      session({ id: 'mt1', type: 'gym', name: 'Muay Thai', durationMin: 60, caloriesBurned: 1200 }),
      session({ id: 'mt2', type: 'other', name: 'Muay Thai', durationMin: 60 }),
    ]);
    // With the only watch data being Muay Thai itself (excluded), mt2 falls back to the default weight.
    expect(out.find((s) => s.id === 'mt2')!.caloriesBurned).toBe(Math.round(10.3 * 75 * 0.0175 * 60));
  });

  it('runs on rehydration of a v0 persisted store', async () => {
    localStorage.setItem('fitness-workouts', JSON.stringify({ state: { sessions: [session({ name: 'thai box', caloriesBurned: 500 })] }, version: 0 }));
    await useWorkoutStore.persist.rehydrate();
    expect(useWorkoutStore.getState().sessions[0].type).toBe('muaythai');
  });
});

describe('migrateGoalDirections', () => {
  const g = (type: Goal['type'], direction: Goal['direction']): Goal => ({ id: type, type, direction, target: 1, startDate: '2026-01-01' });

  it('rewrites body-measurement goals to reach, keeps intake/activity directions', () => {
    const out = migrateGoalDirections([
      g('weight_target', 'max'), g('body_fat', 'min'), g('waist_target', 'reach'),
      g('daily_calories', 'max'), g('daily_protein', 'min'), g('total_workouts', 'min'),
    ]);
    expect(out.map((x) => x.direction)).toEqual(['reach', 'reach', 'reach', 'max', 'min', 'min']);
    expect(out[0].baseline).toBeUndefined();
  });

  it('runs on rehydration of a v0 persisted store', async () => {
    localStorage.setItem('fitness-goals', JSON.stringify({ state: { goals: [g('weight_target', 'max')] }, version: 0 }));
    await useGoalStore.persist.rehydrate();
    expect(useGoalStore.getState().goals[0].direction).toBe('reach');
  });
});

describe('migrateBodyState', () => {
  it('moves the flat profile goals into a backdated goalTargets entry', () => {
    const out = migrateBodyState({ entries: [], profile: { height: 180, name: 'V', calorieGoal: 2500, proteinGoal: 150 } }) as {
      profile: Record<string, unknown>;
      goalTargets: { date: string; calorieGoal?: number; proteinGoal?: number; id: string }[];
    };
    expect(out.profile).toEqual({ height: 180, name: 'V' });
    expect(out.goalTargets).toHaveLength(1);
    expect(out.goalTargets[0]).toMatchObject({ date: '2000-01-01', calorieGoal: 2500, proteinGoal: 150 });
    expect(out.goalTargets[0].id).toEqual(expect.any(String));
  });

  it('carries a lone protein goal', () => {
    const out = migrateBodyState({ profile: { height: 170, proteinGoal: 120 } }) as { goalTargets: { calorieGoal?: number; proteinGoal?: number }[] };
    expect(out.goalTargets[0]).toMatchObject({ calorieGoal: undefined, proteinGoal: 120 });
  });

  it('no goals → empty goalTargets; missing profile → default profile', () => {
    expect(migrateBodyState({ profile: { height: 175 } })).toEqual({ profile: { height: 175 }, goalTargets: [] });
    expect(migrateBodyState({})).toEqual({ profile: { height: 0 }, goalTargets: [] });
  });

  it('leaves an already-migrated state alone', () => {
    const state = { profile: { height: 175 }, goalTargets: [{ id: 'x', date: '2026-01-01', calorieGoal: 2100 }] };
    expect(migrateBodyState(structuredClone(state))).toEqual(state);
  });

  it('passes null through', () => {
    expect(migrateBodyState(null)).toBeNull();
  });
});

describe('migrateBodyV2', () => {
  it('adds the clinic report entries and keeps existing ones', () => {
    const out = migrateBodyV2({ entries: [{ id: 'a', date: '2026-01-01', weight: 88 }], profile: { height: 180 } }) as {
      entries: { id: string; date: string }[];
      profile: unknown;
    };
    expect(out.entries.map((e) => e.date)).toEqual(['2026-01-01', '2026-08-28', '2026-11-06']);
    expect(out.profile).toEqual({ height: 180 });
  });

  it('runs when a v1 body store is rehydrated', async () => {
    localStorage.setItem('fitness-body', JSON.stringify({ state: { entries: [], profile: { height: 180 }, goalTargets: [] }, version: 1 }));
    await useBodyStore.persist.rehydrate();
    expect(useBodyStore.getState().entries.map((e) => e.date)).toEqual(['2026-08-28', '2026-11-06']);
  });

  it('passes null through', () => {
    expect(migrateBodyV2(null)).toBeNull();
  });
});

describe('backfillCategoryFields', () => {
  const e = (over: Partial<FoodEntry>): FoodEntry => ({ id: 'f', date: '2026-09-01', meal: 'lunch', name: 'x', calories: 100, ...over });

  it('keeps a deliberately set specific category', () => {
    expect(backfillCategoryFields(e({ name: 'Tomate', category: 'protein' }))).toEqual({ category: 'protein', categoryBreakdown: undefined });
  });

  it('re-derives a missing or generic "other" category by name (accent/case-insensitive)', () => {
    expect(backfillCategoryFields(e({ name: 'tomate' })).category).toBe('vegetable');
    expect(backfillCategoryFields(e({ name: 'PAO FRANCES', category: 'other' })).category).toBe('carb');
  });

  it('matches on the per-100g snapshot even after a rename, picking up the breakdown', () => {
    const out = backfillCategoryFields(e({ name: 'My lunch sandwich', per100g: { calories: 233, protein: 14, carbs: 13, fat: 14 } }));
    expect(out).toEqual({ category: 'protein', categoryBreakdown: { protein: 35, carb: 30, fat: 25, vegetable: 10 } });
  });

  it('falls back to other when nothing matches', () => {
    expect(backfillCategoryFields(e({ name: 'zzz unknown dish' }))).toEqual({ category: 'other', categoryBreakdown: undefined });
  });
});

describe('migrateRecipes', () => {
  const recipe: Recipe = { id: 'r', name: 'Shake', ingredients: [] };

  it('drops items that are not valid recipes', () => {
    expect(migrateRecipes({ recipes: [recipe, null, 'x', { id: 'bad', name: 'no ingredients' }, { ingredients: 'nope' }] })).toEqual({ recipes: [recipe] });
  });

  it('returns an empty list for a missing/non-array recipes value', () => {
    expect(migrateRecipes(undefined)).toEqual({ recipes: [] });
    expect(migrateRecipes({ recipes: { a: 1 } })).toEqual({ recipes: [] });
  });

  it('runs on rehydration of a v0 persisted store', async () => {
    localStorage.setItem('fitness-recipes', JSON.stringify({ state: { recipes: [recipe, { id: 'bad' }] }, version: 0 }));
    await useRecipeStore.persist.rehydrate();
    expect(useRecipeStore.getState().recipes).toEqual([recipe]);
  });
});

describe('migrateSupplements', () => {
  const entry = { id: 's', date: '2026-09-01', name: 'Omega-3', amount: 1.4, unit: 'g' as const };

  it('is the identity (v1 only starts versioning the store)', () => {
    const state = { entries: [entry] };
    expect(migrateSupplements(state)).toBe(state);
  });

  it('keeps an unversioned (v0) persisted store on rehydration', async () => {
    localStorage.setItem('fitness-supplements', JSON.stringify({ state: { entries: [entry] }, version: 0 }));
    await useSupplementStore.persist.rehydrate();
    expect(useSupplementStore.getState().entries).toEqual([entry]);
    expect(JSON.parse(localStorage.getItem('fitness-supplements')!).version).toBe(1);
  });
});
