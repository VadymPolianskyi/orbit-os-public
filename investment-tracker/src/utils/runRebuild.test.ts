// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { fullRebuildAlreadyDone } from './runRebuild';
import type { Snapshot } from '../types';

// 2026-12-16: a browser that had never run the full rebuild (its flag is per browser)
// replayed the year over the shared, synced history and dropped Cash after April.
const yearOfRebuiltRows = (today: string): Snapshot[] =>
  Array.from({ length: 365 }, (_, i) => {
    const date = new Date(Date.parse(today) - (i + 1) * 86_400_000).toISOString().slice(0, 10);
    return { id: `rebuilt-v2-${date}-Cash`, date, assetClass: 'Cash', totalValueUSD: 100, estimated: true };
  });

describe('fullRebuildAlreadyDone', () => {
  beforeEach(() => localStorage.clear());

  it('a new browser does not rerun the full rebuild over a shared history that already has it', () => {
    expect(fullRebuildAlreadyDone(yearOfRebuiltRows('2026-12-16'), '2026-12-16')).toBe(true);
    expect(localStorage.getItem('migration:fullRebuild:v2')).toBe('1');
  });

  it('still runs when the history was never rebuilt', () => {
    expect(fullRebuildAlreadyDone([], '2026-12-16')).toBe(false);
    expect(localStorage.getItem('migration:fullRebuild:v2')).toBeNull();
  });

  it('trusts this browser\'s own flag', () => {
    localStorage.setItem('migration:fullRebuild:v2', '1');
    expect(fullRebuildAlreadyDone([], '2026-12-16')).toBe(true);
  });
});
