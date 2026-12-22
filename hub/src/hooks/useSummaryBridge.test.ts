// @vitest-environment jsdom
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook } from '../test/renderHook';
import { useGoalsBridge } from './useGoalsBridge';
import { CACHED_SUMMARY_MS } from './useSummaryBridge';
import { clearSummaries, loadSummary, saveSummary, summariesBelongTo } from '../utils/summaryCache';

const push = (payload: object) =>
  act(() => {
    window.dispatchEvent(new MessageEvent('message', { data: { source: 'orbit-goals', type: 'summary', payload }, origin: 'http://localhost:5179' }));
  });

beforeEach(() => {
  vi.useFakeTimers({ now: new Date(2026, 11, 22, 10) });
  localStorage.clear();
});
afterEach(() => vi.useRealTimers());

describe('the last known summary', () => {
  it('shows at once on the next open, then gives way to the live one', () => {
    push({ doneToday: 0 }); // nobody listening: nothing kept
    const first = renderHook(() => useGoalsBridge(), undefined);
    push({ doneToday: 2 });
    first.unmount();
    const { result } = renderHook(() => useGoalsBridge(), undefined);
    expect(result.current).toMatchObject({ loaded: true, doneToday: 2, topHabits: [] });
    push({ doneToday: 3 });
    expect(result.current.doneToday).toBe(3);
  });

  it('is not used on another day', () => {
    saveSummary('goals', { doneToday: 2 });
    vi.setSystemTime(new Date(2026, 11, 23, 0, 5));
    expect(loadSummary('goals')).toBeNull();
  });

  it('is dropped when the app never answers, but a live one stays', () => {
    saveSummary('goals', { doneToday: 2 });
    const { result } = renderHook(() => useGoalsBridge(), undefined);
    act(() => void vi.advanceTimersByTime(CACHED_SUMMARY_MS));
    expect(result.current.loaded).toBe(false);
    push({ doneToday: 3 });
    act(() => void vi.advanceTimersByTime(CACHED_SUMMARY_MS * 2));
    expect(result.current).toMatchObject({ loaded: true, doneToday: 3 });
  });

  it("never shows one person's numbers to the other", () => {
    summariesBelongTo('vadym');
    saveSummary('goals', { doneToday: 2 });
    summariesBelongTo('vadym');
    expect(loadSummary('goals')).not.toBeNull();
    const { result } = renderHook(() => useGoalsBridge(), undefined);
    act(() => summariesBelongTo('joyce'));
    expect(result.current.loaded).toBe(false);
    expect(loadSummary('goals')).toBeNull();
  });

  it('is gone after signing out', () => {
    saveSummary('goals', { doneToday: 2 });
    clearSummaries();
    expect(loadSummary('goals')).toBeNull();
  });
});
