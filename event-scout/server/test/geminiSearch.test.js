import { createRequire } from 'node:module';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const require = createRequire(import.meta.url);
const { mapItem, resolveStartDate, extractOgImage } = require('../sources/geminiSearch.js');
const { parseEventsJson, isGenericUrl, classifyGeminiError, GeminiApiError } = require('../ai/geminiClient.js');

const NOW = new Date('2026-09-22T13:00:00.000Z');

describe('parseEventsJson (model output)', () => {
  it('parses a plain JSON array', () => {
    expect(parseEventsJson('[{"title":"A"}]')).toEqual([{ title: 'A' }]);
  });

  it('strips markdown code fences', () => {
    expect(parseEventsJson('```json\n[{"title":"A"}]\n```')).toEqual([{ title: 'A' }]);
  });

  it('slices the array out of surrounding chatter', () => {
    expect(parseEventsJson('Aqui estão os eventos: [{"title":"A"}] Espero ter ajudado!')).toEqual([{ title: 'A' }]);
  });

  it('salvages complete objects from a truncated array, braces inside strings included', () => {
    const truncated = '[{"title":"A {x}","description":"he said \\"}\\""},{"title":"B"},{"title":"C", "desc';
    expect(parseEventsJson(truncated)).toEqual([{ title: 'A {x}', description: 'he said "}"' }, { title: 'B' }]);
  });

  it('throws a clear error for malformed output with nothing to salvage', () => {
    expect(() => parseEventsJson('desculpe, não encontrei nada')).toThrow(/JSON válido/);
    expect(() => parseEventsJson('[{"title": ')).toThrow(/JSON válido/);
  });
});

describe('isGenericUrl', () => {
  it('flags bare site roots and junk, not specific pages', () => {
    expect(isGenericUrl('https://www.sympla.com.br/')).toBe(true);
    expect(isGenericUrl('https://www.sympla.com.br')).toBe(true);
    expect(isGenericUrl('')).toBe(true);
    expect(isGenericUrl(null)).toBe(true);
    expect(isGenericUrl('not a url')).toBe(true);
    expect(isGenericUrl('https://www.sympla.com.br/evento/123')).toBe(false);
    expect(isGenericUrl('https://site.com/?e=1')).toBe(false);
  });
});

describe('classifyGeminiError', () => {
  it('maps known failures to actionable messages with project deep links', () => {
    expect(classifyGeminiError(new GeminiApiError('x', { status: 400, body: 'API_KEY_INVALID' })).code).toBe('invalid_key');
    const disabled = classifyGeminiError(new GeminiApiError('x', { status: 403, body: 'SERVICE_DISABLED' }), 'a b');
    expect(disabled.code).toBe('api_not_enabled');
    expect(disabled.links[0].url).toContain('project=a%20b');
    expect(classifyGeminiError(new GeminiApiError('x', { status: 429, body: 'quota' })).code).toBe('billing_required');
    expect(classifyGeminiError(new Error('boom'))).toEqual({ code: 'unknown', message: 'boom', links: [] });
  });
});

describe('resolveStartDate', () => {
  it('trusts a plausible model ISO date', () => {
    expect(resolveStartDate({ startDateISO: '2026-09-30T20:00:00-03:00' }, NOW)).toBe('2026-09-30T23:00:00.000Z');
  });

  it('falls back to the PT-BR label when the ISO date is stale or garbage', () => {
    const expected = new Date(2026, 9, 4, 17, 0).toISOString();
    expect(resolveStartDate({ startDateISO: '2025-01-01', dateLabel: '04 de out às 17:00', title: 'X' }, NOW)).toBe(expected);
    expect(resolveStartDate({ startDateISO: 'soon', dateLabel: '04 de out às 17:00', title: 'X' }, NOW)).toBe(expected);
  });

  // Regression: "YYYY-MM-DD" parsed as UTC midnight is 21:00 the *previous*
  // day in Brazil, so a date-only event showed under "Hoje" a day early and
  // was hidden as past on its actual day.
  it('pins a date-only ISO value to midday UTC so it stays on the same calendar day in Brazil', () => {
    const iso = resolveStartDate({ startDateISO: '2026-09-23', title: 'X' }, NOW);
    expect(iso).toBe('2026-09-23T12:00:00.000Z');
    const local = new Date(iso);
    expect([local.getFullYear(), local.getMonth(), local.getDate()]).toEqual([2026, 8, 23]);
  });

  it('keeps a date-only ISO value for today', () => {
    expect(resolveStartDate({ startDateISO: '2026-09-22', title: 'X' }, NOW)).toBe('2026-09-22T12:00:00.000Z');
  });

  it('returns null when nothing is parseable', () => {
    expect(resolveStartDate({ title: 'X', dateLabel: '' }, NOW)).toBeNull();
  });
});

const area = (nome, uf, others = []) => ({ primary: { nome, uf }, cities: [{ nome, uf }, ...others.map((o) => ({ nome: o, uf }))] });

describe('mapItem (normalising one model item)', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
  });
  afterEach(() => vi.useRealTimers());

  it('drops items without a usable title', () => {
    expect(mapItem(null, area('Florianópolis', 'sc'), NOW)).toBeNull();
    expect(mapItem({ title: '   ' }, area('Florianópolis', 'sc'), NOW)).toBeNull();
    expect(mapItem({ title: 42 }, area('Florianópolis', 'sc'), NOW)).toBeNull();
  });

  it('maps a full item and normalises enums, price and uf', () => {
    const e = mapItem(
      {
        title: '  Recital de piano ',
        kind: 'event',
        category: 'music',
        venue: 'CIC',
        dateLabel: '30 de set às 20:00',
        startDateISO: '2026-09-30T20:00:00-03:00',
        url: 'https://cic.example/recital',
        isFree: false,
        priceLabel: 'R$ 40',
        whyAttend: 'Raro',
      },
      area('Florianópolis', 'sc'),
      NOW
    );
    expect(e).toMatchObject({
      source: 'gemini-search',
      title: 'Recital de piano',
      kind: 'event',
      category: 'music',
      url: 'https://cic.example/recital',
      uf: 'SC',
      city: 'Florianópolis',
      price: { isFree: false, label: 'R$ 40' },
      whyAttend: 'Raro',
    });
    expect(e.id).toMatch(/^gemini-[0-9a-f]{16}$/);
  });

  it('coerces unknown kind/category and omits price without an isFree signal', () => {
    const e = mapItem({ title: 'X', kind: 'party', category: 'nightlife', url: 'https://x.com/e' }, area('Floripa', 'SC'), NOW);
    expect(e.kind).toBe('event');
    expect(e.category).toBe('other');
    expect(e.price).toBeUndefined();
  });

  it('replaces a generic or unsafe url with a Google search link', () => {
    for (const url of ['https://www.sympla.com.br/', 'javascript:alert(1)', null]) {
      const e = mapItem({ title: 'Feira & Arte', url }, area('Florianópolis', 'SC'), NOW);
      expect(e.url).toBe(`https://www.google.com/search?q=${encodeURIComponent('Feira & Arte Florianópolis SC')}`);
    }
  });

  it('keeps only known tags, adds "free" for free events, and records the facet', () => {
    const e = mapItem(
      { title: 'Luau na Lagoa', tags: ['Sunset', 'sea', 'party', 'big show', 'sunset'], isFree: true, url: 'https://x.com/luau' },
      area('Florianópolis', 'SC'),
      NOW,
      'sea_sunset'
    );
    expect(e.tags).toEqual(['sunset', 'sea', 'big_show', 'free']);
    expect(e.facet).toBe('sea_sunset');
  });

  it('places the event in its real city, with distance 0 inside the search area', () => {
    const a = area('Florianópolis', 'SC', ['São José']);
    expect(mapItem({ title: 'A', eventCity: 'São José', distanceKm: 12 }, a, NOW)).toMatchObject({ city: 'São José', distanceKm: 0 });
    expect(mapItem({ title: 'B', eventCity: 'Garopaba', distanceKm: 71.6 }, a, NOW)).toMatchObject({ city: 'Garopaba', distanceKm: 72 });
    expect(mapItem({ title: 'C', distanceKm: 'far' }, a, NOW)).toMatchObject({ city: 'Florianópolis', distanceKm: 0 });
    expect(mapItem({ title: 'D', eventCity: 'Blumenau', distanceKm: -5 }, a, NOW).distanceKm).toBeUndefined();
  });

  it('keeps a safe venue url only', () => {
    expect(mapItem({ title: 'A', venueUrl: 'https://tac.example' }, area('F', 'SC'), NOW).venueUrl).toBe('https://tac.example/');
    expect(mapItem({ title: 'A', venueUrl: 'javascript:x' }, area('F', 'SC'), NOW).venueUrl).toBeUndefined();
  });

  it('builds a deterministic id from normalised title + date', () => {
    const a = mapItem({ title: 'Concerto Ação', startDateISO: '2026-09-30' }, area('F', 'SC'), NOW);
    const b = mapItem({ title: 'concerto acao!', startDateISO: '2026-09-30' }, area('F', 'SC'), NOW);
    const c = mapItem({ title: 'Concerto Ação', startDateISO: '2026-10-01' }, area('F', 'SC'), NOW);
    expect(a.id).toBe(b.id);
    expect(a.id).not.toBe(c.id);
  });
});

describe('extractOgImage', () => {
  it('reads og:image / twitter:image in either attribute order', () => {
    expect(extractOgImage('<meta property="og:image" content="https://i/x.jpg">')).toBe('https://i/x.jpg');
    expect(extractOgImage("<meta content='https://i/y.png' name='twitter:image'>")).toBe('https://i/y.png');
    expect(extractOgImage('<html></html>')).toBeNull();
  });
});
