import type { Lang, Medicine, Symptom } from '../types';

/** Lowercase, no accents/diacritics — "Cólica" matches "colica"; applied to both sides. */
export function norm(s: string): string {
  return s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
}

const LANGS: Lang[] = ['pt', 'uk', 'en'];

export function symptomMatches(s: Symptom, query: string): boolean {
  const q = norm(query);
  if (!q) return true;
  return LANGS.some((l) => norm(s.label[l]).includes(q) || s.synonyms[l].some((x) => norm(x).includes(q)));
}

export function medicineMatches(m: Medicine, query: string): boolean {
  const q = norm(query);
  if (!q) return true;
  const hay = [m.name, m.hintIngredients ?? '', ...(m.info ? LANGS.map((l) => m.info!.displayName[l]) : []), ...(m.info?.ingredients.flatMap((i) => [i.inn, ...LANGS.map((l) => i.name[l])]) ?? [])];
  return hay.some((h) => norm(h).includes(q));
}

/** Same product already in the cabinet? Used to offer "add a box" instead of a new medicine (no AI call). */
export function findSameMedicine(medicines: Medicine[], name: string): Medicine | undefined {
  const key = norm(name).replace(/[^a-z0-9Ѐ-ӿ]+/g, '');
  if (key.length < 3) return undefined;
  return medicines.find((m) => !m.archived && norm(m.name).replace(/[^a-z0-9Ѐ-ӿ]+/g, '') === key);
}
