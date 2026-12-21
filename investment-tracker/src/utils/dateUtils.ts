/** Today's date as YYYY-MM-DD in the *local* timezone. `toISOString()` would
 * give the UTC date — already "tomorrow" in Brazil after 21:00. */
export function getTodayISO(): string {
  return toLocalISODate(new Date());
}

export function toLocalISODate(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function formatDateShort(iso: string): string {
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** 'YYYY-MM' -> 'September 2026' — for month group headers. */
export function formatMonthLabel(monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number);
  return `${MONTH_NAMES[m - 1] ?? monthKey} ${y}`;
}

export function yearRange(startYear = 2020, endYear?: number): number[] {
  const end = endYear ?? new Date().getFullYear();
  const years: number[] = [];
  for (let y = startYear; y <= end; y++) years.push(y);
  return years;
}

// Whole calendar days between two ISO dates — parsed as UTC midnight so DST
// transitions never silently shift a day count by one.
export function daysBetween(startISO: string, endISO: string): number {
  const [sy, sm, sd] = startISO.split('-').map(Number);
  const [ey, em, ed] = endISO.split('-').map(Number);
  const start = Date.UTC(sy, sm - 1, sd);
  const end = Date.UTC(ey, em - 1, ed);
  return Math.round((end - start) / 86_400_000);
}
