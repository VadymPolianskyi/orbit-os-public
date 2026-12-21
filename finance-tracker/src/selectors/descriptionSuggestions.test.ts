import { describe, it, expect } from 'vitest';
import { descriptionSuggestions, exactDescriptionMatch } from './descriptionSuggestions';
import type { MonthlyEntry } from '../types';

let n = 0;
const e = (name: string, categoryId: string, subcategoryId?: string, paidDate = '2026-05-01'): MonthlyEntry =>
  ({ id: String(n++), name, categoryId, subcategoryId, year: 2026, month: 5, plannedAmount: 100, isPaid: true, paidDate } as MonthlyEntry);

describe('descriptionSuggestions', () => {
  it('returns nothing for an empty query', () => {
    expect(descriptionSuggestions([e('Mercado', 'a')], '  ')).toEqual([]);
  });
  it('matches ignoring case and accents, prefix before substring', () => {
    const r = descriptionSuggestions([e('Super Mercado', 'a'), e('Mercadão', 'b'), e('Mercadão', 'b')], 'MERCAD');
    expect(r.map((s) => s.name)).toEqual(['Mercadão', 'Super Mercado']);
  });
  it('picks the most used category/subcategory, ties to the most recent', () => {
    const entries = [
      e('Brasa Kennedy', 'casa', undefined, '2026-01-01'),
      e('Brasa Kennedy', 'rest', 'jantar', '2026-02-01'),
      e('Brasa Kennedy', 'rest', 'jantar', '2026-03-01'),
    ];
    expect(descriptionSuggestions(entries, 'brasa')[0]).toMatchObject({ categoryId: 'rest', subcategoryId: 'jantar', count: 3 });
  });
  it('drops an exact match from the list but exactDescriptionMatch finds it', () => {
    const entries = [e('Brasa Kennedy', 'rest', 'jantar')];
    expect(descriptionSuggestions(entries, 'brasa kennedy')).toEqual([]);
    expect(exactDescriptionMatch(entries, 'Brasa  Kennedy'.replace('  ', ' '))).toMatchObject({ categoryId: 'rest' });
    expect(exactDescriptionMatch(entries, 'brasa')).toBeNull();
  });
});
