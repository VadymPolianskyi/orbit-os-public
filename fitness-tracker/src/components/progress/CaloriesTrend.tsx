import { ComposedChart, Bar, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from 'recharts';
import { subDays, format } from 'date-fns';
import { useTheme } from '../../hooks/useTheme';
import { useFoodStore } from '../../store/foodStore';
import { useBodyStore } from '../../store/bodyStore';
import { goalAt } from '../../utils/goalTargets';
import { t } from '../../i18n';

const INDULGENT_MEALS = new Set(['dessert', 'alcohol']);

export function CaloriesTrend() {
  const { theme } = useTheme();
  const entries = useFoodStore((s) => s.entries);
  const goalTargets = useBodyStore((s) => s.goalTargets);
  const isDark = theme === 'dark';

  const days = Array.from({ length: 30 }, (_, i) => {
    const d = subDays(new Date(), 29 - i);
    const dateStr = format(d, 'yyyy-MM-dd');
    const label = format(d, 'MMM d');
    const dayEntries = entries.filter((e) => e.date === dateStr);
    const regular = dayEntries.filter((e) => !INDULGENT_MEALS.has(e.meal)).reduce((s, e) => s + e.calories, 0);
    const indulgent = dayEntries.filter((e) => INDULGENT_MEALS.has(e.meal)).reduce((s, e) => s + e.calories, 0);
    // Per-day goal, not "today"'s — so a goal change shows as a step in the line
    // instead of silently reinterpreting every past day's bar.
    const goal = goalAt(goalTargets, dateStr).calorieGoal;
    return { date: label, regular, indulgent, goal };
  });

  const gridColor = isDark ? '#334155' : '#e2e8f0';
  const tooltipStyle = isDark
    ? { borderRadius: '10px', border: '1px solid #334155', fontSize: 12, background: '#0f172a', color: '#f1f5f9' }
    : { borderRadius: '10px', border: '1px solid #e2e8f0', fontSize: 12 };

  return (
    <ResponsiveContainer width="100%" height={220}>
      <ComposedChart data={days} margin={{ top: 5, right: 16, bottom: 5, left: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
        <XAxis dataKey="date" tick={{ fontSize: 10, fill: isDark ? '#94a3b8' : '#64748b' }} interval={4} />
        <YAxis tick={{ fontSize: 11, fill: isDark ? '#94a3b8' : '#64748b' }} unit=" kcal" width={64} />
        <Tooltip
          contentStyle={tooltipStyle}
          labelStyle={{ color: isDark ? '#f1f5f9' : '#1e293b' }}
          formatter={(v, name) => [
            `${v} kcal`,
            name === 'indulgent' ? t('progress.indulgent') : name === 'goal' ? t('progress.goalDay') : t('progress.regular'),
          ]}
        />
        <Legend
          formatter={(v) => (
            <span style={{ fontSize: 11, color: isDark ? '#94a3b8' : '#64748b' }}>
              {v === 'indulgent' ? t('progress.indulgent') : v === 'goal' ? t('progress.goal') : t('progress.regular')}
            </span>
          )}
        />
        <Bar dataKey="regular" stackId="cal" fill="#f97316" radius={[0, 0, 0, 0]} />
        <Bar dataKey="indulgent" stackId="cal" fill="#f43f5e" radius={[4, 4, 0, 0]} />
        <Line type="stepAfter" dataKey="goal" stroke="#f97316" strokeDasharray="4 4" strokeWidth={1.5} dot={false} isAnimationActive={false} />
      </ComposedChart>
    </ResponsiveContainer>
  );
}
