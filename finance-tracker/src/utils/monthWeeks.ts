export interface MonthWeek {
  /** 1-based, Monday-start; a partial first/last week still counts. */
  index: number;
  from: number; // first day of the month in this week
  to: number;   // last day of the month in this week
  /** The Sat/Sun days of this week that fall inside the month, or null. */
  weekend: { from: number; to: number } | null;
}

/**
 * The month split into Monday-start weeks, each with its weekend. Monday-start
 * so Saturday and Sunday stay one block — with Sunday-start a weekend would be
 * split across two weeks.
 */
export function monthWeeks(year: number, month: number): MonthWeek[] {
  const numDays = new Date(year, month, 0).getDate();
  const weeks: MonthWeek[] = [];
  for (let day = 1; day <= numDays; day++) {
    const dow = new Date(year, month - 1, day).getDay(); // 0 = Sunday
    if (day === 1 || dow === 1) weeks.push({ index: weeks.length + 1, from: day, to: day, weekend: null });
    const week = weeks[weeks.length - 1];
    week.to = day;
    if (dow === 6 || dow === 0) {
      week.weekend = week.weekend ? { ...week.weekend, to: day } : { from: day, to: day };
    }
  }
  return weeks;
}
