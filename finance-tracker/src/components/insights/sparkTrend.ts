/** Least-squares line through the values (x = 0…n-1): the value at the first and last point. */
export function trendEnds(values: number[]): { start: number; end: number } | null {
  const n = values.length;
  if (n < 2) return null;
  const mx = (n - 1) / 2;
  const my = values.reduce((s, v) => s + v, 0) / n;
  let num = 0;
  let den = 0;
  values.forEach((v, i) => { num += (i - mx) * (v - my); den += (i - mx) ** 2; });
  const slope = den ? num / den : 0;
  return { start: my - slope * mx, end: my + slope * (n - 1 - mx) };
}

/** Centavos as a short bar label: 1.035.712 → "10,4k", 55.555 → "556". Money format stays pt-BR in both languages. */
export function compactBRL(centavos: number): string {
  const reais = centavos / 100;
  if (reais >= 1000) return `${(reais / 1000).toLocaleString('pt-BR', { maximumFractionDigits: reais >= 10000 ? 0 : 1 })}k`;
  return String(Math.round(reais));
}
