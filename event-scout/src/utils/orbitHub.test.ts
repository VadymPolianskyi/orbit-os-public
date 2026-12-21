// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { isFromHub, postToHub } from './orbitHub';

const realParent = window.parent;
function frameInto(fakeParent: { postMessage: ReturnType<typeof vi.fn> }) {
  Object.defineProperty(window, 'parent', { value: fakeParent, configurable: true });
}
afterEach(() => {
  Object.defineProperty(window, 'parent', { value: realParent, configurable: true });
});

describe('isFromHub', () => {
  it('trusts only the hub origin', () => {
    expect(isFromHub(new MessageEvent('message', { origin: 'http://localhost:5176' }))).toBe(true);
    expect(isFromHub(new MessageEvent('message', { origin: 'http://127.0.0.1:5176' }))).toBe(true);
    expect(isFromHub(new MessageEvent('message', { origin: 'http://localhost:5174' }))).toBe(false);
    expect(isFromHub(new MessageEvent('message', { origin: 'https://evil.example' }))).toBe(false);
    expect(isFromHub(new MessageEvent('message', { origin: '' }))).toBe(false);
  });
});

describe('postToHub', () => {
  it('does nothing when not embedded', () => {
    const spy = vi.spyOn(window, 'postMessage');
    postToHub({ type: 'x' });
    expect(spy).not.toHaveBeenCalled();
  });

  it('posts to the hub origin, never "*"', () => {
    const parent = { postMessage: vi.fn() };
    frameInto(parent);
    postToHub({ type: 'x' });
    expect(parent.postMessage).toHaveBeenCalledWith({ type: 'x' }, 'http://localhost:5176');
  });
});
