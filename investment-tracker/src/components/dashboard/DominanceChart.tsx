import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, Legend, ReferenceDot } from 'recharts';
import type { StackedTimelinePoint } from '../../selectors/portfolioSelectors';
import { ALL_CLASSES } from '../../utils/classColors';
import { useClassColors } from '../../store/classColorStore';
import { bandLabels } from '../../utils/bandLabels';
import { endLabels } from '../../utils/endLabels';
import { formatDateShort } from '../../utils/dateUtils';
import { useTheme } from '../../hooks/useTheme';

interface Props {
  data: StackedTimelinePoint[];
}

import { ClassTooltip } from './ClassTooltip';
import { bandLabelContent, endLabelContent } from './bandLabelContent';
import { t } from '../../i18n';
import { assetClassLabel } from '../../utils/labels';

export function DominanceChart({ data }: Props) {
  const { theme } = useTheme();
  const colors = useClassColors();
  const isDark = theme === 'dark';
  // #94a3b8 (slate-400) reads fine on a white card but is too dim against the
  // dark-mode card background — axis labels need their own lighter shade there.
  const tickColor = isDark ? '#cbd5e1' : '#94a3b8';
  if (data.length === 0) {
    return <div className="h-56 flex items-center justify-center text-slate-400 dark:text-slate-500 text-sm">{t('dash.noSnapshots')}</div>;
  }

  // Normalise each day to 100 %
  const normalised = data.map((d) => {
    const total = ALL_CLASSES.reduce((s, cls) => s + (d[cls] ?? 0), 0);
    if (total === 0) return { date: d.date };
    const row: Record<string, number | string> = { date: d.date };
    for (const cls of ALL_CLASSES) {
      row[cls] = ((d[cls] ?? 0) / total) * 100;
    }
    return row;
  });

  const step = Math.max(1, Math.floor(normalised.length / 300));
  const sampled = normalised.filter((_, i) => i % step === 0 || i === normalised.length - 1);

  const presentClasses = ALL_CLASSES.filter((cls) =>
    data.some((d) => (d[cls] ?? 0) > 0)
  );

  const labels = bandLabels(sampled as { date: string }[], presentClasses, (d, cls) => Number((d as Record<string, number | string>)[cls] ?? 0), 100, 166, 14, [0.84, 0.94]);

  // Positions use the last day's raw figures (the chart itself is normalised to 100%).
  const lastRaw = data[data.length - 1];
  const lastDate = String((sampled[sampled.length - 1] as { date: string }).date);
  const rawUsd = (cls: string) => (lastRaw[cls as keyof typeof lastRaw] as number | undefined) ?? 0;
  const lastTotal = presentClasses.reduce((sum, cls) => sum + rawUsd(cls), 0);
  // Positions are laid out in the chart's own units (percent); the USD figure rides along from the raw row.
  const ends = endLabels(presentClasses, (cls) => (lastTotal > 0 ? (rawUsd(cls) / lastTotal) * 100 : 0), 100, 166)
    .map((l) => ({ ...l, usd: rawUsd(l.cls) }));
  const named = new Set(labels.map((l) => l.cls));

  return (
    <ResponsiveContainer width="100%" height={200}>
      <AreaChart data={sampled} margin={{ top: 4, right: 104, bottom: 0, left: 0 }}>
        <XAxis
          dataKey="date"
          tickFormatter={formatDateShort}
          tick={{ fontSize: 10, fill: tickColor }}
          tickLine={false}
          axisLine={false}
          interval="preserveStartEnd"
        />
        <YAxis
          tickFormatter={(v) => `${v.toFixed(0)}%`}
          tick={{ fontSize: 10, fill: tickColor }}
          tickLine={false}
          axisLine={false}
          domain={[0, 100]}
          width={36}
        />
        <Tooltip content={<ClassTooltip format={(v) => `${v.toFixed(1)}%`} />} />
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
          <ReferenceDot key={`end-${l.cls}`} x={lastDate} y={l.y} r={0} ifOverflow="visible" label={endLabelContent(named.has(l.cls) ? `${Math.round(l.share * 100)}%` : `${assetClassLabel(l.cls)} ${Math.round(l.share * 100)}%`, colors[l.cls as keyof typeof colors])} />
        ))}
      </AreaChart>
    </ResponsiveContainer>
  );
}
