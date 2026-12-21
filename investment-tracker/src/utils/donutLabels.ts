const RADIAN = Math.PI / 180;

export interface LabelInput {
  key: string;
  /** Slice midpoint, degrees, as Recharts measures it (0° = 3 o'clock, counter-clockwise on screen). */
  mid: number;
  /** Radius of the slice's outer edge — the leader line starts just outside it. */
  edge: number;
}

export interface PlacedLabel {
  key: string;
  /** Where the leader line leaves the slice. */
  a: { x: number; y: number };
  /** The elbow, straight out from the slice. */
  b: { x: number; y: number };
  right: boolean;
  /** Final label height; the label sits in the column at `colX`. */
  y: number;
  colX: number;
}

/**
 * Where the slice midpoints of a Recharts `<Pie>` fall: slices follow one another from 0°, each its share of the
 * angle left after `padding`° gaps. Checked against the `midAngle` Recharts itself reports.
 */
export function sliceMidAngles(values: number[], paddingAngle = 1): number[] {
  const total = values.reduce((s, v) => s + v, 0);
  if (total <= 0) return values.map(() => 0);
  const real = 360 - values.length * paddingAngle;
  let cum = 0;
  return values.map((v) => {
    const span = (v / total) * real;
    const mid = cum + span / 2;
    cum += span + paddingAngle;
    return mid;
  });
}

/**
 * Collision-free labels for a donut. Every label joins a column on its side of the ring, ordered by the height of
 * its slice and pushed apart until `gap` pixels separate neighbours, with a leader line back to its slice. Placing
 * each label at its own slice instead stacks the thin ones on top of each other.
 */
export function layoutDonutLabels(
  items: LabelInput[],
  box: { w: number; h: number },
  opts: { gap: number; columnOffset: number }
): PlacedLabel[] {
  const cx = box.w / 2;
  const cy = box.h / 2;
  const polar = (r: number, mid: number) => ({ x: cx + r * Math.cos(-mid * RADIAN), y: cy + r * Math.sin(-mid * RADIAN) });
  const labels: PlacedLabel[] = items.map((it) => {
    const b = polar(it.edge + 16, it.mid);
    const right = b.x >= cx;
    return { key: it.key, a: polar(it.edge + 2, it.mid), b, right, y: b.y, colX: cx + (right ? 1 : -1) * (it.edge + opts.columnOffset) };
  });
  const placed: PlacedLabel[] = [];
  for (const side of [true, false]) {
    const col = labels.filter((l) => l.right === side).sort((x, y) => x.b.y - y.b.y);
    for (let i = 1; i < col.length; i++) col[i].y = Math.max(col[i].y, col[i - 1].y + opts.gap);
    const bottom = box.h - 14;
    if (col.length > 0 && col[col.length - 1].y > bottom) {
      col[col.length - 1].y = bottom;
      for (let i = col.length - 2; i >= 0; i--) col[i].y = Math.min(col[i].y, col[i + 1].y - opts.gap);
    }
    for (const l of col) l.y = Math.max(l.y, 14);
    placed.push(...col);
  }
  return placed;
}
