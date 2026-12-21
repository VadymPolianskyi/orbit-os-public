import { ComposedChart, Bar, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from 'recharts';
import type { InterestMonthPoint } from '../../selectors/interestSelectors';
import { formatUSD } from '../../utils/formatters';
import { walletColor } from '../../utils/walletColors';
import { useTheme } from '../../hooks/useTheme';
import { ChartTooltip } from '../shared/ChartTooltip';
import { t } from '../../i18n';

interface Props {
  data: InterestMonthPoint[];
  /** Wallets to stack, in legend order. One entry renders a single plain bar. */
  wallets: { id: string; name: string }[];
}

/**
 * Interest per month as stacked bars (one colour per wallet, the same
 * `walletColor` the tabs and Transaction Log badges use) with the running
 * total as a line on its own axis.
 *
 * Both are on one chart on purpose: the bars answer "is it still paying, and
 * how much lately", the line answers "how much has this earned me in total",
 * and reading the second off a bar chart means summing it by eye. The line
 * needs the right-hand axis because a cumulative figure outgrows a single
 * month's credit within a year, and sharing one axis would flatten the bars
 * into nothing.
 */
export function InterestTrendChart({ data, wallets }: Props) {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const tickColor = isDark ? '#cbd5e1' : '#94a3b8';
  const gridColor = isDark ? '#1e293b' : '#f1f5f9';
  const cumulativeColor = isDark ? '#f1f5f9' : '#334155';

  if (data.length === 0) {
    return <div className="h-56 flex items-center justify-center text-slate-400 dark:text-slate-500 text-sm">{t('dash.noInterest')}</div>;
  }

  // Recharts reads flat keys off each datum, so the per-wallet map is spread
  // out here rather than stored flattened — keeping `byWallet` nested is what
  // lets the selector stay a plain, testable shape.
  const rows = data.map((p) => ({
    month: p.month,
    cumulative: p.cumulative,
    ...Object.fromEntries(wallets.map((w) => [w.id, p.byWallet[w.id] ?? 0])),
  }));

  return (
    <ResponsiveContainer width="100%" height={240}>
      <ComposedChart data={rows} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
        <CartesianGrid stroke={gridColor} vertical={false} />
        <XAxis dataKey="month" tick={{ fontSize: 10, fill: tickColor }} tickLine={false} axisLine={false} interval="preserveStartEnd" />
        <YAxis
          yAxisId="monthly"
          tick={{ fontSize: 10, fill: tickColor }}
          tickLine={false}
          axisLine={false}
          width={52}
          tickFormatter={(v) => formatUSD(Number(v))}
        />
        <YAxis
          yAxisId="cumulative"
          orientation="right"
          tick={{ fontSize: 10, fill: tickColor }}
          tickLine={false}
          axisLine={false}
          width={56}
          tickFormatter={(v) => formatUSD(Number(v))}
        />
        <Tooltip content={<ChartTooltip format={(v, name) => [formatUSD(v), name === 'cumulative' ? 'Accumulated' : name]} />} />
        <Legend
          wrapperStyle={{ fontSize: 11 }}
          formatter={(value) => (value === 'cumulative' ? 'Accumulated' : wallets.find((w) => w.id === value)?.name ?? value)}
        />
        {wallets.map((w) => (
          <Bar key={w.id} yAxisId="monthly" dataKey={w.id} stackId="interest" fill={walletColor(w.id)} name={w.name} radius={[2, 2, 0, 0]} />
        ))}
        <Line
          yAxisId="cumulative"
          type="monotone"
          dataKey="cumulative"
          stroke={cumulativeColor}
          strokeWidth={2}
          dot={false}
          isAnimationActive={false}
        />
      </ComposedChart>
    </ResponsiveContainer>
  );
}
