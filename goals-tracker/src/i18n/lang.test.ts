// @vitest-environment jsdom
// The language follows the person: the sync server's answer, the hub, and their own switch.
// SHARED FILE: identical in every app (src/i18n/lang.test.ts).
import { describe, it, expect, vi, beforeEach } from 'vitest';

beforeEach(() => {
  vi.resetModules();
  localStorage.clear();
});

const answer = (body: unknown, ok = true) => vi.fn(async () => ({ ok, json: async () => body }) as Response);

async function freshLang() {
  return import('./lang');
}

function hubMessage(data: unknown, origin = 'http://localhost:5176') {
  window.dispatchEvent(new MessageEvent('message', { data, origin }));
}

describe('lang', () => {
  it('starts from the last choice on this browser', async () => {
    localStorage.setItem('orbit-lang', 'pt');
    const { getLang, locale } = await freshLang();
    expect(getLang()).toBe('pt');
    expect(locale()).toBe('pt-BR');
    expect(document.documentElement.lang).toBe('pt-BR');
  });

  it("takes the person's language from the sync server, and remembers it", async () => {
    localStorage.setItem('orbit-lang', 'en');
    const { initLang, getLang } = await freshLang();
    const fetchImpl = answer({ id: 'joyce', name: 'Joyce', lang: 'pt' });
    await initLang({ source: 'orbit-test', fetchImpl });
    expect(fetchImpl).toHaveBeenCalledWith('/__sync/me', expect.anything());
    expect(getLang()).toBe('pt');
    expect(localStorage.getItem('orbit-lang')).toBe('pt');
  });

  it('keeps the local choice when there is no sync server', async () => {
    localStorage.setItem('orbit-lang', 'pt');
    const { initLang, getLang } = await freshLang();
    await initLang({ source: 'orbit-test', fetchImpl: answer(null, false) });
    expect(getLang()).toBe('pt');
  });

  it('follows the hub, but not a message from anyone else or with a bad value', async () => {
    localStorage.setItem('orbit-lang', 'en');
    const { initLang, getLang } = await freshLang();
    await initLang({
      source: 'orbit-test',
      askServer: false,
      isFromHub: (e) => e.origin === 'http://localhost:5176',
    });
    hubMessage({ source: 'orbit-hub', type: 'orbit:lang', lang: 'pt' }, 'http://evil.example');
    expect(getLang()).toBe('en');
    hubMessage({ source: 'orbit-hub', type: 'orbit:lang', lang: 'fr' });
    expect(getLang()).toBe('en');
    hubMessage({ source: 'orbit-hub', type: 'orbit:lang', lang: 'pt' });
    expect(getLang()).toBe('pt');
  });

  it('a switch here saves it for the person and tells the hub', async () => {
    localStorage.setItem('orbit-lang', 'en');
    const { initLang, setLang, getLang, subscribeLang } = await freshLang();
    const postToHub = vi.fn();
    const fetchImpl = answer({});
    await initLang({ source: 'orbit-test', askServer: false, postToHub, fetchImpl });
    const heard = vi.fn();
    subscribeLang(heard);
    await setLang('pt');
    expect(getLang()).toBe('pt');
    expect(heard).toHaveBeenCalledTimes(1);
    expect(postToHub).toHaveBeenCalledWith({ source: 'orbit-test', type: 'orbit:lang', lang: 'pt' });
    expect(fetchImpl).toHaveBeenCalledWith('/__sync/prefs', expect.objectContaining({ method: 'PUT', body: JSON.stringify({ lang: 'pt' }) }));
  });
});
