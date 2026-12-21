import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { useTheme } from '../../hooks/useTheme';
import { useHabitStore } from '../../store/habitStore';
import { weeklyCompletionData, sortedHabits } from '../../utils/habitCharts';
import { chartColors, tooltipStyle } from '../../utils/chartTheme';
import { HabitLegend } from './HabitLegend';

export function WeeklyCompletionChart() {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const habits = sortedHabits(useHabitStore((s) => s.habits));
  const logs = useHabitStore((s) => s.logs);

  if (habits.length === 0) return null;

  const data = weeklyCompletionData(habits, logs);
  const c = chartColors(isDark);

  return (
    <div>
      <HabitLegend habits={habits} />
      <ResponsiveContainer width="100%" height={200}>
        <LineChart data={data} margin={{ top: 5, right: 16, bottom: 5, left: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={c.grid} />
          <XAxis dataKey="week" tick={{ fontSize: 10, fill: c.tick }} />
          <YAxis tick={{ fontSize: 11, fill: c.tick }} unit="%" width={40} domain={[0, 100]} />
          <Tooltip contentStyle={tooltipStyle(isDark)} labelStyle={{ color: isDark ? '#f1f5f9' : '#1e293b' }} formatter={(v) => [`${v}%`, '']} />
          {habits.map((h) => (
            <Line key={h.id} type="monotone" dataKey={h.id} name={h.name} stroke={h.color} strokeWidth={2} dot={{ r: 2 }} connectNulls isAnimationActive={false} />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
