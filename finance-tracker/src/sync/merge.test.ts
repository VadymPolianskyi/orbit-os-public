// SHARED TEST: same copy in every app that has src/sync/.
import { describe, it, expect } from 'vitest';
import { mergeDocs, deepEqual, type Json } from './merge';

const e = (id: string, extra: Record<string, Json> = {}) => ({ id, name: id, ...extra });

describe('deepEqual', () => {
  it('compares structure, not identity, and ignores key order', () => {
    expect(deepEqual({ a: [1, { b: 2 }], c: null }, { c: null, a: [1, { b: 2 }] })).toBe(true);
    expect(deepEqual({ a: 1 }, { a: 1, b: undefined })).toBe(false);
    expect(deepEqual([1, 2], [2, 1])).toBe(false);
    expect(deepEqual({}, [])).toBe(false);
    expect(deepEqual(null, {})).toBe(false);
  });
});

describe('mergeDocs: lists of items with ids', () => {
  const base = { entries: [e('a'), e('b'), e('c')] };

  it('keeps additions from both sides', () => {
    const mine = { entries: [...base.entries, e('mine')] };
    const theirs = { entries: [...base.entries, e('theirs')] };
    const ids = (mergeDocs(base, mine, theirs) as { entries: { id: string }[] }).entries.map((x) => x.id);
    expect(ids.sort()).toEqual(['a', 'b', 'c', 'mine', 'theirs']);
  });

  it('applies deletions from both sides', () => {
    const mine = { entries: [e('a'), e('c')] }; // I deleted b
    const theirs = { entries: [e('a'), e('b')] }; // they deleted c
    expect(mergeDocs(base, mine, theirs)).toEqual({ entries: [e('a')] });
  });

  it('an edit beats a delete, on either side', () => {
    const editedByMe = { entries: [e('a'), e('b', { amount: 5 }), e('c')] };
    const deletedByThem = { entries: [e('a'), e('c')] };
    expect(mergeDocs(base, editedByMe, deletedByThem)).toEqual({ entries: [e('a'), e('b', { amount: 5 }), e('c')] });
    expect(mergeDocs(base, deletedByThem, editedByMe)).toEqual({ entries: [e('a'), e('b', { amount: 5 }), e('c')] });
  });

  it('merges edits to different fields of the same item, and mine wins on the same field', () => {
    const b0 = { entries: [{ id: 'x', amount: 1, paid: false, note: 'n' }] };
    const mine = { entries: [{ id: 'x', amount: 2, paid: false, note: 'mine' }] };
    const theirs = { entries: [{ id: 'x', amount: 1, paid: true, note: 'theirs' }] };
    expect(mergeDocs(b0, mine, theirs)).toEqual({ entries: [{ id: 'x', amount: 2, paid: true, note: 'mine' }] });
  });

  it('takes their edit when I did not touch the item', () => {
    const theirs = { entries: [e('a'), e('b', { paid: true }), e('c')] };
    expect(mergeDocs(base, base, theirs)).toEqual(theirs);
  });

  it('never produces duplicate ids, even when both sides add the same id', () => {
    const mine = { entries: [...base.entries, e('tpl-1-2026-12', { by: 'me' })] };
    const theirs = { entries: [...base.entries, e('tpl-1-2026-12', { by: 'them' })] };
    const merged = mergeDocs(base, mine, theirs) as { entries: { id: string; by?: string }[] };
    expect(merged.entries.filter((x) => x.id === 'tpl-1-2026-12')).toEqual([e('tpl-1-2026-12', { by: 'me' })]);
    const dup = { entries: [e('a'), e('a', { v: 2 })] };
    expect((mergeDocs({ entries: [] }, dup, { entries: [e('z')] }) as { entries: unknown[] }).entries).toHaveLength(2);
  });

  it('places their additions next to their neighbours', () => {
    const theirs = { entries: [e('a'), e('new'), e('b'), e('c')] };
    const mine = { entries: [e('a'), e('b'), e('c', { paid: true })] };
    const ids = (mergeDocs(base, mine, theirs) as { entries: { id: string }[] }).entries.map((x) => x.id);
    expect(ids).toEqual(['a', 'new', 'b', 'c']);
  });

  it('works with numeric ids', () => {
    const b0 = { list: [{ id: 1 }, { id: 2 }] };
    expect(mergeDocs(b0, { list: [{ id: 1 }, { id: 2 }, { id: 3 }] }, { list: [{ id: 2 }] })).toEqual({ list: [{ id: 2 }, { id: 3 }] });
  });
});

describe('mergeDocs: other values', () => {
  it('merges lists of plain values as sets', () => {
    const base = { dismissed: ['a', 'b'] };
    expect(mergeDocs(base, { dismissed: ['a', 'b', 'c'] }, { dismissed: ['b', 'd'] })).toEqual({ dismissed: ['b', 'c', 'd'] });
  });

  it('merges nested records key by key (habit logs)', () => {
    const base = { logs: { h1: { '2026-12-01': 'success' } } };
    const mine = { logs: { h1: { '2026-12-01': 'success', '2026-12-02': 'fail' } } };
    const theirs = { logs: { h1: { '2026-12-01': 'success' }, h2: { '2026-12-02': 'success' } } };
    expect(mergeDocs(base, mine, theirs)).toEqual({
      logs: { h1: { '2026-12-01': 'success', '2026-12-02': 'fail' }, h2: { '2026-12-02': 'success' } },
    });
  });

  it('respects a key deleted on one side when the other did not change it', () => {
    const base = { months: { '2026-11': 1, '2026-12': 2 } };
    expect(mergeDocs(base, { months: { '2026-12': 2 } }, { months: { '2026-11': 1, '2026-12': 3 } })).toEqual({ months: { '2026-12': 3 } });
  });

  it('a plain value changed on both sides: mine wins; on one side: that side', () => {
    expect(mergeDocs({ v: 1 }, { v: 2 }, { v: 3 })).toEqual({ v: 2 });
    expect(mergeDocs({ v: 1 }, { v: 1 }, { v: 3 })).toEqual({ v: 3 });
    expect(mergeDocs({ v: 1 }, { v: 2 }, { v: 1 })).toEqual({ v: 2 });
  });

  it('lists of objects without ids: mine if I changed it, else theirs', () => {
    const base = { pts: [{ x: 1 }] };
    expect(mergeDocs(base, { pts: [{ x: 2 }] }, { pts: [{ x: 3 }] })).toEqual({ pts: [{ x: 2 }] });
    expect(mergeDocs(base, base, { pts: [{ x: 3 }] })).toEqual({ pts: [{ x: 3 }] });
  });

  it('with no common base, keeps everything from both sides', () => {
    const merged = mergeDocs(undefined, { entries: [e('a')], x: 1 }, { entries: [e('b')], y: 2 }) as Record<string, unknown>;
    expect(merged).toEqual({ entries: [e('a'), e('b')], x: 1, y: 2 });
  });

  it('is idempotent and symmetric in what it keeps', () => {
    const base = { s: { state: { entries: [e('a'), e('b')] }, version: 1 } };
    const mine = { s: { state: { entries: [e('a'), e('m')] }, version: 1 } };
    const theirs = { s: { state: { entries: [e('a'), e('b'), e('t')] }, version: 2 } };
    const once = mergeDocs(base, mine, theirs);
    expect(mergeDocs(theirs, once, theirs)).toEqual(once);
    const flipped = mergeDocs(base, theirs, mine) as typeof base;
    const ids = (d: unknown) => (d as typeof base).s.state.entries.map((x) => x.id).sort();
    expect(ids(flipped)).toEqual(ids(once));
    expect((once as typeof base).s.version).toBe(2); // only they bumped it
  });
});
