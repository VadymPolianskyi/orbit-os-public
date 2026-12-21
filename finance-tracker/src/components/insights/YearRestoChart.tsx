import { ResponsiveContainer, BarChart, Bar, Cell, XAxis, YAxis, CartesianGrid, Tooltip, ReferenceLine } from 'recharts';
import type { YearMonthPoint } from '../../selectors/yearOverviewSelectors';
import { formatBRL, monthNameFull } from '../../utils/formatters';
import { useChartTheme, kAxis } from './chartTheme';
import { ChartTooltipCard } from './ChartTooltipCard';
import { t } from '../../i18n';

interface Props {
  data: YearMonthPoint[];
  onSelectMonth: (month: number) => void;
}

/**
 * What was left each month after spending and saving — above the line is money
 * that stayed, below it a month that ate into reserves. Months that haven't
 * happened yet are the plan, drawn faint. Replaces "Salário vs Gastos", which
 * put two bars side by side and left the subtraction to the reader.
 */
export function YearRestoChart({ data, onSelectMonth }: Props) {
  const ct = useChartTheme();
  const chartData = data.map((p) => ({ ...p, restoR: p.resto / 100 }));
  return (
    <ResponsiveContainer width="100%" height={220}>
      <BarChart
        data={chartData}
        margin={{ top: 8, right: 8, bottom: 0, left: 8 }}
        onClick={(s) => {
          const i = s?.activeTooltipIndex;
          if (i !== undefined && i !== null) onSelectMonth(Number(i) + 1);
        }}
        style={{ cursor: 'pointer' }}
      >
        <CartesianGrid stroke={ct.grid} vertical={false} />
        <XAxis dataKey="label" tick={{ fontSize: 12, fill: ct.tick }} axisLine={false} tickLine={false} />
        <YAxis tickFormatter={kAxis} tick={{ fontSize: 11, fill: ct.tick }} axisLine={false} tickLine={false} width={52} />
        <ReferenceLine y={0} stroke={ct.axis} />
        <Tooltip
          cursor={{ fill: ct.cursor }}
          content={({ active, payload }) => {
            if (!active || !payload?.length) return null;
            const p = payload[0].payload as YearMonthPoint;
            const future = p.phase === 'future';
            return (
              <ChartTooltipCard
                title={`${monthNameFull(p.monthNum)}${future ? ' · previsto' : p.phase === 'current' ? ' · em andamento' : ''}`}
                rows={[
                  { label: t('budgetA.year.salary'), value: formatBRL(p.salary) },
                  { label: future ? t('insights.yr.spendingExp') : t('budgetA.year.spending'), value: `−${formatBRL(future ? p.planned : p.spent)}` },
                  ...(future ? [] : [{ label: t('flow.kpiSaved'), value: `−${formatBRL(p.saved)}` }]),
                  {
                    label: t('dash.left'),
                    value: `${p.resto >= 0 ? '+' : '−'}${formatBRL(Math.abs(p.resto))}`,
                    tone: p.resto >= 0 ? 'positive' : 'negative',
                    emphasis: true,
                  },
                ]}
                footer={p.phase === 'current' ? t('insights.yr.openBills') : t('insights.yr.clickMonth')}
              />
            );
          }}
        />
        <Bar dataKey="restoR" radius={[4, 4, 4, 4]} maxBarSize={28} isAnimationActive={false}>
          {chartData.map((p) => (
            <Cell
              key={p.monthNum}
              fill={p.resto >= 0 ? ct.positive : ct.negative}
              fillOpacity={p.phase === 'future' ? 0.3 : 1}
            />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
