import { addDays, format } from 'date-fns';
import type { FoodEntry } from '../types';

/** Calories logged on each of the 7 days ending `today` (YYYY-MM-DD), oldest first — the hub's week chart. */
export function caloriesByDay(entries: FoodEntry[], today: string, days = 7): { date: string; calories: number }[] {
  const end = new Date(today + 'T12:00:00');
  const totals = new Map<string, number>();
  for (let i = days - 1; i >= 0; i--) totals.set(format(addDays(end, -i), 'yyyy-MM-dd'), 0);
  for (const e of entries) {
    if (totals.has(e.date)) totals.set(e.date, totals.get(e.date)! + e.calories);
  }
  return [...totals.entries()].map(([date, calories]) => ({ date, calories: Math.round(calories) }));
}
