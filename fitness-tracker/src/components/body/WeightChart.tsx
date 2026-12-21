import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ReferenceLine, ResponsiveContainer } from 'recharts';
import { useTheme } from '../../hooks/useTheme';
import { useGoalStore } from '../../store/goalStore';
import { formatShort } from '../../utils/dates';
import type { BodyEntry } from '../../types';
import { t } from '../../i18n';

interface Props {
  entries: BodyEntry[];
}

export function WeightChart({ entries }: Props) {
  const { theme } = useTheme();
  const goals = useGoalStore((s) => s.goals);
  const isDark = theme === 'dark';

  const weightGoal = goals.find((g) => g.type === 'weight_target');

  const data = [...entries]
    .filter((e) => e.weight != null)
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((e) => ({ date: formatShort(e.date), weight: e.weight }));

  if (data.length === 0) {
    return (
      <div className="flex items-center justify-center h-40 text-sm text-slate-400 dark:text-slate-500">
        {t('body.noWeight')}
      </div>
    );
  }

  const gridColor = isDark ? '#334155' : '#e2e8f0';
  const lineColor = '#f97316';
  const tooltipStyle = isDark
    ? { borderRadius: '10px', border: '1px solid #334155', fontSize: 12, background: '#0f172a', color: '#f1f5f9' }
    : { borderRadius: '10px', border: '1px solid #e2e8f0', fontSize: 12 };
  const labelStyle = { color: isDark ? '#f1f5f9' : '#1e293b' };

  return (
    <ResponsiveContainer width="100%" height={220}>
      <LineChart data={data} margin={{ top: 5, right: 16, bottom: 5, left: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
        <XAxis dataKey="date" tick={{ fontSize: 11, fill: isDark ? '#94a3b8' : '#64748b' }} />
        <YAxis tick={{ fontSize: 11, fill: isDark ? '#94a3b8' : '#64748b' }} domain={['dataMin - 2', 'dataMax + 2']} unit="kg" width={48} />
        <Tooltip contentStyle={tooltipStyle} labelStyle={labelStyle} formatter={(v) => [`${v} kg`, 'Weight']} />
        <Line type="monotone" dataKey="weight" stroke={lineColor} strokeWidth={2.5} dot={{ r: 3, fill: lineColor }} activeDot={{ r: 5 }} />
        {weightGoal && (
          <ReferenceLine y={weightGoal.target} stroke="#94a3b8" strokeDasharray="4 4" label={{ value: t('body.goalKg', { kg: weightGoal.target }), position: 'insideTopRight', fontSize: 10, fill: '#94a3b8' }} />
        )}
      </LineChart>
    </ResponsiveContainer>
  );
}
