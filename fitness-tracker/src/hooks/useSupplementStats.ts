import { useMemo } from 'react';
import { subDays, format } from 'date-fns';
import { useSupplementStore } from '../store/supplementStore';
import type { SupplementEntry, SupplementUnit } from '../types';
import { useToday } from './useToday';

export const SUPPLEMENT_COLORS = [
  '#f97316', '#3b82f6', '#10b981', '#a855f7', '#ec4899', '#eab308', '#06b6d4', '#ef4444',
];

export interface SupplementDay {
  date: string;
  /** How many separate times it was logged that day — the thing a binary dot loses. */
  doses: number;
  /** Summed amount across those doses, in `unit`. */
  amount: number;
  unit: SupplementUnit | null;
  /** True when the day's doses used more than one unit, so `amount` is not meaningful. */
  mixedUnits: boolean;
}

export interface SupplementSeries {
  name: string;
  color: string;
  days: SupplementDay[];
  /** Doses on the busiest day in the window — the scale every cell is drawn against. */
  maxDoses: number;
  /** Days with at least one dose, within the window. */
  daysTaken: number;
  totalDoses: number;
  /** Typical doses on days it was actually taken (not averaged over skipped days). */
  avgDosesPerTakenDay: number;
  /** Consecutive days with a dose, counting back from today. */
  currentStreak: number;
  longestStreak: number;
  /** daysTaken / window length, 0–100. */
  adherencePct: number;
  unit: SupplementUnit | null;
}

/** Most frequently used unit for a supplement — what its totals get displayed in. */
function dominantUnit(entries: SupplementEntry[]): SupplementUnit | null {
  const counts = new Map<SupplementUnit, number>();
  for (const e of entries) counts.set(e.unit, (counts.get(e.unit) ?? 0) + 1);
  let best: SupplementUnit | null = null;
  let bestN = 0;
  for (const [unit, n] of counts) if (n > bestN) { best = unit; bestN = n; }
  return best;
}

/**
 * Aggregates the supplement log into per-day **dose counts** (not just taken/not),
 * plus streak and adherence stats. Shared by the Supplements history grid and the
 * Progress consistency panel so both tell the same story.
 */
export function useSupplementStats(windowDays: number): SupplementSeries[] {
  const entries = useSupplementStore((s) => s.entries);
  const todayStr = useToday();

  return useMemo(() => {
    const dates = Array.from({ length: windowDays }, (_, i) =>
      format(subDays(new Date(), windowDays - 1 - i), 'yyyy-MM-dd')
    );

    const names = [...new Set(entries.map((e) => e.name))].sort();

    return names.map((name, i) => {
      const mine = entries.filter((e) => e.name === name);
      const unit = dominantUnit(mine);

      const byDate = new Map<string, SupplementEntry[]>();
      for (const e of mine) {
        const list = byDate.get(e.date);
        if (list) list.push(e);
        else byDate.set(e.date, [e]);
      }

      const days: SupplementDay[] = dates.map((date) => {
        const dayEntries = byDate.get(date) ?? [];
        const units = new Set(dayEntries.map((e) => e.unit));
        return {
          date,
          doses: dayEntries.length,
          // Only sum within one unit — adding 1.4 g to 2 scoops would be nonsense.
          amount: dayEntries
            .filter((e) => units.size === 1 || e.unit === unit)
            .reduce((sum, e) => sum + e.amount, 0),
          unit: units.size === 1 ? dayEntries[0].unit : unit,
          mixedUnits: units.size > 1,
        };
      });

      const takenDays = days.filter((d) => d.doses > 0);
      const totalDoses = days.reduce((sum, d) => sum + d.doses, 0);

      let currentStreak = 0;
      for (let j = days.length - 1; j >= 0; j--) {
        // Today not yet logged shouldn't break a streak that's otherwise alive —
        // it's still early in the day — so skip today when it's empty.
        if (days[j].doses === 0) {
          if (days[j].date === todayStr) continue;
          break;
        }
        currentStreak++;
      }

      let longestStreak = 0;
      let run = 0;
      for (const d of days) {
        if (d.doses > 0) { run++; longestStreak = Math.max(longestStreak, run); }
        else run = 0;
      }

      return {
        name,
        color: SUPPLEMENT_COLORS[i % SUPPLEMENT_COLORS.length],
        days,
        maxDoses: Math.max(1, ...days.map((d) => d.doses)),
        daysTaken: takenDays.length,
        totalDoses,
        avgDosesPerTakenDay: takenDays.length > 0 ? totalDoses / takenDays.length : 0,
        currentStreak,
        longestStreak,
        adherencePct: Math.round((takenDays.length / windowDays) * 100),
        unit,
      };
    });
  }, [entries, windowDays, todayStr]);
}

/** "3 doses · 4.2 g" — the tooltip/summary phrasing used in both views. */
export function describeDay(day: SupplementDay): string {
  if (day.doses === 0) return 'not taken';
  const dosePart = day.doses === 1 ? '1 dose' : `${day.doses} doses`;
  if (day.mixedUnits || !day.unit) return dosePart;
  const amount = Number.isInteger(day.amount) ? day.amount : day.amount.toFixed(1);
  return `${dosePart} · ${amount} ${day.unit}`;
}
