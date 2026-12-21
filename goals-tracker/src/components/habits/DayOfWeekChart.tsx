import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { useTheme } from '../../hooks/useTheme';
import { useHabitStore } from '../../store/habitStore';
import { dayOfWeekData, sortedHabits } from '../../utils/habitCharts';
import { chartColors, tooltipStyle } from '../../utils/chartTheme';
import { HabitLegend } from './HabitLegend';

export function DayOfWeekChart() {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const habits = sortedHabits(useHabitStore((s) => s.habits));
  const logs = useHabitStore((s) => s.logs);

  if (habits.length === 0) return null;

  const data = dayOfWeekData(habits, logs);
  const c = chartColors(isDark);

  return (
    <div>
      <HabitLegend habits={habits} />
      <ResponsiveContainer width="100%" height={200}>
        <BarChart data={data} margin={{ top: 5, right: 16, bottom: 5, left: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={c.grid} />
          <XAxis dataKey="day" tick={{ fontSize: 11, fill: c.tick }} />
          <YAxis tick={{ fontSize: 11, fill: c.tick }} unit="%" width={40} domain={[0, 100]} />
          <Tooltip contentStyle={tooltipStyle(isDark)} labelStyle={{ color: isDark ? '#f1f5f9' : '#1e293b' }} formatter={(v) => [`${v}%`, '']} />
          {habits.map((h) => (
            <Bar key={h.id} dataKey={h.id} name={h.name} fill={h.color} radius={[3, 3, 0, 0]} isAnimationActive={false} />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
