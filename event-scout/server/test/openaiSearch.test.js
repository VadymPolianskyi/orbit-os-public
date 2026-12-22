import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadApp, makeTempDataFile } from './loadApp.js';

const event = (over = {}) => ({
  title: 'Jazz no farol', kind: 'event', category: 'music', startDateISO: '2026-09-26T20:00:00-03:00', dateLabel: '26/09',
  url: 'https://farol.example/jazz', eventCity: 'Florianópolis', facet: 'music', whyAttend: 'Noite única', tags: ['jazz'], ...over,
});
const city = (id, nome, regiaoImediataId) => ({ id, nome, uf: 'SC', regiaoImediataId });
const searches = (openai) => openai.mock.calls.map(([o]) => o).filter((o) => o.label === 'events.search');
const run = (app) => request(app).post('/api/research').expect(200);

describe('OpenAI event search', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-09-20T12:00:00-03:00') });
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('no network in tests'); }));
    process.env.GEMINI_API_KEY = 'k';
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    delete process.env.GEMINI_API_KEY;
  });

  it('adds its events to Gemini\'s, in at most two calls of four searches', async () => {
    // Facets are drawn at random: answer with one that was asked for.
    const asked = (input) => /^- (\w+):/m.exec(input)[1];
    const openai = vi.fn(async ({ input }) => [event({ facet: asked(input) }), event({ title: 'Sem data', startDateISO: null, dateLabel: '' })]);
    const { app } = loadApp({ openai, callGeminiSearch: vi.fn(async () => []), callGeminiJson: vi.fn(async () => []) });
    const { body } = await run(app);
    expect(searches(openai)).toHaveLength(2);
    expect(searches(openai)[0].webSearch).toEqual({ city: 'Florianópolis', region: 'SC', maxCalls: 4 });
    expect(openai).toHaveBeenCalledTimes(2); // Gemini still curates
    expect(body.events.map((e) => [e.title, e.source, e.facet !== undefined])).toEqual([['Jazz no farol', 'openai-search', true]]);
    expect(body.events[0].id).toMatch(/^openai-[0-9a-f]{16}$/);
  });

  it('keeps the copy with a real link when both engines find the same event', async () => {
    const { app } = loadApp({
      openai: vi.fn(async () => [event()]),
      callGeminiSearch: vi.fn(async () => [event({ url: 'https://farol.example/' })]),
      callGeminiJson: vi.fn(async () => []),
    });
    const { body } = await run(app);
    expect(body.events).toHaveLength(1);
    expect(body.events[0].url).toBe('https://farol.example/jazz');
  });

  it('a failure is reported and leaves the Gemini results alone', async () => {
    const { app } = loadApp({
      openai: vi.fn(async () => { throw new Error('Limite mensal'); }),
      callGeminiSearch: vi.fn(async () => [event()]),
      callGeminiJson: vi.fn(async () => []),
    });
    const { body } = await run(app);
    expect(body.events).toHaveLength(1);
    expect(body.sourceStatus[0].sources).toContainEqual(expect.objectContaining({ source: 'openai-search', ok: false, error: 'Limite mensal' }));
  });

  it('stays at two calls however many regions are pinned', async () => {
    const dataFile = makeTempDataFile({ pinnedCities: [city(4205407, 'Florianópolis', 1), city(4202008, 'Balneário Camboriú', 2), city(4202404, 'Blumenau', 3)] });
    const openai = vi.fn(async () => []);
    await run(loadApp({ dataFile, openai, callGeminiSearch: vi.fn(async () => []) }).app);
    expect(searches(openai)).toHaveLength(2);
  });

  it('"openai" searches and curates without Gemini', async () => {
    const openai = vi.fn(async ({ label }) => (label === 'events.curate' ? [{ id: 'e1', fit: 91, reason: 'Jazz.', vibe: 'Imagine: mar.', tags: ['jazz'] }] : [event()]));
    const callGeminiSearch = vi.fn(async () => []);
    const callGeminiJson = vi.fn(async () => []);
    const { app } = loadApp({ openai, callGeminiSearch, callGeminiJson });
    await request(app).post('/api/settings').send({ searchEngine: 'openai' }).expect(200);
    const { body } = await run(app);
    expect(callGeminiSearch).not.toHaveBeenCalled();
    expect(callGeminiJson).not.toHaveBeenCalled();
    expect(body.events[0]).toMatchObject({ title: 'Jazz no farol', fit: 91 });
  });

  it('"openai" without a key falls back to Gemini, and "gemini" never calls OpenAI', async () => {
    const callGeminiSearch = vi.fn(async () => [event()]);
    const noKey = loadApp({ callGeminiSearch, callGeminiJson: vi.fn(async () => []) }).app;
    await request(noKey).post('/api/settings').send({ searchEngine: 'openai' }).expect(200);
    expect((await run(noKey)).body.events).toHaveLength(1);

    const openai = vi.fn(async () => []);
    const { app } = loadApp({ openai, callGeminiSearch, callGeminiJson: vi.fn(async () => []) });
    await request(app).post('/api/settings').send({ searchEngine: 'gemini' }).expect(200);
    await run(app);
    expect(openai).not.toHaveBeenCalled();
  });

  it('settings report the engine and refuse an unknown one', async () => {
    const { app } = loadApp({ openai: vi.fn() });
    expect((await request(app).get('/api/settings')).body).toMatchObject({ searchEngine: 'both', openaiConfigured: true });
    await request(app).post('/api/settings').send({ searchEngine: 'bing' }).expect(400);
  });
});
