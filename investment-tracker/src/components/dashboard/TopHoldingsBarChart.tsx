import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import type { TopHolding } from '../../selectors/portfolioSelectors';
import { formatUSD } from '../../utils/formatters';
import { useTheme } from '../../hooks/useTheme';
import { ChartTooltip } from '../shared/ChartTooltip';
import { t } from '../../i18n';

export function TopHoldingsBarChart({ data }: { data: TopHolding[] }) {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const gridColor = isDark ? '#334155' : '#f1f5f9';
  // #94a3b8/#64748b read fine on a white card but are too dim against the
  // dark-mode card background — axis labels need their own lighter shade there.
  const tickColor = isDark ? '#cbd5e1' : '#94a3b8';
  const categoryTickColor = isDark ? '#e2e8f0' : '#64748b';
  if (data.length === 0) {
    return <div className="h-56 flex items-center justify-center text-slate-400 dark:text-slate-500 text-sm">{t('dash.noData')}</div>;
  }
  return (
    <ResponsiveContainer width="100%" height={240}>
      <BarChart data={data} layout="vertical" margin={{ top: 4, right: 16, bottom: 0, left: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke={gridColor} horizontal={false} />
        <XAxis type="number" tickFormatter={(v) => `$${Number.isInteger(v / 1000) ? v / 1000 : (v / 1000).toFixed(1)}k`} tick={{ fontSize: 11, fill: tickColor }} axisLine={false} tickLine={false} />
        <YAxis type="category" dataKey="symbol" tick={{ fontSize: 12, fill: categoryTickColor }} axisLine={false} tickLine={false} width={64} />
        <Tooltip content={<ChartTooltip format={(v, _n, e) => [formatUSD(v), String(e.payload?.assetClass ?? '')]} />} />
        <Bar dataKey="value" fill="#059669" radius={[0, 4, 4, 0]} isAnimationActive={false} />
      </BarChart>
    </ResponsiveContainer>
  );
}
