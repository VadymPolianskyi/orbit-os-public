import type { Status } from '../types';

export interface NodePoint {
  x: number;
  y: number;
}

const NODE_SPACING_Y = 176; // px between consecutive node centers
const TOP_PADDING = 96; // px before the first node
const BOTTOM_PADDING = 140; // px after the last node (room for the ghost "add" node)
const AMPLITUDE_RATIO = 0.3; // how far left/right of center, as a fraction of container width
const WOBBLE_RATIO = 0.045; // organic jitter, as a fraction of container width
const MOBILE_BREAKPOINT = 480; // measured container width, not viewport

// Alternating left/right anchors (not a pure sine wave, so node labels never
// collide unpredictably) with a small deterministic wobble layered on top for
// the organic, hand-drawn feel — deterministic (not Math.random()) so it's
// stable across re-renders.
export function computeNodePositions(count: number, containerWidth: number): NodePoint[] {
  const centerX = containerWidth / 2;
  const isMobile = containerWidth < MOBILE_BREAKPOINT;
  const amplitude = containerWidth * (isMobile ? 0.06 : AMPLITUDE_RATIO);
  const wobble = containerWidth * (isMobile ? 0.015 : WOBBLE_RATIO);

  return Array.from({ length: count }, (_, i) => {
    const side = i % 2 === 0 ? -1 : 1;
    const jitter = Math.sin(i * 1.3) * wobble;
    return {
      x: centerX + side * amplitude + jitter,
      y: TOP_PADDING + i * NODE_SPACING_Y,
    };
  });
}

export function roadmapHeight(count: number): number {
  return count <= 1 ? TOP_PADDING + BOTTOM_PADDING : TOP_PADDING + (count - 1) * NODE_SPACING_Y + BOTTOM_PADDING;
}

// Cubic bezier with vertical tangents at every node (control points offset
// vertically only, by half the y-gap) — this is what makes the curve read as
// one smooth flowing S instead of visible kinks at alternating nodes.
export function buildSegmentD(p0: NodePoint, p1: NodePoint): string {
  const dy = p1.y - p0.y;
  const c1 = { x: p0.x, y: p0.y + dy * 0.5 };
  const c2 = { x: p1.x, y: p1.y - dy * 0.5 };
  return `M ${p0.x} ${p0.y} C ${c1.x} ${c1.y}, ${c2.x} ${c2.y}, ${p1.x} ${p1.y}`;
}

export function buildPathD(nodes: NodePoint[]): string {
  if (nodes.length === 0) return '';
  if (nodes.length === 1) return `M ${nodes[0].x} ${nodes[0].y}`;
  let d = `M ${nodes[0].x} ${nodes[0].y}`;
  for (let i = 1; i < nodes.length; i++) {
    const p0 = nodes[i - 1];
    const p1 = nodes[i];
    const dy = p1.y - p0.y;
    d += ` C ${p0.x} ${p0.y + dy * 0.5}, ${p1.x} ${p1.y - dy * 0.5}, ${p1.x} ${p1.y}`;
  }
  return d;
}

// First 'in-progress' goal, or first 'not-started' if none, or the goal
// count itself if everything is completed — the single "frontier" node the
// whole path-fill/glow visual is oriented around.
export function frontierIndex(statuses: Status[]): number {
  const inProgress = statuses.findIndex((s) => s === 'in-progress');
  if (inProgress !== -1) return inProgress;
  const notStarted = statuses.findIndex((s) => s === 'not-started');
  if (notStarted !== -1) return notStarted;
  return statuses.length;
}

// ---------- hand-placed nodes ----------

/** A dragged goal: dx as a fraction of the map's width (so it survives resizing), dy in px — from the automatic spot. */
export interface PathOffset {
  fx: number;
  dy: number;
}

export function applyPathOffset(auto: NodePoint, offset: PathOffset | undefined, width: number): NodePoint {
  return offset ? { x: auto.x + offset.fx * width, y: auto.y + offset.dy } : auto;
}

export function offsetFromDrop(auto: NodePoint, at: NodePoint, width: number): PathOffset {
  return { fx: width > 0 ? Math.round(((at.x - auto.x) / width) * 10000) / 10000 : 0, dy: Math.round(at.y - auto.y) };
}

/** Keep a dragged node on the map (its label hangs below, so the bottom margin is bigger). */
export function clampToMap(p: NodePoint, width: number, height: number, radius = 36): NodePoint {
  return { x: Math.min(width - radius, Math.max(radius, p.x)), y: Math.min(height - radius - 56, Math.max(radius, p.y)) };
}
