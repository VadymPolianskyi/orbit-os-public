import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, Legend, ReferenceDot } from 'recharts';
import type { StackedTimelinePoint } from '../../selectors/portfolioSelectors';
import type { AssetClass } from '../../types';
import { ALL_CLASSES } from '../../utils/classColors';
import { useClassColors } from '../../store/classColorStore';
import { bandLabels } from '../../utils/bandLabels';
import { endLabels } from '../../utils/endLabels';
import { formatUSD } from '../../utils/formatters';
import { formatDateShort } from '../../utils/dateUtils';
import { useTheme } from '../../hooks/useTheme';

interface Props {
  // A gap marker from `breakSeriesAtGaps` carries only a date; the missing
  // per-class keys are what make Recharts break the bands there instead of
  // drawing straight across a stretch nothing was recorded for.
  data: (StackedTimelinePoint | { date: string })[];
}

function tickDate(d: string) {
  return formatDateShort(d);
}

import { ClassTooltip } from './ClassTooltip';
import { bandLabelContent, endLabelContent } from './bandLabelContent';
import { t } from '../../i18n';
import { assetClassLabel } from '../../utils/labels';

export function StackedTimelineChart({ data }: Props) {
  const { theme } = useTheme();
  const colors = useClassColors();
  const isDark = theme === 'dark';
  // #94a3b8 (slate-400) reads fine on a white card but is too dim against the
  // dark-mode card background — axis labels need their own lighter shade there.
  const tickColor = isDark ? '#cbd5e1' : '#94a3b8';
  if (data.length === 0) {
    return <div className="h-56 flex items-center justify-center text-slate-400 dark:text-slate-500 text-sm">{t('dash.noSnapshots')}</div>;
  }

  // Sample to at most ~300 points to keep render fast
  // A gap marker has no class keys at all — that is how it breaks the bands —
  // so it must survive down-sampling, or the break silently disappears on a
  // long series.
  const isGapMarker = (d: Props['data'][number]) => ALL_CLASSES.every((cls) => !(cls in d));
  const step = Math.max(1, Math.floor(data.length / 300));
  const sampled = data.filter((d, i) => i % step === 0 || i === data.length - 1 || isGapMarker(d));

  const valueOf = (d: Props['data'][number], cls: AssetClass) => (cls in d ? ((d as StackedTimelinePoint)[cls] as number) ?? 0 : 0);
  const presentClasses = ALL_CLASSES.filter((cls) => data.some((d) => valueOf(d, cls) > 0));

  const stackMax = Math.max(...sampled.map((d) => presentClasses.reduce((s, cls) => s + valueOf(d, cls), 0)));
  // Plot area ≈ chart height − top margin − x-axis; names go where a band is thick enough to hold one.
  const labels = bandLabels(sampled, presentClasses, (d, cls) => valueOf(d, cls as AssetClass), stackMax * 1.15, 206, 14, [0.84, 0.94]);

  const named = new Set(labels.map((l) => l.cls));
  // Current value of each class, written just past the right edge of its band.
  const last = sampled[sampled.length - 1];
  const ends = endLabels(presentClasses, (cls) => valueOf(last, cls as AssetClass), stackMax * 1.15, 206);
  const fmt = (v: number) => `$${Math.round(v).toLocaleString('en-US')}`;

  return (
    <ResponsiveContainer width="100%" height={240}>
      <AreaChart data={sampled} margin={{ top: 4, right: 104, bottom: 0, left: 0 }}>
        <XAxis
          dataKey="date"
          tickFormatter={tickDate}
          tick={{ fontSize: 10, fill: tickColor }}
          tickLine={false}
          axisLine={false}
          interval="preserveStartEnd"
        />
        <YAxis
          tickFormatter={(v) => `$${(v / 1000).toFixed(0)}k`}
          tick={{ fontSize: 10, fill: tickColor }}
          tickLine={false}
          axisLine={false}
          width={44}
        />
        <Tooltip content={<ClassTooltip format={(v) => formatUSD(v)} />} />
        <Legend wrapperStyle={{ fontSize: 11 }} />
        {presentClasses.map((cls) => (
          <Area
            key={cls}
            type="monotone"
            dataKey={cls}
            name={assetClassLabel(cls)}
            stackId="1"
            stroke={colors[cls]}
            fill={colors[cls]}
            fillOpacity={0.85}
            isAnimationActive={false}
          />
        ))}
        {labels.map((l) => (
          <ReferenceDot key={l.cls} x={l.x} y={l.y} r={0} ifOverflow="visible" label={bandLabelContent(assetClassLabel(l.cls))} />
        ))}
        {ends.map((l) => (
          <ReferenceDot key={`end-${l.cls}`} x={last.date} y={l.y} r={0} ifOverflow="visible" label={endLabelContent(named.has(l.cls) ? fmt(l.usd) : `${assetClassLabel(l.cls)} ${fmt(l.usd)}`, colors[l.cls as AssetClass])} />
        ))}
      </AreaChart>
    </ResponsiveContainer>
  );
}
