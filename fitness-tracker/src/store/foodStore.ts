import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { nanoid } from './nanoid';
import { FOOD_DATABASE, normalize } from '../data/foodDatabase';
import type { FoodItem } from '../data/foodDatabase';
import type { FoodEntry } from '../types';

interface FoodState {
  entries: FoodEntry[];
  addEntry: (data: Omit<FoodEntry, 'id'>) => void;
  updateEntry: (id: string, data: Partial<Omit<FoodEntry, 'id'>>) => void;
  deleteEntry: (id: string) => void;
}

// Matches an entry back to a catalog item: on the per100g nutrition snapshot
// first (survives the user renaming an entry), then falls back to the name.
function findMatchingFoodItem(entry: FoodEntry): FoodItem | undefined {
  if (entry.per100g) {
    const p = entry.per100g;
    const byNutrition = FOOD_DATABASE.find(
      (f) =>
        f.caloriesPer100g === p.calories &&
        f.proteinPer100g === p.protein &&
        f.carbsPer100g === p.carbs &&
        f.fatPer100g === p.fat
    );
    if (byNutrition) return byNutrition;
  }

  const n = normalize(entry.name);
  const exact = FOOD_DATABASE.find((f) => normalize(f.name) === n);
  if (exact) return exact;

  return FOOD_DATABASE.find((f) => {
    const fn = normalize(f.name);
    return n.startsWith(fn) || fn.startsWith(n);
  });
}

// Backfill for entries logged before categories (and per-category breakdowns
// for mixed dishes) existed. Leaves a deliberately-set, specific category alone —
// only re-derives when it's missing or still the generic 'other' fallback, so a
// mixed dish that used to have nowhere to go gets re-matched against the catalog
// (which may since have gained a proper categoryBreakdown for it) without
// clobbering anything the user picked on purpose.
export function backfillCategoryFields(entry: FoodEntry): Pick<FoodEntry, 'category' | 'categoryBreakdown'> {
  if (entry.category && entry.category !== 'other') {
    return { category: entry.category, categoryBreakdown: entry.categoryBreakdown };
  }
  const match = findMatchingFoodItem(entry);
  if (match) {
    return { category: match.category, categoryBreakdown: match.categoryBreakdown };
  }
  return { category: entry.category ?? 'other', categoryBreakdown: entry.categoryBreakdown };
}

export const useFoodStore = create<FoodState>()(
  persist(
    (set, get) => ({
      entries: [],
      addEntry: (data) => {
        set({ entries: [...get().entries, { id: nanoid(), ...data }] });
      },
      updateEntry: (id, data) => {
        set({ entries: get().entries.map((e) => (e.id === id ? { ...e, ...data } : e)) });
      },
      deleteEntry: (id) => {
        set({ entries: get().entries.filter((e) => e.id !== id) });
      },
    }),
    {
      name: 'fitness-food',
      version: 2,
      migrate: (persisted) => {
        const state = persisted as FoodState;
        if (state?.entries) {
          state.entries = state.entries.map((e) => ({ ...e, ...backfillCategoryFields(e) }));
        }
        return state;
      },
    }
  )
);
