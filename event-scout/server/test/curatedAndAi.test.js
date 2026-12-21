import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const { fetchCuratedEvents } = require('../sources/curatedEvents.js');
const { parseResponse } = require('../ai/eventNote.js');
const { buildTasteProfileText } = require('../ai/tasteProfile.js');

describe('fetchCuratedEvents', () => {
  it('matches city names regardless of accents/case and uf case', async () => {
    const events = await fetchCuratedEvents('florianopolis', 'sc');
    expect(events.length).toBeGreaterThan(0);
    expect(events[0]).toMatchObject({ source: 'curated', kind: 'event', city: 'florianopolis', uf: 'SC' });
    expect(events[0].url).toMatch(/^https:\/\//);
  });

  it('returns nothing for other cities', async () => {
    expect(await fetchCuratedEvents('Joinville', 'SC')).toEqual([]);
    expect(await fetchCuratedEvents('Florianópolis', 'RS')).toEqual([]);
  });
});

describe('eventNote parseResponse', () => {
  it('parses plain and fenced JSON, trimming the text', () => {
    expect(parseResponse('{"interesting": false, "text": " Нудно. "}')).toEqual({ text: 'Нудно.', interesting: false });
    expect(parseResponse('```json\n{"interesting": true, "text": "Так"}\n```')).toEqual({ text: 'Так', interesting: true });
  });

  it('treats a non-boolean verdict as null (no opinion)', () => {
    expect(parseResponse('{"interesting": "yes", "text": "Опис"}').interesting).toBeNull();
    expect(parseResponse('{"text": "Опис"}').interesting).toBeNull();
  });

  it('throws on malformed JSON or a missing text', () => {
    expect(() => parseResponse('not json')).toThrow();
    expect(() => parseResponse('{"interesting": true, "text": "  "}')).toThrow(/text/);
  });
});

describe('buildTasteProfileText', () => {
  const ev = (title, category, status) => ({ title, category, status });

  it('asks for a neutral note on cold start (interested-only history counts as none)', () => {
    expect(buildTasteProfileText([])).toMatch(/Ainda não há histórico/);
    expect(buildTasteProfileText([ev('A', 'music', 'interested')])).toMatch(/Ainda não há histórico/);
  });

  it('summarises per category and lists examples', () => {
    const text = buildTasteProfileText([
      ev('Jazz 1', 'music', 'visited'),
      ev('Jazz 2', 'music', 'visited'),
      ev('Balada', 'music', 'dismissed'),
      ev('Palestra', 'professional', 'dismissed'),
      ev('Ignorado', 'theater', 'going'),
    ]);
    expect(text).toContain('music: 2 confirmados como "fui", 1 marcados');
    expect(text).toContain('professional: 0 confirmados como "fui", 1 marcados');
    expect(text).not.toContain('theater');
    expect(text).toContain('"Jazz 1", "Jazz 2"');
    expect(text).toContain('"Balada", "Palestra"');
  });

  it('caps examples at 5 per list', () => {
    const many = Array.from({ length: 8 }, (_, i) => ev(`V${i}`, 'music', 'visited'));
    const text = buildTasteProfileText(many);
    expect(text).toContain('"V4"');
    expect(text).not.toContain('"V5"');
    expect(text).not.toMatch(/não tenho interesse": /);
  });
});
