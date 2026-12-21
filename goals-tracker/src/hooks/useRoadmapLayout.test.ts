import { describe, expect, it } from 'vitest';
import { applyPathOffset, clampToMap, offsetFromDrop, buildPathD, buildSegmentD, computeNodePositions, frontierIndex, roadmapHeight } from './useRoadmapLayout';

describe('computeNodePositions', () => {
  it('returns [] for 0 nodes', () => {
    expect(computeNodePositions(0, 800)).toEqual([]);
  });

  it('alternates left/right of center on desktop with fixed vertical spacing', () => {
    const pts = computeNodePositions(4, 800);
    expect(pts.map((p) => p.y)).toEqual([96, 272, 448, 624]);
    expect(pts[0].x).toBeCloseTo(400 - 240); // i=0: no jitter (sin 0)
    expect(pts[0].x).toBeLessThan(400);
    expect(pts[1].x).toBeGreaterThan(400);
    expect(pts[2].x).toBeLessThan(400);
    expect(pts[3].x).toBeGreaterThan(400);
  });

  it('is deterministic', () => {
    expect(computeNodePositions(5, 800)).toEqual(computeNodePositions(5, 800));
  });

  it('uses a much smaller amplitude under the 480px mobile breakpoint', () => {
    const pts = computeNodePositions(2, 400);
    expect(pts[0].x).toBeCloseTo(200 - 24);
    for (const p of pts) expect(Math.abs(p.x - 200)).toBeLessThan(400 * 0.08);
  });
});

describe('roadmapHeight', () => {
  it('computes container height', () => {
    expect(roadmapHeight(0)).toBe(236);
    expect(roadmapHeight(1)).toBe(236);
    expect(roadmapHeight(3)).toBe(96 + 2 * 176 + 140);
  });
});

describe('buildPathD', () => {
  it('handles 0 and 1 nodes', () => {
    expect(buildPathD([])).toBe('');
    expect(buildPathD([{ x: 1, y: 2 }])).toBe('M 1 2');
  });

  it('chains cubic segments with vertical tangents', () => {
    expect(buildPathD([{ x: 0, y: 0 }, { x: 10, y: 100 }, { x: 0, y: 200 }])).toBe(
      'M 0 0 C 0 50, 10 50, 10 100 C 10 150, 0 150, 0 200'
    );
  });

  it('matches buildSegmentD for a single segment', () => {
    const a = { x: 0, y: 0 };
    const b = { x: 10, y: 100 };
    expect(buildSegmentD(a, b)).toBe(buildPathD([a, b]));
    expect(buildSegmentD(a, b)).toBe('M 0 0 C 0 50, 10 50, 10 100');
  });
});

describe('frontierIndex', () => {
  it('prefers the first in-progress goal', () => {
    expect(frontierIndex(['completed', 'not-started', 'in-progress', 'in-progress'])).toBe(2);
  });
  it('falls back to the first not-started goal', () => {
    expect(frontierIndex(['completed', 'not-started', 'not-started'])).toBe(1);
  });
  it('returns the length when everything is completed (or empty)', () => {
    expect(frontierIndex(['completed', 'completed'])).toBe(2);
    expect(frontierIndex([])).toBe(0);
  });
});

describe('hand-placed goals', () => {
  const auto = { x: 100, y: 200 };

  it('applyPathOffset moves by a fraction of the width horizontally and px vertically', () => {
    expect(applyPathOffset(auto, { fx: 0.1, dy: -30 }, 600)).toEqual({ x: 160, y: 170 });
    expect(applyPathOffset(auto, { fx: 0.1, dy: -30 }, 300)).toEqual({ x: 130, y: 170 }); // scales with the map
    expect(applyPathOffset(auto, undefined, 600)).toBe(auto);
  });

  it('offsetFromDrop is the inverse of applyPathOffset', () => {
    const at = { x: 250, y: 310 };
    const offset = offsetFromDrop(auto, at, 600);
    const back = applyPathOffset(auto, offset, 600);
    expect(back.x).toBeCloseTo(at.x, 1);
    expect(back.y).toBe(at.y);
    expect(offsetFromDrop(auto, at, 0)).toEqual({ fx: 0, dy: 110 });
  });

  it('clampToMap keeps a node on the map, with extra room under it for its label', () => {
    expect(clampToMap({ x: 300, y: 300 }, 600, 800)).toEqual({ x: 300, y: 300 });
    const far = clampToMap({ x: 9999, y: 9999 }, 600, 800);
    expect(far.x).toBeLessThanOrEqual(600 - 36);
    expect(far.y).toBeLessThanOrEqual(800 - 36 - 56);
    const near = clampToMap({ x: -5, y: -5 }, 600, 800);
    expect(near.x).toBeGreaterThanOrEqual(36);
    expect(near.y).toBeGreaterThanOrEqual(36);
  });
});
