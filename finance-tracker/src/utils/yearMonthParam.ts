import { getCurrentYearMonth } from './dateUtils';

/** `?ym=2026-11` → {year, month}; anything malformed falls back to the current month. */
export function parseYearMonth(ym: string | null): { year: number; month: number } {
  const m = ym?.match(/^(\d{4})-(\d{1,2})$/);
  if (m) {
    const year = Number(m[1]);
    const month = Number(m[2]);
    if (month >= 1 && month <= 12) return { year, month };
  }
  return getCurrentYearMonth();
}

export function formatYearMonth(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, '0')}`;
}
