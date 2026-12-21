export interface EndLabel {
  cls: string;
  /** Data-space y to draw at: the band's centre, nudged apart from its neighbours. */
  y: number;
  /** The class's real value at the last point, USD. */
  usd: number;
  /** Its share of the stack's total at the last point, 0–1. */
  share: number;
}

/**
 * Where to write each class's current value at the right edge of a stacked
 * chart. Each label starts at the vertical centre of its band at the last
 * point; thin neighbouring bands (a 6% Debt next to a 9% Stock) would put the
 * text on top of each other, so labels are pushed apart to at least `minPx`
 * and kept inside the plot. Zero-value classes get none.
 *
 * `valueOf` returns USD for the last row; `classes` is in stacking order
 * (first = bottom). `yMax`/`plotHeightPx` convert pixel spacing to data units.
 */
export function endLabels(
  classes: string[],
  valueOf: (cls: string) => number,
  yMax: number,
  plotHeightPx: number,
  minPx = 14
): EndLabel[] {
  const total = classes.reduce((s, c) => s + Math.max(0, valueOf(c)), 0);
  if (total <= 0 || yMax <= 0) return [];
  let acc = 0;
  const items: EndLabel[] = [];
  for (const cls of classes) {
    const v = Math.max(0, valueOf(cls));
    if (v > 0) items.push({ cls, y: acc + v / 2, usd: v, share: v / total });
    acc += v;
  }
  const minGap = (minPx / plotHeightPx) * yMax;
  for (let i = 1; i < items.length; i++) items[i].y = Math.max(items[i].y, items[i - 1].y + minGap);
  const top = yMax - minGap / 2;
  if (items.length && items[items.length - 1].y > top) {
    items[items.length - 1].y = top;
    for (let i = items.length - 2; i >= 0; i--) items[i].y = Math.min(items[i].y, items[i + 1].y - minGap);
  }
  return items;
}
