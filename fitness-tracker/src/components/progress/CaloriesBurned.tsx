import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from 'recharts';
import { useTheme } from '../../hooks/useTheme';
import { ACTIVITY_COLORS, ACTIVITY_LABELS } from '../workouts/activityMeta';
import type { TrainingStats } from '../../hooks/useTrainingStats';
import type { ActivityType } from '../../types';
import { t } from '../../i18n';

/**
 * Weekly burn, stacked by activity — answers "how hard have I trained lately, and
 * what did the work?" rather than just how many sessions there were.
 */
export function CaloriesBurned({ stats }: { stats: TrainingStats }) {
  const { theme } = useTheme();
  const isDark = theme === 'dark';

  const data = stats.weeks.map((w) => {
    const row: Record<string, string | number> = { label: w.label, sessions: w.sessions };
    for (const t of stats.typesPresent) row[t] = Math.round(w.byType[t] ?? 0);
    return row;
  });

  const gridColor = isDark ? '#334155' : '#e2e8f0';
  const tooltipStyle = isDark
    ? { borderRadius: '10px', border: '1px solid #334155', fontSize: 12, background: '#0f172a', color: '#f1f5f9' }
    : { borderRadius: '10px', border: '1px solid #e2e8f0', fontSize: 12 };
  const labelStyle = { color: isDark ? '#f1f5f9' : '#1e293b' };

  if (stats.totalCalories === 0) {
    return (
      <div className="h-[240px] flex items-center justify-center text-center px-6">
        <p className="text-sm text-slate-400 dark:text-slate-500">
          {t('progress.noBurn')}
        </p>
      </div>
    );
  }

  return (
    <ResponsiveContainer width="100%" height={240}>
      <BarChart data={data} margin={{ top: 5, right: 16, bottom: 5, left: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
        <XAxis dataKey="label" tick={{ fontSize: 10, fill: isDark ? '#94a3b8' : '#64748b' }} />
        <YAxis
          tick={{ fontSize: 11, fill: isDark ? '#94a3b8' : '#64748b' }}
          allowDecimals={false}
          width={44}
        />
        <Tooltip
          contentStyle={tooltipStyle}
          labelStyle={labelStyle}
          cursor={{ fill: isDark ? '#1e293b' : '#f1f5f9' }}
          formatter={(v, name) => [`${Number(v).toLocaleString()} kcal`, ACTIVITY_LABELS[name as ActivityType] ?? String(name)]}
        />
        <Legend
          iconType="circle"
          iconSize={8}
          wrapperStyle={{ fontSize: 11, paddingTop: 8 }}
          formatter={(name) => (
            <span style={{ color: isDark ? '#94a3b8' : '#64748b' }}>
              {ACTIVITY_LABELS[name as ActivityType] ?? name}
            </span>
          )}
        />
        {stats.typesPresent.map((t, i) => (
          <Bar
            key={t}
            dataKey={t}
            stackId="burn"
            fill={ACTIVITY_COLORS[t]}
            // Only the topmost series gets rounded corners, so the stack reads as one bar.
            radius={i === stats.typesPresent.length - 1 ? [4, 4, 0, 0] : undefined}
          />
        ))}
      </BarChart>
    </ResponsiveContainer>
  );
}
