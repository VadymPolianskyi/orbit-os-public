import type { Habit } from '../../types';

// A compact, wrapping legend rendered OUTSIDE the chart's ResponsiveContainer.
// Recharts' own <Legend> reserves space *inside* the fixed chart height, and
// with 6-7 habit names it wraps into many rows and squeezes the actual
// plot area down to almost nothing in anything narrower than a full-width
// panel — this renders as a normal flex-wrap row instead, so the chart above
// it always gets its full declared height regardless of how many habits or
// how narrow the container is.
export function HabitLegend({ habits }: { habits: Habit[] }) {
  return (
    <div className="flex flex-wrap gap-x-3 gap-y-1 mb-2 justify-center">
      {habits.map((h) => (
        <span key={h.id} className="inline-flex items-center gap-1 text-[11px] text-slate-600 dark:text-slate-300">
          <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: h.color }} />
          {h.name}
        </span>
      ))}
    </div>
  );
}
