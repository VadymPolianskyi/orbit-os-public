// One hue per category; subcategories are steps of it, so the chart reads as
// "this category" at a glance and the legend is only needed for the split.
const OPACITY = [1, 0.72, 0.52, 0.38, 0.26];

/** Opacity of the i-th biggest subcategory, shared by the chart and its legend. */
export function stackOpacity(i: number): number {
  return OPACITY[i] ?? 0.2;
}

/** How many subcategories get their own stack before the rest fold into "Outras". */
export const MAX_STACKS = 5;
