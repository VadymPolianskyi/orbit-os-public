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
  plannedRate: number;
}

/**
 * Below this the expected salary is left alone: the rate moves a little on every
 * refresh, and rewriting a shared, synced document for a few centavos is noise.
 */
const MIN_CHANGE_CENTAVOS = 100;

const monthKey = (m: { year: number; month: number }) => m.year * 12 + m.month;

/**
 * What the expected salary of each month set in dollars becomes at `rate`. Every month
 * follows its own dollars (MonthConfig.plannedSalaryUSD); one month never touches another.
 * Past months keep the value they had: the rate of the day they ended.
 */
export function usdSalaryUpdates(
  configs: MonthConfig[],
  rate: UsdRate | null | undefined,
  now: { year: number; month: number }
): UsdSalaryUpdate[] {
  if (!isUsableRate(rate)) return [];
  const updates: UsdSalaryUpdate[] = [];
  for (const c of configs) {
    if (!c.plannedSalaryUSD || monthKey(c) < monthKey(now)) continue;
    const plannedSalary = usdToBRLCentavos(c.plannedSalaryUSD, rate.brlPerUsd);
    if (c.plannedRate !== undefined && Math.abs(c.plannedSalary - plannedSalary) < MIN_CHANGE_CENTAVOS) continue;
    updates.push({ year: c.year, month: c.month, plannedSalary, plannedRate: rate.brlPerUsd });
  }
  return updates;
}

/**
 * There used to be one dollar salary for every month (`salaryUSD`). Data and backups from
 * then: the current and later months without dollars of their own get it as theirs.
 */
export function salaryUSDPerMonth(
  configs: MonthConfig[],
  salaryUSD: number | undefined,
  now: { year: number; month: number }
): MonthConfig[] {
  if (!salaryUSD || !(salaryUSD > 0)) return configs;
  const months = configs.some((c) => monthKey(c) === monthKey(now)) ? configs : [...configs, { ...now, plannedSalary: 0 }];
  return months.map((c) => (monthKey(c) < monthKey(now) || c.plannedSalaryUSD ? c : { ...c, plannedSalaryUSD: salaryUSD }));
}
