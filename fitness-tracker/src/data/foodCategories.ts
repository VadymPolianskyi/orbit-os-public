import type { FoodCategory, MealType } from '../types';
import { t, type TKey } from '../i18n';

// Stable display order for legends and stacked bars.
export const CATEGORY_ORDER: FoodCategory[] = [
  'protein', 'vegetable', 'carb', 'massa', 'fruit', 'sweet', 'fat', 'other',
];

const CATEGORY_LABEL_KEYS = {
  vegetable: 'food.cat.vegetable',
  fruit: 'food.cat.fruit',
  protein: 'food.cat.protein',
  carb: 'food.cat.carb',
  massa: 'food.cat.massa',
  sweet: 'food.cat.sweet',
  fat: 'food.cat.fat',
  other: 'food.cat.other',
} as const satisfies Record<FoodCategory, TKey>;

/** The category's name in the current language. */
export function categoryLabel(cat: FoodCategory): string {
  return t(CATEGORY_LABEL_KEYS[cat] ?? 'food.cat.other');
}

/** Display labels by category; each read calls t(), so it follows the current language. */
export const CATEGORY_LABELS: Readonly<Record<FoodCategory, string>> = Object.defineProperties(
  {} as Record<FoodCategory, string>,
  Object.fromEntries(
    (Object.keys(CATEGORY_LABEL_KEYS) as FoodCategory[]).map((cat) => [
      cat,
      { enumerable: true, get: () => categoryLabel(cat) },
    ]),
  ),
);

const MEAL_LABEL_KEYS = {
  breakfast: 'food.meal.breakfast',
  lunch: 'food.meal.lunch',
  dinner: 'food.meal.dinner',
  snack: 'food.meal.snack',
  dessert: 'food.meal.dessert',
  alcohol: 'food.meal.alcohol',
  other: 'food.meal.other',
} as const satisfies Record<MealType, TKey>;

/** A meal's name in the current language (the stored value is the MealType id). */
export function mealLabel(meal: MealType): string {
  return t(MEAL_LABEL_KEYS[meal] ?? 'food.meal.other');
}

// One distinct hue per category — kept apart from the P/C/F macro colors
// used elsewhere (blue/amber/rose) so the two charts never look related.
export const CATEGORY_COLORS: Record<FoodCategory, string> = {
  protein: '#ef4444',
  vegetable: '#22c55e',
  carb: '#f59e0b',
  massa: '#14b8a6',
  fruit: '#84cc16',
  sweet: '#ec4899',
  fat: '#78716c',
  other: '#64748b',
};

// The single largest share in a breakdown — used as the "primary" category
// for a colored dot/icon when only one color can be shown.
export function dominantCategory(breakdown: Partial<Record<FoodCategory, number>>): FoodCategory {
  let best: FoodCategory = 'other';
  let bestPct = -1;
  for (const cat of CATEGORY_ORDER) {
    const pct = breakdown[cat] ?? 0;
    if (pct > bestPct) { best = cat; bestPct = pct; }
  }
  return best;
}

export function describeBreakdown(breakdown: Partial<Record<FoodCategory, number>>): string {
  return CATEGORY_ORDER
    .filter((cat) => (breakdown[cat] ?? 0) > 0)
    .map((cat) => `${categoryLabel(cat)} ${breakdown[cat]}%`)
    .join(' · ');
}
