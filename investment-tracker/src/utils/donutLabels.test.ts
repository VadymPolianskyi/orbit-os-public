import { describe, it, expect } from 'vitest';
import { layoutDonutLabels, sliceMidAngles } from './donutLabels';

describe('sliceMidAngles', () => {
  it('walks the circle from 0° and ends inside it', () => {
    const mids = sliceMidAngles([50, 30, 20], 1);
    expect(mids[0]).toBeCloseTo(89.25, 2); // half of 50% of 357°
    expect(mids[2]).toBeLessThan(360);
    expect(mids[0]).toBeLessThan(mids[1]);
  });
});

describe('layoutDonutLabels', () => {
  const box = { w: 800, h: 500 };
  it('separates labels of thin neighbouring slices by at least the gap', () => {
    // ten slivers all at nearly the same angle, on the right of the ring
    const items = Array.from({ length: 10 }, (_, i) => ({ key: `k${i}`, mid: -5 + i * 0.5, edge: 150 }));
    const placed = layoutDonutLabels(items, box, { gap: 26, columnOffset: 40 });
    const ys = placed.map((p) => p.y).sort((a, b) => a - b);
    for (let i = 1; i < ys.length; i++) expect(ys[i] - ys[i - 1]).toBeGreaterThanOrEqual(26 - 1e-6);
    expect(Math.max(...ys)).toBeLessThanOrEqual(500);
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(0);
  });
  it('puts left-side and right-side labels in their own columns', () => {
    const [r, l] = layoutDonutLabels([{ key: 'r', mid: 10, edge: 100 }, { key: 'l', mid: 170, edge: 100 }], box, { gap: 20, columnOffset: 30 });
    expect(r.right).toBe(true);
    expect(l.right).toBe(false);
    expect(r.colX).toBeGreaterThan(400);
    expect(l.colX).toBeLessThan(400);
  });
});
