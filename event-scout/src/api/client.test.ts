import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AiNoteError, api } from './client';
import { makeEvent } from '../test/fixtures';

type FetchMock = ReturnType<typeof vi.fn>;
let fetchMock: FetchMock;

function respond(status: number, body: unknown) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => {
      if (body === undefined) throw new SyntaxError('no body');
      return body;
    },
  } as Response;
}

beforeEach(() => {
  fetchMock = vi.fn(async () => respond(200, []));
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

function lastCall() {
  const [url, init] = fetchMock.mock.calls.at(-1)!;
  return { url, method: init?.method ?? 'GET', body: init?.body ? JSON.parse(init.body) : undefined, headers: init?.headers };
}

describe('api routes', () => {
  it.each([
    ['getCities', () => api.getCities(), '/api/cities', 'GET'],
    ['removeCity', () => api.removeCity(42), '/api/cities/42', 'DELETE'],
    ['runResearch', () => api.runResearch(), '/api/research', 'POST'],
    ['getEvents', () => api.getEvents(), '/api/events', 'GET'],
    ['getMyEvents', () => api.getMyEvents(), '/api/my-events', 'GET'],
    ['removeMyEvent', () => api.removeMyEvent('a/b c'), '/api/my-events/a%2Fb%20c', 'DELETE'],
    ['removeManualEvent', () => api.removeManualEvent('manual-1'), '/api/manual-events/manual-1', 'DELETE'],
    ['getSettings', () => api.getSettings(), '/api/settings', 'GET'],
    ['testGeminiSettings', () => api.testGeminiSettings(), '/api/settings/test', 'POST'],
    ['getProfile', () => api.getProfile(), '/api/profile', 'GET'],
    ['reflectProfile', () => api.reflectProfile(), '/api/profile/reflect', 'POST'],
    ['resetLearning', () => api.resetLearning(), '/api/profile/learning', 'DELETE'],
    ['getIllustration', () => api.getIllustration('a/b'), '/api/events/a%2Fb/illustration', 'POST'],
    ['clearGeminiApiKey', () => api.clearGeminiApiKey(), '/api/settings/gemini-api-key', 'DELETE'],
  ])('%s → %s %s', async (_name, call, url, method) => {
    await call();
    expect(lastCall()).toMatchObject({ url, method });
  });

  it('addCity posts JSON', async () => {
    await api.addCity({ id: 1, nome: 'X', uf: 'SC' });
    expect(lastCall()).toMatchObject({ url: '/api/cities', method: 'POST', body: { id: 1, nome: 'X', uf: 'SC' } });
    expect(lastCall().headers).toEqual({ 'Content-Type': 'application/json' });
  });

  it('addMyEvent sends the event, adding status only when given', async () => {
    const event = makeEvent();
    await api.addMyEvent(event);
    expect(lastCall().body).toEqual(event);
    await api.addMyEvent(event, 'dismissed');
    expect(lastCall()).toMatchObject({ url: '/api/my-events', method: 'POST', body: { ...event, status: 'dismissed' } });
  });

  it('updateMyEventStatus PATCHes an encoded id', async () => {
    await api.updateMyEventStatus('id#1', 'going');
    expect(lastCall()).toMatchObject({ url: '/api/my-events/id%231/status', method: 'PATCH', body: { status: 'going' } });
  });

  it('addManualEvent and saveGeminiSettings post their input', async () => {
    const input = { title: 'T', url: 'https://x.com/a', kind: 'event' as const, category: 'other' as const, startDate: null, dateLabel: '' };
    await api.addManualEvent(input);
    expect(lastCall()).toMatchObject({ url: '/api/manual-events', method: 'POST', body: input });
    await api.saveGeminiSettings({ preferences: { likes: 'a', dislikes: 'b' } });
    expect(lastCall()).toMatchObject({ url: '/api/settings', method: 'POST', body: { preferences: { likes: 'a', dislikes: 'b' } } });
  });

  it('returns the parsed body on success', async () => {
    fetchMock.mockResolvedValueOnce(respond(200, { events: [], lastResearch: null }));
    await expect(api.getEvents()).resolves.toEqual({ events: [], lastResearch: null });
  });
});

describe('error handling', () => {
  it("surfaces the server's own error message", async () => {
    fetchMock.mockResolvedValueOnce(respond(429, { error: 'Aguarde 30s antes de pesquisar novamente.' }));
    await expect(api.runResearch()).rejects.toThrow('Aguarde 30s antes de pesquisar novamente.');
  });

  it('falls back to the status code when the body is not JSON', async () => {
    fetchMock.mockResolvedValueOnce(respond(502, undefined));
    await expect(api.getCities()).rejects.toThrow('API answered 502');
  });

  it('propagates network failures', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await expect(api.getMyEvents()).rejects.toThrow('Failed to fetch');
  });
});

describe('getAiNote', () => {
  it('returns the note', async () => {
    fetchMock.mockResolvedValueOnce(respond(200, { text: 'x', interesting: null, generatedAt: 't' }));
    await expect(api.getAiNote('e/1')).resolves.toEqual({ text: 'x', interesting: null, generatedAt: 't' });
    expect(lastCall().url).toBe('/api/events/e%2F1/ai-note');
  });

  it('throws a typed AiNoteError carrying the backend code', async () => {
    fetchMock.mockResolvedValueOnce(respond(503, { error: 'AI_NOT_CONFIGURED' }));
    const err = await api.getAiNote('e1').catch((e) => e);
    expect(err).toBeInstanceOf(AiNoteError);
    expect(err.code).toBe('AI_NOT_CONFIGURED');
  });

  it('uses the status code when the error body is unreadable', async () => {
    fetchMock.mockResolvedValueOnce(respond(500, undefined));
    const err = await api.getAiNote('e1').catch((e) => e);
    expect(err.code).toBe('API answered 500');
  });
});

describe('learning routes', () => {
  it('sends the dismiss reason only when given', async () => {
    await api.addMyEvent(makeEvent(), 'dismissed', 'too_far');
    expect(lastCall().body).toMatchObject({ id: 'e1', status: 'dismissed', reason: 'too_far' });
    await api.addMyEvent(makeEvent(), 'interested');
    expect(lastCall().body).not.toHaveProperty('reason');
    await api.updateMyEventStatus('e1', 'dismissed', 'not_my_type');
    expect(lastCall()).toMatchObject({ url: '/api/my-events/e1/status', method: 'PATCH', body: { status: 'dismissed', reason: 'not_my_type' } });
  });

  it('rates, nudges tags and saves the learned summary', async () => {
    await api.rateMyEvent('e1', false);
    expect(lastCall()).toMatchObject({ url: '/api/my-events/e1/rating', method: 'POST', body: { liked: false } });
    await api.nudgeTag('sea', -1);
    expect(lastCall()).toMatchObject({ url: '/api/profile/tag', method: 'POST', body: { tag: 'sea', delta: -1 } });
    await api.saveLearned('mar', 'funk');
    expect(lastCall()).toMatchObject({ url: '/api/profile/learned', method: 'PUT', body: { likes: 'mar', dislikes: 'funk' } });
  });
});
