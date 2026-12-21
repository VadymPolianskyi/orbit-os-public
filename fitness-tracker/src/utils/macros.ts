import type { FoodEntry } from '../types';

export interface MacroTotals {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
}

const r1 = (n: number) => Math.round(n * 10) / 10;

export function sumMacros(entries: FoodEntry[]): MacroTotals {
  const raw = entries.reduce(
    (acc, e) => ({
      calories: acc.calories + e.calories,
      protein: acc.protein + (e.protein ?? 0),
      carbs: acc.carbs + (e.carbs ?? 0),
      fat: acc.fat + (e.fat ?? 0),
    }),
    { calories: 0, protein: 0, carbs: 0, fat: 0 }
  );
  return {
    calories: Math.round(raw.calories),
    protein: r1(raw.protein),
    carbs: r1(raw.carbs),
    fat: r1(raw.fat),
  };
}

export function pct(value: number, total: number): number {
  if (total === 0) return 0;
  return Math.min(100, Math.round((value / total) * 100));
}
