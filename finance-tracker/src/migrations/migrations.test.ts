// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { fixAluguelSubcategoryParent, repairAluguelSubcategory } from './fixAluguelSubcategoryParent';
import { dedupeCategoryIds } from './dedupeCategoryIds';
import { dedupeStoredIds, withUniqueIds } from './dedupeStoredIds';

// Migrations patch the raw persisted Zustand JSON ({ state, version }) before
// any store hydrates — these fixtures use that exact shape.
const put = (key: string, state: unknown) => localStorage.setItem(key, JSON.stringify({ state, version: 0 }));
const get = <T = Record<string, unknown>>(key: string) => JSON.parse(localStorage.getItem(key)!).state as T;
type E = { id?: string; year: number; month: number; name: string; [k: string]: unknown };

beforeEach(() => {
  localStorage.clear();
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});


describe('fixAluguelSubcategoryParent', () => {
  // The reported state: a copy of Aluguel/Financ. under every category, each with
  // its own id, so it was the first option in every Subcategoria picker.
  const categories = [
    { id: 'cat-casa', name: 'Casa' },
    { id: 'cat-transp', name: 'Transporte (sem carro)' },
    { id: 'cat-alim', name: 'Alimentação' },
  ];
  const subcategories = [
    { id: 'sub-aluguel', categoryId: 'cat-casa', name: 'Aluguel/Financ.' },
    { id: 'stray-t', categoryId: 'cat-transp', name: 'Aluguel/Financ.' },
    { id: 'viagens', categoryId: 'cat-transp', name: 'Viagens' },
    { id: 'stray-a', categoryId: 'cat-alim', name: 'aluguel/financ.' },
    { id: 'super', categoryId: 'cat-alim', name: 'Supermercado' },
  ];
  const subsOf = (subs: { id: string; categoryId: string }[], cat: string) =>
    subs.filter((s) => s.categoryId === cat).map((s) => s.id);

  describe('repairAluguelSubcategory (pure)', () => {
    it('leaves exactly one Aluguel/Financ., under Casa, and no other category offers it', () => {
      const r = repairAluguelSubcategory({ categories, subcategories });
      expect(r.changed).toBe(true);
      expect(r.removed).toBe(2);
      expect(subsOf(r.subcategories, 'cat-casa')).toEqual(['sub-aluguel']);
      expect(subsOf(r.subcategories, 'cat-transp')).toEqual(['viagens']);
      expect(subsOf(r.subcategories, 'cat-alim')).toEqual(['super']);
    });

    it('keeps the category and drops only the stray label on a lançamento outside Casa', () => {
      // Remapping it to Casa's row would leave "Transporte › Aluguel/Financ." — a pair
      // no picker can show or edit. Amounts and category must be untouched.
      const entries = [{ categoryId: 'cat-transp', subcategoryId: 'stray-t', plannedAmount: 500 }];
      const r = repairAluguelSubcategory({ categories, subcategories, entries });
      expect(r.entries[0]).toMatchObject({ categoryId: 'cat-transp', subcategoryId: undefined, plannedAmount: 500 });
    });

    it('moves a lançamento that is already in Casa onto the surviving row', () => {
      const entries = [{ categoryId: 'cat-casa', subcategoryId: 'stray-t' }];
      expect(repairAluguelSubcategory({ categories, subcategories, entries }).entries[0].subcategoryId).toBe('sub-aluguel');
    });

    it('leaves references to a non-Aluguel subcategory alone', () => {
      const entries = [{ categoryId: 'cat-transp', subcategoryId: 'viagens' }];
      expect(repairAluguelSubcategory({ categories, subcategories, entries }).entries[0].subcategoryId).toBe('viagens');
    });

    it('re-parents a lone Aluguel/Financ. that ended up under the wrong category', () => {
      const lone = [{ id: 'x', categoryId: 'cat-alim', name: 'Aluguel/Financ.' }];
      const r = repairAluguelSubcategory({ categories, subcategories: lone });
      expect(r.subcategories).toEqual([{ id: 'x', categoryId: 'cat-casa', name: 'Aluguel/Financ.' }]);
    });

    it('still repairs when Casa has been renamed — it is found by its seed id, not its name', () => {
      // The regression behind "it keeps coming back": every earlier repair looked the
      // category up by the literal name "Casa" and silently did nothing once it was
      // renamed, so no version bump could ever have fixed this.
      const renamed = [{ id: 'cat-casa', name: 'Moradia' }, ...categories.slice(1)];
      const r = repairAluguelSubcategory({ categories: renamed, subcategories });
      expect(r.changed).toBe(true);
      expect(subsOf(r.subcategories, 'cat-casa')).toEqual(['sub-aluguel']);
      expect(subsOf(r.subcategories, 'cat-alim')).toEqual(['super']);
    });

    it('anchors to the seed row\'s own category when neither the id nor the name "Casa" exists', () => {
      const cats = [{ id: 'c1', name: 'Moradia' }, { id: 'c2', name: 'Educação' }];
      const subs = [
        { id: 'sub-aluguel', categoryId: 'c1', name: 'Aluguel/Financ.' },
        { id: 'stray', categoryId: 'c2', name: 'Aluguel/Financ.' },
      ];
      const r = repairAluguelSubcategory({ categories: cats, subcategories: subs });
      expect(r.subcategories.map((x) => x.id)).toEqual(['sub-aluguel']);
    });

    it('acts even with no Casa and no seed row: keeps the copy where it is actually used', () => {
      // The silent failure: with nothing to anchor to, the repair used to return
      // untouched and leave every copy in place. The category whose lançamentos use
      // the row is its real home, so that one wins.
      const cats = [{ id: 'c1', name: 'Moradia' }, { id: 'c2', name: 'Educação' }, { id: 'c3', name: 'Ozzy' }];
      const subs = [
        { id: 'r1', categoryId: 'c2', name: 'Aluguel/Financ.' },
        { id: 'r2', categoryId: 'c1', name: 'Aluguel/Financ.' },
        { id: 'r3', categoryId: 'c3', name: 'Aluguel/Financ.' },
      ];
      const entries = [
        { categoryId: 'c1', subcategoryId: 'r2' },
        { categoryId: 'c1', subcategoryId: 'r2' },
        { categoryId: 'c2', subcategoryId: 'r1' },
      ];
      const r = repairAluguelSubcategory({ categories: cats, subcategories: subs, entries });
      expect(r.subcategories.map((x) => x.id)).toEqual(['r2']);
      expect(r.subcategories[0].categoryId).toBe('c1');
      // the entry in the losing category keeps its category, loses only the label
      expect(r.entries[2]).toMatchObject({ categoryId: 'c2', subcategoryId: undefined });
    });

    it('acts even with no Casa, no seed row and no references at all: collapses to one', () => {
      const cats = [{ id: 'c1', name: 'Moradia' }, { id: 'c2', name: 'Ozzy' }];
      const subs = [
        { id: 'a', categoryId: 'c1', name: 'Aluguel/Financ.' },
        { id: 'b', categoryId: 'c2', name: 'Aluguel/Financ.' },
      ];
      const r = repairAluguelSubcategory({ categories: cats, subcategories: subs });
      expect(r.changed).toBe(true);
      expect(r.subcategories).toHaveLength(1);
    });

    it('matches look-alike names: a different slash, no dot, stray spacing', () => {
      const lookalikes = [
        { id: 'sub-aluguel', categoryId: 'cat-casa', name: 'Aluguel/Financ.' },
        { id: 'a', categoryId: 'cat-alim', name: 'Aluguel∕Financ.' }, // U+2215 division slash
        { id: 'b', categoryId: 'cat-transp', name: 'Aluguel / Financ' },
        { id: 'c', categoryId: 'cat-alim', name: ' ALUGUEL/FINANC.\u00a0' },
      ];
      const r = repairAluguelSubcategory({ categories, subcategories: lookalikes });
      expect(r.subcategories.map((x) => x.id)).toEqual(['sub-aluguel']);
    });

    it('does not swallow a different subcategory that merely starts with "Aluguel"', () => {
      const subs = [
        { id: 'sub-aluguel', categoryId: 'cat-casa', name: 'Aluguel/Financ.' },
        { id: 'carro', categoryId: 'cat-transp', name: 'Aluguel de carro' },
        { id: 'plain', categoryId: 'cat-alim', name: 'Aluguel' },
      ];
      const r = repairAluguelSubcategory({ categories, subcategories: subs });
      expect(r.changed).toBe(false);
      expect(r.subcategories.map((x) => x.id)).toEqual(['sub-aluguel', 'carro', 'plain']);
    });

    it('is idempotent — the second pass finds nothing to do', () => {
      const once = repairAluguelSubcategory({ categories, subcategories });
      const twice = repairAluguelSubcategory({ categories, subcategories: once.subcategories });
      expect(twice.changed).toBe(false);
    });

    it('does not touch the input arrays', () => {
      const before = JSON.stringify(subcategories);
      repairAluguelSubcategory({ categories, subcategories });
      expect(JSON.stringify(subcategories)).toBe(before);
    });

    it('does nothing without a Casa category or without any Aluguel/Financ.', () => {
      expect(repairAluguelSubcategory({ categories: [{ id: 'c', name: 'Outros' }], subcategories }).changed).toBe(false);
      expect(repairAluguelSubcategory({ categories, subcategories: [{ id: 'l', categoryId: 'cat-casa', name: 'Luz' }] }).changed).toBe(false);
    });
  });

  describe('fixAluguelSubcategoryParent (boot)', () => {
    it('repairs persisted data and remaps references', () => {
      put('finance-categories', { categories, subcategories });
      put('finance-entries', { entries: [{ categoryId: 'cat-casa', subcategoryId: 'stray-t' }, { categoryId: 'cat-transp', subcategoryId: 'stray-a' }, { categoryId: 'cat-alim', subcategoryId: 'super' }] });
      put('finance-installments', { plans: [{ categoryId: 'cat-casa', subcategoryId: 'stray-a' }] });
      fixAluguelSubcategoryParent();

      const subs = get<{ subcategories: { id: string; categoryId: string }[] }>('finance-categories').subcategories;
      expect(subsOf(subs, 'cat-casa')).toEqual(['sub-aluguel']);
      expect(get<{ entries: E[] }>('finance-entries').entries.map((e) => e.subcategoryId)).toEqual(['sub-aluguel', undefined, 'super']);
      expect(get<{ plans: E[] }>('finance-installments').plans[0].subcategoryId).toBe('sub-aluguel');
    });

    it('runs on EVERY boot, not once — rows that come back later are removed too', () => {
      // The regression: a guard flag meant anything reintroduced after the first
      // run (a restored backup, stale data) was never repaired.
      put('finance-categories', { categories, subcategories });
      fixAluguelSubcategoryParent();
      expect(subsOf(get<{ subcategories: { id: string; categoryId: string }[] }>('finance-categories').subcategories, 'cat-alim')).toEqual(['super']);

      put('finance-categories', { categories, subcategories }); // the stray rows reappear
      fixAluguelSubcategoryParent();
      expect(subsOf(get<{ subcategories: { id: string; categoryId: string }[] }>('finance-categories').subcategories, 'cat-alim')).toEqual(['super']);
    });

    it('does not rewrite storage when there is nothing to fix', () => {
      const clean = [{ id: 'sub-aluguel', categoryId: 'cat-casa', name: 'Aluguel/Financ.' }];
      put('finance-categories', { categories, subcategories: clean });
      const before = localStorage.getItem('finance-categories');
      fixAluguelSubcategoryParent();
      expect(localStorage.getItem('finance-categories')).toBe(before);
    });

    it('survives missing stores and malformed state', () => {
      expect(() => fixAluguelSubcategoryParent()).not.toThrow(); // nothing persisted yet
      localStorage.setItem('finance-categories', JSON.stringify({ state: {}, version: 0 }));
      expect(() => fixAluguelSubcategoryParent()).not.toThrow();
    });
  });
});

describe('dedupeCategoryIds', () => {
  it('gives every repeat of a shared category id a fresh unique id, keeping the first', () => {
    put('finance-categories', { categories: [{ id: 'same', name: 'A' }, { id: 'same', name: 'B' }, { id: 'same', name: 'C' }] });
    dedupeCategoryIds();
    const ids = get<{ categories: { id: string }[] }>('finance-categories').categories.map((c) => c.id);
    expect(ids[0]).toBe('same');
    expect(new Set(ids).size).toBe(3);
  });
});

describe('withUniqueIds', () => {
  it('keeps the first row for an id and gives every later one a fresh, unique id', () => {
    const rows = [
      { id: 'sub-aluguel', name: 'Aluguel/Financ.' },
      { id: 'sub-aluguel', name: 'Aluguel' },
      { id: 'sub-aluguel', name: 'Aluguel (3)' },
      { id: 'luz', name: 'Luz' },
    ];
    const r = withUniqueIds(rows);
    expect(r.renamed).toBe(2);
    expect(r.rows[0]).toEqual({ id: 'sub-aluguel', name: 'Aluguel/Financ.' });
    expect(r.rows.map((x) => x.name)).toEqual(['Aluguel/Financ.', 'Aluguel', 'Aluguel (3)', 'Luz']); // nothing deleted or reordered
    expect(new Set(r.rows.map((x) => x.id)).size).toBe(4);
    expect(rows[1].id).toBe('sub-aluguel'); // input untouched
  });

  it('returns the very same array when ids are already unique', () => {
    const rows = [{ id: 'a' }, { id: 'b' }];
    expect(withUniqueIds(rows).rows).toBe(rows);
  });
});

describe('dedupeStoredIds (boot)', () => {
  const dup = {
    categories: [{ id: 'cat-casa', name: 'Casa' }, { id: 'ozzy', name: 'Ozzy' }],
    subcategories: [
      { id: 'sub-aluguel', categoryId: 'cat-casa', name: 'Aluguel/Financ.' },
      { id: 'sub-aluguel', categoryId: 'cat-casa', name: 'Aluguel' },
      { id: 'racao', categoryId: 'ozzy', name: 'Raçao' },
    ],
  };

  it('repairs the persisted store; the first row keeps the id, so lançamentos stay with it', () => {
    put('finance-categories', dup);
    dedupeStoredIds();
    const subs = get<{ subcategories: { id: string; name: string }[] }>('finance-categories').subcategories;
    expect(subs.map((s) => s.name)).toEqual(['Aluguel/Financ.', 'Aluguel', 'Raçao']);
    expect(subs[0].id).toBe('sub-aluguel');
    expect(new Set(subs.map((s) => s.id)).size).toBe(3);
  });

  it('also fixes duplicated category ids', () => {
    put('finance-categories', { categories: [{ id: 'x', name: 'A' }, { id: 'x', name: 'B' }], subcategories: [] });
    dedupeStoredIds();
    const ids = get<{ categories: { id: string }[] }>('finance-categories').categories.map((c) => c.id);
    expect(new Set(ids).size).toBe(2);
  });

  it('runs on every boot, so duplicates that arrive later are repaired too', () => {
    put('finance-categories', dup);
    dedupeStoredIds();
    put('finance-categories', dup); // e.g. another tab writes stale state back
    dedupeStoredIds();
    const subs = get<{ subcategories: { id: string }[] }>('finance-categories').subcategories;
    expect(new Set(subs.map((s) => s.id)).size).toBe(3);
  });

  it('does not rewrite storage when ids are already unique, and survives missing or malformed state', () => {
    put('finance-categories', { categories: [{ id: 'a' }], subcategories: [{ id: 's', categoryId: 'a', name: 'S' }] });
    const before = localStorage.getItem('finance-categories');
    dedupeStoredIds();
    expect(localStorage.getItem('finance-categories')).toBe(before);

    localStorage.clear();
    expect(() => dedupeStoredIds()).not.toThrow();
    localStorage.setItem('finance-categories', JSON.stringify({ version: 0 }));
    expect(() => dedupeStoredIds()).not.toThrow();
  });
});
