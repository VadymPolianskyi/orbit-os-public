import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ReferenceLine, ResponsiveContainer } from 'recharts';
import type { AssetPricePoint } from '../../selectors/assetDetailSelectors';
import { formatUSD, formatQuantity } from '../../utils/formatters';
import { formatDateShort } from '../../utils/dateUtils';
import { useTheme } from '../../hooks/useTheme';
import { ChartTooltip } from '../shared/ChartTooltip';
import { t } from '../../i18n';
import { txTypeLabel } from '../../utils/labels';

const DIRECTION_COLOR: Record<AssetPricePoint['direction'], string> = {
  in: '#10b981',
  out: '#ef4444',
  neutral: '#94a3b8',
};

interface DotProps {
  cx?: number;
  cy?: number;
  payload?: AssetPricePoint;
}

function TransactionDot({ cx, cy, payload }: DotProps) {
  if (cx == null || cy == null || !payload) return null;
  return <circle cx={cx} cy={cy} r={5} fill={DIRECTION_COLOR[payload.direction]} stroke="#fff" strokeWidth={1.5} />;
}

interface Props {
  points: AssetPricePoint[];
  /** Current price (live, cached or manual) — drawn as a dashed "Now" line. */
  livePrice?: number;
  /** Average cost of the position — drawn so every dot reads as above/below it. */
  avgCost?: number;
}

export function AssetPriceChart({ points, livePrice, avgCost }: Props) {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const gridColor = isDark ? '#334155' : '#f1f5f9';
  // #94a3b8 (slate-400) reads fine on a white card but is too dim against the
  // dark-mode card background — axis labels need their own lighter shade there.
  const tickColor = isDark ? '#cbd5e1' : '#94a3b8';
  if (points.length === 0) {
    return <div className="h-64 flex items-center justify-center text-slate-400 dark:text-slate-500 text-sm">{t('assets.chart.noTx')}</div>;
  }

  return (
    <div>
      <ResponsiveContainer width="100%" height={280}>
        <LineChart data={points} margin={{ top: 4, right: 16, bottom: 0, left: 8 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
          <XAxis dataKey="date" tickFormatter={formatDateShort} tick={{ fontSize: 11, fill: tickColor }} axisLine={false} tickLine={false} />
          <YAxis
            tickFormatter={(v) => formatUSD(Number(v))}
            tick={{ fontSize: 11, fill: tickColor }}
            axisLine={false}
            tickLine={false}
            width={64}
            domain={[
              (min: number) => Math.min(min, livePrice ?? min, avgCost && avgCost > 0 ? avgCost : min) * 0.95,
              (max: number) => Math.max(max, livePrice ?? max, avgCost ?? max) * 1.05,
            ]}
          />
          <Tooltip
            content={
              <ChartTooltip
                labelFormat={(v) => formatDateShort(String(v))}
                format={(v, _n, item) => {
                  const p = item.payload as unknown as AssetPricePoint;
                  return [`${formatUSD(v)} · ${t('assets.chart.units', { qty: formatQuantity(p.amount) })}`, txTypeLabel(p.transactionType)];
                }}
              />
            }
          />
          {livePrice != null && (
            <ReferenceLine
              y={livePrice}
              stroke="#3b82f6"
              strokeDasharray="4 4"
              label={{ value: t('assets.chart.now', { price: formatUSD(livePrice) }), position: 'insideTopRight', fontSize: 10, fill: '#3b82f6' }}
            />
          )}
          {avgCost != null && avgCost > 0 && (
            <ReferenceLine
              y={avgCost}
              stroke="#f59e0b"
              strokeDasharray="2 4"
              label={{ value: t('assets.chart.avg', { price: formatUSD(avgCost) }), position: 'insideBottomRight', fontSize: 10, fill: '#f59e0b' }}
            />
          )}
          <Line
            type="monotone"
            dataKey="rate"
            stroke="#cbd5e1"
            strokeWidth={2}
            dot={<TransactionDot />}
            activeDot={{ r: 6 }}
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400 mt-1 px-2">
        <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block" /> {t('assets.chart.buyDeposit')}</span>
        <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-red-500 inline-block" /> {t('assets.chart.sellWithdraw')}</span>
        <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-slate-400 inline-block" /> {t('assets.chart.other')}</span>
        {avgCost != null && avgCost > 0 && <span className="flex items-center gap-1.5 ml-auto"><span className="w-3 h-0.5 bg-amber-500 inline-block" /> {t('assets.chart.avgCostShort')}</span>}
        {livePrice != null && <span className={`flex items-center gap-1.5 ${avgCost != null && avgCost > 0 ? '' : 'ml-auto'}`}><span className="w-3 h-0.5 bg-blue-500 inline-block" /> {t('assets.chart.currentPrice')}</span>}
      </div>
    </div>
  );
}
