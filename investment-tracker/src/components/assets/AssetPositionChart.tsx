import { ComposedChart, Area, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import type { PositionPoint } from '../../selectors/assetInsights';
import { formatUSD, formatQuantity } from '../../utils/formatters';
import { formatDateShort } from '../../utils/dateUtils';
import { useTheme } from '../../hooks/useTheme';
import { ChartTooltip } from '../shared/ChartTooltip';
import { t } from '../../i18n';

interface Props {
  points: PositionPoint[];
  today: string;
}

/**
 * Units held over time (stepped area — the position only changes on a
 * transaction) with the running average cost on its own axis, so you can see
 * whether each top-up raised or lowered the price you are in at.
 */
export function AssetPositionChart({ points, today }: Props) {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const tickColor = isDark ? '#cbd5e1' : '#94a3b8';
  const gridColor = isDark ? '#1e293b' : '#f1f5f9';

  if (points.length === 0) {
    return <div className="h-64 flex items-center justify-center text-slate-400 dark:text-slate-500 text-sm">{t('assets.chart.noTx')}</div>;
  }
  // Carry the last state to today, so the step reaches the present instead of
  // ending at the last trade.
  const last = points[points.length - 1];
  // Numeric time axis: a step's width must be how long the position lasted,
  // not one slot per trade.
  const data = (last.date < today ? [...points, { ...last, date: today }] : points).map((p) => ({ ...p, t: Date.parse(`${p.date}T12:00:00`) }));
  const tickDate = (v: number) => {
    const d = new Date(v);
    return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getFullYear()).slice(2)}`;
  };
  const hasAvg = data.some((p) => p.avgCost !== null);

  return (
    <div>
      <ResponsiveContainer width="100%" height={260}>
        <ComposedChart data={data} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
          <defs>
            <linearGradient id="qtyFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#10b981" stopOpacity={0.35} />
              <stop offset="100%" stopColor="#10b981" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke={gridColor} vertical={false} />
          <XAxis
            dataKey="t"
            type="number"
            scale="time"
            domain={['dataMin', 'dataMax']}
            tickFormatter={tickDate}
            tick={{ fontSize: 10, fill: tickColor }}
            tickLine={false}
            axisLine={false}
            minTickGap={32}
          />
          <YAxis yAxisId="qty" tick={{ fontSize: 10, fill: tickColor }} tickLine={false} axisLine={false} width={56} tickFormatter={(v) => formatQuantity(Number(v), 0)} />
          {hasAvg && (
            <YAxis
              yAxisId="avg"
              orientation="right"
              tick={{ fontSize: 10, fill: tickColor }}
              tickLine={false}
              axisLine={false}
              width={60}
              domain={['auto', 'auto']}
              tickFormatter={(v) => formatUSD(Number(v))}
            />
          )}
          <Tooltip
            content={
              <ChartTooltip
                labelFormat={(l) => formatDateShort(new Date(Number(l)).toISOString().slice(0, 10))}
                format={(v, name) => (name === 'quantity' ? [formatQuantity(v), t('assets.chart.unitsHeld')] : [formatUSD(v), t('assets.chart.avgCostShort')])}
              />
            }
          />
          <Area yAxisId="qty" type="stepAfter" dataKey="quantity" stroke="#10b981" strokeWidth={2} fill="url(#qtyFill)" isAnimationActive={false} />
          {hasAvg && (
            <Line yAxisId="avg" type="stepAfter" dataKey="avgCost" stroke="#f59e0b" strokeWidth={1.5} strokeDasharray="4 3" dot={false} connectNulls isAnimationActive={false} />
          )}
        </ComposedChart>
      </ResponsiveContainer>
      <div className="flex items-center gap-4 text-xs text-slate-500 dark:text-slate-400 mt-1 px-2">
        <span className="flex items-center gap-1.5"><span className="w-3 h-2 rounded-sm bg-emerald-500/60 inline-block" /> {t('assets.chart.unitsHeld')}</span>
        {hasAvg && <span className="flex items-center gap-1.5"><span className="w-3 h-0.5 bg-amber-500 inline-block" /> {t('assets.chart.avgCost')}</span>}
      </div>
    </div>
  );
}
