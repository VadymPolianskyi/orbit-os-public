export interface BandLabel {
  cls: string;
  /** Category (date) of the x position where the band is thickest. */
  x: string;
  /** Data-space y of the band's vertical centre there. */
  y: number;
}

/**
 * Where to write each class's name on a stacked area chart: at the point where
 * its band is thickest (smoothed over a few neighbours so a one-day spike
 * doesn't win), centred vertically in the band. A class whose best band is
 * thinner than `minPx` gets no label — there's nowhere to write it.
 *
 * `rows` are in chart order, `classes` in stacking order (first = bottom).
 */
export function bandLabels(
  rows: { date: string }[],
  classes: string[],
  valueOf: (row: { date: string }, cls: string) => number,
  yMax: number,
  plotHeightPx: number,
  minPx = 14,
  /** Share of the series (0–1) the label may sit in. Defaults to nearly all of it; the dashboard charts ask for the right-hand end, beside the readouts. */
  range: [number, number] = [0.08, 0.92]
): BandLabel[] {
  if (rows.length < 3 || yMax <= 0) return [];
  const lo = Math.floor(rows.length * range[0]);
  const hi = Math.ceil(rows.length * range[1]) - 1;
  const out: BandLabel[] = [];
  classes.forEach((cls, ci) => {
    const below = (row: { date: string }) => classes.slice(0, ci).reduce((s, c) => s + valueOf(row, c), 0);
    let best = -1;
    let bestAvg = 0;
    for (let i = lo; i <= hi; i++) {
      let sum = 0;
      let n = 0;
      for (let j = Math.max(0, i - 3); j <= Math.min(rows.length - 1, i + 3); j++) {
        sum += valueOf(rows[j], cls);
        n++;
      }
      const avg = sum / n;
      if (avg > bestAvg) {
        bestAvg = avg;
        best = i;
      }
    }
    if (best < 0 || (bestAvg / yMax) * plotHeightPx < minPx) return;
    const row = rows[best];
    out.push({ cls, x: row.date, y: below(row) + valueOf(row, cls) / 2 });
  });
  return out;
}
