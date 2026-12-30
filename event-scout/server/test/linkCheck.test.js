import { createRequire } from 'node:module';
import { afterEach, describe, expect, it, vi } from 'vitest';

const require = createRequire(import.meta.url);
// The pages are faked through fetch; the real fetchPublic has its own test (publicFetch.test.js).
const publicFetch = require('../images/publicFetch.js');
publicFetch.fetchPublic = (...args) => fetch(...args);
const { isDeadPage } = require('../sources/linkCheck.js');
const { fetchPagePreview, extractPageInfo } = require('../images/ogImage.js');
const { findImage, enrichWithImages } = require('../images/index.js');

afterEach(() => vi.unstubAllGlobals());

const res = (status, body = '', url = '') => ({ ok: status >= 200 && status < 300, status, url, text: async () => body });

describe('isDeadPage', () => {
  const url = 'https://guiafloripa.com.br/turismo/passeios-excursoes/catamara-floripa';

  it('404 and 410 are dead', () => {
    expect(isDeadPage(url, { status: 404, finalUrl: url })).toBe(true);
    expect(isDeadPage(url, { status: 410, finalUrl: url })).toBe(true);
  });

  it('bot walls, server errors and unreachable pages are kept (may work in a browser)', () => {
    expect(isDeadPage(url, undefined)).toBe(false);
    expect(isDeadPage(url, { status: 403, finalUrl: url, title: null })).toBe(false);
    expect(isDeadPage(url, { status: 429, finalUrl: url })).toBe(false);
    expect(isDeadPage(url, { status: 503, finalUrl: url })).toBe(false);
  });

  it('a 200 "not found" page is dead', () => {
    for (const title of [
      'Página não encontrada - Deolhonailha',
      'Evento não encontrado | Pensanoevento',
      'Page Not Found | Guia Floripa',
      '404: NOT_FOUND',
      'iHoje | Página não encontrada',
    ]) expect(isDeadPage(url, { status: 200, finalUrl: url, title })).toBe(true);
  });

  it('a redirect to /404 or to the home page is dead', () => {
    expect(isDeadPage('https://www.sympla.com.br/evento/x/2753018', { status: 200, finalUrl: 'https://www.sympla.com.br/404', title: 'Sympla' })).toBe(true);
    expect(isDeadPage('https://www.visitebalneariocamboriu.com.br/agenda-de-eventos', { status: 200, finalUrl: 'https://www.visitebalneariocamboriu.com.br/', title: 'BC Convention' })).toBe(true);
  });

  it('a normal event page is alive', () => {
    expect(isDeadPage(url, { status: 200, finalUrl: url, title: 'Passeio de Catamarã em Floripa | Guia Floripa' })).toBe(false);
    expect(isDeadPage('https://site.example/', { status: 200, finalUrl: 'https://site.example/', title: 'Site' })).toBe(false);
  });
});

describe('fetchPagePreview', () => {
  it('returns the status of an error page instead of nothing', async () => {
    vi.stubGlobal('fetch', vi.fn(async (u) => res(404, '<title>Page Not Found</title>', u)));
    expect(await fetchPagePreview('https://x.example/a')).toMatchObject({ status: 404, finalUrl: 'https://x.example/a', image: undefined });
  });

  it('decodes accented entities in titles', () => {
    expect(extractPageInfo('<title>Globo.com - Desculpe-nos, p&aacute;gina n&atilde;o encontrada</title>').title)
      .toBe('Globo.com - Desculpe-nos, página não encontrada');
  });
});

describe('dead event links are replaced during research', () => {
  // Real case, 2026-12-17: the card linked to a guiafloripa page that answers 404.
  const DEAD = 'https://guiafloripa.com.br/turismo/passeios-excursoes/catamara-floripa';
  const event = { title: 'Passeio de Catamarã', venue: 'Beira-Mar Norte', city: 'Florianópolis', uf: 'SC', url: DEAD };
  const search = 'https://www.google.com/search?q=Passeio%20de%20Catamar%C3%A3%20Florian%C3%B3polis%20SC';

  it('a 404 link becomes a Google search, the dead one kept as brokenUrl', async () => {
    vi.stubGlobal('fetch', vi.fn(async (u) => (u === DEAD ? res(404, '', u) : res(500))));
    expect(await findImage(event)).toEqual({ url: search, brokenUrl: DEAD });
  });

  it('an event that already has a photo still gets its link checked', async () => {
    const fetchMock = vi.fn(async (u) => res(200, '<title>Página não encontrada - Guia</title>', u));
    vi.stubGlobal('fetch', fetchMock);
    const events = [{ ...event, imageUrl: 'https://cdn/photo.jpg', imageSource: 'event' }];
    await enrichWithImages(events);
    expect(events[0]).toMatchObject({ url: search, brokenUrl: DEAD, imageUrl: 'https://cdn/photo.jpg' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('a link behind a bot wall is kept', async () => {
    vi.stubGlobal('fetch', vi.fn(async (u) => res(403, '', u)));
    const events = [{ ...event, imageUrl: 'https://cdn/photo.jpg' }];
    await enrichWithImages(events);
    expect(events[0].url).toBe(DEAD);
    expect(events[0].brokenUrl).toBeUndefined();
  });
});
