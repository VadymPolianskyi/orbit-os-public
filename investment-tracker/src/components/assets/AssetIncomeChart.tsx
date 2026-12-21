import { ComposedChart, Bar, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import type { AssetIncomeKind, AssetIncomeMonth } from '../../selectors/assetInsights';
import { formatUSD } from '../../utils/formatters';
import { useTheme } from '../../hooks/useTheme';
import { ChartTooltip } from '../shared/ChartTooltip';
import { INCOME_KIND_COLOR } from '../../utils/incomeKinds';
import { incomeKindLabel, shortMonthTick } from './assetLabels';
import { t } from '../../i18n';

const monthTick = shortMonthTick;

interface Props {
  data: AssetIncomeMonth[];
  kinds: AssetIncomeKind[];
}

/**
 * This asset's payouts per month (bars, stacked by kind) with the running
 * total as a line on its own right-hand axis — the same two-axis reasoning as
 * InterestTrendChart: a cumulative figure outgrows any one month's payment.
 */
export function AssetIncomeChart({ data, kinds }: Props) {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const tickColor = isDark ? '#cbd5e1' : '#94a3b8';
  const gridColor = isDark ? '#1e293b' : '#f1f5f9';
  const cumulativeColor = isDark ? '#f1f5f9' : '#334155';

  return (
    <ResponsiveContainer width="100%" height={220}>
      <ComposedChart data={data} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
        <CartesianGrid stroke={gridColor} vertical={false} />
        <XAxis dataKey="month" tickFormatter={monthTick} tick={{ fontSize: 10, fill: tickColor }} tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={24} />
        <YAxis yAxisId="monthly" tick={{ fontSize: 10, fill: tickColor }} tickLine={false} axisLine={false} width={56} tickFormatter={(v) => formatUSD(Number(v))} />
        <YAxis
          yAxisId="cumulative"
          orientation="right"
          tick={{ fontSize: 10, fill: tickColor }}
          tickLine={false}
          axisLine={false}
          width={60}
          tickFormatter={(v) => formatUSD(Number(v))}
        />
        <Tooltip
          cursor={{ fill: isDark ? 'rgba(148,163,184,0.08)' : 'rgba(148,163,184,0.12)' }}
          content={
            <ChartTooltip
              labelFormat={(l) => monthTick(String(l))}
              format={(v, name) => [formatUSD(v), name === 'cumulative' ? t('assets.income.accumulated') : incomeKindLabel(name)]}
            />
          }
        />
        {kinds.map((k, i) => (
          <Bar
            key={k}
            yAxisId="monthly"
            dataKey={k}
            stackId="income"
            fill={INCOME_KIND_COLOR[k]}
            radius={i === kinds.length - 1 ? [3, 3, 0, 0] : undefined}
            maxBarSize={28}
          />
        ))}
        <Line yAxisId="cumulative" type="monotone" dataKey="cumulative" stroke={cumulativeColor} strokeWidth={2} dot={false} isAnimationActive={false} />
      </ComposedChart>
    </ResponsiveContainer>
  );
}
