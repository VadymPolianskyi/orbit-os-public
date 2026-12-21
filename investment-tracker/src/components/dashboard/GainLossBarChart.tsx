import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  Cell, ReferenceLine, ResponsiveContainer,
} from 'recharts';
import type { GainLossByClass } from '../../selectors/portfolioSelectors';
import { formatUSD } from '../../utils/formatters';
import { useTheme } from '../../hooks/useTheme';
import { TooltipBox } from '../shared/ChartTooltip';
import { t } from '../../i18n';
import { assetClassLabel } from '../../utils/labels';

function CustomTooltip({ active, payload, label }: { active?: boolean; payload?: { payload: GainLossByClass }[]; label?: string }) {
  if (!active || !payload?.length) return null;
  const d = payload[0].payload;
  const pct = d.costBasis > 0 ? (d.gainLoss / d.costBasis) * 100 : null;
  const gainColor = d.gainLoss > 10 ? '#059669' : d.gainLoss < -10 ? '#ef4444' : '#94a3b8';
  return (
    <TooltipBox title={label ? assetClassLabel(label) : label}>
      {d.currentValue > 0.01 && <div style={{ marginBottom: 2 }}>{t('dash.held')} <b>{formatUSD(d.currentValue)}</b></div>}
      {d.costBasis > 0.01 && <div style={{ marginBottom: 2 }}>{t('dash.invested')} {formatUSD(d.costBasis)}</div>}
      <div style={{ color: gainColor, fontWeight: 600 }}>
        {d.gainLoss >= 0 ? '+' : ''}{formatUSD(d.gainLoss)}
        {pct !== null && <span style={{ fontWeight: 400, marginLeft: 4 }}>({pct >= 0 ? '+' : ''}{pct.toFixed(1)}%)</span>}
      </div>
    </TooltipBox>
  );
}

export function GainLossBarChart({ data }: { data: GainLossByClass[] }) {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const gridColor = isDark ? '#334155' : '#f1f5f9';
  // #94a3b8/#64748b read fine on a white card but are too dim against the
  // dark-mode card background — axis labels need their own lighter shade there.
  const tickColor = isDark ? '#cbd5e1' : '#94a3b8';
  const categoryTickColor = isDark ? '#e2e8f0' : '#64748b';
  if (data.length === 0) {
    return (
      <div className="h-56 flex items-center justify-center text-slate-400 dark:text-slate-500 text-sm text-center px-6">
        {t('dash.noGainLoss')}
      </div>
    );
  }

  // Sort: largest gain first, largest loss last
  const sorted = [...data].sort((a, b) => b.gainLoss - a.gainLoss);

  const maxAbs = Math.max(...sorted.map((d) => Math.abs(d.gainLoss)), 1);
  const pad = maxAbs * 0.1;
  const domain: [number, number] = [-(maxAbs + pad), maxAbs + pad];

  return (
    <ResponsiveContainer width="100%" height={Math.max(180, sorted.length * 44)}>
      <BarChart data={sorted} layout="vertical" margin={{ top: 4, right: 16, bottom: 0, left: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke={gridColor} horizontal={false} />
        <XAxis
          type="number"
          domain={domain}
          tickFormatter={(v) => `${v < 0 ? '-' : ''}$${(Math.abs(v) / 1000).toFixed(0)}k`}
          tick={{ fontSize: 11, fill: tickColor }}
          axisLine={false}
          tickLine={false}
        />
        <YAxis
          type="category"
          dataKey="assetClass"
          tickFormatter={(v) => assetClassLabel(String(v))}
          tick={{ fontSize: 12, fill: categoryTickColor }}
          axisLine={false}
          tickLine={false}
          width={64}
        />
        <ReferenceLine x={0} stroke="#cbd5e1" strokeWidth={1} />
        <Tooltip content={<CustomTooltip />} />
        <Bar dataKey="gainLoss" radius={[0, 4, 4, 0]} isAnimationActive={false} minPointSize={2}>
          {sorted.map((entry) => (
            <Cell
              key={entry.assetClass}
              fill={entry.gainLoss > 10 ? '#059669' : entry.gainLoss < -10 ? '#ef4444' : '#94a3b8'}
            />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
