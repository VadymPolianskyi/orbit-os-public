import { describe, it, expect } from 'vitest';
import { endLabels } from './endLabels';

const vals: Record<string, number> = { a: 60, b: 3, c: 4, d: 33 };

describe('endLabels', () => {
  it('centres each label on its band and reports share and USD', () => {
    const r = endLabels(['a', 'd'], (c) => vals[c], 200, 200, 1);
    expect(r[0]).toMatchObject({ cls: 'a', y: 30, usd: 60, share: 60 / 93 });
    expect(r[1].y).toBeCloseTo(60 + 16.5);
  });
  it('pushes thin neighbouring bands apart', () => {
    const r = endLabels(['a', 'b', 'c', 'd'], (c) => vals[c], 100, 100, 14);
    for (let i = 1; i < r.length; i++) expect(r[i].y - r[i - 1].y).toBeGreaterThanOrEqual(13.99);
  });
  it('keeps the top label inside the plot and skips empty classes', () => {
    const r = endLabels(['a', 'z', 'd'], (c) => vals[c] ?? 0, 100, 100, 14);
    expect(r.map((l) => l.cls)).toEqual(['a', 'd']);
    expect(Math.max(...r.map((l) => l.y))).toBeLessThanOrEqual(100);
  });
  it('returns nothing for an empty stack', () => {
    expect(endLabels(['a'], () => 0, 100, 100)).toEqual([]);
  });
});
