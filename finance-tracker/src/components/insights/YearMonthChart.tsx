import { ResponsiveContainer, ComposedChart, Bar, Line, XAxis, YAxis, CartesianGrid, Tooltip, ReferenceArea } from 'recharts';
import type { YearMonthPoint } from '../../selectors/yearOverviewSelectors';
import { formatBRL, monthNameFull } from '../../utils/formatters';
import { useChartTheme, kAxis } from './chartTheme';
import { ChartTooltipCard } from './ChartTooltipCard';
import { t } from '../../i18n';

interface Props {
  data: YearMonthPoint[];
  onSelectMonth: (month: number) => void;
}

const BAR = 22;

/**
 * Month by month: what was spent (blue) drawn over what was planned (ghost bar
 * of the same width, so a blue bar falling short of it is spending under plan,
 * and one poking above it went over), with salary as a line on the same axis.
 * Clicking a month opens it in the Mensal tab.
 */
export function YearMonthChart({ data, onSelectMonth }: Props) {
  const ct = useChartTheme();
  const current = data.find((p) => p.phase === 'current');
  const chartData = data.map((p) => ({
    ...p,
    plannedR: p.planned / 100,
    spentR: p.phase === 'future' ? null : p.spent / 100,
    salaryR: p.salary / 100,
  }));

  return (
    <ResponsiveContainer width="100%" height={300}>
      <ComposedChart
        data={chartData}
        margin={{ top: 8, right: 8, bottom: 0, left: 8 }}
        barGap={-BAR}
        onClick={(s) => {
          const i = s?.activeTooltipIndex;
          if (i !== undefined && i !== null) onSelectMonth(Number(i) + 1);
        }}
        style={{ cursor: 'pointer' }}
      >
        <CartesianGrid stroke={ct.grid} vertical={false} />
        {current && (
          <ReferenceArea x1={current.label} x2={current.label} fill={ct.spent} fillOpacity={ct.isDark ? 0.1 : 0.06} strokeOpacity={0} />
        )}
        <XAxis
          dataKey="label"
          tick={(props) => {
            const p = data[Number(props.index)];
            const isCurrent = p?.phase === 'current';
            return (
              <text x={props.x} y={Number(props.y) + 12} textAnchor="middle" fontSize={12} fontWeight={isCurrent ? 700 : 400} fill={isCurrent ? ct.spent : ct.tick}>
                {p?.label}
              </text>
            );
          }}
          axisLine={{ stroke: ct.axis }}
          tickLine={false}
        />
        <YAxis tickFormatter={kAxis} tick={{ fontSize: 11, fill: ct.tick }} axisLine={false} tickLine={false} width={52} />
        <Tooltip
          cursor={{ fill: ct.cursor }}
          content={({ active, payload }) => {
            if (!active || !payload?.length) return null;
            const p = payload[0].payload as YearMonthPoint;
            const future = p.phase === 'future';
            const diff = p.spent - p.planned;
            return (
              <ChartTooltipCard
                title={`${monthNameFull(p.monthNum)}${p.phase === 'current' ? ' · em andamento' : future ? ' · previsto' : ''}`}
                rows={[
                  { label: t('budgetA.year.salary'), value: formatBRL(p.salary), swatch: ct.salary },
                  { label: t('budgetA.md.planned'), value: formatBRL(p.planned), swatch: ct.plannedGhost },
                  ...(future
                    ? []
                    : [
                        { label: t('insights.ym.spent'), value: formatBRL(p.spent), swatch: ct.spent, emphasis: true },
                        {
                          label: diff > 0 ? t('insights.ym.above') : t('insights.ym.below'),
                          value: formatBRL(Math.abs(diff)),
                          tone: diff > 0 ? ('negative' as const) : ('positive' as const),
                        },
                        { label: t('flow.kpiSaved'), value: formatBRL(p.saved) },
                      ]),
                  {
                    label: future ? t('insights.ym.leftExp') : t('dash.left'),
                    value: `${p.resto >= 0 ? '+' : '−'}${formatBRL(Math.abs(p.resto))}`,
                    tone: p.resto >= 0 ? 'positive' : 'negative',
                    emphasis: true,
                  },
                ]}
                footer={t('insights.yr.clickMonth')}
              />
            );
          }}
        />
        <Bar dataKey="plannedR" name={t('budgetA.md.planned')} fill={ct.plannedGhost} barSize={BAR} radius={[4, 4, 0, 0]} isAnimationActive={false} />
        <Bar dataKey="spentR" name={t('insights.ym.spent')} fill={ct.spent} barSize={BAR} radius={[4, 4, 0, 0]} isAnimationActive={false} />
        <Line dataKey="salaryR" name={t('budgetA.year.salary')} stroke={ct.salary} strokeWidth={2} dot={{ r: 3, strokeWidth: 0, fill: ct.salary }} activeDot={{ r: 5 }} isAnimationActive={false} />
      </ComposedChart>
    </ResponsiveContainer>
  );
}
