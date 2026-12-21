// Faithful, parameterized port of the legacy Habit Tracker's exact streak
// algorithms (tracker/index.html's streak()/bestStreak()/monthPct()) — same
// behavior, just de-globalized to take `logs`/`habitId` as arguments instead
// of reading module-level state.
import type { HabitLogs, LogStatus } from '../types';
import { locale } from '../i18n';

function fmt(y: number, m: number, d: number): string {
  return `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export function todayKey(): string {
  const d = new Date();
  return fmt(d.getFullYear(), d.getMonth(), d.getDate());
}

export function getLog(logs: HabitLogs, date: string, habitId: string): LogStatus | null {
  return logs[date]?.[habitId] ?? null;
}

// Walks backward from today (or yesterday, if today isn't marked yet, so an
// unmarked-today doesn't zero out an ongoing streak) counting consecutive
// 'success' days.
export function currentStreak(logs: HabitLogs, habitId: string): number {
  const d = new Date();
  let s = 0;
  const t = todayKey();
  if (getLog(logs, t, habitId) !== 'success') d.setDate(d.getDate() - 1);
  while (true) {
    const k = fmt(d.getFullYear(), d.getMonth(), d.getDate());
    if (getLog(logs, k, habitId) === 'success') {
      s++;
      d.setDate(d.getDate() - 1);
    } else break;
  }
  return s;
}

// Longest-ever run of consecutive calendar days marked 'success'.
export function bestStreak(logs: HabitLogs, habitId: string): number {
  const dates = Object.keys(logs)
    .filter((d) => logs[d][habitId] === 'success')
    .sort();
  if (!dates.length) return 0;
  let best = 1;
  let cur = 1;
  for (let i = 1; i < dates.length; i++) {
    const diff = (new Date(dates[i]).getTime() - new Date(dates[i - 1]).getTime()) / 86400000;
    if (diff === 1) {
      cur++;
      best = Math.max(best, cur);
    } else {
      cur = 1;
    }
  }
  return best;
}

// % success among TRACKED days only, up to today (untracked days don't count
// against it).
export function monthPct(logs: HabitLogs, habitId: string, y: number, m: number): number {
  const t = todayKey();
  const days = new Date(y, m + 1, 0).getDate();
  let ok = 0;
  let tot = 0;
  for (let d = 1; d <= days; d++) {
    const k = fmt(y, m, d);
    if (k > t) break;
    const l = getLog(logs, k, habitId);
    if (l !== null) {
      tot++;
      if (l === 'success') ok++;
    }
  }
  return tot ? Math.round((ok / tot) * 100) : 0;
}

export function daysIn(y: number, m: number): number {
  return new Date(y, m + 1, 0).getDate();
}

export function monthLabel(y: number, m: number): string {
  return new Date(y, m, 1).toLocaleString(locale(), { month: 'long', year: 'numeric' });
}
