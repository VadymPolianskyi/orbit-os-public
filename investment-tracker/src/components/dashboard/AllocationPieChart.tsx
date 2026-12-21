import { useSyncExternalStore } from 'react';
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer } from 'recharts';
import type { ClassAllocation } from '../../selectors/portfolioSelectors';
import { formatUSD } from '../../utils/formatters';
import { useTheme } from '../../hooks/useTheme';
import { useClassColors } from '../../store/classColorStore';
import { ChartTooltip } from '../shared/ChartTooltip';
import { t } from '../../i18n';
import { assetClassLabel } from '../../utils/labels';

// A phone has no room for labels beside the ring; the classes are listed under it instead.
const PHONE = '(max-width: 639px)';
const subscribePhone = (cb: () => void) => {
  const mq = window.matchMedia(PHONE);
  mq.addEventListener('change', cb);
  return () => mq.removeEventListener('change', cb);
};
const isPhone = () => window.matchMedia(PHONE).matches;

export function AllocationPieChart({ data }: { data: ClassAllocation[] }) {
  const phone = useSyncExternalStore(subscribePhone, isPhone, () => false);
  const { theme } = useTheme();
  const COLORS: Record<string, string> = useClassColors();
  const isDark = theme === 'dark';
  if (data.length === 0) {
    return <div className="h-64 flex items-center justify-center text-slate-400 dark:text-slate-500 text-sm">{t('dash.noData')}</div>;
  }
  const sum = data.reduce((s, d) => s + d.value, 0);
  const textColor = isDark ? '#e2e8f0' : '#334155';
  const mutedColor = isDark ? '#94a3b8' : '#64748b';
  // Name, amount and share are drawn beside each slice — no hover or legend needed.
  const renderLabel = (props: { cx?: number; cy?: number; midAngle?: number; outerRadius?: number; payload?: ClassAllocation; value?: number }) => {
    const { cx = 0, cy = 0, midAngle = 0, outerRadius = 100, payload, value = 0 } = props;
    const rad = Math.PI / 180;
    const x = cx + (outerRadius + 14) * Math.cos(-midAngle * rad);
    const y = cy + (outerRadius + 14) * Math.sin(-midAngle * rad);
    const anchor = x > cx ? 'start' : 'end';
    return (
      <text x={x} y={y} textAnchor={anchor} fontSize={12}>
        <tspan x={x} dy="-0.2em" fontWeight={600} fill={textColor}>{payload ? assetClassLabel(payload.assetClass) : ''}</tspan>
        <tspan x={x} dy="1.25em" fill={mutedColor}>{formatUSD(value)} · {sum > 0 ? Math.round((value / sum) * 100) : 0}%</tspan>
      </text>
    );
  };
  if (phone) {
    return (
      <div>
        <ResponsiveContainer width="100%" height={220}>
          <PieChart>
            <Pie data={data} cx="50%" cy="50%" innerRadius={58} outerRadius={100} dataKey="value" nameKey="assetClass" paddingAngle={2} isAnimationActive={false}>
              {data.map((entry) => (
                <Cell key={entry.assetClass} fill={COLORS[entry.assetClass] ?? '#94a3b8'} />
              ))}
            </Pie>
            <Tooltip content={<ChartTooltip format={(v) => formatUSD(v)} />} />
          </PieChart>
        </ResponsiveContainer>
        <ul className="mt-2 space-y-1 text-xs">
          {data.map((d) => (
            <li key={d.assetClass} className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ backgroundColor: COLORS[d.assetClass] ?? '#94a3b8' }} />
              <span className="font-medium text-slate-700 dark:text-slate-200">{assetClassLabel(d.assetClass)}</span>
              <span className="ml-auto tabular-nums text-slate-500 dark:text-slate-400">{sum > 0 ? Math.round((d.value / sum) * 100) : 0}%</span>
              <span className="w-20 text-right tabular-nums text-slate-400 dark:text-slate-500">{formatUSD(d.value)}</span>
            </li>
          ))}
        </ul>
      </div>
    );
  }
  return (
    <ResponsiveContainer width="100%" height={300}>
      <PieChart margin={{ top: 10, right: 10, bottom: 10, left: 10 }}>
        <Pie data={data} cx="50%" cy="50%" innerRadius={60} outerRadius={95} dataKey="value" nameKey="assetClass" paddingAngle={2} isAnimationActive={false} label={renderLabel} labelLine={{ stroke: mutedColor }}>
          {data.map((entry) => (
            <Cell key={entry.assetClass} fill={COLORS[entry.assetClass] ?? '#94a3b8'} />
          ))}
        </Pie>
        <Tooltip content={<ChartTooltip format={(v) => formatUSD(v)} />} />
      </PieChart>
    </ResponsiveContainer>
  );
}
