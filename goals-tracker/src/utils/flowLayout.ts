// Layout for the "flow" view: a node's sub-goals are laid out in layers by what they
// depend on, and everything flows into the node itself, which is the final step.
//
//   [ sub-goal A ] ──▶ [ sub-goal C ] ──▶ ┐
//   [ sub-goal B ] ─────────────────────▶ ┤ ──▶ ( GOAL )
//
// Layer 0 holds the sub-goals that depend on nothing; a sub-goal sits one layer after
// the latest of its dependencies; the final node is one layer after everything.
// Wide containers run left → right, narrow ones top → bottom.

export interface Point {
  x: number;
  y: number;
}

export interface FlowItem {
  id: string;
  dependsOn: string[]; // sibling ids; unknown ids are ignored
  labelLines?: number; // how many lines its title needs (see estimateLabelLines); room is made for the longest
}

export interface FlowEdge {
  fromId: string;
  toId: string; // FINAL_ID when it runs into the final node
  from: Point;
  to: Point;
}

export const FINAL_ID = '__final__';

export interface FlowLayout {
  orientation: 'horizontal' | 'vertical';
  positions: Map<string, Point>; // sub-goal id → center
  final: Point;
  ghost: Point; // where the "add sub-goal" bubble goes
  edges: FlowEdge[]; // dependency → dependent, and every sub-goal nothing waits on → final
  ghostEdge: FlowEdge | null; // a dashed hint ghost → final, only while there are no sub-goals
  width: number; // >= the container width; larger only when the layers don't fit, so the view can scroll sideways
  height: number;
  bubbleSize: number;
  finalSize: number;
  layerOf: Map<string, number>; // sub-goal id → which layer (column, or row when vertical) it's in
  layerGap: number; // px between two layers
  rowGap: number; // least px between two bubbles of one layer
  bottomPad: number; // room kept under the lowest bubble for its label
}

const NARROW_BREAKPOINT = 520; // measured container width, not viewport
const WIDE = { bubble: 64, final: 96, layerGap: 210, minLayerGap: 170, crossGap: 150 };
const NARROW = { bubble: 52, final: 80, layerGap: 170, minLayerGap: 150, crossGap: 156 };

// Labels hang under their bubble: a gap, the title lines, then a counter line.
export const LABEL_WIDTH = 144; // px — keep in step with the label width in Bubble.tsx
const LABEL_GAP = 8;
const LABEL_LINE = 20;
const LABEL_SUBLINE = 18;
const CHARS_PER_LINE = 17; // a title line at 14px in LABEL_WIDTH holds ~20 characters; word wrapping wastes a few

/** How many lines a title is likely to take in a label (at least 1). */
export function estimateLabelLines(title: string, charsPerLine = CHARS_PER_LINE): number {
  return Math.max(1, Math.ceil(title.trim().length / charsPerLine));
}
const PAD_X = 70;
const PAD_TOP = 70;
const PAD_BOTTOM = 120; // the least room under the last row; grows with longer titles
const MIN_HEIGHT = 300;
const ARROW_GAP = 8; // space left between an arrow tip and the bubble it points at

/** Longest-path layer of each item. A dependency loop (which the UI prevents) can't hang it. */
function assignLayers(items: FlowItem[]): Map<string, number> {
  const known = new Set(items.map((i) => i.id));
  const byId = new Map(items.map((i) => [i.id, i]));
  const layer = new Map<string, number>();
  const visiting = new Set<string>();

  const visit = (id: string): number => {
    const done = layer.get(id);
    if (done !== undefined) return done;
    if (visiting.has(id)) return 0;
    visiting.add(id);
    let l = 0;
    for (const dep of byId.get(id)!.dependsOn) {
      if (dep !== id && known.has(dep)) l = Math.max(l, visit(dep) + 1);
    }
    visiting.delete(id);
    layer.set(id, l);
    return l;
  };
  items.forEach((i) => visit(i.id));
  return layer;
}

export function computeFlowLayout(items: FlowItem[], containerWidth: number, opts: { finalLabelLines?: number } = {}): FlowLayout {
  const vertical = containerWidth < NARROW_BREAKPOINT;
  const g = vertical ? NARROW : WIDE;

  const layerOf = assignLayers(items);
  const known = new Set(items.map((i) => i.id));
  const lastLayer = items.length === 0 ? 0 : Math.max(...layerOf.values());
  const finalLayer = items.length === 0 ? 1 : lastLayer + 1;

  // Order within each layer: the first by the user's order, later ones by where their
  // dependencies ended up (keeps arrows from crossing needlessly).
  const index = new Map(items.map((it, i) => [it.id, i]));
  const rows: string[][] = Array.from({ length: lastLayer + 1 }, () => []);
  const rank = new Map<string, number>(); // normalised 0..1 position of an item within its layer
  for (let l = 0; l <= lastLayer; l++) {
    const inLayer = items.filter((it) => layerOf.get(it.id) === l);
    const score = (it: FlowItem) => {
      const deps = it.dependsOn.filter((d) => known.has(d) && d !== it.id);
      return deps.length === 0 || l === 0 ? index.get(it.id)! : deps.reduce((n, d) => n + (rank.get(d) ?? 0.5), 0) / deps.length;
    };
    const ordered = l === 0 ? inLayer : [...inLayer].sort((a, b) => score(a) - score(b) || index.get(a.id)! - index.get(b.id)!);
    rows[l] = ordered.map((it) => it.id);
    ordered.forEach((it, i) => rank.set(it.id, (i + 0.5) / ordered.length));
  }

  // Cross-axis coordinates. Layer 0 is simply stacked in order, with the ghost "add" bubble first (at the top).
  // Each later layer puts a node level with the middle of what it depends on (so a chain
  // stays on one straight line and unrelated steps drop out of its way), then spreads out
  // any that collide.
  // Titles are never cut off, so the spacing grows with the longest one: between bubbles stacked
  // in a layer (horizontal flow) or between layers (vertical flow, where layers stack downwards).
  const maxLines = Math.max(1, ...items.map((i) => i.labelLines ?? 2));
  const labelNeed = g.bubble + LABEL_GAP + maxLines * LABEL_LINE + LABEL_SUBLINE; // top of a bubble to the foot of its label
  const gap = vertical ? g.crossGap : Math.max(g.crossGap, labelNeed + 16);
  const cross = new Map<string, number>();
  rows[0].forEach((id, i) => cross.set(id, (i + 1) * gap));
  const ghostCross = 0;
  const byId = new Map(items.map((it) => [it.id, it]));
  const mean = (xs: number[]) => xs.reduce((n, x) => n + x, 0) / xs.length;

  for (let l = 1; l <= lastLayer; l++) {
    const wanted = new Map(
      rows[l].map((id) => [id, mean(byId.get(id)!.dependsOn.filter((d) => known.has(d) && d !== id).map((d) => cross.get(d)!))])
    );
    rows[l] = [...rows[l]].sort((a, b) => wanted.get(a)! - wanted.get(b)!);
    const placed: number[] = [];
    rows[l].forEach((id, k) => placed.push(Math.max(wanted.get(id)!, k === 0 ? -Infinity : placed[k - 1] + gap)));
    const shift = mean(rows[l].map((id) => wanted.get(id)!)) - mean(placed); // re-centre what the spreading pushed down
    rows[l].forEach((id, k) => cross.set(id, placed[k] + shift));
  }

  const hasDependent = new Set(items.flatMap((it) => it.dependsOn.filter((d) => known.has(d) && d !== it.id)));
  const sinks = items.filter((it) => !hasDependent.has(it.id));
  const finalCross = sinks.length > 0 ? mean(sinks.map((it) => cross.get(it.id)!)) : ghostCross;

  const all = [...cross.values(), ghostCross, finalCross];
  const crossMin = Math.min(...all);
  const span = Math.max(...all) - crossMin;

  const layerGap = vertical ? Math.max(g.layerGap, labelNeed + 28) : Math.max(g.minLayerGap, Math.min(g.layerGap, (containerWidth - 2 * PAD_X) / finalLayer));
  const layerSpan = finalLayer * layerGap;

  const width = vertical ? Math.max(containerWidth, 2 * PAD_X + span) : Math.max(containerWidth, 2 * PAD_X + layerSpan);
  // The last row's labels (and the final node's caption + title + counter) hang below the stage's bottom edge.
  const finalNeed = g.final / 2 + 14 + 16 + Math.max(1, opts.finalLabelLines ?? 2) * 22 + LABEL_SUBLINE;
  const bottomPad = Math.max(PAD_BOTTOM, labelNeed - g.bubble / 2 + 24, finalNeed + 24);
  const height = vertical ? Math.max(MIN_HEIGHT, PAD_TOP + layerSpan + bottomPad) : Math.max(MIN_HEIGHT, PAD_TOP + span + bottomPad);

  // `c` is the coordinate across a layer; the layers themselves advance along the other axis.
  const at = (layer: number, c: number): Point =>
    vertical
      ? { x: width / 2 - span / 2 + (c - crossMin), y: PAD_TOP + layer * layerGap }
      : { x: (width - layerSpan) / 2 + layer * layerGap, y: PAD_TOP + (c - crossMin) };

  const positions = new Map<string, Point>();
  rows.forEach((row, l) => row.forEach((id) => positions.set(id, at(l, cross.get(id)!))));
  const ghost = at(0, ghostCross);
  const final = at(finalLayer, finalCross);

  const edges: FlowEdge[] = [];
  const hasDependents = new Set<string>();
  for (const it of items) {
    for (const dep of it.dependsOn) {
      if (!known.has(dep) || dep === it.id) continue;
      hasDependents.add(dep);
      edges.push({ fromId: dep, toId: it.id, from: positions.get(dep)!, to: positions.get(it.id)! });
    }
  }
  for (const it of items) {
    if (!hasDependents.has(it.id)) edges.push({ fromId: it.id, toId: FINAL_ID, from: positions.get(it.id)!, to: final });
  }

  return {
    orientation: vertical ? 'vertical' : 'horizontal',
    positions,
    final,
    ghost,
    edges,
    ghostEdge: items.length === 0 ? { fromId: '__ghost__', toId: FINAL_ID, from: ghost, to: final } : null,
    width,
    height,
    bubbleSize: g.bubble,
    finalSize: g.final,
    layerOf,
    layerGap,
    rowGap: gap,
    bottomPad,
  };
}

/**
 * An arrow's path from one bubble's edge to the next's, leaving and entering along the
 * flow direction so the curve reads as one smooth "this leads to that".
 */
export function flowEdgePath(from: Point, to: Point, fromRadius: number, toRadius: number, orientation: FlowLayout['orientation']): string {
  if (orientation === 'horizontal') {
    const sx = from.x + fromRadius;
    const ex = to.x - toRadius - ARROW_GAP;
    const mid = (ex - sx) / 2;
    return `M ${sx} ${from.y} C ${sx + mid} ${from.y}, ${ex - mid} ${to.y}, ${ex} ${to.y}`;
  }
  const sy = from.y + fromRadius;
  const ey = to.y - toRadius - ARROW_GAP;
  const mid = (ey - sy) / 2;
  return `M ${from.x} ${sy} C ${from.x} ${sy + mid}, ${to.x} ${ey - mid}, ${to.x} ${ey}`;
}

/** A hand-placed bubble: how far it was dragged from where the automatic layout puts it. */
export interface FlowOffset {
  dx: number;
  dy: number;
  o: 'h' | 'v'; // the orientation it was set in — x and y mean different things in the other one
}

/** The auto position moved by a saved offset — but only in the orientation the offset was made in. */
export function applyFlowOffset(auto: Point, offset: FlowOffset | undefined, orientation: FlowLayout['orientation']): Point {
  if (!offset || offset.o !== (orientation === 'horizontal' ? 'h' : 'v')) return auto;
  return { x: auto.x + offset.dx, y: auto.y + offset.dy };
}

/** Keep a dragged bubble on the stage (labels hang below, so the bottom margin is bigger). */
export function clampToStage(p: Point, layout: Pick<FlowLayout, 'width' | 'height' | 'bubbleSize'>): Point {
  const r = layout.bubbleSize / 2 + 6;
  return {
    x: Math.min(layout.width - r, Math.max(r, p.x)),
    y: Math.min(layout.height - r - 70, Math.max(r, p.y)),
  };
}

/** The stage grows when bubbles were placed past its automatic size, so nothing is ever cut off. */
export function stageSize(layout: FlowLayout, positions: Iterable<Point>): { width: number; height: number } {
  let { width, height } = layout;
  for (const p of positions) {
    width = Math.max(width, p.x + PAD_X);
    height = Math.max(height, p.y + layout.bottomPad);
  }
  return { width, height };
}
