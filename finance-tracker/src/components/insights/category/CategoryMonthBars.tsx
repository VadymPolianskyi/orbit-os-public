import { ResponsiveContainer, ComposedChart, Bar, Line, XAxis, YAxis, CartesianGrid, Tooltip, ReferenceLine, ReferenceArea } from 'recharts';
import { formatBRL, monthNameFull } from '../../../utils/formatters';
import { useChartTheme } from '../chartTheme';
import { ChartTooltipCard } from '../ChartTooltipCard';
import { stackOpacity } from './stackStyle';
import type { SeriesPoint } from '../../../selectors/categoryDeepDiveSelectors';
import { t } from '../../../i18n';

export interface SubSeries {
  subKey: string;
  label: string;
}

interface Props {
  series: SeriesPoint[];
  /** Subcategories to stack, biggest first; everything else folds into "Outras". */
  stacks: SubSeries[];
  color: string;
  average: number;
  highlightSlot: number | null;
  onSelectSlot: (slot: number) => void;
}

const OTHER = '__other';

// kAxis rounds to whole thousands, which on a small range prints 1.350 as
// "R$1k" right above "R$900"; keep one decimal until the scale doesn't need it.
// i18n-ignore-next: money axis labels, same in both languages
function axisTick(v: number): string {
  if (Math.abs(v) < 1000) return `R$${Math.round(v)}`;
  const k = v / 1000;
  // i18n-ignore
  if (Math.abs(k) >= 10 || Number.isInteger(k)) return `R$${Math.round(k)}k`;
  // i18n-ignore
  return `R$${k.toFixed(1).replace('.', ',')}k`;
}

/** Month-by-month spending stacked by subcategory, with the average and the plan. */
export function CategoryMonthBars({ series, stacks, color, average, highlightSlot, onSelectSlot }: Props) {
  const ct = useChartTheme();
  const shown = new Set(stacks.map((s) => s.subKey));
  const hasPlan = series.some((p) => p.planned > 0);
  const data = series.map((p) => {
    const row: Record<string, number | string | null> = { label: p.label, total: p.total / 100, planned: hasPlan ? p.planned / 100 : null };
    let other = 0;
    for (const [k, v] of Object.entries(p.bySub)) {
      if (shown.has(k)) row[k] = v / 100;
      else other += v;
    }
    row[OTHER] = other / 100;
    return row;
  });
  const anyOther = data.some((r) => Number(r[OTHER]) > 0);
  const highlighted = highlightSlot !== null ? series[highlightSlot] : null;
  // Recharts keys every row by its label, and a 24-month window repeats them.
  const labelOf = (i: number) => `${series[i].label}${series.length > 12 ? `/${String(series[i].year).slice(2)}` : ''}`;
  data.forEach((r, i) => (r.label = labelOf(i)));

  return (
    <ResponsiveContainer width="100%" height={280}>
      <ComposedChart
        stackOffset="sign"
        data={data}
        margin={{ top: 8, right: 40, bottom: 0, left: 4 }}
        onClick={(s) => {
          const i = s?.activeTooltipIndex;
          if (i !== undefined && i !== null) onSelectSlot(Number(i));
        }}
        style={{ cursor: 'pointer', outline: 'none' }}
        accessibilityLayer={false}
      >
        <CartesianGrid stroke={ct.grid} vertical={false} />
        {highlighted && highlightSlot !== null && (
          <ReferenceArea x1={labelOf(highlightSlot)} x2={labelOf(highlightSlot)} fill={color} fillOpacity={ct.isDark ? 0.12 : 0.08} strokeOpacity={0} />
        )}
        <XAxis dataKey="label" tick={{ fontSize: 11, fill: ct.tick }} axisLine={{ stroke: ct.axis }} tickLine={false} interval={0} />
        <YAxis tickFormatter={axisTick} tick={{ fontSize: 11, fill: ct.tick }} axisLine={false} tickLine={false} width={52} />
        <Tooltip
          cursor={{ fill: ct.cursor }}
          content={({ active, payload, label }) => {
            if (!active || !payload?.length) return null;
            const i = data.findIndex((r) => r.label === label);
            const p = series[i];
            if (!p) return null;
            const subs = Object.entries(p.bySub).sort((a, b) => b[1] - a[1]);
            return (
              <ChartTooltipCard
                title={`${monthNameFull(p.month)} ${p.year}`}
                rows={[
                  ...subs.slice(0, 6).map(([k, v]) => {
                    const idx = stacks.findIndex((s) => s.subKey === k);
                    return {
                      label: idx >= 0 ? stacks[idx].label : (stacks.length ? t('flow.othersPlain') : t('flow.kpiSpent')),
                      value: formatBRL(v),
                      swatch: idx >= 0 ? color : ct.other,
                    };
                  }),
                  { label: t('budgetA.year.total'), value: formatBRL(p.total), emphasis: true },
                  ...(p.planned > 0 ? [{ label: t('budgetA.md.planned'), value: formatBRL(p.planned), tone: 'muted' as const }] : []),
                  ...(average > 0
                    ? [{
                        label: p.total >= average ? t('insights.bars.aboveAvg') : t('insights.bars.belowAvg'),
                        value: formatBRL(Math.abs(p.total - average)),
                        tone: p.total > average ? ('negative' as const) : ('positive' as const),
                      }]
                    : []),
                ]}
                footer={t('insights.bars.footer', { count: p.count })}
              />
            );
          }}
        />
        {stacks.map((s, i) => (
          <Bar key={s.subKey} dataKey={s.subKey} stackId="m" fill={color} fillOpacity={stackOpacity(i)} isAnimationActive={false} maxBarSize={44} />
        ))}
        {anyOther && <Bar dataKey={OTHER} stackId="m" fill={ct.other} isAnimationActive={false} maxBarSize={44} />}
        {average > 0 && (
          <ReferenceLine
            y={average / 100}
            stroke={ct.tick}
            strokeDasharray="4 4"
            label={{ value: t('insights.avgWord'), position: 'right', fill: ct.tick, fontSize: 10 }}
          />
        )}
        {hasPlan && (
          <Line dataKey="planned" stroke={ct.salary} strokeWidth={2} strokeDasharray="5 3" dot={{ r: 2.5, strokeWidth: 0, fill: ct.salary }} isAnimationActive={false} />
        )}
      </ComposedChart>
    </ResponsiveContainer>
  );
}
