import { ResponsiveContainer, BarChart, Bar, Cell, XAxis, YAxis, CartesianGrid, Tooltip, ReferenceLine } from 'recharts';
import type { WaterfallStep } from '../../selectors/moneyFlowSelectors';
import { formatBRL, formatPercent } from '../../utils/formatters';
import { useChartTheme, kAxis } from '../insights/chartTheme';
import { ChartTooltipCard } from '../insights/ChartTooltipCard';
import { t } from '../../i18n';

interface Props {
  steps: WaterfallStep[];
  animKey: string;
  onSelectCategory?: (categoryId: string) => void;
}

/**
 * Entradas on the left, each big category and Poupança stepping down from it,
 * ending at what's left — or below zero when the period ate into reserves.
 */
export function MoneyWaterfall({ steps, animKey, onSelectCategory }: Props) {
  const ct = useChartTheme();
  const start = steps[0]?.value ?? 0;
  if (start <= 0 && steps.length <= 2) {
    return <div className="h-48 flex items-center justify-center text-sm text-slate-400 dark:text-slate-500">{t('flow.noInflows')}</div>;
  }
  const data = steps.map((s) => ({ ...s, range: [s.low / 100, s.high / 100] as [number, number], short: s.label.replace(/^\p{Extended_Pictographic}\s*/u, '') }));
  return (
    <ResponsiveContainer width="100%" height={280}>
      <BarChart
        key={animKey}
        data={data}
        margin={{ top: 8, right: 8, bottom: 0, left: 8 }}
        onClick={(s) => {
          const i = s?.activeTooltipIndex;
          if (i === undefined || i === null) return;
          const step = steps[Number(i)];
          if (step?.categoryId) onSelectCategory?.(step.categoryId);
        }}
      >
        <CartesianGrid stroke={ct.grid} vertical={false} />
        <XAxis dataKey="short" tick={{ fontSize: 10, fill: ct.tick }} axisLine={false} tickLine={false} interval={0} angle={-25} textAnchor="end" height={54} />
        <YAxis tickFormatter={kAxis} tick={{ fontSize: 11, fill: ct.tick }} axisLine={false} tickLine={false} width={52} />
        <ReferenceLine y={0} stroke={ct.axis} />
        <Tooltip
          cursor={{ fill: ct.cursor }}
          content={({ active, payload }) => {
            if (!active || !payload?.length) return null;
            const s = payload[0].payload as WaterfallStep;
            const after = s.kind === 'down' ? s.low : null;
            return (
              <ChartTooltipCard
                title={s.label}
                rows={[
                  {
                    label: s.kind === 'down' ? t('flow.wentOut') : s.kind === 'start' ? t('flow.kpiIn') : s.kind === 'end' ? t('flow.kpiLeft') : t('flow.deficit'),
                    value: formatBRL(Math.abs(s.value)),
                    swatch: s.color,
                    emphasis: true,
                    tone: s.kind === 'end' ? 'positive' : s.kind === 'overshoot' ? 'negative' : undefined,
                  },
                  ...(s.kind !== 'start' ? [{ label: t('flow.pctOfInflows'), value: formatPercent(Math.abs(s.value), start), tone: 'muted' as const }] : []),
                  ...(after !== null ? [{ label: t('flow.leftAfter'), value: formatBRL(after), tone: after >= 0 ? ('muted' as const) : ('negative' as const) }] : []),
                ]}
                footer={s.categoryId && onSelectCategory ? t('flow.clickSubs') : undefined}
              />
            );
          }}
        />
        <Bar dataKey="range" radius={[6, 6, 6, 6]} animationDuration={900} animationEasing="ease-out" style={{ cursor: onSelectCategory ? 'pointer' : 'default' }}>
          {data.map((s) => (
            <Cell key={s.id} fill={s.color} fillOpacity={s.kind === 'down' ? 0.85 : 1} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
