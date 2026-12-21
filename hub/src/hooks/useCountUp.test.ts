// @vitest-environment jsdom
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook } from '../test/renderHook';
import { useCountUp } from './useCountUp';

// Manual rAF + clock so each frame is stepped explicitly.
let now = 0;
let frames: FrameRequestCallback[] = [];
function step(toMs: number) {
  act(() => {
    now = toMs;
    const run = frames;
    frames = [];
    run.forEach((cb) => cb(now));
  });
}

function setReducedMotion(reduce: boolean) {
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: reduce && q.includes('reduce'), media: q }));
}

describe('useCountUp', () => {
  beforeEach(() => {
    now = 0;
    frames = [];
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => frames.push(cb));
    vi.stubGlobal('cancelAnimationFrame', () => {
      frames = [];
    });
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    setReducedMotion(false);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('starts at 0 and eases up to the target over the duration', () => {
    const { result } = renderHook((t: number) => useCountUp(t, 100), 200);
    expect(result.current).toBe(0);
    step(50);
    // easeOutCubic(0.5) = 0.875
    expect(result.current).toBeCloseTo(175);
    step(100);
    expect(result.current).toBe(200);
    step(150); // no more frames scheduled
    expect(frames).toHaveLength(0);
  });

  it('animates from the previous target on change', () => {
    const { result, rerender } = renderHook((t: number) => useCountUp(t, 100), 100 as number);
    step(100);
    expect(result.current).toBe(100);
    rerender(50);
    step(100); // start of the new animation (elapsed 0)
    expect(result.current).toBe(100);
    step(200);
    expect(result.current).toBe(50);
  });

  it('does nothing when the target is 0 on mount', () => {
    const { result } = renderHook((t: number) => useCountUp(t, 100), 0);
    expect(result.current).toBe(0);
    expect(frames).toHaveLength(0);
  });

  it('jumps straight to the target on the first frame with reduced motion', () => {
    setReducedMotion(true);
    const { result } = renderHook((t: number) => useCountUp(t, 100), 42);
    step(0);
    expect(result.current).toBe(42);
    expect(frames).toHaveLength(0);
  });

  it('cancels the pending frame on unmount', () => {
    const { unmount } = renderHook((t: number) => useCountUp(t, 100), 10);
    expect(frames).toHaveLength(1);
    unmount();
    expect(frames).toHaveLength(0);
  });
});
