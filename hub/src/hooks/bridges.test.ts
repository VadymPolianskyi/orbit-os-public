// @vitest-environment jsdom
import { act } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook } from '../test/renderHook';
import { useFinanceBridge } from './useFinanceBridge';
import { useInvestmentBridge } from './useInvestmentBridge';
import { useFitnessBridge } from './useFitnessBridge';
import { useGoalsBridge } from './useGoalsBridge';
import { useSaudeBridge } from './useSaudeBridge';
import { useTheme } from './useTheme';

function post(data: unknown, origin: string) {
  act(() => {
    window.dispatchEvent(new MessageEvent('message', { data, origin }));
  });
}

// Each bridge keeps its last summary in localStorage (utils/summaryCache.ts).
beforeEach(() => localStorage.clear());

describe('summary bridges', () => {
  it.each([
    ['finance', useFinanceBridge, 'finance-tracker', 'http://localhost:5174'],
    ['investment', useInvestmentBridge, 'orbit-investment', 'http://localhost:5177'],
    ['fitness', useFitnessBridge, 'orbit-fitness', 'http://localhost:5178'],
    ['goals', useGoalsBridge, 'orbit-goals', 'http://localhost:5179'],
    ['saude', useSaudeBridge, 'orbit-saude', 'http://localhost:5180'],
  ] as const)('%s: accepts a summary from a trusted origin, ignores untrusted', (_name, hook, source, origin) => {
    const { result } = renderHook(() => hook(), undefined);
    post({ source, type: 'summary', payload: { marker: 'evil' } }, 'http://evil.com');
    expect(result.current.loaded).toBe(false);
    post({ source, type: 'summary', payload: { marker: 'ok' } }, origin);
    expect(result.current.loaded).toBe(true);
    expect((result.current as unknown as { marker: string }).marker).toBe('ok');
  });
});

describe('a summary from an older app build (before the home page charts)', () => {
  it('finance: no history or daily budget yet → empty defaults, not undefined', () => {
    const { result } = renderHook(() => useFinanceBridge(), undefined);
    post({ source: 'finance-tracker', type: 'summary', payload: { salary: 100, byCategory: [] } }, 'http://localhost:5174');
    expect(result.current).toMatchObject({ loaded: true, salary: 100, history: [], dailyBudget: 0, daysRemaining: 0, quickSpent: 0 });
  });

  it('investment: no allocation or history → empty lists', () => {
    const { result } = renderHook(() => useInvestmentBridge(), undefined);
    post({ source: 'orbit-investment', type: 'summary', payload: { totalValue: 5 } }, 'http://localhost:5177');
    expect(result.current).toMatchObject({ loaded: true, totalValue: 5, allocation: [], history: [] });
  });

  it('fitness: no week or protein → empty defaults', () => {
    const { result } = renderHook(() => useFitnessBridge(), undefined);
    post({ source: 'orbit-fitness', type: 'summary', payload: { todayCalories: 300, calorieGoal: 2000 } }, 'http://localhost:5178');
    expect(result.current).toMatchObject({ loaded: true, todayCalories: 300, week: [], proteinToday: 0 });
  });

  it('saude: no box list → empty list and zero boxes', () => {
    const { result } = renderHook(() => useSaudeBridge(), undefined);
    post({ source: 'orbit-saude', type: 'summary', payload: { total: 2 } }, 'http://localhost:5180');
    expect(result.current).toMatchObject({ loaded: true, packageCount: 0, expiringList: [] });
  });

  it('goals: missing lists fall back to the empty summary', () => {
    const { result } = renderHook(() => useGoalsBridge(), undefined);
    post({ source: 'orbit-goals', type: 'summary', payload: { totalHabits: 1 } }, 'http://localhost:5179');
    expect(result.current).toMatchObject({ loaded: true, totalHabits: 1, topHabits: [] });
  });
});

describe('useSaudeBridge', () => {
  it('ignores a summary from another app or the saude API origin', () => {
    const { result } = renderHook(() => useSaudeBridge(), undefined);
    post({ source: 'orbit-fitness', type: 'summary', payload: { total: 9 } }, 'http://localhost:5180');
    post({ source: 'orbit-saude', type: 'summary', payload: { total: 9 } }, 'http://localhost:8748');
    expect(result.current.loaded).toBe(false);
  });

  it('fills fields an older payload leaves out with empty defaults', () => {
    const { result } = renderHook(() => useSaudeBridge(), undefined);
    post({ source: 'orbit-saude', type: 'summary', payload: { total: 4, expiredCount: 1 } }, 'http://localhost:5180');
    expect(result.current).toMatchObject({ loaded: true, total: 4, expiredCount: 1, documentCount: 0, nextFollowUp: null });
  });
});

describe('useTheme listener', () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem('orbit-theme', 'light');
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: false, media: q }));
  });

  it('adopts a valid theme from an embedded app', () => {
    const { result } = renderHook(() => useTheme(), undefined);
    post({ source: 'orbit-finance', type: 'orbit:theme', theme: 'dark' }, 'http://localhost:5174');
    expect(result.current.theme).toBe('dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
  });

  it('ignores untrusted origins, invalid values, and its own echo', () => {
    const { result } = renderHook(() => useTheme(), undefined);
    post({ source: 'orbit-finance', type: 'orbit:theme', theme: 'dark' }, 'http://evil.com');
    post({ source: 'orbit-finance', type: 'orbit:theme', theme: 'purple' }, 'http://localhost:5174');
    post({ source: 'orbit-finance', type: 'orbit:theme', theme: '<img onerror>' }, 'http://localhost:5174');
    post({ source: 'orbit-hub', type: 'orbit:theme', theme: 'dark' }, 'http://localhost:5174');
    expect(result.current.theme).toBe('light');
  });

  it('broadcasts to each iframe with that frame\'s own origin, skipping untrusted frames', () => {
    const good = document.createElement('iframe');
    good.src = 'http://localhost:5177/wallets';
    const bad = document.createElement('iframe');
    bad.src = 'http://evil.com/';
    document.body.append(good, bad);
    const goodPost = vi.spyOn(good.contentWindow!, 'postMessage').mockImplementation(() => {});
    const badPost = vi.spyOn(bad.contentWindow!, 'postMessage').mockImplementation(() => {});
    const { result } = renderHook(() => useTheme(), undefined);
    act(() => result.current.toggle());
    expect(goodPost).toHaveBeenLastCalledWith({ source: 'orbit-hub', type: 'orbit:theme', theme: 'dark' }, 'http://localhost:5177');
    expect(badPost).not.toHaveBeenCalled();
    good.remove();
    bad.remove();
  });
});
