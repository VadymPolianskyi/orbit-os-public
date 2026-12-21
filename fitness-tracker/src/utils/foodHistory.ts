import type { FoodEntry } from '../types';
import { foodMatchScore, normalize } from '../data/foodDatabase';

/**
 * Previously logged foods matching `query`, newest first, one per distinct
 * name — so a food typed in by hand (not in the catalog) can be found and
 * re-logged instead of retyped. Names in `exclude` (already offered from the
 * catalog/recipes) are skipped.
 */
export function recentFoodMatches(entries: FoodEntry[], query: string, exclude: Set<string>, limit = 3): FoodEntry[] {
  if (!query.trim()) return [];
  const seen = new Set<string>();
  const out: FoodEntry[] = [];
  const newestFirst = [...entries].sort((a, b) => b.date.localeCompare(a.date));
  for (const e of newestFirst) {
    const key = normalize(e.name);
    if (!key || seen.has(key) || exclude.has(key)) continue;
    seen.add(key);
    if (foodMatchScore(e.name, query) > 0) out.push(e);
    if (out.length >= limit) break;
  }
  return out;
}
