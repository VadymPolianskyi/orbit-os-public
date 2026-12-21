// i18n-ignore-file: one-off data migration; the names and notes it writes are stored user data.
import { nanoid } from '../store/nanoid';

/**
 * One-time repair: two earlier migrations (addRecommendedCategories.ts,
 * addElectronicsCategory.ts) generated new category ids from `Date.now()` +
 * a per-file counter that both reset to 0 — when they ran back-to-back in
 * the same JS tick (always, the first time each user's app booted after
 * either shipped, before their own guard flags got set), their first newly
 * created category collided on the exact same id string. Two categories then
 * silently shared one id: picking either one in a dropdown wrote the same
 * `categoryId`, so a subcategory added under either one afterward (e.g.
 * "Aluguel/Financ." showing up in an unrelated category's picker) actually
 * belongs to both at once.
 *
 * This finds any id used by more than one category and gives every
 * occurrence after the first a fresh, unique id (via the same collision-safe
 * `nanoid()` every other add-category flow already uses). It can't undo
 * which of the two a given MonthlyEntry/subcategory "really" meant — that
 * information was already lost the moment the id collided — but it stops
 * the mix-up from getting wider going forward: new entries/subcategories
 * added under either category from now on land on genuinely distinct ids.
 *
 * Runs once, guarded by 'finance-categories-dedupe-ids' in localStorage.
 */
export function dedupeCategoryIds(): void {
  if (localStorage.getItem('finance-categories-dedupe-ids')) return;

  const raw = localStorage.getItem('finance-categories');
  if (!raw) {
    localStorage.setItem('finance-categories-dedupe-ids', '1');
    return;
  }

  const parsed: { state: { categories: { id: string; name: string }[] }; version: number } = JSON.parse(raw);
  const seen = new Set<string>();
  let changed = false;

  for (const cat of parsed.state.categories ?? []) {
    if (seen.has(cat.id)) {
      console.log(`[Finança] Split duplicate category id — "${cat.name}" was sharing an id with another category, gave it a new one.`);
      cat.id = nanoid();
      changed = true;
    }
    seen.add(cat.id);
  }

  if (changed) {
    localStorage.setItem('finance-categories', JSON.stringify(parsed));
  }

  localStorage.setItem('finance-categories-dedupe-ids', '1');
}
