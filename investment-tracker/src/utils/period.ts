// Chart time-window filter shared by Dashboard and AssetClassPage (kept out of
// PeriodSelector.tsx so that file only exports components — fast refresh).

import { toLocalISODate } from './dateUtils';

export type Period = '1M' | '3M' | '6M' | '1Y' | '5Y' | 'all';

const PERIOD_DAYS: Partial<Record<Period, number>> = { '1M': 30, '3M': 90, '6M': 180, '1Y': 365, '5Y': 1825 };

/** First day (ISO) a period covers, or null for 'all'. */
export function periodCutoff(period: Period): string | null {
  if (period === 'all') return null;
  const now = new Date();
  return toLocalISODate(new Date(now.getFullYear(), now.getMonth(), now.getDate() - PERIOD_DAYS[period]!));
}

export function filterByPeriod<T extends { date: string }>(data: T[], period: Period): T[] {
  const cutoff = periodCutoff(period);
  return cutoff === null ? data : data.filter((d) => d.date >= cutoff);
}

/** Same for `YYYY-MM` rows: a month is in when any of it falls inside the period. */
export function filterMonthsByPeriod<T extends { month: string }>(data: T[], period: Period): T[] {
  const cutoff = periodCutoff(period);
  return cutoff === null ? data : data.filter((d) => d.month >= cutoff.slice(0, 7));
}

