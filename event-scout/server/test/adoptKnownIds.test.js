import { describe, expect, it } from 'vitest';
import { loadApp } from './loadApp.js';

const { adoptKnownIds } = loadApp().app;

const ev = (id, title, startDate) => ({ id, title, startDate });

describe('adoptKnownIds', () => {
  it('keeps a saved event id when Gemini reports a different time on the same day', () => {
    const fresh = [ev('gemini-new', 'Sexta Jazz', '2026-09-25T22:00:00.000Z')];
    const known = [ev('gemini-old', 'Sexta  jazz!', '2026-09-25T23:00:00.000Z')];
    expect(adoptKnownIds(fresh, known).map((e) => e.id)).toEqual(['gemini-old']);
  });

  it('does not merge different days or different titles', () => {
    const fresh = [ev('a', 'Sexta Jazz', '2026-09-26T22:00:00.000Z'), ev('b', 'Samba', '2026-09-25T22:00:00.000Z')];
    const known = [ev('old', 'Sexta Jazz', '2026-09-25T22:00:00.000Z')];
    expect(adoptKnownIds(fresh, known).map((e) => e.id)).toEqual(['a', 'b']);
  });

  it('never gives two fresh events the same adopted id', () => {
    const fresh = [ev('x', 'Sexta Jazz', '2026-09-25T20:00:00.000Z'), ev('y', 'Sexta Jazz', '2026-09-25T23:00:00.000Z')];
    const known = [ev('old', 'Sexta Jazz', '2026-09-25T21:00:00.000Z')];
    const ids = adoptKnownIds(fresh, known).map((e) => e.id);
    expect(new Set(ids).size).toBe(2);
    expect(ids).toContain('old');
  });

  it('compares Brazilian calendar days, not UTC days', () => {
    // 22:00 and 19:00 on 31/12 in Brazil; the first is already 01/01 in UTC.
    const fresh = [ev('new', 'Réveillon na Beira-Mar', '2027-01-01T01:00:00.000Z')];
    const known = [ev('old', 'Réveillon na Beira-Mar', '2026-12-31T22:00:00.000Z')];
    expect(adoptKnownIds(fresh, known).map((e) => e.id)).toEqual(['old']);
  });
});
