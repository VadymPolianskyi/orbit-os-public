import { describe, expect, it } from 'vitest';
import { applyFlowOffset, computeFlowLayout, stageSize, type FlowItem, type Point } from './flowLayout';
import { alignmentGuides, snapToOthers, tidyFlow, tidyPath } from './tidy';

const step = (id: string, ...dependsOn: string[]): FlowItem => ({ id, dependsOn });

function tidy(items: FlowItem[], drags: Record<string, [number, number]>, width = 1000) {
  const layout = computeFlowLayout(items, width);
  const o = layout.orientation === 'horizontal' ? 'h' : 'v';
  const current = new Map<string, Point>(
    items.map((i) => {
      const d = drags[i.id];
      return [i.id, applyFlowOffset(layout.positions.get(i.id)!, d && { dx: d[0], dy: d[1], o }, layout.orientation)];
    })
  );
  return { layout, current, out: tidyFlow(items, layout, current, new Set(Object.keys(drags))) };
}

describe('tidyFlow', () => {
  const chain = [step('a'), step('b', 'a'), step('c', 'b'), step('d')];

  it('puts a slightly nudged bubble back in line', () => {
    const { layout, out } = tidy(chain, { b: [18, -25], d: [-12, 30] });
    expect(out).toEqual(layout.positions);
  });

  it('leaves an untouched layout exactly as it is', () => {
    const { layout, out } = tidy(chain, {});
    expect(out).toEqual(layout.positions);
  });

  it('keeps the arrangement: a step dragged to another row stays on that row', () => {
    const { layout, out } = tidy(chain, { b: [10, layout0Gap() + 12] });
    expect(out.get('b')!.y).toBe(layout.positions.get('b')!.y + layout.rowGap);
    expect(out.get('b')!.x).toBe(layout.positions.get('b')!.x);
  });

  it('lets a free step move to a later column, but never past what depends on it or before what it needs', () => {
    const free = tidy(chain, { d: [computeFlowLayout(chain, 1000).layerGap * 2, 0] });
    expect(free.out.get('d')!.x).toBe(free.layout.positions.get('c')!.x);
    const back = tidy(chain, { c: [-900, 0], a: [900, 0] });
    const x = (id: string) => back.out.get(id)!.x;
    expect(x('a')).toBeLessThan(x('b'));
    expect(x('b')).toBeLessThan(x('c'));
    expect(x('c')).toBeLessThan(back.layout.final.x);
  });

  it.each([1000, 380])('never leaves two bubbles on top of each other (width %i)', (width) => {
    const items = [step('a'), step('b'), step('c'), step('d', 'a'), step('e', 'b')];
    const target = computeFlowLayout(items, width).positions.get('b')!;
    const auto = computeFlowLayout(items, width).positions;
    const onto = (id: string): [number, number] => [target.x - auto.get(id)!.x + 5, target.y - auto.get(id)!.y + 5];
    const { layout, out } = tidy(items, { a: onto('a'), c: onto('c'), d: onto('d') }, width);
    const points = [...out.values(), layout.ghost, layout.final];
    for (let i = 0; i < points.length; i++) {
      for (let j = i + 1; j < points.length; j++) {
        expect(Math.hypot(points[i].x - points[j].x, points[i].y - points[j].y)).toBeGreaterThan(layout.bubbleSize);
      }
    }
    const stage = stageSize(layout, out.values());
    for (const p of out.values()) {
      expect(p.x).toBeLessThan(stage.width);
      expect(p.y).toBeLessThan(stage.height);
    }
  });

  it('is stable: tidying twice changes nothing more', () => {
    const { layout, out } = tidy(chain, { b: [60, 130], d: [220, -40] });
    expect(tidyFlow(chain, layout, out, new Set(['b', 'd']))).toEqual(out);
  });

  it('survives a dependency loop', () => {
    expect(tidy([step('a', 'b'), step('b', 'a')], { a: [40, 40] }).out.size).toBe(2);
  });

  function layout0Gap() {
    return computeFlowLayout(chain, 1000).rowGap;
  }
});

describe('tidyPath', () => {
  const auto = [{ x: 100, y: 96 }, { x: 500, y: 272 }];
  it('puts a goal back on its step, in the closest lane', () => {
    expect(tidyPath(auto, [{ x: 120, y: 150 }, { x: 320, y: 240 }], 600)).toEqual([{ x: 100, y: 96 }, { x: 300, y: 272 }]);
    expect(tidyPath(auto, [{ x: 480, y: 96 }, { x: 500, y: 272 }], 600)[0]).toEqual({ x: 500, y: 96 });
  });
});

describe('alignment while dragging', () => {
  const others = [{ x: 100, y: 100 }, { x: 300, y: 200 }];
  it('pulls a node onto a nearby line and shows the guide', () => {
    const at = snapToOthers({ x: 105, y: 250 }, others);
    expect(at).toEqual({ x: 100, y: 250 });
    expect(alignmentGuides(at, others)).toEqual({ x: 100, y: null });
  });
  it('leaves it alone when nothing is near', () => {
    const at = snapToOthers({ x: 200, y: 150 }, others);
    expect(at).toEqual({ x: 200, y: 150 });
    expect(alignmentGuides(at, others)).toEqual({ x: null, y: null });
    expect(snapToOthers(at, [])).toEqual(at);
  });
});
