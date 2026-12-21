// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { useToday } from './useToday';

// No @testing-library here — a tiny probe component records each rendered value.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let seen: string[];
let root: Root;

function Probe() {
  seen.push(useToday());
  return null;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-09-22T23:59:00-03:00'));
  seen = [];
  root = createRoot(document.createElement('div'));
  act(() => root.render(createElement(Probe)));
});

afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
});

describe('useToday', () => {
  it('returns the local date', () => {
    expect(seen.at(-1)).toBe('2026-09-22');
  });

  it('rolls over just after local midnight', () => {
    act(() => vi.advanceTimersByTime(59_000));
    expect(seen.at(-1)).toBe('2026-09-22');
    act(() => vi.advanceTimersByTime(2_000));
    expect(seen.at(-1)).toBe('2026-09-23');
  });

  it('re-checks the date when the tab becomes visible again (timers frozen during sleep)', () => {
    vi.setSystemTime(new Date('2026-09-24T08:00:00-03:00')); // clock jumped, timer never fired
    act(() => document.dispatchEvent(new Event('visibilitychange')));
    expect(seen.at(-1)).toBe('2026-09-24');
  });
});
