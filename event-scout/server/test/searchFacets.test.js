import { createRequire } from 'node:module';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const require = createRequire(import.meta.url);
const gemini = require('../ai/geminiClient.js');
const { fetchGeminiEvents } = require('../sources/geminiSearch.js');
const { buildUserPrompt, SEARCH_FACETS, FACET_IDS, localToday } = gemini;

const NOW = new Date('2026-09-23T13:00:00.000Z');
const original = gemini.callGeminiSearch;
afterEach(() => {
  gemini.callGeminiSearch = original;
});

const AREA = { primary: { nome: 'Florianópolis', uf: 'SC' }, cities: [{ nome: 'Florianópolis', uf: 'SC' }, { nome: 'São José', uf: 'SC' }] };

describe('search facets', () => {
  it('cover what the user asked for: sea, sunset, festivals, comedy, jazz, theater, big shows, public events, nearby cities', () => {
    const text = SEARCH_FACETS.map((f) => f.focus).join(' ');
    for (const needle of ['jazz', 'pôr do sol', 'regatas', 'festivais', 'stand-up', 'teatro', 'grandes shows', 'prefeitura', '150 km', 'românticos']) {
      expect(text).toContain(needle);
    }
    expect(SEARCH_FACETS.filter((f) => f.always).map((f) => f.id)).toEqual(['explore']);
    expect(SEARCH_FACETS.filter((f) => f.once).map((f) => f.id)).toEqual(['regional']);
  });

  it('builds a focused prompt with concrete search queries for the current and next month', () => {
    const prompt = buildUserPrompt(AREA, {}, 'music', NOW);
    expect(prompt).toContain('FOCO DESTA BUSCA: música ao vivo');
    expect(prompt).toContain('Florianópolis/SC (e também São José/SC)');
    expect(prompt).toContain('"agenda jazz Florianópolis setembro"');
    expect(prompt).toContain('"agenda jazz Florianópolis outubro"');
    expect(prompt).toContain('Sexta Jazz'); // SC venue slice for this facet
    expect(prompt).toContain('até ~30 km');
  });

  it('asks the regional facet only for events worth the trip', () => {
    const prompt = buildUserPrompt(AREA, {}, 'regional', NOW);
    expect(prompt).toContain('até ~150 km de Florianópolis/SC');
    expect(prompt).toContain('valham a viagem');
  });

  it('adds summer / Natal / Réveillon queries to the festivals facet in season only', () => {
    const nov = buildUserPrompt(AREA, {}, 'festivals_public', new Date('2026-11-25T13:00:00Z'));
    expect(nov).toContain('"réveillon Florianópolis 2026"');
    expect(nov).toContain('"programação de verão Florianópolis 2026"');
    expect(buildUserPrompt(AREA, {}, 'festivals_public', NOW)).not.toContain('réveillon');
  });

  it('only adds the SC venue checklist for Santa Catarina cities', () => {
    const pr = { primary: { nome: 'Curitiba', uf: 'PR' }, cities: [{ nome: 'Curitiba', uf: 'PR' }] };
    expect(buildUserPrompt(pr, {}, 'music', NOW)).not.toContain('Sexta Jazz');
  });

  it('uses the Brazilian date, not UTC, for "today"', () => {
    // 22:30 in São Paulo on the 23rd is already the 24th in UTC.
    expect(localToday(new Date('2026-09-24T01:30:00.000Z'))).toBe('2026-09-23');
  });

  it('folds the taste brief and learned good sources into every facet prompt', () => {
    const prompt = buildUserPrompt(AREA, { tasteBrief: 'Gosta de: jazz', memory: { sources: ['jazzinn.com.br'] } }, 'sports', NOW);
    expect(prompt).toContain('Perfil de gosto da pessoa');
    expect(prompt).toContain('Gosta de: jazz');
    expect(prompt).toContain('jazzinn.com.br');
  });

  it('no longer hardcodes "avoid DJ parties" — taste comes from the profile', () => {
    expect(gemini.buildSystemInstruction()).not.toMatch(/EVITE|DJ/);
    expect(gemini.buildSystemInstruction()).toContain('"tags"');
  });
});

describe('fetchGeminiEvents across facets', () => {
  const item = (title, date) => ({ title, kind: 'event', category: 'music', dateLabel: '', startDateISO: date, url: `https://example.com/${encodeURIComponent(title)}` });

  it('runs only the planned facets, keeps partial results when one fails, dedupes repeats and reports per facet', async () => {
    gemini.callGeminiSearch = vi.fn(async (_area, { facet }) => {
      if (facet === 'sports') throw new Error('timeout');
      if (facet === 'music') return [item('Sexta Jazz', '2026-09-25'), item('Recital de Piano', '2026-09-27')];
      if (facet === 'festivals_public') return [item('Sexta Jazz', '2026-09-25'), item('Feira na Praça', '2026-09-28')];
      return [];
    });
    const { events, facetStatus } = await fetchGeminiEvents(AREA, 'key', { facets: ['music', 'festivals_public', 'sports'] });
    expect(gemini.callGeminiSearch).toHaveBeenCalledTimes(3);
    expect(events.map((e) => e.title).sort()).toEqual(['Feira na Praça', 'Recital de Piano', 'Sexta Jazz']);
    expect(events.find((e) => e.title === 'Sexta Jazz').facet).toBe('music');
    expect(facetStatus).toEqual([
      { facet: 'music', ok: true, count: 2, error: undefined },
      { facet: 'festivals_public', ok: true, count: 2, error: undefined },
      { facet: 'sports', ok: false, count: 0, error: 'timeout' },
    ]);
  });

  it('defaults to every facet when no plan is given', async () => {
    gemini.callGeminiSearch = vi.fn(async () => []);
    await fetchGeminiEvents(AREA, 'key');
    expect(gemini.callGeminiSearch).toHaveBeenCalledTimes(FACET_IDS.length);
  });

  it('fails the source only when every facet fails', async () => {
    gemini.callGeminiSearch = vi.fn(async () => {
      throw new Error('Chave da Gemini API não configurada');
    });
    await expect(fetchGeminiEvents(AREA, null, {})).rejects.toThrow('não configurada');
  });
});
