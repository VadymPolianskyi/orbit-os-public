/** Relative luminance (WCAG) of a #rgb / #rrggbb colour, 0 (black) … 1 (white). Unparseable input counts as mid-grey. */
export function luminance(hex: string): number {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return 0.5;
  const h = m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1];
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Text colour that stays readable on `background`: near-black on light fills, white on dark ones. */
export function readableOn(background: string): string {
  // 0.4 is where black and white text have equal contrast against the fill.
  return luminance(background) > 0.4 ? '#0f172a' : '#ffffff';
}
