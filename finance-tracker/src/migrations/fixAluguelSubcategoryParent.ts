// i18n-ignore-file: one-off data migration; the names and notes it writes are stored user data.
import { normalizeName } from '../utils/normalizeName';

/**
 * "Aluguel/Financ." belongs to exactly one category, Casa (`sub-aluguel` in
 * `seed.ts`). In some persisted stores it was copied under other categories as
 * well, so it appeared first in the Subcategoria picker of Alimentação,
 * Transporte, and so on — and nothing in the running app creates those rows,
 * so they come from stored data (older code, an old backup restored by hand).
 *
 * This used to run once, guarded by a localStorage flag that was bumped to v3
 * because each version "fixed" it and it came back anyway. A one-shot repair
 * can't survive data that gets reintroduced after it ran, so this is now an
 * idempotent check that runs on every boot and after a backup import: a no-op
 * once exactly one "Aluguel/Financ." exists and it sits under Casa.
 *
 * What a repair does:
 *  1. Keeps one canonical row — the seed id `sub-aluguel` if present, otherwise
 *     the one already under Casa, otherwise the first — and parents it to Casa
 *     (found by its seed id `cat-casa`, so renaming the category can't defeat it).
 *  2. Deletes every other row with that name.
 *  3. Fixes lançamentos / recorrentes / parcelamentos that pointed at a deleted
 *     row. One in Casa moves to the canonical row. One in any OTHER category
 *     only loses its subcategory: moving it would leave a "Transporte ›
 *     Aluguel/Financ." pair that no picker can show or edit, so the safe move
 *     is to keep the category and amounts and drop only the stray label.
 */

// Compared on letters and digits only, so a different slash character, a missing
// dot or stray spacing ("Aluguel / Financ", "Aluguel∕Financ.") still counts — these
// rows came from hand-edited and imported data, and a lookalike that slips past an
// exact match is indistinguishable from "the repair didn't work".
const looseKey = (name: string) => normalizeName(name).replace(/[^a-z0-9]/g, '');
const isAluguel = (name: string) => looseKey(name) === looseKey('Aluguel/Financ.');

/**
 * The seed ids of the category and subcategory this repair is anchored to. Ids
 * survive a rename; names don't. Every earlier version of this repair looked the
 * category up by the literal name "Casa" and silently did nothing when it wasn't
 * found, so renaming Casa (categories are freely renamed — e.g. "Transporte (sem
 * carro)") made it a no-op that could never be fixed by bumping its version.
 */
const CASA_ID = 'cat-casa';
const CANONICAL_SUB_ID = 'sub-aluguel';

function findCasa(categories: Cat[], rows: Sub[], refs: Ref[]): Cat | undefined {
  const byId = (id: string | undefined) => categories.find((c) => c.id === id);
  return (
    byId(CASA_ID) ??
    categories.find((c) => normalizeName(c.name) === normalizeName('Casa')) ??
    // Casa is neither at its seed id nor under its seed name: trust wherever the
    // canonical row currently sits...
    byId(rows.find((r) => r.id === CANONICAL_SUB_ID)?.categoryId) ??
    // ...and failing that, the category where it is actually USED. The user logs
    // rent under its real home, so the category with the most lançamentos /
    // recorrentes / parcelamentos pointing at one of these rows is the right parent
    // even when every id and name has drifted. This is what guarantees the repair
    // can always act: returning "no anchor" and leaving N copies in place was the
    // silent failure behind this bug resurfacing after each "fix".
    byId(mostReferencedCategory(rows, refs)) ??
    // Nothing references any copy: keep the first row where it is.
    byId(rows[0]?.categoryId)
  );
}

function mostReferencedCategory(rows: Sub[], refs: Ref[]): string | undefined {
  const rowIds = new Set(rows.map((r) => r.id));
  const counts = new Map<string, number>();
  for (const r of refs) {
    if (r.subcategoryId && rowIds.has(r.subcategoryId) && r.categoryId) {
      counts.set(r.categoryId, (counts.get(r.categoryId) ?? 0) + 1);
    }
  }
  let best: string | undefined;
  let bestN = 0;
  for (const [cat, n] of counts) if (n > bestN) { best = cat; bestN = n; }
  return best;
}

interface Sub { id: string; categoryId: string; name: string }
interface Cat { id: string; name: string }
interface Ref { categoryId?: string; subcategoryId?: string }

export interface AluguelRepairInput<E extends Ref = Ref, T extends Ref = Ref, P extends Ref = Ref> {
  categories: Cat[];
  subcategories: Sub[];
  entries?: E[];
  templates?: T[];
  plans?: P[];
}

export interface AluguelRepairResult<E extends Ref = Ref, T extends Ref = Ref, P extends Ref = Ref> {
  changed: boolean;
  subcategories: Sub[];
  entries: E[];
  templates: T[];
  plans: P[];
  /** Rows deleted, for the log line. */
  removed: number;
}

/** Pure — takes plain arrays, returns new ones. Never mutates its input. */
export function repairAluguelSubcategory<E extends Ref, T extends Ref, P extends Ref>(
  input: AluguelRepairInput<E, T, P>
): AluguelRepairResult<E, T, P> {
  const entries = input.entries ?? [];
  const templates = input.templates ?? [];
  const plans = input.plans ?? [];
  const unchanged: AluguelRepairResult<E, T, P> = {
    changed: false, subcategories: input.subcategories, entries, templates, plans, removed: 0,
  };

  const rows = input.subcategories.filter((s) => isAluguel(s.name));
  if (rows.length === 0) return unchanged;

  const casa = findCasa(input.categories, rows, [...entries, ...templates, ...plans]);
  if (!casa) return unchanged;

  const survivor =
    rows.find((s) => s.id === CANONICAL_SUB_ID) ?? rows.find((s) => s.categoryId === casa.id) ?? rows[0];
  const strayIds = new Set(rows.filter((s) => s.id !== survivor.id).map((s) => s.id));
  const needsRepoint = survivor.categoryId !== casa.id;

  if (strayIds.size === 0 && !needsRepoint) return unchanged;

  const subcategories = input.subcategories
    .filter((s) => !strayIds.has(s.id))
    .map((s) => (s.id === survivor.id ? { ...s, categoryId: casa.id } : s));

  const remap = <R extends Ref>(items: R[]): R[] =>
    items.map((item) => {
      if (!item.subcategoryId || !strayIds.has(item.subcategoryId)) return item;
      return { ...item, subcategoryId: item.categoryId === casa.id ? survivor.id : undefined };
    });

  return {
    changed: true,
    subcategories,
    entries: remap(entries),
    templates: remap(templates),
    plans: remap(plans),
    removed: strayIds.size,
  };
}

/**
 * Boot wrapper — patches the raw persisted Zustand JSON before any store
 * hydrates, like every other migration here (see main.tsx for why that order
 * matters). No guard flag: see the note above.
 */
export function fixAluguelSubcategoryParent(): void {
  const catsRaw = localStorage.getItem('finance-categories');
  if (!catsRaw) return;

  const cats: { state: { categories: Cat[]; subcategories: Sub[] }; version: number } = JSON.parse(catsRaw);
  if (!Array.isArray(cats.state?.categories) || !Array.isArray(cats.state?.subcategories)) return;

  const sources = [
    ['finance-entries', 'entries'],
    ['finance-templates', 'templates'],
    ['finance-installments', 'plans'],
  ] as const;
  const parsed = sources.map(([key, arrayKey]) => {
    const raw = localStorage.getItem(key);
    const json: { state: Record<string, unknown> } | null = raw ? JSON.parse(raw) : null;
    const items = json?.state?.[arrayKey];
    return { key, arrayKey, json, items: Array.isArray(items) ? (items as Ref[]) : [] };
  });

  const result = repairAluguelSubcategory({
    categories: cats.state.categories,
    subcategories: cats.state.subcategories,
    entries: parsed[0].items,
    templates: parsed[1].items,
    plans: parsed[2].items,
  });
  if (!result.changed) {
    // Say so when it could not act: strays still present with no Casa to anchor
    // them to is exactly the silent failure this used to hide.
    const strays = cats.state.subcategories.filter((s) => isAluguel(s.name));
    if (strays.length > 1) {
      console.warn(
        `[Finança] ${strays.length} "Aluguel/Financ." rows exist but none could be anchored to a Casa category — repair skipped.`,
        strays.map((s) => ({ id: s.id, categoryId: s.categoryId }))
      );
    }
    return;
  }

  cats.state.subcategories = result.subcategories;
  localStorage.setItem('finance-categories', JSON.stringify(cats));

  const repaired = [result.entries, result.templates, result.plans];
  parsed.forEach((p, i) => {
    if (!p.json) return;
    p.json.state[p.arrayKey] = repaired[i];
    localStorage.setItem(p.key, JSON.stringify(p.json));
  });

  console.log(
    `[Finança] Repaired "Aluguel/Financ." — kept the Casa row${
      result.removed > 0 ? `, removed ${result.removed} stray cop${result.removed === 1 ? 'y' : 'ies'} under other categories` : ''
    }.`
  );
}
