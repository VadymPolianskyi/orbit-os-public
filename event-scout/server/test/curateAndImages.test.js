import { createRequire } from 'node:module';
import { afterEach, describe, expect, it, vi } from 'vitest';

const require = createRequire(import.meta.url);
const gemini = require('../ai/geminiClient.js');
// The pages are faked through fetch; the real fetchPublic has its own test (publicFetch.test.js).
const publicFetch = require('../images/publicFetch.js');
publicFetch.fetchPublic = (...args) => fetch(...args);
const { curateEvents, applyCuration, BATCH_SIZE } = require('../ai/curate.js');
const { reflectOnFeedback, buildReflectionPrompt } = require('../ai/reflect.js');
const { buildTasteBrief } = require('../ranking/profile.js');
const { computeLearning, feedbackEntry } = require('../ranking/learning.js');
const { groupIntoAreas, ensureRegionInfo } = require('../sources/areas.js');
const { isLikelyPlaceholder, fetchOgImage, extractPageInfo } = require('../images/ogImage.js');
const { commonsQuery, pickImage } = require('../images/wikimedia.js');
const { findImage } = require('../images/index.js');
const { buildIllustrationPrompt, countToday } = require('../images/illustrate.js');

const original = { callGeminiJson: gemini.callGeminiJson };
afterEach(() => {
  gemini.callGeminiJson = original.callGeminiJson;
  vi.unstubAllGlobals();
});

describe('curation', () => {
  const events = Array.from({ length: BATCH_SIZE + 2 }, (_, i) => ({ id: `id-${i}`, title: `Evento ${i}`, category: 'music', tags: ['jazz'] }));

  it('batches, maps positional keys back to ids, clamps fit, and survives a failed batch', async () => {
    gemini.callGeminiJson = vi.fn(async (_k, { prompt }) => {
      if (prompt.includes('"Evento 0"')) {
        return [{ id: 'e1', fit: 140, reason: ' ótimo ', vibe: 'Imagine: x', tags: ['sea', 'bogus'] }, { id: 'e2', fit: 'n/a' }, { id: 'e999', fit: 50 }];
      }
      throw new Error('boom');
    });
    const { byId, batches, failedBatches } = await curateEvents(events, { apiKey: 'k', tasteBrief: 'jazz' });
    expect(batches).toBe(2);
    expect(failedBatches).toBe(1);
    expect([...byId.keys()]).toEqual(['id-0']);
    expect(byId.get('id-0')).toEqual({ fit: 100, fitReason: 'ótimo', vibe: 'Imagine: x', tags: ['sea'] });
  });

  it('does nothing without a key', async () => {
    gemini.callGeminiJson = vi.fn();
    expect((await curateEvents(events, {})).byId.size).toBe(0);
    expect(gemini.callGeminiJson).not.toHaveBeenCalled();
  });

  it('applies curation, keeping the model tags unless it returned none, and keeping "free"', () => {
    const byId = new Map([['a', { fit: 80, fitReason: 'r', vibe: 'v', tags: ['sea'] }], ['b', { fit: 10, tags: [] }]]);
    const out = applyCuration([{ id: 'a', tags: ['jazz'], price: { isFree: true } }, { id: 'b', tags: ['tech'] }, { id: 'c' }], byId);
    expect(out[0]).toMatchObject({ fit: 80, fitReason: 'r', vibe: 'v', tags: ['sea', 'free'] });
    expect(out[1].tags).toEqual(['tech']);
    expect(out[2]).toEqual({ id: 'c' });
  });
});

describe('taste brief + reflection', () => {
  it('combines stated, learned and numeric taste', () => {
    const learning = computeLearning([feedbackEntry({ id: 'x', title: 'Baile', tags: ['funk'], venue: 'V' }, 'dismissed', { reason: 'not_my_type' })]);
    const brief = buildTasteBrief({ preferences: { likes: 'jazz', dislikes: '' }, learned: { likes: 'mar', dislikes: '' }, learning });
    expect(brief).toContain('Gosta de (dito pela pessoa): jazz');
    expect(brief).toContain('Aprendido com o uso — gosta de: mar');
    expect(brief).toContain('Temas favoritos (em ordem): jazz, ');
    expect(brief).toContain('Temas a evitar:');
    expect(brief).toContain('"Baile"');
    expect(brief).toContain('sunset sessions'); // softened atmosphere brief
  });

  it('reflection prompt lists the actions and trims the answer', async () => {
    const fb = [feedbackEntry({ id: 'x', title: 'Regata', tags: ['sea'], venue: 'Iate', distanceKm: 40 }, 'visited')];
    expect(buildReflectionPrompt(fb, {})).toContain('- foi: "Regata" [mar/náutico] — Iate, 40 km');
    gemini.callGeminiJson = vi.fn(async () => ({ likes: ` ${'a'.repeat(500)} `, dislikes: 3 }));
    const out = await reflectOnFeedback(fb, { apiKey: 'k' });
    expect(out.likes).toHaveLength(400);
    expect(out.dislikes).toBe('');
  });
});

describe('search areas', () => {
  it('groups by região imediata, keeps pinned order, and isolates cities with no region', () => {
    const areas = groupIntoAreas([
      { id: 1, nome: 'Florianópolis', uf: 'SC', regiaoImediataId: 420001 },
      { id: 2, nome: 'Balneário Camboriú', uf: 'SC', regiaoImediataId: 420020 },
      { id: 3, nome: 'São José', uf: 'SC', regiaoImediataId: 420001 },
      { id: 4, nome: 'Curitiba', uf: 'PR' },
    ]);
    expect(areas.map((a) => [a.label, a.primary.id, a.cityIds])).toEqual([
      ['Florianópolis, SC + São José, SC', 1, [1, 3]],
      ['Balneário Camboriú, SC', 2, [2]],
      ['Curitiba, PR', 4, [4]],
    ]);
  });

  it('fills missing region info from IBGE, tolerating failures', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url) => (url.endsWith('/1')
      ? { ok: true, json: async () => ({ 'regiao-imediata': { id: 420001, nome: 'Florianópolis' } }) }
      : { ok: false })));
    const cities = [{ id: 1 }, { id: 2 }, { id: 3, regiaoImediataId: 9 }];
    expect(await ensureRegionInfo(cities)).toBe(true);
    expect(cities).toEqual([{ id: 1, regiaoImediataId: 420001, regiaoImediataNome: 'Florianópolis' }, { id: 2 }, { id: 3, regiaoImediataId: 9 }]);
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});

describe('image pipeline', () => {
  it('rejects logos and placeholders', () => {
    expect(isLikelyPlaceholder('https://cdn.sympla.com.br/logo-sympla.png')).toBe(true);
    expect(isLikelyPlaceholder('https://x.com/static/og-default.jpg')).toBe(true);
    expect(isLikelyPlaceholder('https://x.com/a/icon.svg')).toBe(true);
    expect(isLikelyPlaceholder('https://images.sympla.com.br/evento-jazz-1200x600.jpg')).toBe(false);
  });

  it('resolves relative og:image paths against the final page url', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, url: 'https://venue.example/agenda/x', text: async () => '<meta property="og:image" content="/img/show.jpg">' })));
    expect(await fetchOgImage('https://venue.example/x')).toBe('https://venue.example/img/show.jpg');
  });

  it('reads the page title (og:title + <title>) and canonical url', () => {
    expect(extractPageInfo('<title>Show &amp; Cia - Sympla</title><meta property="og:url" content="https://s/e/1"/><meta property="og:title" content="Show"/>'))
      .toEqual({ title: 'Show | Show & Cia - Sympla', canonical: 'https://s/e/1' });
    expect(extractPageInfo('<link rel="canonical" href="https://v/agenda">')).toEqual({ title: null, canonical: 'https://v/agenda' });
  });

  // Real run, 2026-11-26: Gemini gave a Sympla link with the slug of a comedy
  // show and the numeric id of an online "Management 3.0" workshop. Sympla
  // resolves by id, so the card showed the workshop's banner and linked to it.
  const SYMPLA = 'https://www.sympla.com.br/evento/cia-mequetrefes-no-porao-comedy-club-bc-em-balneario-camboriu-dia-2911/2707692';
  const comedy = { title: 'Cia. Mequetrefes no Porão Comedy BC', venue: 'Porão Comedy Club BC', city: 'Balneário Camboriú', uf: 'SC', url: SYMPLA, venueUrl: 'https://porao.example/' };
  const page = (body, url = '') => ({ ok: true, url, text: async () => body });

  it("ignores another event's page: no photo from it, and the link becomes a Google search", async () => {
    vi.stubGlobal('fetch', vi.fn(async (url) => {
      if (url === SYMPLA) {
        return page(
          '<title>Management 3.0 Foundation Workshop (Dezembro - Noturno) - online - Sympla</title>' +
          '<meta property="og:url" content="https://www.sympla.com.br/evento/management-3-0-foundation-workshop-dezembro-noturno/2707692"/>' +
          '<meta property="og:image" content="https://images.sympla.com.br/667700d3df65f-lg.png"/>',
          'https://www.sympla.com.br/evento-online/cia-mequetrefes-no-porao-comedy-club-bc-em-balneario-camboriu-dia-2911/2707692'
        );
      }
      if (url.startsWith('https://porao.example')) return page('<meta property="og:image" content="https://porao.example/palco.jpg">');
      return { ok: false };
    }));
    const found = await findImage(comedy);
    expect(found).toEqual({
      imageUrl: 'https://porao.example/palco.jpg',
      imageSource: 'venue',
      url: 'https://www.google.com/search?q=Cia.%20Mequetrefes%20no%20Por%C3%A3o%20Comedy%20BC%20Balne%C3%A1rio%20Cambori%C3%BA%20SC',
      brokenUrl: SYMPLA,
    });
  });

  it("keeps the link of a generic page that just doesn't name the event, but not its picture", async () => {
    vi.stubGlobal('fetch', vi.fn(async (url) => (url === 'https://v.example/agenda'
      ? page('<title>Agenda | Casa</title><meta property="og:image" content="https://v.example/hero.jpg">', url)
      : { ok: false })));
    expect(await findImage({ ...comedy, url: 'https://v.example/agenda', venueUrl: undefined })).toBeNull();
  });

  it("uses the event page's photo when the page is about the event", async () => {
    vi.stubGlobal('fetch', vi.fn(async () => page('<title>Cia. Mequetrefes - Sympla</title><meta property="og:image" content="https://images.sympla.com.br/mequetrefes.jpg">', SYMPLA)));
    expect(await findImage(comedy)).toEqual({ imageUrl: 'https://images.sympla.com.br/mequetrefes.jpg', imageSource: 'event' });
  });

  it('builds a Commons query from a real venue name only', () => {
    expect(commonsQuery({ venue: 'Teatro Álvaro de Carvalho (TAC) - Centro', city: 'Florianópolis' })).toBe('Teatro Álvaro de Carvalho Florianópolis');
    expect(commonsQuery({ venue: 'Online', city: 'F' })).toBeNull();
    expect(commonsQuery({ city: 'F' })).toBeNull();
  });

  it('picks the first large bitmap from a Commons answer', () => {
    const body = { query: { pages: {
      a: { index: 2, imageinfo: [{ mime: 'image/jpeg', width: 1200, thumburl: 'https://t/2.jpg', descriptionurl: 'https://c/2' }] },
      b: { index: 1, imageinfo: [{ mime: 'image/svg+xml', width: 2000, url: 'https://t/1.svg' }] },
      c: { index: 0, imageinfo: [{ mime: 'image/jpeg', width: 200, thumburl: 'https://t/0.jpg' }] },
    } } };
    expect(pickImage(body)).toEqual({ imageUrl: 'https://t/2.jpg', imageCredit: 'https://c/2' });
    expect(pickImage({})).toBeNull();
  });

  it('falls back event page → venue page → Commons', async () => {
    const html = (img) => ({ ok: true, url: '', text: async () => (img ? `<meta property="og:image" content="${img}">` : '') });
    vi.stubGlobal('fetch', vi.fn(async (url) => {
      if (url.startsWith('https://event.example')) return html('https://cdn/logo.png');
      if (url.startsWith('https://venue.example')) return html('https://cdn/venue-photo.jpg');
      return { ok: false };
    }));
    expect(await findImage({ url: 'https://event.example/e', venueUrl: 'https://venue.example/' })).toEqual({ imageUrl: 'https://cdn/venue-photo.jpg', imageSource: 'venue' });
    vi.stubGlobal('fetch', vi.fn(async (url) => (url.startsWith('https://commons')
      ? { ok: true, json: async () => ({ query: { pages: { a: { imageinfo: [{ mime: 'image/jpeg', width: 900, thumburl: 'https://t.jpg', descriptionurl: 'https://d' }] } } } }) }
      : { ok: false })));
    expect(await findImage({ url: 'https://www.google.com/search?q=x', venue: 'Teatro Pedro Ivo', city: 'Florianópolis' }))
      .toEqual({ imageUrl: 'https://t.jpg', imageCredit: 'https://d', imageSource: 'commons' });
  });

  it('illustration prompt describes the scene without text or real people; daily count uses the Brazilian day', () => {
    const p = buildIllustrationPrompt({ title: 'Luau', venue: 'Praia Mole', city: 'Florianópolis', vibe: 'Imagine: fogueira.' });
    expect(p).toContain('Luau');
    expect(p).toContain('Praia Mole, Florianópolis');
    expect(p).toContain('Imagine: fogueira.');
    expect(p).toContain('No text');
    const now = new Date('2026-11-26T01:00:00Z'); // 22:00 on the 25th in São Paulo
    expect(countToday({ a: { createdAt: '2026-11-25T13:00:00Z' }, b: { createdAt: '2026-11-24T13:00:00Z' } }, now)).toBe(1);
  });
});
