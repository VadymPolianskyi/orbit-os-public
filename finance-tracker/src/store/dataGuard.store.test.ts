// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { useFinancialStore } from './financialStore';
import { rescueSize, restoreFromRescue } from './dataGuard';
import { readAlerts, rescueKeyFor } from '../utils/guardedStorage';
import type { MonthlyEntry } from '../types';

const entries = (n: number): MonthlyEntry[] =>
  Array.from({ length: n }, (_, i) => ({ id: `e${i}`, year: 2026, month: 9, categoryId: 'c', name: `e${i}`, plannedAmount: 100, isPaid: true }) as MonthlyEntry);

beforeEach(() => {
  localStorage.clear();
  useFinancialStore.setState(useFinancialStore.getInitialState(), true);
});

describe('a real store wiped through the real persist layer', () => {
  it('keeps the old data, raises an alert, and restoreFromRescue brings everything back', async () => {
    useFinancialStore.setState({ entries: entries(514) });
    expect(JSON.parse(localStorage.getItem('finance-entries')!).state.entries).toHaveLength(514);

    // What the old code did on 2026-10-13: save its own near-empty state over it.
    useFinancialStore.setState({ entries: entries(46) });

    expect(JSON.parse(localStorage.getItem('finance-entries')!).state.entries).toHaveLength(46);
    expect(readAlerts()['finance-entries']).toMatchObject({ from: 514, to: 46 });
    expect(rescueSize('finance-entries')).toBe(514);
    expect(JSON.parse(localStorage.getItem(rescueKeyFor('finance-entries'))!).state.entries).toHaveLength(514);

    expect(await restoreFromRescue('finance-entries')).toBe(true);

    expect(useFinancialStore.getState().entries).toHaveLength(514); // the live store, not just storage
    expect(JSON.parse(localStorage.getItem('finance-entries')!).state.entries).toHaveLength(514);
    expect(readAlerts()).toEqual({});
  });

  it('ordinary use — adding, deleting a few — never trips it', () => {
    useFinancialStore.setState({ entries: entries(100) });
    useFinancialStore.setState({ entries: entries(101) });
    useFinancialStore.setState({ entries: entries(80) });
    expect(readAlerts()).toEqual({});
    expect(rescueSize('finance-entries')).toBe(0);
  });

  it('restoreFromRescue says no when there is nothing to restore or the key is unknown', async () => {
    expect(await restoreFromRescue('finance-entries')).toBe(false);
    expect(await restoreFromRescue('nope')).toBe(false);
  });
});
