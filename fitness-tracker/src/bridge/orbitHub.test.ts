// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { isFromHub, postToHub } from './orbitHub';

const realParent = window.parent;

function frameIn(postMessage = vi.fn()) {
  Object.defineProperty(window, 'parent', { value: { postMessage }, configurable: true });
  return postMessage;
}

function setAncestor(origin: string | undefined) {
  Object.defineProperty(window.location, 'ancestorOrigins', {
    value: origin ? { 0: origin, length: 1 } : undefined,
    configurable: true,
  });
}

afterEach(() => {
  Object.defineProperty(window, 'parent', { value: realParent, configurable: true });
  setAncestor(undefined);
});

describe('isFromHub', () => {
  const msg = (origin: string) => new MessageEvent('message', { origin, data: {} });

  it('accepts the hub on localhost and 127.0.0.1', () => {
    expect(isFromHub(msg('http://localhost:5176'))).toBe(true);
    expect(isFromHub(msg('http://127.0.0.1:5176'))).toBe(true);
  });

  it.each(['http://localhost:5177', 'https://localhost:5176', 'http://evil.example', 'http://localhost:5176.evil.example', 'null', ''])(
    'rejects %s',
    (origin) => {
      expect(isFromHub(msg(origin))).toBe(false);
    }
  );
});

describe('postToHub', () => {
  it('is a no-op standalone', () => {
    const spy = vi.spyOn(window, 'postMessage');
    postToHub({ type: 'x' });
    expect(spy).not.toHaveBeenCalled();
  });

  it('targets the configured hub origin, never "*", when the ancestor is unknown (Firefox)', () => {
    const post = frameIn();
    postToHub({ type: 'x' });
    expect(post).toHaveBeenCalledWith({ type: 'x' }, 'http://localhost:5176');
  });

  it('targets the real ancestor when it is a trusted hub', () => {
    const post = frameIn();
    setAncestor('http://127.0.0.1:5176');
    postToHub({ type: 'x' });
    expect(post).toHaveBeenCalledWith({ type: 'x' }, 'http://127.0.0.1:5176');
  });

  it('sends nothing when framed by an untrusted page', () => {
    const post = frameIn();
    setAncestor('http://evil.example');
    postToHub({ type: 'x' });
    expect(post).not.toHaveBeenCalled();
  });
});
