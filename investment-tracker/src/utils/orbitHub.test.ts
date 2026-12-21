// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { postToHub, isFromHub } from './orbitHub';

const realParent = window.parent;

function embedIn(ancestorOrigin: string | undefined) {
  const fakeParent = { postMessage: vi.fn() };
  Object.defineProperty(window, 'parent', { value: fakeParent, configurable: true });
  Object.defineProperty(window.location, 'ancestorOrigins', {
    value: ancestorOrigin === undefined ? undefined : { 0: ancestorOrigin, length: 1 },
    configurable: true,
  });
  return fakeParent;
}

describe('postToHub', () => {
  afterEach(() => {
    Object.defineProperty(window, 'parent', { value: realParent, configurable: true });
    Object.defineProperty(window.location, 'ancestorOrigins', { value: undefined, configurable: true });
  });

  it('is a no-op when standalone', () => {
    const spy = vi.spyOn(window, 'postMessage');
    postToHub({ type: 'x' });
    expect(spy).not.toHaveBeenCalled();
  });

  it('posts to the real parent origin when it is a hub origin', () => {
    const parent = embedIn('http://127.0.0.1:5176');
    postToHub({ type: 'summary' });
    expect(parent.postMessage).toHaveBeenCalledWith({ type: 'summary' }, 'http://127.0.0.1:5176');
  });

  it('never posts when framed by a non-hub origin', () => {
    const parent = embedIn('https://evil.example');
    postToHub({ type: 'salary' });
    expect(parent.postMessage).not.toHaveBeenCalled();
  });

  it('falls back to the configured hub origin when ancestorOrigins is unavailable (Firefox)', () => {
    const parent = embedIn(undefined);
    postToHub({ type: 'summary' });
    expect(parent.postMessage).toHaveBeenCalledWith({ type: 'summary' }, 'http://localhost:5176');
  });
});

describe('isFromHub', () => {
  let msg: (origin: string) => MessageEvent;
  beforeEach(() => {
    msg = (origin) => new MessageEvent('message', { origin, data: {} });
  });

  it('accepts only the hub origins', () => {
    expect(isFromHub(msg('http://localhost:5176'))).toBe(true);
    expect(isFromHub(msg('http://127.0.0.1:5176'))).toBe(true);
    expect(isFromHub(msg('http://localhost:5174'))).toBe(false); // another app, not the hub
    expect(isFromHub(msg('https://localhost:5176'))).toBe(false);
    expect(isFromHub(msg('http://evil.example'))).toBe(false);
    expect(isFromHub(msg(''))).toBe(false);
  });
});
