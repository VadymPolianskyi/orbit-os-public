import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Legend } from 'recharts';
import type { MonthlyDividendsByInstrumentPoint } from '../../selectors/portfolioSelectors';
import { INSTRUMENT_ORDER, INSTRUMENT_COLORS, INSTRUMENT_LABELS, type InstrumentType } from '../../utils/assetCategories';
import { formatUSD } from '../../utils/formatters';
import { useTheme } from '../../hooks/useTheme';
import { ChartTooltip } from '../shared/ChartTooltip';
import { t } from '../../i18n';

interface Props {
  data: MonthlyDividendsByInstrumentPoint[];
}

/**
 * Same monthly-dividends data as DividendsChart, but stacked by instrument
 * type (Stock/FII/ETF/…) instead of asset class — a Stock-class dividend
 * list is a mix of plain shares and FIIs, and the class-level chart lumps
 * both into one color. This is what actually answers "am I more of a FII or
 * a stock-dividend portfolio".
 */
export function DividendsByInstrumentChart({ data }: Props) {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const tickColor = isDark ? '#cbd5e1' : '#94a3b8';

  const presentInstruments = INSTRUMENT_ORDER.filter((inst) => data.some((d) => Number(d[inst] ?? 0) > 0));
  if (presentInstruments.length === 0) {
    return <div className="h-56 flex items-center justify-center text-slate-400 dark:text-slate-500 text-sm">{t('dash.noDividends')}</div>;
  }

  return (
    <ResponsiveContainer width="100%" height={220}>
      <BarChart data={data} margin={{ top: 4, right: 8, bottom: 0, left: 0 }}>
        <XAxis dataKey="month" tick={{ fontSize: 10, fill: tickColor }} tickLine={false} axisLine={false} interval="preserveStartEnd" />
        <YAxis
          tickFormatter={(v) => `$${v.toFixed(0)}`}
          tick={{ fontSize: 10, fill: tickColor }}
          tickLine={false}
          axisLine={false}
          width={40}
        />
        <Tooltip content={<ChartTooltip order="stack" format={(v, name) => [formatUSD(v), INSTRUMENT_LABELS[name as InstrumentType] ?? name]} />} />
        <Legend wrapperStyle={{ fontSize: 11 }} formatter={(value) => INSTRUMENT_LABELS[value as InstrumentType] ?? value} />
        {presentInstruments.map((inst) => (
          <Bar key={inst} dataKey={inst} stackId="1" fill={INSTRUMENT_COLORS[inst]} isAnimationActive={false} />
        ))}
      </BarChart>
    </ResponsiveContainer>
  );
}
