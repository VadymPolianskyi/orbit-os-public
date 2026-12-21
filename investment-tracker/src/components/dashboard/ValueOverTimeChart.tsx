import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import type { ValueOverTimePoint } from '../../selectors/portfolioSelectors';
import { formatUSD } from '../../utils/formatters';
import { formatDateShort } from '../../utils/dateUtils';
import { useTheme } from '../../hooks/useTheme';
import { ChartTooltip } from '../shared/ChartTooltip';
import { t } from '../../i18n';

/**
 * A gap marker carries only a date — `breakSeriesAtGaps` inserts one inside
 * every stretch with no snapshots, and the missing `total` is what makes
 * Recharts lift the pen rather than draw across it.
 */
export type ValueOverTimeSeriesPoint = ValueOverTimePoint | { date: string };

export function ValueOverTimeChart({ data }: { data: ValueOverTimeSeriesPoint[] }) {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const gridColor = isDark ? '#334155' : '#f1f5f9';
  // #94a3b8 (slate-400) reads fine on a white card but is too dim against the
  // dark-mode card background — axis labels need their own lighter shade there.
  const tickColor = isDark ? '#cbd5e1' : '#94a3b8';
  if (data.length === 0) {
    return <div className="h-64 flex items-center justify-center text-slate-400 dark:text-slate-500 text-sm">{t('dash.noHistory')}</div>;
  }
  return (
    <ResponsiveContainer width="100%" height={280}>
      <AreaChart data={data} margin={{ top: 4, right: 8, bottom: 0, left: 8 }}>
        <defs>
          <linearGradient id="valueGradient" x1="0" y1="0" x2="0" y2="1">
            <stop offset="5%" stopColor="#059669" stopOpacity={0.3} />
            <stop offset="95%" stopColor="#059669" stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
        <XAxis dataKey="date" tickFormatter={formatDateShort} tick={{ fontSize: 11, fill: tickColor }} axisLine={false} tickLine={false} />
        <YAxis tickFormatter={(v) => `$${(v / 1000).toFixed(0)}k`} tick={{ fontSize: 11, fill: tickColor }} axisLine={false} tickLine={false} width={48} />
        <Tooltip content={<ChartTooltip labelFormat={(v) => formatDateShort(String(v))} format={(v) => [formatUSD(v), 'Total']} />} />
        <Area type="monotone" dataKey="total" stroke="#059669" strokeWidth={2} fill="url(#valueGradient)" isAnimationActive={false} />
      </AreaChart>
    </ResponsiveContainer>
  );
}
