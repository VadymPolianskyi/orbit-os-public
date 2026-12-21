import type { MonthConfig } from '../types';

/** BRL per 1 USD, as last reported by the Investment app. */
export interface UsdRate {
  brlPerUsd: number;
  /** ISO time the Investment app sent it. */
  asOf: string;
}

/** Whether a rate is usable for converting a salary (a real, positive number). */
export function isUsableRate(rate: UsdRate | null | undefined): rate is UsdRate {
  return !!rate && Number.isFinite(rate.brlPerUsd) && rate.brlPerUsd > 0;
}

/** US cents × BRL per USD → BRL centavos, rounded once. */
export function usdToBRLCentavos(usdCents: number, brlPerUsd: number): number {
  return Math.round(usdCents * brlPerUsd);
}

export interface UsdSalaryUpdate {
  year: number;
  month: number;
  plannedSalary: number;
  plannedSalaryUSD: number;
  plannedRate: number;
}

/**
 * Below this the expected salary is left alone: the rate moves a little on every
 * refresh, and rewriting a shared, synced document for a few centavos is noise.
 */
const MIN_CHANGE_CENTAVOS = 100;

/**
 * The months whose expected salary should follow a salary set in dollars, and
 * what it becomes at `rate`: the current month (created if it has no config yet)
 * and every later month that already has one. Past months keep the value they
 * had — the rate of the day they ended, which is what was expected then.
 *
 * Nothing when the dollar salary is off (0) or there is no usable rate.
 */
export function usdSalaryUpdates(
  configs: MonthConfig[],
  salaryUSD: number,
  rate: UsdRate | null | undefined,
  now: { year: number; month: number }
): UsdSalaryUpdate[] {
  if (!(salaryUSD > 0) || !isUsableRate(rate)) return [];
  const plannedSalary = usdToBRLCentavos(salaryUSD, rate.brlPerUsd);
  const key = (y: number, m: number) => y * 12 + m;
  const nowKey = key(now.year, now.month);

  const targets = configs.filter((c) => key(c.year, c.month) >= nowKey);
  const months: { year: number; month: number; config?: MonthConfig }[] = targets.map((c) => ({ year: c.year, month: c.month, config: c }));
  if (!targets.some((c) => c.year === now.year && c.month === now.month)) months.push({ ...now });

  const updates: UsdSalaryUpdate[] = [];
  for (const { year, month, config } of months) {
    const unchanged =
      config &&
      config.plannedSalaryUSD === salaryUSD &&
      Math.abs((config.plannedSalary ?? 0) - plannedSalary) < MIN_CHANGE_CENTAVOS;
    if (unchanged) continue;
    updates.push({ year, month, plannedSalary, plannedSalaryUSD: salaryUSD, plannedRate: rate.brlPerUsd });
  }
  return updates;
}
