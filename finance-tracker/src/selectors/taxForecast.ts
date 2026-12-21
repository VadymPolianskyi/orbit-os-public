/**
 * Effective-rate forecast for the Simples Nacional / Receita Federal guia.
 *
 * Pure: works on the paid rate history only (tax ÷ the income it was based on),
 * so it can be backtested — re-run at any past month with only what was known
 * then — and that backtest is both how the model tunes itself and the accuracy
 * shown next to every paid guia.
 *
 * Why this shape:
 *  - Simples Nacional is progressive on trailing-12-month revenue, so the
 *    effective rate only climbs while income keeps coming in. A forecast below
 *    the last rate actually paid is never right, so the last paid rate is a
 *    hard floor and the trend can't go negative.
 *  - The climb is uneven (flat for months, then a jump after a big month enters
 *    the trailing window), so the trend is a damped estimate, not a straight
 *    line through two points: Holt's linear smoothing — a level plus a per-month
 *    trend, each nudged by every new payment's surprise.
 *  - The smoothing weights aren't hand-picked: each candidate in `GRID` is
 *    backtested over the history and the one with the smallest error wins.
 *  - What's left over is corrected retrospectively: the average relative error
 *    of the last `BIAS_WINDOW` backtested guias (e.g. it kept landing 2% under)
 *    scales the forecast, within `MAX_BIAS`.
 */

export interface RatePoint {
  /** Payment month as year * 12 + month — gaps between points are real months. */
  at: number;
  rate: number;
}

export interface RateForecast {
  rate: number;
  /** Last paid rate — the floor. */
  floor: number;
  /** Estimated increase per month, in rate units (0.0005 = +0,05 p.p./month). */
  trend: number;
  /** Relative correction from recent backtest errors (0.01 = forecast +1%). */
  bias: number;
}

const GRID: ReadonlyArray<{ alpha: number; beta: number }> = [0.3, 0.5, 0.7, 1].flatMap((alpha) =>
  [0, 0.1, 0.2, 0.3].map((beta) => ({ alpha, beta }))
);
const DEFAULT_PARAMS = { alpha: 0.5, beta: 0.1 };
/** Fewer points than this can't tell one smoothing weight from another. */
const MIN_POINTS_TO_TUNE = 4;
export const BIAS_WINDOW = 3;
const MAX_BIAS = 0.05;
/** Older history describes a bracket long gone; it only slows the search down. */
export const HISTORY_LIMIT = 24;

function holt(history: RatePoint[], alpha: number, beta: number): { level: number; trend: number } {
  let level = history[0].rate;
  let trend = 0;
  for (let i = 1; i < history.length; i++) {
    const gap = Math.max(1, history[i].at - history[i - 1].at);
    const expected = level + trend * gap;
    const next = alpha * history[i].rate + (1 - alpha) * expected;
    trend = Math.max(0, (beta * (next - level)) / gap + (1 - beta) * trend);
    level = next;
  }
  return { level, trend };
}

function holtForecast(history: RatePoint[], at: number, alpha: number, beta: number): number {
  const { level, trend } = holt(history, alpha, beta);
  const last = history[history.length - 1];
  return Math.max(last.rate, level + trend * Math.max(0, at - last.at));
}

function tuneParams(history: RatePoint[]): { alpha: number; beta: number } {
  if (history.length < MIN_POINTS_TO_TUNE) return DEFAULT_PARAMS;
  let best = DEFAULT_PARAMS;
  let bestErr = Infinity;
  for (const p of GRID) {
    let err = 0;
    for (let i = 1; i < history.length; i++) {
      const predicted = holtForecast(history.slice(0, i), history[i].at, p.alpha, p.beta);
      err += Math.abs(predicted - history[i].rate) / history[i].rate;
    }
    // Strictly better only, so ties keep the earlier (gentler) candidate.
    if (err < bestErr - 1e-12) {
      bestErr = err;
      best = p;
    }
  }
  return best;
}

function rawForecast(history: RatePoint[], at: number): RateForecast {
  const { alpha, beta } = tuneParams(history);
  const { trend } = holt(history, alpha, beta);
  const floor = history[history.length - 1].rate;
  return { rate: holtForecast(history, at, alpha, beta), floor, trend, bias: 0 };
}

/**
 * Forecast the effective rate for payment month `at` from the paid history
 * strictly before it (sorted ascending). `null` with no history at all.
 */
export function forecastRate(history: RatePoint[], at: number): RateForecast | null {
  const past = history.filter((p) => p.at < at && p.rate > 0).slice(-HISTORY_LIMIT);
  if (past.length === 0) return null;

  const base = rawForecast(past, at);

  // Retrospective correction: how far off this same model was on the last few
  // guias, each predicted from only the history before it.
  const errors: number[] = [];
  for (let i = Math.max(1, past.length - BIAS_WINDOW); i < past.length; i++) {
    const predicted = rawForecast(past.slice(0, i), past[i].at).rate;
    errors.push((past[i].rate - predicted) / predicted);
  }
  const bias =
    errors.length > 0
      ? Math.min(MAX_BIAS, Math.max(-MAX_BIAS, errors.reduce((s, e) => s + e, 0) / errors.length))
      : 0;

  return { ...base, bias, rate: Math.max(base.floor, base.rate * (1 + bias)) };
}

export interface BacktestPoint {
  at: number;
  actual: number;
  predicted: number;
  /** (predicted − actual) ÷ actual — negative means the forecast came in low. */
  error: number;
}

/**
 * What the model would have forecast for each paid month using only the
 * months before it. The first point has nothing to learn from and is skipped.
 */
export function backtestRates(history: RatePoint[]): BacktestPoint[] {
  const result: BacktestPoint[] = [];
  for (const point of history) {
    const forecast = forecastRate(history, point.at);
    if (!forecast || point.rate <= 0) continue;
    result.push({
      at: point.at,
      actual: point.rate,
      predicted: forecast.rate,
      error: (forecast.rate - point.rate) / point.rate,
    });
  }
  return result;
}
