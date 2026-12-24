import type { MonthlyEntry } from '../types';
import { normalizeName } from '../utils/normalizeName';
import { isWalletReturn } from './walletSelectors';

export interface DescriptionSuggestion {
  name: string; // most recent spelling
  categoryId: string;
  subcategoryId?: string;
  creditCardId?: string;
  count: number; // times this description was logged
}

const MAX_SUGGESTIONS = 6;

/**
 * Past descriptions matching what's being typed, each paired with the category and
 * subcategory it was most often filed under (ties go to the most recent) — so picking
 * one can fill the rest of the form. Every entry counts, planned or ad-hoc, since a
 * "Netflix" on the board is as good a hint as one logged on the fly.
 *
 * Matching is accent/case-insensitive: prefix matches rank above substring matches,
 * then more-used above less-used. An exact match to the whole query is dropped —
 * nothing left to complete.
 */
export function descriptionSuggestions(
  entries: MonthlyEntry[],
  query: string,
  limit = MAX_SUGGESTIONS,
): DescriptionSuggestion[] {
  const q = normalizeName(query);
  return rank(entries, q, limit).filter((s) => normalizeName(s.name) !== q);
}

function rank(entries: MonthlyEntry[], q: string, limit: number): DescriptionSuggestion[] {
  if (!q) return [];

  type Bucket = { name: string; lastKey: string; pairs: Map<string, { count: number; lastKey: string; e: MonthlyEntry }> };
  const byName = new Map<string, Bucket>();
  for (const e of entries) {
    if (e.refundOf || isWalletReturn(e)) continue;
    const n = normalizeName(e.name);
    if (!n.includes(q)) continue;
    const key = e.paidDate ?? `${e.year}-${String(e.month).padStart(2, '0')}-${String(e.dueDayOfMonth ?? 1).padStart(2, '0')}`;
    let b = byName.get(n);
    if (!b) { b = { name: e.name, lastKey: '', pairs: new Map() }; byName.set(n, b); }
    if (key >= b.lastKey) { b.lastKey = key; b.name = e.name; }
    const pk = `${e.categoryId}::${e.subcategoryId ?? ''}`;
    const p = b.pairs.get(pk);
    if (p) { p.count += 1; if (key >= p.lastKey) { p.lastKey = key; p.e = e; } }
    else b.pairs.set(pk, { count: 1, lastKey: key, e });
  }

  const ranked: (DescriptionSuggestion & { prefix: boolean })[] = [];
  for (const [n, b] of byName) {
    const best = [...b.pairs.values()].sort((a, c) => c.count - a.count || (a.lastKey < c.lastKey ? 1 : -1))[0];
    ranked.push({
      name: b.name,
      categoryId: best.e.categoryId,
      subcategoryId: best.e.subcategoryId,
      creditCardId: best.e.creditCardId,
      count: [...b.pairs.values()].reduce((s, p) => s + p.count, 0),
      prefix: n.startsWith(q),
    });
  }
  return ranked
    .sort((a, b) => Number(b.prefix) - Number(a.prefix) || b.count - a.count)
    .slice(0, limit)
    .map((s) => ({ name: s.name, categoryId: s.categoryId, subcategoryId: s.subcategoryId, creditCardId: s.creditCardId, count: s.count }));
}

/** The remembered category/subcategory/card for a description typed in full (exact, accent-insensitive). */
export function exactDescriptionMatch(entries: MonthlyEntry[], name: string): DescriptionSuggestion | null {
  const q = normalizeName(name);
  if (!q) return null;
  return rank(entries, q, Infinity).find((s) => normalizeName(s.name) === q) ?? null;
}
