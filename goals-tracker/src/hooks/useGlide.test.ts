// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { useGlide } from './useGlide';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let host: HTMLElement;
const x = () => Number(host.firstElementChild!.getAttribute('data-x'));
function Probe(p: { to: number; jumpKey?: string; instant?: string }) {
  const shown = useGlide(new Map([['n', { x: p.to, y: 0 }]]), p.jumpKey ?? 'k', p.instant).get('n')!.x;
  return createElement('i', { 'data-x': shown });
}
const render = (p: Parameters<typeof Probe>[0]) => act(() => root.render(createElement(Probe, p)));

beforeEach(() => {
  vi.useFakeTimers();
  host = document.createElement('div');
  root = createRoot(host);
  render({ to: 0 });
});
afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
});

describe('useGlide', () => {
  it('moves smoothly to a new spot and arrives', () => {
    render({ to: 100 });
    expect(x()).toBe(0);
    act(() => void vi.advanceTimersByTime(150));
    expect(x()).toBeGreaterThan(0);
    expect(x()).toBeLessThan(100);
    act(() => void vi.advanceTimersByTime(1000));
    expect(x()).toBe(100);
  });
  it('follows the finger at once, and jumps when the map changes', () => {
    render({ to: 100, instant: 'n' });
    expect(x()).toBe(100);
    render({ to: 300, jumpKey: 'other' });
    expect(x()).toBe(300);
  });
  it('still arrives when the page gets no animation frames', () => {
    vi.stubGlobal('requestAnimationFrame', () => 0);
    render({ to: 100 });
    act(() => void vi.advanceTimersByTime(1000));
    expect(x()).toBe(100);
    vi.unstubAllGlobals();
  });
});
