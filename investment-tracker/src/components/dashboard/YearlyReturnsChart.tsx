import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Cell, ReferenceLine, ResponsiveContainer } from 'recharts';
import type { YearlyReturn } from '../../selectors/returnSelectors';
import { formatUSD } from '../../utils/formatters';
import { useTheme } from '../../hooks/useTheme';
import { TooltipBox } from '../shared/ChartTooltip';
import { t } from '../../i18n';

/** "2026 YTD" (a label the selector builds) shown in the current language. */
const yearLabel = (label: string) => label.replace(/ YTD$/, ` ${t('dash.yr.ytd')}`); // i18n-ignore

function CustomTooltip({ active, payload }: { active?: boolean; payload?: { payload: YearlyReturn }[] }) {
  if (!active || !payload?.length) return null;
  const d = payload[0].payload;
  const gainColor = d.returnPct === null ? '#94a3b8' : d.returnPct > 0 ? '#059669' : d.returnPct < 0 ? '#ef4444' : '#94a3b8';
  const muted = 'inherit';
  return (
    <TooltipBox title={yearLabel(d.label)} minWidth={160}>
      <div style={{ color: gainColor, fontWeight: 600, marginBottom: 4 }}>
        {d.returnPct === null
          ? `${d.profitUSD >= 0 ? '+' : ''}${formatUSD(d.profitUSD)}`
          : <>{d.returnPct >= 0 ? '+' : ''}{d.returnPct.toFixed(1)}%<span style={{ fontWeight: 400, marginLeft: 4 }}>({d.profitUSD >= 0 ? '+' : ''}{formatUSD(d.profitUSD)})</span></>}
      </div>
      <div style={{ color: muted }}>{t('dash.yr.start', { amount: formatUSD(d.startValue) })}</div>
      <div style={{ color: muted }}>{t('dash.yr.end', { amount: formatUSD(d.endValue) })}</div>
      {d.netFlow !== 0 && <div style={{ color: muted }}>{t('dash.yr.netAdded', { amount: formatUSD(d.netFlow) })}</div>}
      {d.returnPct === null && <div style={{ color: muted, marginTop: 4, fontStyle: 'italic' }}>{t('dash.yr.noPct')}</div>}
      {d.isPartial && <div style={{ color: muted, marginTop: 4, fontStyle: 'italic' }}>{t('dash.yr.partial')}</div>}
    </TooltipBox>
  );
}

export function YearlyReturnsChart({ data }: { data: YearlyReturn[] }) {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const gridColor = isDark ? '#334155' : '#f1f5f9';
  // #94a3b8 (slate-400) reads fine on a white card but is too dim against the
  // dark-mode card background — axis labels need their own lighter shade there.
  const tickColor = isDark ? '#cbd5e1' : '#94a3b8';

  if (data.length === 0) {
    return <div className="h-56 flex items-center justify-center text-slate-400 dark:text-slate-500 text-sm text-center px-6">{t('dash.yr.empty')}</div>;
  }

  // Round the bound up to a clean multiple so the auto-generated ticks land on
  // whole percentages rather than values like 49.5709703470%.
  const maxAbs = Math.max(...data.map((d) => Math.abs(d.returnPct ?? 0)), 5);
  const step = maxAbs > 100 ? 50 : maxAbs > 40 ? 20 : maxAbs > 15 ? 10 : 5;
  const bound = Math.ceil((maxAbs * 1.1) / step) * step;
  const domain: [number, number] = [-bound, bound];

  return (
    <ResponsiveContainer width="100%" height={220}>
      <BarChart data={data} margin={{ top: 4, right: 8, bottom: 0, left: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
        <XAxis dataKey="label" tickFormatter={(v) => yearLabel(String(v))} tick={{ fontSize: 11, fill: tickColor }} axisLine={false} tickLine={false} />
        <YAxis
          domain={domain}
          ticks={[-bound, -bound / 2, 0, bound / 2, bound]}
          tickFormatter={(v) => `${Math.round(Number(v))}%`}
          tick={{ fontSize: 11, fill: tickColor }}
          axisLine={false}
          tickLine={false}
          width={44}
        />
        <ReferenceLine y={0} stroke="#cbd5e1" strokeWidth={1} />
        <Tooltip content={<CustomTooltip />} />
        <Bar dataKey={(d: YearlyReturn) => d.returnPct ?? 0} radius={[4, 4, 0, 0]} isAnimationActive={false} minPointSize={2}>
          {data.map((d) => (
            <Cell
              key={d.year}
              fill={d.returnPct === null ? '#94a3b8' : d.returnPct > 0 ? '#10b981' : d.returnPct < 0 ? '#ef4444' : '#94a3b8'}
              fillOpacity={d.isPartial ? 0.55 : 1}
            />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
