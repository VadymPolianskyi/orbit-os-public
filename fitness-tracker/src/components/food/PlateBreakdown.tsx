import { CATEGORY_ORDER, categoryLabel, CATEGORY_COLORS } from '../../data/foodCategories';
import type { FoodEntry, FoodCategory } from '../../types';

interface Props {
  entries: FoodEntry[];
  compact?: boolean; // smaller bar + no title, for use inside a meal card
}

export function PlateBreakdown({ entries, compact = false }: Props) {
  if (entries.length === 0) return null;

  const caloriesByCategory: Record<FoodCategory, number> = {} as Record<FoodCategory, number>;
  const gramsByCategory: Record<FoodCategory, number> = {} as Record<FoodCategory, number>;
  let totalCalories = 0;

  for (const e of entries) {
    if (e.categoryBreakdown) {
      // Mixed dish — split its calories/grams across every category it's tagged with,
      // instead of dumping the whole entry into one bucket (e.g. 'other').
      for (const cat of Object.keys(e.categoryBreakdown) as FoodCategory[]) {
        const share = (e.categoryBreakdown[cat] ?? 0) / 100;
        caloriesByCategory[cat] = (caloriesByCategory[cat] ?? 0) + e.calories * share;
        if (e.grams != null) gramsByCategory[cat] = (gramsByCategory[cat] ?? 0) + e.grams * share;
      }
    } else {
      const cat = e.category ?? 'other';
      caloriesByCategory[cat] = (caloriesByCategory[cat] ?? 0) + e.calories;
      if (e.grams != null) gramsByCategory[cat] = (gramsByCategory[cat] ?? 0) + e.grams;
    }
    totalCalories += e.calories;
  }

  if (totalCalories <= 0) return null;

  const rows = CATEGORY_ORDER
    .map((cat) => ({
      cat,
      calories: caloriesByCategory[cat] ?? 0,
      grams: gramsByCategory[cat],
      pct: Math.round(((caloriesByCategory[cat] ?? 0) / totalCalories) * 100),
    }))
    .filter((r) => r.calories > 0)
    .sort((a, b) => b.calories - a.calories);

  return (
    <div className={compact ? '' : 'space-y-2'}>
      <div className={`flex w-full overflow-hidden rounded-full ${compact ? 'h-1.5' : 'h-2.5'} bg-slate-100 dark:bg-slate-800`}>
        {rows.map((r) => (
          <div
            key={r.cat}
            style={{ width: `${r.pct}%`, backgroundColor: CATEGORY_COLORS[r.cat] }}
            title={`${categoryLabel(r.cat)} — ${r.pct}%`}
          />
        ))}
      </div>
      <div className={`flex flex-wrap gap-x-3 gap-y-1 ${compact ? 'text-[11px]' : 'text-xs'}`}>
        {rows.map((r) => (
          <span key={r.cat} className="flex items-center gap-1 text-slate-500 dark:text-slate-400">
            <span
              className="inline-block w-2 h-2 rounded-full flex-shrink-0"
              style={{ backgroundColor: CATEGORY_COLORS[r.cat] }}
            />
            {categoryLabel(r.cat)}
            <span className="font-medium text-slate-700 dark:text-slate-200">{r.pct}%</span>
            {r.grams != null && <span className="text-slate-400 dark:text-slate-500">· {Math.round(r.grams)}g</span>}
          </span>
        ))}
      </div>
    </div>
  );
}
