// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { isFromHub, postToHub } from './orbitHub';

const HUB = 'http://localhost:5176';

// Pretends the app is framed: swaps window.parent for a spy and optionally
// sets location.ancestorOrigins (jsdom doesn't implement it — the Firefox case).
function embed(ancestor?: string) {
  const postMessage = vi.fn();
  Object.defineProperty(window, 'parent', { value: { postMessage }, configurable: true });
  Object.defineProperty(window.location, 'ancestorOrigins', {
    value: ancestor ? [ancestor] : undefined,
    configurable: true,
  });
  return postMessage;
}

afterEach(() => {
  Object.defineProperty(window, 'parent', { value: window, configurable: true });
  Object.defineProperty(window.location, 'ancestorOrigins', { value: undefined, configurable: true });
});

describe('postToHub', () => {
  it('is a no-op when running standalone', () => {
    const spy = vi.spyOn(window, 'postMessage');
    postToHub({ type: 'x' });
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it('posts only to the hub origin reported by ancestorOrigins', () => {
    const post = embed('http://127.0.0.1:5176');
    postToHub({ type: 'x' });
    expect(post).toHaveBeenCalledWith({ type: 'x' }, 'http://127.0.0.1:5176');
  });

  it('falls back to the configured hub origin when ancestorOrigins is unavailable', () => {
    const post = embed();
    postToHub({ type: 'x' });
    expect(post).toHaveBeenCalledWith({ type: 'x' }, HUB);
  });

  it('does not post at all when framed by an untrusted ancestor', () => {
    const post = embed('https://evil.example');
    postToHub({ type: 'x' });
    expect(post).not.toHaveBeenCalled();
  });

  it('never uses the "*" target origin', () => {
    const post = embed('http://localhost:5176');
    postToHub({ type: 'x' });
    expect(post.mock.calls.every(([, origin]) => origin !== '*')).toBe(true);
  });
});

describe('isFromHub', () => {
  const msg = (origin: string) => new MessageEvent('message', { origin, data: {} });

  it('accepts the hub origins', () => {
    expect(isFromHub(msg(HUB))).toBe(true);
    expect(isFromHub(msg('http://127.0.0.1:5176'))).toBe(true);
  });

  it('rejects other origins, including other localhost ports', () => {
    for (const o of ['https://evil.example', 'http://localhost:5174', 'https://localhost:5176', 'http://localhost', '', 'null']) {
      expect(isFromHub(msg(o))).toBe(false);
    }
  });
});
