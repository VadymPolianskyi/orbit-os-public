import { afterEach, describe, expect, it } from 'vitest';
import {
  ACTIVITY_CATEGORIES,
  ACTIVITY_CATEGORY_META,
  CATEGORY_META,
  EVENT_CATEGORIES,
  EVENT_CATEGORY_META,
  categoryWithin,
} from './categories';
import { categoryLabel } from './categories';
import { setLang } from '../i18n/lang';

// Must match VALID_CATEGORIES in server/server.js and CATEGORY_ENUM in
// server/sources/geminiSearch.js — anything the server can emit needs metadata.
const SERVER_CATEGORIES = [
  'sports', 'music', 'theater', 'comedy', 'professional', 'government',
  'culture', 'tour', 'workshop', 'gastronomy', 'other',
];

describe('category metadata', () => {
  it('covers every category the server can emit', () => {
    expect(Object.keys(CATEGORY_META).sort()).toEqual([...SERVER_CATEGORIES].sort());
    for (const c of SERVER_CATEGORIES) {
      const meta = CATEGORY_META[c as keyof typeof CATEGORY_META];
      expect(meta.labelKey).toBe(`category.${c}`);
      expect(meta.icon).toBeTruthy();
      expect(meta.color).toMatch(/^#[0-9a-f]{6}$/);
    }
  });

  it('splits event and activity categories, both ending with the shared "other"', () => {
    expect(EVENT_CATEGORIES).toEqual(Object.keys(EVENT_CATEGORY_META));
    expect(ACTIVITY_CATEGORIES).toEqual(Object.keys(ACTIVITY_CATEGORY_META));
    expect(EVENT_CATEGORIES.at(-1)).toBe('other');
    expect(ACTIVITY_CATEGORIES.at(-1)).toBe('other');
    expect(EVENT_CATEGORIES.filter((c) => (ACTIVITY_CATEGORIES as string[]).includes(c))).toEqual(['other']);
  });
});

describe('categoryWithin', () => {
  it('keeps a category that belongs to the list', () => {
    expect(categoryWithin('music', EVENT_CATEGORIES)).toBe('music');
    expect(categoryWithin('tour', ACTIVITY_CATEGORIES)).toBe('tour');
  });

  it('buckets a category from the other kind under "other"', () => {
    expect(categoryWithin('gastronomy', EVENT_CATEGORIES)).toBe('other');
    expect(categoryWithin('music', ACTIVITY_CATEGORIES)).toBe('other');
  });
});

describe('categoryLabel', () => {
  afterEach(() => void setLang('en'));

  it('follows the language and shows an unknown server value as is', () => {
    void setLang('en');
    expect(categoryLabel('music')).toBe('Concerts');
    expect(categoryLabel('tour')).toBe('Tours & Trails');
    void setLang('pt');
    expect(categoryLabel('music')).toBe('Shows');
    expect(categoryLabel('tour')).toBe('Passeios e Trilhas');
    expect(categoryLabel('karaoke')).toBe('karaoke');
  });
});
