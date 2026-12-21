// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { BodyProfileBridge } from './BodyProfileBridge';
import { useBodyStore } from '../store/bodyStore';

const realParent = window.parent;
let root: Root | null = null;
let host: HTMLDivElement | null = null;

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

beforeEach(() => {
  localStorage.clear();
  useBodyStore.setState({
    entries: [{ id: 'a', date: '2026-12-10', weight: 82.4, bodyFat: 18 }],
    profile: { height: 180, birthYear: 1990, gender: 'male' },
    goalTargets: [],
  });
});

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
  Object.defineProperty(window, 'parent', { value: realParent, configurable: true });
});

function embed() {
  const postMessage = vi.fn();
  Object.defineProperty(window, 'parent', { value: { postMessage }, configurable: true });
  return postMessage;
}

function render() {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root!.render(createElement(BodyProfileBridge)));
}

function fromHub(data: unknown, origin = 'http://localhost:5176') {
  act(() => {
    window.dispatchEvent(new MessageEvent('message', { data, origin }));
  });
}

const EXPECTED = {
  source: 'orbit-fitness',
  type: 'body-profile',
  payload: { weightKg: 82.4, weightDate: '2026-12-10', bodyFatPct: 18, heightCm: 180, birthYear: 1990, gender: 'male' },
};

describe('BodyProfileBridge', () => {
  it('pushes the body profile to the hub on mount', () => {
    const post = embed();
    render();
    expect(post).toHaveBeenCalledTimes(1);
    expect(post).toHaveBeenCalledWith(EXPECTED, 'http://localhost:5176');
  });

  it('re-sends when the latest weight or the profile changes', () => {
    const post = embed();
    render();
    act(() => useBodyStore.getState().addEntry({ date: '2026-12-14', weight: 81.9 }));
    expect(post).toHaveBeenLastCalledWith(
      { ...EXPECTED, payload: { ...EXPECTED.payload, weightKg: 81.9, weightDate: '2026-12-14' } },
      'http://localhost:5176'
    );
    act(() => useBodyStore.getState().updateProfile({ height: 181 }));
    expect(post).toHaveBeenCalledTimes(3);
    expect(post.mock.lastCall?.[0].payload.heightCm).toBe(181);
  });

  it('does not re-send for changes that leave the snapshot alone', () => {
    const post = embed();
    render();
    act(() => useBodyStore.getState().updateEntry('a', { waist: 88 }));
    act(() => useBodyStore.getState().updateProfile({ name: 'V' }));
    expect(post).toHaveBeenCalledTimes(1);
  });

  it('replies to the hub\'s request-body-profile', () => {
    const post = embed();
    render();
    post.mockClear();
    fromHub({ source: 'orbit-hub', type: 'request-body-profile' });
    expect(post).toHaveBeenCalledWith(EXPECTED, 'http://localhost:5176');
  });

  it('ignores a request from an untrusted origin or a non-hub source', () => {
    const post = embed();
    render();
    post.mockClear();
    fromHub({ source: 'orbit-hub', type: 'request-body-profile' }, 'http://evil.example');
    fromHub({ source: 'orbit-saude', type: 'request-body-profile' });
    expect(post).not.toHaveBeenCalled();
  });

  it('is a no-op standalone', () => {
    const spy = vi.spyOn(window, 'postMessage');
    render();
    fromHub({ source: 'orbit-hub', type: 'request-body-profile' });
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });
});
