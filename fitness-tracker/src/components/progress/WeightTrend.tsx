import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ReferenceLine, ResponsiveContainer } from 'recharts';
import { useTheme } from '../../hooks/useTheme';
import { useBodyStore } from '../../store/bodyStore';
import { useGoalStore } from '../../store/goalStore';
import { formatShort } from '../../utils/dates';
import { t } from '../../i18n';

export function WeightTrend() {
  const { theme } = useTheme();
  const entries = useBodyStore((s) => s.entries);
  const goals = useGoalStore((s) => s.goals);
  const isDark = theme === 'dark';

  const weightGoal = goals.find((g) => g.type === 'weight_target');

  const data = [...entries]
    .filter((e) => e.weight != null)
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-60)
    .map((e) => ({ date: formatShort(e.date), weight: e.weight }));

  if (data.length === 0) {
    return <div className="flex items-center justify-center h-[220px] text-sm text-slate-400 dark:text-slate-500">{t('progress.noWeight')}</div>;
  }

  const gridColor = isDark ? '#334155' : '#e2e8f0';
  const tooltipStyle = isDark
    ? { borderRadius: '10px', border: '1px solid #334155', fontSize: 12, background: '#0f172a', color: '#f1f5f9' }
    : { borderRadius: '10px', border: '1px solid #e2e8f0', fontSize: 12 };
  const labelStyle = { color: isDark ? '#f1f5f9' : '#1e293b' };

  return (
    <ResponsiveContainer width="100%" height={220}>
      <LineChart data={data} margin={{ top: 5, right: 16, bottom: 5, left: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
        <XAxis dataKey="date" tick={{ fontSize: 10, fill: isDark ? '#94a3b8' : '#64748b' }} interval={Math.floor(data.length / 6)} />
        <YAxis tick={{ fontSize: 11, fill: isDark ? '#94a3b8' : '#64748b' }} domain={['dataMin - 2', 'dataMax + 2']} unit="kg" width={48} />
        <Tooltip contentStyle={tooltipStyle} labelStyle={labelStyle} formatter={(v) => [`${v} kg`, 'Weight']} />
        <Line type="monotone" dataKey="weight" stroke="#f97316" strokeWidth={2.5} dot={{ r: 3, fill: '#f97316' }} activeDot={{ r: 5 }} />
        {weightGoal && (
          <ReferenceLine y={weightGoal.target} stroke="#94a3b8" strokeDasharray="4 4" label={{ value: t('progress.goalKg', { kg: weightGoal.target }), position: 'insideTopRight', fontSize: 10, fill: '#94a3b8' }} />
        )}
      </LineChart>
    </ResponsiveContainer>
  );
}
