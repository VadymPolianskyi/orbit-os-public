import type { Habit, HabitLogs } from '../types';
import { getLog, todayKey } from './habitStats';
import { locale } from '../i18n';

// Avoid-type habits first, then do-type, preserving original array order
// within each group — same grouping rule as the legacy grid.
export function sortedHabits(habits: Habit[]): Habit[] {
  return [...habits.filter((h) => h.type === 'avoid'), ...habits.filter((h) => h.type === 'do')];
}

// 8 week buckets (Sunday-aligned), oldest to newest. % success among tracked
// days only within that week (future days are skipped), or null if no
// tracked days that week — mirrors the legacy weekly-completion chart.
export function weeklyCompletionData(habits: Habit[], logs: HabitLogs) {
  const now = new Date();
  const t = todayKey();
  const weeks: { label: string; start: Date }[] = [];
  // Short day/month in the person's language: 8/2 (en) or 2/8 (pt).
  const fmt = new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'numeric' });
  const sunday = new Date(now);
  sunday.setDate(sunday.getDate() - sunday.getDay());
  for (let w = 7; w >= 0; w--) {
    const start = new Date(sunday);
    start.setDate(start.getDate() - w * 7);
    weeks.push({ label: fmt.format(start).replace(/\b0(\d)/g, '$1'), start });
  }

  return weeks.map(({ label, start }) => {
    const row: Record<string, number | null> = { week: label as unknown as number };
    for (const h of habits) {
      let ok = 0;
      let tot = 0;
      for (let i = 0; i < 7; i++) {
        const d = new Date(start);
        d.setDate(d.getDate() + i);
        const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        if (k > t) continue;
        const l = getLog(logs, k, h.id);
        if (l !== null) {
          tot++;
          if (l === 'success') ok++;
        }
      }
      row[h.id] = tot > 0 ? Math.round((ok / tot) * 100) : null;
    }
    return { ...row, week: label };
  });
}

const DOW_MAP = [1, 2, 3, 4, 5, 6, 0]; // Mon..Sun -> JS getDay() index

/** 'Mon' (en) / 'Seg' (pt) for a JS getDay() index. */
export function weekdayShort(jsDay: number): string {
  // 2023-01-01 was a Sunday.
  const s = new Intl.DateTimeFormat(locale(), { weekday: 'short' }).format(new Date(2023, 0, 1 + jsDay, 12));
  const bare = s.replace(/\.$/, '');
  return bare.charAt(0).toUpperCase() + bare.slice(1);
}

// % success per weekday across all logged history, one bucket per habit.
export function dayOfWeekData(habits: Habit[], logs: HabitLogs) {
  return DOW_MAP.map((jsDay) => {
    const label = weekdayShort(jsDay);
    const row: Record<string, number | null> = { day: label as unknown as number };
    for (const h of habits) {
      let ok = 0;
      let tot = 0;
      for (const [date, dayLog] of Object.entries(logs)) {
        const d = new Date(date + 'T12:00:00'); // dodge midnight/timezone rounding
        if (d.getDay() !== jsDay) continue;
        const l = dayLog[h.id];
        if (l !== undefined) {
          tot++;
          if (l === 'success') ok++;
        }
      }
      row[h.id] = tot > 0 ? Math.round((ok / tot) * 100) : null;
    }
    return { ...row, day: label };
  });
}
