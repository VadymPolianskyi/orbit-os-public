import { describe, expect, it } from 'vitest';
import { applyFlowOffset, clampToStage, computeFlowLayout, estimateLabelLines, flowEdgePath, FINAL_ID, type FlowItem } from './flowLayout';

const it_ = (id: string, ...dependsOn: string[]): FlowItem => ({ id, dependsOn });
const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

describe('computeFlowLayout — layering', () => {
  it('puts independent sub-goals in one layer, side by side, with the final step after them', () => {
    const l = computeFlowLayout([it_('a'), it_('b'), it_('c')], 900);
    const xs = ['a', 'b', 'c'].map((id) => l.positions.get(id)!.x);
    expect(new Set(xs).size).toBe(1);
    expect(l.final.x).toBeGreaterThan(xs[0]);
    const ys = ['a', 'b', 'c'].map((id) => l.positions.get(id)!.y);
    expect(ys[0]).toBeLessThan(ys[1]);
    expect(ys[1]).toBeLessThan(ys[2]);
  });

  it('a dependent sits one layer after its dependency, and the final step after everything', () => {
    // a → b → c, d independent
    const l = computeFlowLayout([it_('a'), it_('b', 'a'), it_('c', 'b'), it_('d')], 900);
    const x = (id: string) => l.positions.get(id)!.x;
    expect(x('a')).toBeLessThan(x('b'));
    expect(x('b')).toBeLessThan(x('c'));
    expect(x('d')).toBe(x('a'));
    expect(l.final.x).toBeGreaterThan(x('c'));
  });

  it('uses the longest chain when a node has dependencies of different depth', () => {
    const l = computeFlowLayout([it_('a'), it_('b', 'a'), it_('c', 'a', 'b')], 900);
    expect(l.positions.get('c')!.x).toBeGreaterThan(l.positions.get('b')!.x);
  });

  it('survives a dependency loop and unknown ids', () => {
    const l = computeFlowLayout([it_('a', 'b'), it_('b', 'a'), it_('c', 'ghost', 'c')], 900);
    expect(l.positions.size).toBe(3);
  });
});

describe('computeFlowLayout — edges', () => {
  const ids = (l: ReturnType<typeof computeFlowLayout>) => l.edges.map((e) => `${e.fromId}>${e.toId}`).sort();

  it('draws dependency → dependent, and only the sub-goals nothing waits on run into the final step', () => {
    const l = computeFlowLayout([it_('a'), it_('b', 'a'), it_('c')], 900);
    expect(ids(l)).toEqual([`a>b`, `b>${FINAL_ID}`, `c>${FINAL_ID}`]);
  });

  it('every sub-goal reaches the final step', () => {
    const l = computeFlowLayout([it_('a'), it_('b', 'a'), it_('c', 'a'), it_('d', 'b', 'c')], 900);
    const into = new Map<string, string[]>();
    l.edges.forEach((e) => into.set(e.fromId, [...(into.get(e.fromId) ?? []), e.toId]));
    const reaches = (id: string, seen = new Set<string>()): boolean => {
      if (id === FINAL_ID) return true;
      if (seen.has(id)) return false;
      seen.add(id);
      return (into.get(id) ?? []).some((n) => reaches(n, seen));
    };
    for (const id of ['a', 'b', 'c', 'd']) expect(reaches(id)).toBe(true);
  });

  it('edge endpoints are the node centres', () => {
    const l = computeFlowLayout([it_('a'), it_('b', 'a')], 900);
    const e = l.edges.find((x) => x.fromId === 'a')!;
    expect(e.from).toEqual(l.positions.get('a'));
    expect(e.to).toEqual(l.positions.get('b'));
    expect(l.edges.find((x) => x.toId === FINAL_ID)!.to).toEqual(l.final);
  });

  it('has a dashed ghost → final hint only when there are no sub-goals', () => {
    expect(computeFlowLayout([], 900).ghostEdge).not.toBeNull();
    expect(computeFlowLayout([it_('a')], 900).ghostEdge).toBeNull();
  });
});

describe('computeFlowLayout — placement', () => {
  it('runs left to right when wide and top to bottom when narrow', () => {
    const wide = computeFlowLayout([it_('a'), it_('b', 'a')], 900);
    expect(wide.orientation).toBe('horizontal');
    expect(wide.final.x).toBeGreaterThan(wide.positions.get('b')!.x);

    const narrow = computeFlowLayout([it_('a'), it_('b', 'a')], 360);
    expect(narrow.orientation).toBe('vertical');
    expect(narrow.final.y).toBeGreaterThan(narrow.positions.get('b')!.y);
    expect(narrow.positions.get('b')!.y).toBeGreaterThan(narrow.positions.get('a')!.y);
  });

  it('puts the add bubble at the top of the first layer, and shows it alone when empty', () => {
    const l = computeFlowLayout([it_('a'), it_('b')], 900);
    expect(l.ghost.x).toBe(l.positions.get('a')!.x);
    expect(l.ghost.y).toBeLessThan(l.positions.get('a')!.y); // above the first sub-goal, i.e. at the top of the column
    const empty = computeFlowLayout([], 900);
    expect(empty.final.x).toBeGreaterThan(empty.ghost.x);
  });

  it('never overlaps bubbles, at any width, shape or size', () => {
    const shapes: FlowItem[][] = [
      [],
      [it_('a')],
      [it_('a'), it_('b'), it_('c'), it_('d'), it_('e'), it_('f'), it_('g')],
      [it_('a'), it_('b', 'a'), it_('c', 'b'), it_('d', 'c'), it_('e', 'd'), it_('f', 'a', 'e')],
      [it_('a'), it_('b'), it_('c', 'a', 'b'), it_('d', 'a'), it_('e', 'c', 'd'), it_('f')],
    ];
    for (const items of shapes) {
      for (const width of [360, 520, 800, 1100]) {
        const l = computeFlowLayout(items, width);
        const pts = [...l.positions.values(), l.ghost];
        for (let i = 0; i < pts.length; i++) {
          for (let j = i + 1; j < pts.length; j++) expect(dist(pts[i], pts[j])).toBeGreaterThan(l.bubbleSize);
          expect(dist(pts[i], l.final)).toBeGreaterThan(l.bubbleSize / 2 + l.finalSize / 2);
        }
      }
    }
  });

  it('keeps everything inside the stage, which only grows past the container when it must', () => {
    const chain = (n: number) => Array.from({ length: n }, (_, i) => (i === 0 ? it_('n0') : it_(`n${i}`, `n${i - 1}`)));
    for (const width of [360, 900]) {
      for (const items of [[], [it_('a'), it_('b', 'a')], chain(9), Array.from({ length: 12 }, (_, i) => it_(`p${i}`))]) {
        const l = computeFlowLayout(items, width);
        expect(l.width).toBeGreaterThanOrEqual(width);
        for (const p of [...l.positions.values(), l.ghost, l.final]) {
          expect(p.x - l.bubbleSize / 2).toBeGreaterThanOrEqual(0);
          expect(p.x + l.bubbleSize / 2).toBeLessThanOrEqual(l.width);
          expect(p.y - l.bubbleSize / 2).toBeGreaterThanOrEqual(0);
          expect(p.y + l.bubbleSize / 2).toBeLessThanOrEqual(l.height);
        }
      }
    }
    expect(computeFlowLayout([it_('a'), it_('b', 'a')], 900).width).toBe(900);
    expect(computeFlowLayout(chain(9), 900).width).toBeGreaterThan(900 - 1);
  });

  it('keeps a chain on one straight line and moves unrelated steps out of its way', () => {
    const l = computeFlowLayout([it_('a'), it_('b', 'a'), it_('c', 'b'), it_('lone')], 900);
    const y = (id: string) => l.positions.get(id)!.y;
    expect(y('b')).toBeCloseTo(y('a'));
    expect(y('c')).toBeCloseTo(y('a'));
    expect(Math.abs(y('lone') - y('a'))).toBeGreaterThan(100); // an arrow from 'lone' to the final step can't run through the chain
  });

  it('puts the final step level with the middle of the steps that lead into it', () => {
    const l = computeFlowLayout([it_('a'), it_('b')], 900);
    expect(l.final.y).toBeCloseTo((l.positions.get('a')!.y + l.positions.get('b')!.y) / 2);
    const one = computeFlowLayout([it_('a'), it_('b', 'a')], 900);
    expect(one.final.y).toBeCloseTo(one.positions.get('b')!.y);
  });

  it('puts a step level with the middle of its several dependencies', () => {
    const l = computeFlowLayout([it_('a'), it_('b'), it_('c', 'a', 'b')], 900);
    expect(l.positions.get('c')!.y).toBeCloseTo((l.positions.get('a')!.y + l.positions.get('b')!.y) / 2);
  });

  it('orders a later layer by where its dependencies sit, so arrows do not cross for a simple case', () => {
    // a above b in layer 0; x depends on b, y depends on a → y should sit above x
    const l = computeFlowLayout([it_('a'), it_('b'), it_('x', 'b'), it_('y', 'a')], 900);
    expect(l.positions.get('y')!.y).toBeLessThan(l.positions.get('x')!.y);
  });
});

describe('flowEdgePath', () => {
  it('leaves the source’s edge and stops short of the target’s, horizontally', () => {
    const d = flowEdgePath({ x: 100, y: 50 }, { x: 400, y: 150 }, 32, 48, 'horizontal');
    expect(d.startsWith('M 132 50')).toBe(true);
    expect(d.endsWith('344 150')).toBe(true); // 400 - 48 - 8
  });

  it('does the same vertically', () => {
    const d = flowEdgePath({ x: 50, y: 100 }, { x: 150, y: 400 }, 26, 40, 'vertical');
    expect(d.startsWith('M 50 126')).toBe(true);
    expect(d.endsWith('150 352')).toBe(true); // 400 - 40 - 8
  });
});

describe('long titles', () => {
  it('estimateLabelLines counts roughly 17 characters a line, at least one', () => {
    expect(estimateLabelLines('Short')).toBe(1);
    expect(estimateLabelLines('')).toBe(1);
    expect(estimateLabelLines('Read book Solutions Architect’s Handbook - Third Edition')).toBe(4);
    expect(estimateLabelLines('x'.repeat(34))).toBe(2);
  });

  it('leaves more room between stacked bubbles the longer the longest title is', () => {
    const rowGap = (lines: number) => {
      const l = computeFlowLayout([{ id: 'a', dependsOn: [], labelLines: lines }, { id: 'b', dependsOn: [], labelLines: 1 }], 900);
      return l.positions.get('b')!.y - l.positions.get('a')!.y;
    };
    expect(rowGap(5)).toBeGreaterThan(rowGap(2));
    expect(rowGap(8)).toBeGreaterThan(rowGap(5));
  });

  it('a label never reaches the bubble stacked below it', () => {
    for (const lines of [1, 2, 4, 6, 9]) {
      const l = computeFlowLayout([{ id: 'a', dependsOn: [], labelLines: lines }, { id: 'b', dependsOn: [] }], 900);
      const labelFoot = l.positions.get('a')!.y + l.bubbleSize / 2 + 8 + lines * 20 + 18;
      expect(labelFoot).toBeLessThan(l.positions.get('b')!.y - l.bubbleSize / 2);
    }
  });

  it('in the vertical flow the layers spread out instead, so a long label clears the next layer', () => {
    const chain = (lines: number) => computeFlowLayout([{ id: 'a', dependsOn: [], labelLines: lines }, { id: 'b', dependsOn: ['a'] }], 360);
    expect(chain(6).positions.get('b')!.y - chain(6).positions.get('a')!.y).toBeGreaterThan(chain(1).positions.get('b')!.y - chain(1).positions.get('a')!.y);
  });

  it('grows the stage so the last labels are not cut off', () => {
    const short = computeFlowLayout([{ id: 'a', dependsOn: [], labelLines: 1 }], 900);
    const long = computeFlowLayout([{ id: 'a', dependsOn: [], labelLines: 8 }], 900);
    expect(long.height).toBeGreaterThan(short.height);
    const foot = long.positions.get('a')!.y + long.bubbleSize / 2 + 8 + 8 * 20 + 18;
    expect(long.height).toBeGreaterThan(foot);
  });

  it('makes room for a long title on the final node too', () => {
    const l = (n: number) => computeFlowLayout([{ id: 'a', dependsOn: [] }], 900, { finalLabelLines: n });
    expect(l(6).height).toBeGreaterThan(l(1).height);
  });
});

describe('hand-placed bubbles', () => {
  const auto = { x: 100, y: 200 };

  it('moves the auto position by the saved offset in the orientation it was set in', () => {
    expect(applyFlowOffset(auto, { dx: 30, dy: -20, o: 'h' }, 'horizontal')).toEqual({ x: 130, y: 180 });
    expect(applyFlowOffset(auto, { dx: 5, dy: 6, o: 'v' }, 'vertical')).toEqual({ x: 105, y: 206 });
  });

  it('ignores an offset made in the other orientation, and no offset', () => {
    expect(applyFlowOffset(auto, { dx: 30, dy: -20, o: 'h' }, 'vertical')).toBe(auto);
    expect(applyFlowOffset(auto, undefined, 'horizontal')).toBe(auto);
  });

  it('clampToStage keeps a bubble on the stage, with extra room under it for its label', () => {
    const stage = { width: 800, height: 500, bubbleSize: 64 };
    expect(clampToStage({ x: 400, y: 200 }, stage)).toEqual({ x: 400, y: 200 });
    const far = clampToStage({ x: 9999, y: 9999 }, stage);
    expect(far.x).toBeLessThanOrEqual(800 - 32);
    expect(far.y).toBeLessThanOrEqual(500 - 70 - 32);
    const near = clampToStage({ x: -50, y: -50 }, stage);
    expect(near.x).toBeGreaterThanOrEqual(32);
    expect(near.y).toBeGreaterThanOrEqual(32);
  });
});
