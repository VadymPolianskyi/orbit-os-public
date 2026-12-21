// @vitest-environment jsdom
import { beforeAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';
import { makeEvent } from './test/fixtures';
import { byText, cleanup, click, flush, render } from './test/render';
import { setLang } from './i18n/lang';

// These tests assert the Portuguese UI text.
beforeAll(() => void setLang('pt'));

type Handler = (url: string, init?: RequestInit) => { status: number; body: unknown } | undefined;

function mockBackend(override: Handler = () => undefined) {
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    const hit = override(url, init) ?? defaults(url, init);
    return { ok: hit.status < 400, status: hit.status, json: async () => hit.body } as Response;
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function defaults(url: string, init?: RequestInit) {
  const method = init?.method ?? 'GET';
  if (url === '/api/cities') return { status: 200, body: [{ id: 4205407, nome: 'Florianópolis', uf: 'SC' }] };
  if (url === '/api/events') return { status: 200, body: { events: [makeEvent()], lastResearch: null } };
  if (url === '/api/my-events' && method === 'GET') return { status: 200, body: [] };
  if (url.endsWith('/ai-note')) return { status: 503, body: { error: 'AI_NOT_CONFIGURED' } };
  return { status: 500, body: { error: `unexpected ${method} ${url}` } };
}

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-09-22T12:00:00-03:00'));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('App', () => {
  it('loads and shows researched events', async () => {
    mockBackend();
    const { container } = await render(<App />);
    await flush();
    expect(container.textContent).toContain('Sexta Jazz');
  });

  it('shows a load error when the backend is down', async () => {
    mockBackend(() => ({ status: 502, body: undefined }));
    const { container } = await render(<App />);
    await flush();
    expect(container.querySelector('[role="alert"]')?.textContent).toContain('Não foi possível carregar os dados do servidor');
  });

  // Regression: save/dismiss/status/delete/city handlers awaited the API with
  // no catch — a failing request was an unhandled rejection and the click
  // silently did nothing.
  it('shows an error when dismissing an event fails', async () => {
    mockBackend((url, init) =>
      url === '/api/my-events' && init?.method === 'POST' ? { status: 500, body: { error: 'disco cheio' } } : undefined
    );
    const { container } = await render(<App />);
    await flush();
    await click(container.querySelector('button[title="Não tenho interesse"]'));
    await click(container.querySelector('[data-reason="not_my_type"]'));
    const alert = container.querySelector('[role="alert"]');
    expect(alert?.textContent).toContain('disco cheio');
    // The event is still listed — nothing changed on the server.
    expect(container.textContent).toContain('Sexta Jazz');
  });

  it('shows an error when saving an event fails', async () => {
    mockBackend((url, init) =>
      url === '/api/my-events' && init?.method === 'POST' ? { status: 500, body: { error: 'falhou salvar' } } : undefined
    );
    const { container } = await render(<App />);
    await flush();
    await click(container.querySelector('button[title="Quero ir"]'));
    expect(container.querySelector('[role="alert"]')?.textContent).toContain('falhou salvar');
  });

  it('shows an error when removing a city fails', async () => {
    mockBackend((url, init) =>
      url.startsWith('/api/cities/') && init?.method === 'DELETE' ? { status: 500, body: { error: 'não removeu' } } : undefined
    );
    const { container } = await render(<App />);
    await flush();
    await click(container.querySelector('button[title="Remover cidade"]'));
    expect(container.querySelector('[role="alert"]')?.textContent).toContain('não removeu');
    expect(container.textContent).toContain('Sexta Jazz');
  });

  it('dismissing hides the event from the list', async () => {
    mockBackend((url, init) =>
      url === '/api/my-events' && init?.method === 'POST'
        ? { status: 200, body: [{ ...makeEvent(), status: 'dismissed', savedAt: 'x', statusUpdatedAt: 'x' }] }
        : undefined
    );
    const { container } = await render(<App />);
    await flush();
    await click(container.querySelector('button[title="Não tenho interesse"]'));
    await click(container.querySelector('[data-reason="too_far"]'));
    expect(container.querySelector('[role="alert"]')).toBeNull();
    expect(container.textContent).not.toContain('Sexta Jazz');
  });

  it('sends the dismiss reason, then re-fetches events so the new scores apply', async () => {
    const fetchMock = mockBackend((url, init) =>
      url === '/api/my-events' && init?.method === 'POST'
        ? { status: 200, body: [{ ...makeEvent(), status: 'dismissed', savedAt: 'x', statusUpdatedAt: 'x' }] }
        : undefined
    );
    const { container } = await render(<App />);
    await flush();
    const eventsCallsBefore = fetchMock.mock.calls.filter(([u]) => u === '/api/events').length;
    await click(container.querySelector('button[title="Não tenho interesse"]'));
    await click(container.querySelector('[data-reason="not_my_type"]'));
    const post = fetchMock.mock.calls.find(([u, i]) => u === '/api/my-events' && i?.method === 'POST');
    expect(JSON.parse(String(post?.[1]?.body))).toMatchObject({ id: 'e1', status: 'dismissed', reason: 'not_my_type' });
    expect(fetchMock.mock.calls.filter(([u]) => u === '/api/events').length).toBe(eventsCallsBefore + 1);
  });

  it('opens "Para você" by default with the best match first, and the detail view on click', async () => {
    mockBackend((url) =>
      url === '/api/events'
        ? { status: 200, body: { lastResearch: null, events: [
            makeEvent({ id: 'low', title: 'Palestra corporativa', score: 30 }),
            makeEvent({ id: 'mid', title: 'Feira na praça', score: 62 }),
            makeEvent({ id: 'top', title: 'Jazz ao pôr do sol', score: 91, vibe: 'Imagine: sax e mar.', fitReason: 'Bem o seu estilo.' }),
          ] } }
        : undefined
    );
    const { container } = await render(<App />);
    await flush();
    const titles = Array.from(container.querySelectorAll('h3')).map((h) => h.textContent);
    expect(titles).toEqual(['Jazz ao pôr do sol', 'Feira na praça']); // below the threshold → not a pick
    expect(container.textContent).toContain('91% para você');
    expect(container.textContent).toContain('Bem o seu estilo.');

    await click(container.querySelector('h3'));
    const dialog = container.querySelector('[role="dialog"]');
    expect(dialog?.textContent).toContain('Como vai ser');
    expect(dialog?.textContent).toContain('Imagine: sax e mar.');
  });

  it('sorts the Eventos tab by relevance by default, and by date on request', async () => {
    mockBackend((url) =>
      url === '/api/events'
        ? { status: 200, body: { lastResearch: null, events: [
            makeEvent({ id: 'a', title: 'Cedo', startDate: '2026-09-23T23:00:00.000Z', score: 40 }),
            makeEvent({ id: 'b', title: 'Tarde', startDate: '2026-09-30T23:00:00.000Z', score: 90 }),
          ] } }
        : undefined
    );
    const { container } = await render(<App />);
    await flush();
    await click(byText(container, 'button', 'Eventos'));
    const titles = () => Array.from(container.querySelectorAll('h3')).map((h) => h.textContent);
    expect(titles()).toEqual(['Tarde', 'Cedo']);
    await click(byText(container, 'button', 'Por data'));
    expect(titles()).toEqual(['Cedo', 'Tarde']);
  });
});
