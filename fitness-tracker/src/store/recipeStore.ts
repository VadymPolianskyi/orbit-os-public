import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { nanoid } from 'nanoid';
import type { Recipe } from '../types';

interface RecipeStore {
  recipes: Recipe[];
  addRecipe: (data: Omit<Recipe, 'id'>) => void;
  updateRecipe: (id: string, data: Partial<Omit<Recipe, 'id'>>) => void;
  deleteRecipe: (id: string) => void;
}

/** v0 → v1: drop any persisted item that isn't a valid `Recipe` (no `ingredients` array). */
export function migrateRecipes(persisted: unknown): { recipes: Recipe[] } {
  const state = persisted as { recipes?: unknown[] };
  if (!Array.isArray(state?.recipes)) return { recipes: [] };
  return {
    recipes: state.recipes.filter(
      (r): r is Recipe => !!r && typeof r === 'object' && Array.isArray((r as Recipe).ingredients)
    ),
  };
}

export const useRecipeStore = create<RecipeStore>()(
  persist(
    (set, get) => ({
      recipes: [],
      addRecipe: (data) => set({ recipes: [...get().recipes, { id: nanoid(), ...data }] }),
      updateRecipe: (id, data) =>
        set({ recipes: get().recipes.map((r) => (r.id === id ? { ...r, ...data } : r)) }),
      deleteRecipe: (id) => set({ recipes: get().recipes.filter((r) => r.id !== id) }),
    }),
    {
      name: 'fitness-recipes',
      migrate: migrateRecipes,
      version: 1,
    }
  )
);
