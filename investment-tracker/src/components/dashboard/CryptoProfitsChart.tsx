import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell, ReferenceLine, LabelList } from 'recharts';
import type { AssetHolding } from '../../selectors/portfolioSelectors';
import { useTheme } from '../../hooks/useTheme';
import { ChartTooltip } from '../shared/ChartTooltip';
import { t } from '../../i18n';

interface Props {
  holdings: AssetHolding[];
}

export function CryptoProfitsChart({ holdings }: Props) {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  // #94a3b8/#64748b read fine on a white card but are too dim against the
  // dark-mode card background — axis labels need their own lighter shade there.
  const tickColor = isDark ? '#cbd5e1' : '#94a3b8';
  const data = holdings
    .filter((h) => h.costBasis > 0)
    .map((h) => ({ symbol: h.symbol, pct: h.gainLossPct * 100 }))
    .sort((a, b) => b.pct - a.pct);

  if (data.length === 0) {
    return <div className="h-48 flex items-center justify-center text-slate-400 dark:text-slate-500 text-sm">{t('dash.noCostBasis')}</div>;
  }

  const ROW = 28;
  // Every row names itself on its own bar — ticker and % — so nothing depends on an axis that skips labels.
  const barLabel = (props: { x?: number | string; y?: number | string; width?: number | string; height?: number | string; index?: number }) => {
    const { index = 0 } = props;
    const d = data[index];
    if (!d) return null;
    const x = Number(props.x), y = Number(props.y), w = Number(props.width), h = Number(props.height);
    const left = Math.min(x, x + w), right = Math.max(x, x + w), cy = y + h / 2;
    const text = `${d.symbol}  ${d.pct >= 0 ? '+' : '−'}${Math.abs(d.pct).toFixed(1)}%`;
    const fitsInside = right - left > 118;
    // Negative bars hang left of the zero line (their label hugs it, inside); positive ones start at it.
    const inside = d.pct < 0 ? { x: right - 8, anchor: 'end' as const } : { x: left + 8, anchor: 'start' as const };
    const outside = d.pct < 0 ? { x: left - 6, anchor: 'end' as const } : { x: right + 6, anchor: 'start' as const };
    const at = fitsInside ? inside : outside;
    return (
      <text
        x={at.x}
        y={cy}
        textAnchor={at.anchor}
        dominantBaseline="central"
        fontSize={12}
        fontWeight={600}
        fill={fitsInside ? '#fff' : isDark ? '#e2e8f0' : '#334155'}
        stroke={fitsInside ? 'rgba(15,23,42,0.45)' : 'none'}
        strokeWidth={2.5}
        paintOrder="stroke"
        style={{ pointerEvents: 'none' }}
      >
        {text}
      </text>
    );
  };

  return (
    <ResponsiveContainer width="100%" height={Math.max(180, data.length * ROW + 30)}>
      <BarChart
        data={data}
        layout="vertical"
        margin={{ top: 4, right: 120, bottom: 0, left: 120 }}
        barCategoryGap={4}
      >
        <XAxis
          type="number"
          tickFormatter={(v) => `${v.toFixed(0)}%`}
          tick={{ fontSize: 10, fill: tickColor }}
          tickLine={false}
          axisLine={false}
        />
        <YAxis type="category" dataKey="symbol" hide />
        <Tooltip content={<ChartTooltip format={(v) => [`${v.toFixed(2)}%`, 'P&L']} />} />
        <ReferenceLine x={0} stroke="#cbd5e1" />
        <Bar dataKey="pct" radius={[0, 3, 3, 0]} isAnimationActive={false}>
          {data.map((d) => (
            <Cell key={d.symbol} fill={d.pct >= 0 ? '#10b981' : '#ef4444'} />
          ))}
          <LabelList dataKey="pct" content={barLabel} />
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
