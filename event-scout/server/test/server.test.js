import fs from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createRequire } from 'node:module';
import { loadApp, makeTempDataFile, readData } from './loadApp.js';

const { FACET_IDS } = createRequire(import.meta.url)('../ai/geminiClient.js');

const FLORIPA = { id: 4205407, nome: 'Florianópolis', uf: 'SC' };
const SECRET_KEY = 'AQ.test-secret-key-value-1234';

function sampleEvent(overrides = {}) {
  return {
    id: 'gemini-abc',
    source: 'gemini-search',
    kind: 'event',
    title: 'Sexta Jazz',
    url: 'https://example.com/sexta-jazz',
    city: 'Florianópolis',
    uf: 'SC',
    cityId: FLORIPA.id,
    dateLabel: 'sex, 25 set',
    startDate: '2026-09-25T23:00:00.000Z',
    category: 'music',
    fetchedAt: '2026-09-22T12:00:00.000Z',
    ...overrides,
  };
}

beforeEach(() => {
  delete process.env.GEMINI_API_KEY;
  delete process.env.ANTHROPIC_API_KEY;
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-09-22T12:00:00-03:00'));
  // og:image enrichment in geminiSearch.js — never hit the network.
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false })));
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  delete process.env.GEMINI_API_KEY;
});

describe('startup / data file', () => {
  it('starts from defaults when data.json does not exist, and creates it on first write', async () => {
    const dataFile = makeTempDataFile();
    const { app } = loadApp({ dataFile });
    expect(fs.existsSync(dataFile)).toBe(false);

    const cities = await request(app).get('/api/cities').expect(200);
    expect(cities.body).toEqual([FLORIPA]);
    const events = await request(app).get('/api/events').expect(200);
    expect(events.body).toEqual({ events: [], lastResearch: null });

    await request(app).post('/api/cities').send({ id: 4202008, nome: 'Balneário Camboriú', uf: 'SC' }).expect(200);
    expect(readData(dataFile).pinnedCities).toHaveLength(2);
  });

  it('drops unknown keys (e.g. the retired instagramHandles) on load', async () => {
    const dataFile = makeTempDataFile({
      pinnedCities: [FLORIPA],
      instagramHandles: ['@old'],
      settings: { geminiProjectId: 'p1', legacyThing: true },
    });
    const { app } = loadApp({ dataFile });
    await request(app).post('/api/settings').send({ preferences: { likes: 'jazz' } }).expect(200);
    const saved = readData(dataFile);
    expect(saved).not.toHaveProperty('instagramHandles');
    expect(Object.keys(saved.settings).sort()).toEqual(['geminiApiKey', 'geminiProjectId', 'preferences', 'searchEngine']);
    expect(saved.settings.geminiProjectId).toBe('p1');
  });

  it('backs up a corrupt data.json instead of overwriting it', async () => {
    const dataFile = makeTempDataFile('{ not json');
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { app } = loadApp({ dataFile });
    spy.mockRestore();
    await request(app).get('/api/cities').expect(200, [FLORIPA]);
    const dir = dataFile.replace(/data\.json$/, '');
    expect(fs.readdirSync(dir).some((f) => f.startsWith('data.json.corrupt-'))).toBe(true);
  });

  it('defaults myEvents without a status to interested', async () => {
    const dataFile = makeTempDataFile({ myEvents: [sampleEvent()] });
    const { app } = loadApp({ dataFile });
    const res = await request(app).get('/api/my-events').expect(200);
    expect(res.body[0].status).toBe('interested');
  });
});

describe('origin guard', () => {
  it('rejects browser requests from an unknown origin', async () => {
    const { app } = loadApp();
    await request(app).get('/api/events').set('Origin', 'https://evil.example').expect(403);
  });

  it('allows the frontend and hub origins, and requests without Origin', async () => {
    const { app } = loadApp();
    await request(app).get('/api/events').set('Origin', 'http://localhost:5175').expect(200);
    await request(app).get('/api/events').set('Origin', 'http://localhost:5176').expect(200);
    await request(app).get('/api/events').expect(200);
  });
});

describe('/api/cities', () => {
  it('validates input and ignores duplicates', async () => {
    const { app } = loadApp();
    await request(app).post('/api/cities').send({ id: '1', nome: 'X', uf: 'SC' }).expect(400);
    await request(app).post('/api/cities').send({ id: 1, nome: 'X', uf: 'sc' }).expect(400);
    const res = await request(app).post('/api/cities').send(FLORIPA).expect(200);
    expect(res.body).toEqual([FLORIPA]);
  });

  it('keeps an area\'s events while another city of that area is still pinned', async () => {
    const SJ = { id: 4216602, nome: 'São José', uf: 'SC' };
    const dataFile = makeTempDataFile({
      pinnedCities: [FLORIPA, SJ],
      events: [sampleEvent({ areaCityIds: [FLORIPA.id, SJ.id] })],
    });
    const { app } = loadApp({ dataFile });
    await request(app).delete(`/api/cities/${FLORIPA.id}`).expect(200);
    expect((await request(app).get('/api/events')).body.events).toHaveLength(1);
    await request(app).delete(`/api/cities/${SJ.id}`).expect(200);
    expect((await request(app).get('/api/events')).body.events).toHaveLength(0);
  });

  it('removing a city also removes its researched events', async () => {
    const dataFile = makeTempDataFile({
      pinnedCities: [FLORIPA, { id: 2, nome: 'Outra', uf: 'SC' }],
      events: [sampleEvent(), sampleEvent({ id: 'other', cityId: 2 })],
    });
    const { app } = loadApp({ dataFile });
    await request(app).delete(`/api/cities/${FLORIPA.id}`).expect(200);
    const events = await request(app).get('/api/events').expect(200);
    expect(events.body.events.map((e) => e.id)).toEqual(['other']);
  });
});

describe('/api/events', () => {
  it('lists manual events first, then researched ones', async () => {
    const dataFile = makeTempDataFile({
      events: [sampleEvent()],
      manualEvents: [sampleEvent({ id: 'manual-1', source: 'manual' })],
      lastResearch: '2026-09-21T10:00:00.000Z',
    });
    const { app } = loadApp({ dataFile });
    const res = await request(app).get('/api/events').expect(200);
    expect(res.body.events.map((e) => e.id)).toEqual(['manual-1', 'gemini-abc']);
    // Every event comes back scored against the current learning state.
    expect(res.body.events.every((e) => Number.isInteger(e.score))).toBe(true);
    expect(res.body.lastResearch).toBe('2026-09-21T10:00:00.000Z');
  });
});

describe('/api/my-events', () => {
  it('rejects invalid events and statuses', async () => {
    const { app } = loadApp();
    await request(app).post('/api/my-events').send({ id: 'x', title: 'X' }).expect(400);
    await request(app).post('/api/my-events').send(sampleEvent({ url: 'javascript:alert(1)' })).expect(400);
    await request(app).post('/api/my-events').send({ ...sampleEvent(), status: 'maybe' }).expect(400);
  });

  it('saves as interested by default, with timestamps', async () => {
    const { app, dataFile } = loadApp();
    const res = await request(app).post('/api/my-events').send(sampleEvent()).expect(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0]).toMatchObject({ id: 'gemini-abc', status: 'interested' });
    expect(res.body[0].savedAt).toBeTruthy();
    expect(res.body[0].statusUpdatedAt).toBeTruthy();
    expect(readData(dataFile).myEvents).toHaveLength(1);
  });

  it('dismissing an already-saved event updates it in place instead of duplicating', async () => {
    const { app } = loadApp();
    await request(app).post('/api/my-events').send(sampleEvent()).expect(200);
    const res = await request(app).post('/api/my-events').send({ ...sampleEvent(), status: 'dismissed' }).expect(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].status).toBe('dismissed');
  });

  it('dismissing an unsaved event creates it with status dismissed', async () => {
    const { app } = loadApp();
    const res = await request(app).post('/api/my-events').send({ ...sampleEvent(), status: 'dismissed' }).expect(200);
    expect(res.body[0].status).toBe('dismissed');
  });

  it('PATCH status walks the lifecycle and validates', async () => {
    const { app } = loadApp();
    await request(app).post('/api/my-events').send(sampleEvent()).expect(200);
    await request(app).patch('/api/my-events/gemini-abc/status').send({ status: 'nope' }).expect(400);
    await request(app).patch('/api/my-events/missing/status').send({ status: 'going' }).expect(404);
    let res = await request(app).patch('/api/my-events/gemini-abc/status').send({ status: 'going' }).expect(200);
    expect(res.body[0].status).toBe('going');
    res = await request(app).patch('/api/my-events/gemini-abc/status').send({ status: 'visited' }).expect(200);
    expect(res.body[0].status).toBe('visited');
  });

  it('DELETE removes the event', async () => {
    const { app } = loadApp();
    await request(app).post('/api/my-events').send(sampleEvent()).expect(200);
    const res = await request(app).delete('/api/my-events/gemini-abc').expect(200);
    expect(res.body).toEqual([]);
  });
});

describe('links kept with a saved event', () => {
  it('drops anything that is not a web address', async () => {
    const { app } = loadApp();
    const event = sampleEvent({ venueUrl: 'javascript:alert(1)', imageCredit: 'data:text/html,x', imageUrl: 'https://cdn.example/a.jpg' });
    const [saved] = (await request(app).post('/api/my-events').send(event).expect(200)).body;
    expect(saved.imageUrl).toBe('https://cdn.example/a.jpg');
    expect(saved).not.toHaveProperty('venueUrl');
    expect(saved).not.toHaveProperty('imageCredit');
  });
});

describe('/api/manual-events', () => {
  it('requires a title and an http(s) url', async () => {
    const { app } = loadApp();
    await request(app).post('/api/manual-events').send({ title: ' ', url: 'https://x.com/a' }).expect(400);
    await request(app).post('/api/manual-events').send({ title: 'Feira', url: 'instagram.com/p/1' }).expect(400);
  });

  it('creates an event that falls back to the first pinned city and shows up in /api/events', async () => {
    const { app } = loadApp();
    const created = await request(app)
      .post('/api/manual-events')
      .send({ title: 'Feira', url: 'https://instagram.com/p/1', kind: 'activity', category: 'gastronomy' })
      .expect(200);
    expect(created.body).toMatchObject({ source: 'manual', kind: 'activity', category: 'gastronomy', city: 'Florianópolis', uf: 'SC' });
    expect(created.body.id).toMatch(/^manual-/);
    const events = await request(app).get('/api/events').expect(200);
    expect(events.body.events[0].id).toBe(created.body.id);

    const after = await request(app).delete(`/api/manual-events/${created.body.id}`).expect(200);
    expect(after.body).toEqual([]);
  });

  // Regression: an unknown category used to be stored verbatim, and the
  // frontend's CATEGORY_META[category].icon then crashed the whole page.
  it('coerces an unknown category to other', async () => {
    const { app } = loadApp();
    const created = await request(app)
      .post('/api/manual-events')
      .send({ title: 'Feira', url: 'https://x.com/a', category: 'not-a-category' })
      .expect(200);
    expect(created.body.category).toBe('other');
  });
});

describe('/api/settings', () => {
  it('reports no key when neither .env nor settings has one', async () => {
    const { app } = loadApp();
    const res = await request(app).get('/api/settings').expect(200);
    expect(res.body).toEqual({
      geminiApiKeySet: false,
      geminiApiKeySource: null,
      geminiApiKeyPreview: null,
      geminiProjectId: null,
      searchEngine: 'both',
      openaiConfigured: false,
      preferences: { likes: '', dislikes: '' },
    });
  });

  it('never returns the raw stored key, only a masked preview', async () => {
    const dataFile = makeTempDataFile({ settings: { geminiApiKey: SECRET_KEY } });
    const { app } = loadApp({ dataFile });
    const res = await request(app).get('/api/settings').expect(200);
    expect(res.body.geminiApiKeySet).toBe(true);
    expect(res.body.geminiApiKeySource).toBe('settings');
    expect(res.body.geminiApiKeyPreview).toBe('••••1234');
    expect(res.text).not.toContain(SECRET_KEY);
    expect(res.text).not.toContain(SECRET_KEY.slice(0, 8));
  });

  it('GEMINI_API_KEY from the environment wins over the stored key', async () => {
    process.env.GEMINI_API_KEY = 'env-key-abcdefghij-9999';
    const dataFile = makeTempDataFile({ settings: { geminiApiKey: SECRET_KEY } });
    const testGeminiAccess = vi.fn(async () => {});
    const { app } = loadApp({ dataFile, testGeminiAccess });
    const res = await request(app).get('/api/settings').expect(200);
    expect(res.body).toMatchObject({ geminiApiKeySet: true, geminiApiKeySource: 'env', geminiApiKeyPreview: '••••9999' });
    expect(res.text).not.toContain('env-key-abcdefghij');

    await request(app).post('/api/settings/test').expect(200);
    expect(testGeminiAccess).toHaveBeenCalledWith('env-key-abcdefghij-9999');
  });

  it('saving a key tests it, stores it, and still does not echo it', async () => {
    const testGeminiAccess = vi.fn(async () => {});
    const { app, dataFile } = loadApp({ testGeminiAccess });
    const res = await request(app).post('/api/settings').send({ geminiApiKey: `  ${SECRET_KEY}  `, geminiProjectId: ' proj ' }).expect(200);
    expect(testGeminiAccess).toHaveBeenCalledWith(SECRET_KEY);
    expect(res.body.test).toMatchObject({ ok: true });
    expect(res.body.geminiProjectId).toBe('proj');
    expect(res.text).not.toContain(SECRET_KEY);
    expect(readData(dataFile).settings.geminiApiKey).toBe(SECRET_KEY);
  });

  it('saving only preferences does not spend a test call', async () => {
    const testGeminiAccess = vi.fn(async () => {});
    const { app } = loadApp({ testGeminiAccess });
    const res = await request(app).post('/api/settings').send({ preferences: { likes: ' jazz ', dislikes: 'funk' } }).expect(200);
    expect(testGeminiAccess).not.toHaveBeenCalled();
    expect(res.body.test).toBeNull();
    expect(res.body.preferences).toEqual({ likes: 'jazz', dislikes: 'funk' });
  });

  it('rejects an empty key', async () => {
    const { app } = loadApp();
    await request(app).post('/api/settings').send({ geminiApiKey: '   ' }).expect(400);
  });

  // Regression: `preferences: null` threw inside the async handler, which
  // Express 4 doesn't catch — the request hung and the rejection could take
  // the whole process down.
  it('rejects non-object preferences instead of crashing', async () => {
    const { app } = loadApp();
    await request(app).post('/api/settings').send({ preferences: null }).expect(400);
  });

  it('classifies a failing test call into an actionable message', async () => {
    const dataFile = makeTempDataFile({ settings: { geminiApiKey: SECRET_KEY, geminiProjectId: 'my-proj' } });
    let GeminiApiError;
    const testGeminiAccess = vi.fn(async () => {
      throw new GeminiApiError('429', { status: 429, body: 'RESOURCE_EXHAUSTED billing' });
    });
    const { app, gemini } = loadApp({ dataFile, testGeminiAccess });
    GeminiApiError = gemini.GeminiApiError; // same module instance server.js checks instanceof against
    const res = await request(app).post('/api/settings/test').expect(200);
    expect(res.body.test.ok).toBe(false);
    expect(res.body.test.links[0].url).toContain('project=my-proj');
  });

  it('test without any key reports that instead of calling Gemini', async () => {
    const testGeminiAccess = vi.fn();
    const { app } = loadApp({ testGeminiAccess });
    const res = await request(app).post('/api/settings/test').expect(200);
    expect(res.body.test).toEqual({ ok: false, message: 'Nenhuma chave configurada.', links: [] });
    expect(testGeminiAccess).not.toHaveBeenCalled();
  });

  it('DELETE clears the stored key', async () => {
    const dataFile = makeTempDataFile({ settings: { geminiApiKey: SECRET_KEY } });
    const { app } = loadApp({ dataFile });
    const res = await request(app).delete('/api/settings/gemini-api-key').expect(200);
    expect(res.body.geminiApiKeySet).toBe(false);
    expect(readData(dataFile).settings.geminiApiKey).toBeNull();
  });
});

describe('/api/research', () => {
  const geminiItems = [
    {
      title: 'Concerto da Camerata',
      kind: 'event',
      category: 'music',
      venue: 'CIC',
      dateLabel: '26 de setembro às 20:00',
      startDateISO: '2026-09-26T20:00:00-03:00',
      url: 'https://camerata.example/concerto',
      isFree: true,
    },
    { title: 'Passeio na Lagoa', kind: 'activity', category: 'tour', dateLabel: '', startDateISO: null, url: 'https://www.sympla.com.br/' },
    { title: 'Show antigo', kind: 'event', category: 'music', startDateISO: '2026-01-01T20:00:00Z', dateLabel: '01/01' },
  ];

  it('returns early with no pinned cities', async () => {
    const dataFile = makeTempDataFile({ pinnedCities: [] });
    const callGeminiSearch = vi.fn();
    const { app } = loadApp({ dataFile, callGeminiSearch });
    const res = await request(app).post('/api/research').expect(200);
    expect(res.body).toEqual({ events: [], sourceStatus: [], lastResearch: null });
    expect(callGeminiSearch).not.toHaveBeenCalled();
  });

  it('searches per area with the env key and a facet plan, tags, curates, persists and reports per-source status', async () => {
    process.env.GEMINI_API_KEY = 'env-key-for-research';
    const dataFile = makeTempDataFile({ settings: { preferences: { likes: 'jazz', dislikes: '' } } });
    const callGeminiSearch = vi.fn(async () => geminiItems);
    // Curation: one batch, ids are positional (e1, e2, …).
    const callGeminiJson = vi.fn(async (_key, { prompt }) => {
      expect(prompt).toContain('Gosta de (dito pela pessoa): jazz');
      const batch = JSON.parse(prompt.slice(prompt.indexOf('Eventos (JSON):') + 15, prompt.indexOf('Responda APENAS')).trim());
      return batch.map((e) => ({ id: e.id, fit: e.title.includes('Camerata') ? 95 : 30, reason: 'Porque sim.', vibe: 'Imagine: música.', tags: ['classical'] }));
    });
    const { app } = loadApp({ dataFile, callGeminiSearch, callGeminiJson });

    const res = await request(app).post('/api/research').expect(200);
    // One area (Florianópolis): the facet budget + the once-only regional facet, always incl. the wildcard.
    const facets = callGeminiSearch.mock.calls.map(([, opts]) => opts.facet);
    expect(facets).toHaveLength(8);
    expect(facets).toEqual(expect.arrayContaining(['regional', 'explore']));
    expect(new Set(facets).size).toBe(8);
    const [area, opts] = callGeminiSearch.mock.calls[0];
    expect(area.primary).toMatchObject({ nome: 'Florianópolis', uf: 'SC' });
    expect(opts).toMatchObject({ apiKey: 'env-key-for-research', maxRetries: 1 });
    expect(opts.ctx.tasteBrief).toContain('jazz');

    const titles = res.body.events.map((e) => e.title);
    expect(titles).toContain('Concerto da Camerata');
    expect(titles).toContain('Passeio na Lagoa');
    const concert = res.body.events.find((e) => e.title === 'Concerto da Camerata');
    expect(concert).toMatchObject({
      cityId: FLORIPA.id, areaCityIds: [FLORIPA.id], cityLabel: 'Florianópolis, SC', source: 'gemini-search',
      fit: 95, fitReason: 'Porque sim.', vibe: 'Imagine: música.', tags: ['classical', 'free'],
    });
    expect(concert.score).toBeGreaterThan(res.body.events.find((e) => e.title === 'Passeio na Lagoa').score);
    // A generic homepage URL is replaced by an honest Google search link.
    const tour = res.body.events.find((e) => e.title === 'Passeio na Lagoa');
    expect(tour.url).toMatch(/^https:\/\/www\.google\.com\/search\?q=/);
    expect(res.body.sourceStatus).toEqual([
      { city: 'Florianópolis, SC', sources: [
        { source: 'gemini-search', ok: true, count: 3, facets: expect.any(Array) },
        { source: 'curated', ok: true, count: 1 },
      ] },
    ]);
    // A stale model date is distrusted: with no parseable label it becomes
    // undated (shown only under "Todos") rather than a past event.
    expect(res.body.events.find((e) => e.title === 'Show antigo').startDate).toBeNull();
    // The curated summit (August) is already past and is dropped.
    expect(titles).not.toContain('Startup Summit 2026');
    expect(readData(dataFile).events).toHaveLength(3);
    expect(readData(dataFile).lastResearch).toBe(res.body.lastResearch);
  });

  it('searches cities of one IBGE região imediata together, one area per region', async () => {
    const SJ = { id: 4216602, nome: 'São José', uf: 'SC', regiaoImediataId: 420001 };
    const BC = { id: 4202008, nome: 'Balneário Camboriú', uf: 'SC', regiaoImediataId: 420020 };
    const dataFile = makeTempDataFile({ pinnedCities: [{ ...FLORIPA, regiaoImediataId: 420001 }, SJ, BC] });
    const callGeminiSearch = vi.fn(async () => []);
    const { app } = loadApp({ dataFile, callGeminiSearch });
    const res = await request(app).post('/api/research').expect(200);
    const areas = new Map();
    for (const [area, { facet }] of callGeminiSearch.mock.calls) {
      areas.set(area.label, [...(areas.get(area.label) || []), facet]);
    }
    expect([...areas.keys()]).toEqual(['Florianópolis, SC + São José, SC', 'Balneário Camboriú, SC']);
    expect(areas.get('Florianópolis, SC + São José, SC')).toContain('regional');
    expect(areas.get('Balneário Camboriú, SC')).not.toContain('regional');
    expect(areas.get('Balneário Camboriú, SC')).toHaveLength(7);
    expect(res.body.sourceStatus.map((s) => s.city)).toEqual(['Florianópolis, SC + São José, SC', 'Balneário Camboriú, SC']);
  });

  it('a failing Gemini call is reported per source instead of failing the run', async () => {
    const callGeminiSearch = vi.fn(async () => {
      throw new Error('Chave da Gemini API não configurada');
    });
    const { app } = loadApp({ callGeminiSearch });
    const res = await request(app).post('/api/research').expect(200);
    expect(res.body.sourceStatus[0].sources[0]).toEqual({
      source: 'gemini-search',
      ok: false,
      error: 'Chave da Gemini API não configurada',
    });
  });

  it('refuses a concurrent run (409) and a run inside the cooldown (429)', async () => {
    const pending = [];
    const release = () => pending.splice(0).forEach((resolve) => resolve([]));
    const callGeminiSearch = vi.fn(() => new Promise((resolve) => pending.push(resolve)));
    const { app } = loadApp({ callGeminiSearch });
    const first = request(app).post('/api/research').then((r) => r);
    await vi.waitFor(() => expect(callGeminiSearch).toHaveBeenCalled());
    await request(app).post('/api/research').expect(409);
    // Facets run a few at a time, so keep releasing until the run finishes.
    const timer = setInterval(release, 5);
    expect((await first).status).toBe(200);
    clearInterval(timer);
    const again = await request(app).post('/api/research').expect(429);
    expect(again.body.error).toMatch(/Aguarde \d+s/);
  });

  it('dedupes the same event reported by two sources, keeping gemini-search', async () => {
    vi.setSystemTime(new Date('2026-08-20T12:00:00-03:00'));
    const callGeminiSearch = vi.fn(async () => [
      { title: 'Startup Summit 2026', kind: 'event', category: 'professional', startDateISO: '2026-08-26T09:00:00-03:00', url: 'https://startupsummit.example/2026' },
    ]);
    const { app } = loadApp({ callGeminiSearch });
    const res = await request(app).post('/api/research').expect(200);
    const summits = res.body.events.filter((e) => e.title === 'Startup Summit 2026');
    expect(summits).toHaveLength(1);
    expect(summits[0].source).toBe('gemini-search');
  });

  it("replaces a link that turns out to be another event's page, and keeps it replaced on the next run", async () => {
    process.env.GEMINI_API_KEY = 'k';
    const dataFile = makeTempDataFile();
    const bad = 'https://www.sympla.com.br/evento/jazz-na-lagoa/2707692';
    const item = { title: 'Jazz na Lagoa', kind: 'event', category: 'music', startDateISO: '2026-09-26T20:00:00-03:00', dateLabel: '26/09', url: bad };
    const callGeminiSearch = vi.fn(async () => [item]);
    vi.stubGlobal('fetch', vi.fn(async (url) => (url === bad
      ? { ok: true, url: bad, text: async () => '<title>Workshop de Excel - Sympla</title><meta property="og:url" content="https://www.sympla.com.br/evento/workshop-excel/2707692">' }
      : { ok: false })));
    const { app } = loadApp({ dataFile, callGeminiSearch });

    const first = (await request(app).post('/api/research').expect(200)).body.events.find((e) => e.title === 'Jazz na Lagoa');
    expect(first.url).toMatch(/^https:\/\/www\.google\.com\/search\?q=Jazz%20na%20Lagoa/);
    expect(first.brokenUrl).toBe(bad);

    // Next run: the model hands back the same bad link and Sympla is down.
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false })));
    vi.setSystemTime(new Date(Date.now() + 2 * 60 * 1000)); // past the research cooldown
    const second = (await request(app).post('/api/research').expect(200)).body.events.find((e) => e.title === 'Jazz na Lagoa');
    expect(second.url).toBe(first.url);
  });
});

describe('/api/events/:id/ai-note', () => {
  const dataWithEvent = () => makeTempDataFile({ events: [sampleEvent()] });

  it('404s for an unknown event', async () => {
    const { app } = loadApp();
    await request(app).get('/api/events/nope/ai-note').expect(404);
  });

  it('returns 503 AI_NOT_CONFIGURED without an Anthropic key', async () => {
    const { app } = loadApp({ dataFile: dataWithEvent() });
    const res = await request(app).get('/api/events/gemini-abc/ai-note').expect(503);
    expect(res.body).toEqual({ error: 'AI_NOT_CONFIGURED' });
  });

  it('generates once, then serves the cached note', async () => {
    const callClaude = vi.fn(async () => '{"interesting": true, "text": "Гарний концерт."}');
    const dataFile = dataWithEvent();
    const { app } = loadApp({ dataFile, callClaude });
    const first = await request(app).get('/api/events/gemini-abc/ai-note').expect(200);
    expect(first.body).toMatchObject({ text: 'Гарний концерт.', interesting: true });
    await request(app).get('/api/events/gemini-abc/ai-note').expect(200);
    expect(callClaude).toHaveBeenCalledTimes(1);
    expect(readData(dataFile).aiNotes['gemini-abc'].text).toBe('Гарний концерт.');
  });

  it('returns 502 when the model answer is unusable', async () => {
    const callClaude = vi.fn(async () => 'not json');
    const { app } = loadApp({ dataFile: dataWithEvent(), callClaude });
    await request(app).get('/api/events/gemini-abc/ai-note').expect(502);
  });
});

describe('feedback → learning', () => {
  const jazz = (over = {}) => sampleEvent({ tags: ['jazz', 'sea'], facet: 'music', venue: 'Jazzinn', ...over });
  const funk = (over = {}) => sampleEvent({ id: 'gemini-funk', title: 'Baile', tags: ['funk', 'nightlife'], facet: 'big_shows', ...over });

  it('records save / going / visited / dismiss-with-reason as feedback, and validates reasons', async () => {
    const dataFile = makeTempDataFile({ events: [jazz(), funk()] });
    const { app } = loadApp({ dataFile });
    await request(app).post('/api/my-events').send(jazz()).expect(200);
    await request(app).patch('/api/my-events/gemini-abc/status').send({ status: 'going' }).expect(200);
    await request(app).patch('/api/my-events/gemini-abc/status').send({ status: 'visited' }).expect(200);
    await request(app).post('/api/my-events').send({ ...funk(), status: 'dismissed', reason: 'nope' }).expect(400);
    await request(app).post('/api/my-events').send({ ...funk(), status: 'dismissed', reason: 'not_my_type' }).expect(200);

    const saved = readData(dataFile);
    expect(saved.feedback.map((f) => [f.eventId, f.action, f.reason])).toEqual([
      ['gemini-abc', 'save', undefined],
      ['gemini-abc', 'going', undefined],
      ['gemini-abc', 'visited', undefined],
      ['gemini-funk', 'dismissed', 'not_my_type'],
    ]);
    expect(saved.feedback[0]).toMatchObject({ tags: ['jazz', 'sea'], facet: 'music', venue: 'Jazzinn' });
    expect(saved.myEvents.find((e) => e.id === 'gemini-funk').dismissReason).toBe('not_my_type');

    const profile = (await request(app).get('/api/profile').expect(200)).body;
    const weight = (t) => profile.tagWeights.find((w) => w.tag === t).weight;
    expect(weight('jazz')).toBeGreaterThan(2);
    expect(weight('funk')).toBe(-3);
    expect(profile.memory.venues).toEqual(['Jazzinn']);
    expect(profile.memory.avoidTitles).toEqual(['Baile']);
    expect(profile.feedbackCount).toBe(4);
  });

  it('restoring a dismissed event, or un-saving, undoes the signal instead of adding a new one', async () => {
    const dataFile = makeTempDataFile({ events: [jazz()] });
    const { app } = loadApp({ dataFile });
    await request(app).post('/api/my-events').send({ ...jazz(), status: 'dismissed' }).expect(200);
    await request(app).patch('/api/my-events/gemini-abc/status').send({ status: 'interested' }).expect(200);
    expect(readData(dataFile).feedback).toEqual([]);
    await request(app).delete('/api/my-events/gemini-abc').expect(200);
    await request(app).post('/api/my-events').send(jazz()).expect(200);
    await request(app).delete('/api/my-events/gemini-abc').expect(200);
    expect(readData(dataFile).feedback).toEqual([]);
  });

  it('a rating replaces the previous one and can be cleared', async () => {
    const dataFile = makeTempDataFile({ myEvents: [{ ...jazz(), status: 'visited' }] });
    const { app } = loadApp({ dataFile });
    await request(app).post('/api/my-events/gemini-abc/rating').send({ liked: 'yes' }).expect(400);
    await request(app).post('/api/my-events/nope/rating').send({ liked: true }).expect(404);
    await request(app).post('/api/my-events/gemini-abc/rating').send({ liked: true }).expect(200);
    const res = await request(app).post('/api/my-events/gemini-abc/rating').send({ liked: false }).expect(200);
    expect(res.body[0].rating).toBe('disliked');
    expect(readData(dataFile).feedback.map((f) => f.action)).toEqual(['disliked']);
    await request(app).post('/api/my-events/gemini-abc/rating').send({ liked: null }).expect(200);
    expect(readData(dataFile).feedback).toEqual([]);
  });

  it('feedback re-ranks events immediately, without a new search', async () => {
    const dataFile = makeTempDataFile({ events: [jazz(), funk({ tags: ['big_show', 'rock'] })] });
    const { app } = loadApp({ dataFile });
    const before = (await request(app).get('/api/events')).body.events;
    const scoreOf = (list, id) => list.find((e) => e.id === id).score;
    for (let i = 0; i < 3; i++) {
      await request(app).post('/api/my-events').send({ ...funk({ id: `x${i}`, tags: ['big_show', 'rock'] }), status: 'dismissed', reason: 'not_my_type' }).expect(200);
    }
    const after = (await request(app).get('/api/events')).body.events;
    expect(scoreOf(after, 'gemini-funk')).toBeLessThan(scoreOf(before, 'gemini-funk'));
    expect(scoreOf(after, 'gemini-abc')).toBe(scoreOf(before, 'gemini-abc'));
  });

  it('reflects automatically every 15 entries when a key is set, and on demand', async () => {
    process.env.GEMINI_API_KEY = 'k';
    const dataFile = makeTempDataFile({ events: [] });
    const callGeminiJson = vi.fn(async () => ({ likes: 'jazz perto do mar', dislikes: 'baladas' }));
    const { app } = loadApp({ dataFile, callGeminiJson });
    for (let i = 0; i < 15; i++) {
      await request(app).post('/api/my-events').send(jazz({ id: `e${i}` })).expect(200);
    }
    await vi.waitFor(() => expect(readData(dataFile).learning.learned.likes).toBe('jazz perto do mar'));
    expect(callGeminiJson).toHaveBeenCalledTimes(1);
    expect(readData(dataFile).learning.learned.feedbackCount).toBe(15);

    const res = await request(app).post('/api/profile/reflect').expect(200);
    expect(res.body.learned.dislikes).toBe('baladas');
    expect(callGeminiJson).toHaveBeenCalledTimes(2);
  });

  it('reflect on demand needs a key', async () => {
    const { app } = loadApp();
    const res = await request(app).post('/api/profile/reflect').expect(503);
    expect(res.body).toEqual({ error: 'GEMINI_NOT_CONFIGURED' });
  });

  it('manual tag nudges, edited learned text and reset', async () => {
    const dataFile = makeTempDataFile({ events: [jazz()] });
    const { app } = loadApp({ dataFile });
    await request(app).post('/api/profile/tag').send({ tag: 'polka', delta: 1 }).expect(400);
    await request(app).post('/api/profile/tag').send({ tag: 'jazz', delta: 9 }).expect(400);
    let p = (await request(app).post('/api/profile/tag').send({ tag: 'dj', delta: 1 }).expect(200)).body;
    expect(p.tagWeights.find((w) => w.tag === 'dj')).toMatchObject({ seed: 0.3, bias: 1, weight: 1.3 });
    p = (await request(app).put('/api/profile/learned').send({ likes: ' mar ', dislikes: '' }).expect(200)).body;
    expect(p.learned.likes).toBe('mar');
    await request(app).put('/api/profile/learned').send({ likes: 1 }).expect(400);
    await request(app).post('/api/my-events').send(jazz()).expect(200);
    p = (await request(app).delete('/api/profile/learning').expect(200)).body;
    expect(p.feedbackCount).toBe(0);
    expect(p.learned.likes).toBe('');
    expect(p.tagWeights.find((w) => w.tag === 'dj').bias).toBe(0);
    expect(readData(dataFile).myEvents).toHaveLength(1); // saved events survive a reset
  });

  it('migrates an old data file without learning keys', async () => {
    const dataFile = makeTempDataFile({ events: [jazz()], learning: { learned: { likes: 'x' } } });
    const { app } = loadApp({ dataFile });
    const p = (await request(app).get('/api/profile').expect(200)).body;
    expect(p.learned).toMatchObject({ likes: 'x', dislikes: '', feedbackCount: 0 });
    expect(p.facets.map((f) => f.id)).toContain('sea_sunset');
  });
});

describe('AI illustrations', () => {
  const PNG = Buffer.from('89504e470d0a1a0a', 'hex');

  it('generates once per event, serves it from the cache, and attaches it to the event', async () => {
    process.env.GEMINI_API_KEY = 'k';
    const dataFile = makeTempDataFile({ events: [sampleEvent({ vibe: 'Imagine: jazz.' })] });
    const generateImage = vi.fn(async (_key, prompt) => {
      expect(prompt).toContain('Sexta Jazz');
      expect(prompt).toContain('Imagine: jazz.');
      return { mimeType: 'image/png', data: PNG };
    });
    const { app } = loadApp({ dataFile, generateImage });
    const first = await request(app).post('/api/events/gemini-abc/illustration').expect(200);
    expect(first.body.url).toMatch(/^\/api\/images\/[a-f0-9]{24}\.png$/);
    await request(app).post('/api/events/gemini-abc/illustration').expect(200);
    expect(generateImage).toHaveBeenCalledTimes(1);
    const img = await request(app).get(first.body.url).expect(200);
    expect(img.headers['content-type']).toBe('image/png');
    const events = (await request(app).get('/api/events')).body.events;
    expect(events[0].illustrationUrl).toBe(first.body.url);
  });

  it('404s unknown events, 503s without a key, 429s past the daily cap', async () => {
    const { app } = loadApp({ dataFile: makeTempDataFile({ events: [sampleEvent()] }) });
    await request(app).post('/api/events/nope/illustration').expect(404);
    await request(app).post('/api/events/gemini-abc/illustration').expect(503);

    process.env.GEMINI_API_KEY = 'k';
    const today = new Date().toISOString();
    const illustrations = Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`x${i}`, { file: 'a.png', createdAt: today }]));
    const capped = loadApp({ dataFile: makeTempDataFile({ events: [sampleEvent()], illustrations }), generateImage: vi.fn() });
    const res = await request(capped.app).post('/api/events/gemini-abc/illustration').expect(429);
    expect(res.body).toEqual({ error: 'DAILY_CAP' });
  });

  it('serves only well-formed cached file names', async () => {
    const { app } = loadApp();
    await request(app).get('/api/images/..%2Fdata.json').expect(400);
    await request(app).get('/api/images/abc.png').expect(400);
    await request(app).get(`/api/images/${'a'.repeat(24)}.png`).expect(404);
  });
});
