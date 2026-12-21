import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { subWeeks, startOfWeek, endOfWeek, format } from 'date-fns';
import { useTheme } from '../../hooks/useTheme';
import { useWorkoutStore } from '../../store/workoutStore';

export function WeeklyWorkouts() {
  const { theme } = useTheme();
  const sessions = useWorkoutStore((s) => s.sessions);
  const isDark = theme === 'dark';

  const weeks = Array.from({ length: 10 }, (_, i) => {
    const weekDate = subWeeks(new Date(), 9 - i);
    const start = format(startOfWeek(weekDate, { weekStartsOn: 1 }), 'yyyy-MM-dd');
    const end = format(endOfWeek(weekDate, { weekStartsOn: 1 }), 'yyyy-MM-dd');
    const count = sessions.filter((s) => s.date >= start && s.date <= end).length;
    return { week: format(weekDate, 'MMM d'), count };
  });

  const gridColor = isDark ? '#334155' : '#e2e8f0';
  const tooltipStyle = isDark
    ? { borderRadius: '10px', border: '1px solid #334155', fontSize: 12, background: '#0f172a', color: '#f1f5f9' }
    : { borderRadius: '10px', border: '1px solid #e2e8f0', fontSize: 12 };
  const labelStyle = { color: isDark ? '#f1f5f9' : '#1e293b' };

  return (
    <ResponsiveContainer width="100%" height={220}>
      <BarChart data={weeks} margin={{ top: 5, right: 16, bottom: 5, left: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
        <XAxis dataKey="week" tick={{ fontSize: 10, fill: isDark ? '#94a3b8' : '#64748b' }} />
        <YAxis tick={{ fontSize: 11, fill: isDark ? '#94a3b8' : '#64748b' }} allowDecimals={false} />
        <Tooltip contentStyle={tooltipStyle} labelStyle={labelStyle} formatter={(v) => [`${v}`, 'Workouts']} />
        <Bar dataKey="count" fill="#fb923c" radius={[4, 4, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
}
