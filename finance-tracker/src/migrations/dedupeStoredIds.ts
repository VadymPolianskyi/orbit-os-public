// i18n-ignore-file: one-off data migration; the names and notes it writes are stored user data.
import { nanoid } from '../store/nanoid';

/**
 * Gives every repeat of an id a fresh one, keeping the first row that uses it.
 *
 * The bug this exists for: the Subcategoria picker showed "Aluguel/Financ." under
 * every category. The store held two Casa rows with the SAME id, `sub-aluguel` —
 * "Aluguel/Financ." (the user's seed) and "Aluguel" (the store's own seed list,
 * added by an older version of the persist migration that matched on name but not
 * on id). Every list in the app is keyed by `id`, and React cannot reconcile
 * duplicate keys: when the form switches from Casa (its default) to another
 * category, the stale `<option>` for the duplicated key stays in the DOM, first in
 * the list, under whatever category is chosen next. Nothing about it is visible in
 * the data except the repeated id, which is why four attempts at removing "stray
 * rows" found nothing to remove.
 *
 * Nothing is deleted and nothing is remapped. Lançamentos pointing at the shared id
 * keep pointing at the first row, which is the one the user actually had; the later
 * row becomes a distinct subcategory nothing references yet.
 */
export function withUniqueIds<T extends { id: string }>(rows: T[]): { rows: T[]; renamed: number } {
  const seen = new Set<string>();
  let renamed = 0;
  const out = rows.map((row) => {
    if (!seen.has(row.id)) {
      seen.add(row.id);
      return row;
    }
    renamed += 1;
    const id = nanoid();
    seen.add(id);
    return { ...row, id };
  });
  return { rows: renamed > 0 ? out : rows, renamed };
}

/**
 * Boot wrapper — patches the raw persisted JSON before any store hydrates (see
 * main.tsx for why that order matters). No guard flag: it is a no-op once ids are
 * unique, and a one-shot version could never catch duplicates that arrive later
 * (a restored backup, another tab writing stale state).
 */
export function dedupeStoredIds(): void {
  const raw = localStorage.getItem('finance-categories');
  if (!raw) return;

  const parsed: { state?: { categories?: { id: string }[]; subcategories?: { id: string }[] } } = JSON.parse(raw);
  const state = parsed.state;
  if (!state) return;

  let total = 0;
  for (const key of ['categories', 'subcategories'] as const) {
    const list = state[key];
    if (!Array.isArray(list)) continue;
    const { rows, renamed } = withUniqueIds(list);
    if (renamed > 0) {
      state[key] = rows;
      total += renamed;
    }
  }
  if (total === 0) return;

  localStorage.setItem('finance-categories', JSON.stringify(parsed));
  console.log(`[Finança] Gave ${total} duplicated categor${total === 1 ? 'y/subcategory id' : 'y/subcategory ids'} a fresh unique id.`);
}
