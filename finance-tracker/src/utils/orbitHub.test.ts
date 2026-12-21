// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { postToHub, isFromHub } from './orbitHub';

const realParent = window.parent;

function embedIn(ancestorOrigin?: string) {
  const fakeParent = { postMessage: vi.fn() };
  Object.defineProperty(window, 'parent', { value: fakeParent, configurable: true });
  Object.defineProperty(window.location, 'ancestorOrigins', {
    value: ancestorOrigin ? [ancestorOrigin] : undefined,
    configurable: true,
  });
  return fakeParent;
}

afterEach(() => {
  Object.defineProperty(window, 'parent', { value: realParent, configurable: true });
  Object.defineProperty(window.location, 'ancestorOrigins', { value: undefined, configurable: true });
});

describe('postToHub', () => {
  it('is a no-op when standalone (window.parent === window)', () => {
    const spy = vi.spyOn(window, 'postMessage');
    postToHub({ type: 'x' });
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it('posts to the real hub origin when framed by the hub — never "*"', () => {
    const parent = embedIn('http://127.0.0.1:5176');
    postToHub({ type: 'summary' });
    expect(parent.postMessage).toHaveBeenCalledWith({ type: 'summary' }, 'http://127.0.0.1:5176');
  });

  it('refuses to post when framed by anything other than the hub', () => {
    const parent = embedIn('http://evil.example');
    postToHub({ type: 'summary' });
    expect(parent.postMessage).not.toHaveBeenCalled();
  });

  it('falls back to the configured hub origin when ancestorOrigins is unavailable (Firefox)', () => {
    const parent = embedIn();
    postToHub({ type: 'summary' });
    expect(parent.postMessage).toHaveBeenCalledWith({ type: 'summary' }, 'http://localhost:5176');
  });
});

describe('isFromHub', () => {
  const msg = (origin: string) => new MessageEvent('message', { origin, data: {} });

  it.each(['http://localhost:5176', 'http://127.0.0.1:5176'])('trusts %s', (o) => {
    expect(isFromHub(msg(o))).toBe(true);
  });

  it.each(['http://localhost:5174', 'https://localhost:5176', 'http://evil.example', 'null', ''])('rejects %j', (o) => {
    expect(isFromHub(msg(o))).toBe(false);
  });
});
