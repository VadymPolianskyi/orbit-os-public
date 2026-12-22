// "Tidy up": lines up what was dragged by hand, keeping the arrangement the user made — unlike
// "Reset layout", which throws it away. Plus the alignment guides shown while dragging.

import { type FlowItem, type FlowLayout, type Point } from './flowLayout';

const nearest = (value: number, candidates: number[]) => candidates.reduce((best, c) => (Math.abs(c - value) < Math.abs(best - value) ? c : best));

/**
 * Clean spots for a flow's sub-goals, starting from where they are now (`current`; `moved` are the
 * hand-placed ones). Every bubble goes to the closest column that still sits after everything it depends
 * on and before everything that waits on it, and to the closest row: one of the grid, or one another
 * bubble is already on. Bubbles of a column never overlap. ("Column" and "row" swap in a vertical flow.)
 */
export function tidyFlow(items: FlowItem[], layout: FlowLayout, current: Map<string, Point>, moved: Set<string>): Map<string, Point> {
  const horizontal = layout.orientation === 'horizontal';
  const mainOf = (p: Point) => (horizontal ? p.x : p.y);
  const crossOf = (p: Point) => (horizontal ? p.y : p.x);
  const { layerOf, layerGap, rowGap } = layout;
  const mainStart = mainOf(layout.ghost);
  const ghostCross = crossOf(layout.ghost);
  const lastLayer = Math.max(0, ...layerOf.values());

  // Dependencies that go forward (a loop, which the UI prevents, is ignored rather than followed).
  const layer = (id: string) => layerOf.get(id) ?? 0;
  const depsOf = (it: FlowItem) => it.dependsOn.filter((d) => layerOf.has(d) && layer(d) < layer(it.id));
  const byLayer = [...items].sort((a, b) => layer(a.id) - layer(b.id));

  // How many steps must still fit after each one.
  const after = new Map<string, number>();
  for (const it of [...byLayer].reverse()) {
    for (const d of depsOf(it)) after.set(d, Math.max(after.get(d) ?? 0, (after.get(it.id) ?? 0) + 1));
  }

  const column = new Map<string, number>();
  for (const it of byLayer) {
    const first = Math.max(0, ...depsOf(it).map((d) => column.get(d)! + 1));
    const last = lastLayer - (after.get(it.id) ?? 0);
    const wanted = moved.has(it.id) ? Math.round((mainOf(current.get(it.id)!) - mainStart) / layerGap) : layer(it.id);
    column.set(it.id, Math.min(last, Math.max(first, wanted)));
  }

  const rows = [
    ...[...layout.positions.values(), layout.final].map(crossOf),
    ...Array.from({ length: items.length + 1 }, (_, i) => ghostCross + i * rowGap),
  ];
  const out = new Map<string, Point>();
  for (let c = 0; c <= lastLayer; c++) {
    const inColumn = items
      .filter((it) => column.get(it.id) === c)
      .map((it) => ({ id: it.id, at: crossOf(current.get(it.id)!), row: moved.has(it.id) ? nearest(crossOf(current.get(it.id)!), rows) : crossOf(current.get(it.id)!) }))
      .sort((a, b) => a.at - b.at);
    let previous = c === 0 ? ghostCross : -Infinity; // the "add" bubble holds the first spot of the first column
    for (const { id, row } of inColumn) {
      previous = Math.max(row, previous + rowGap);
      const main = mainStart + c * layerGap;
      out.set(id, horizontal ? { x: main, y: previous } : { x: previous, y: main });
    }
  }
  return out;
}

/** Clean spots for the goals of a path: back on their own step, on the closest of three lanes (left, middle, right). */
export function tidyPath(auto: Point[], current: Point[], width: number): Point[] {
  const middle = width / 2;
  return auto.map((a, i) => {
    const x = nearest(current[i].x, [a.x, middle, 2 * middle - a.x]);
    return { x, y: a.y };
  });
}

/** Pulls a dragged node onto the line of another one when it's within `reach` px of it. */
export function snapToOthers(at: Point, others: Point[], reach = 8): Point {
  const pull = (value: number, lines: number[]) => {
    if (lines.length === 0) return value;
    const line = nearest(value, lines);
    return Math.abs(line - value) <= reach ? line : value;
  };
  return { x: pull(at.x, others.map((o) => o.x)), y: pull(at.y, others.map((o) => o.y)) };
}

/** The lines to draw while dragging: where the node is exactly level with another one. */
export function alignmentGuides(at: Point, others: Point[]): { x: number | null; y: number | null } {
  return {
    x: others.some((o) => Math.abs(o.x - at.x) < 0.5) ? at.x : null,
    y: others.some((o) => Math.abs(o.y - at.y) < 0.5) ? at.y : null,
  };
}

/** Everything but the node being dragged, as points to line it up with. */
export const otherPoints = (positions: Map<string, Point>, id: string): Point[] => [...positions].filter(([k]) => k !== id).map(([, p]) => p);

