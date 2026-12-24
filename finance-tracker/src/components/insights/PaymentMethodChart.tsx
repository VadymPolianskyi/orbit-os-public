import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { formatBRL, monthName, monthNameFull } from '../../utils/formatters';
import { useChartTheme, kAxis } from './chartTheme';
import { ChartTooltipCard } from './ChartTooltipCard';
import { paymentMethodColors, PAYMENT_METHOD_LABEL } from './paymentMethodColors';
import type { MonthPaymentSplit } from '../../selectors/quickExpenseSelectors';
import { t } from '../../i18n';

const SERIES = ['cash', 'card', 'installments'] as const;

interface Props {
  rows: MonthPaymentSplit[];
  year: number;
  title: string;
  /** Highlighted month (the one in the page header). */
  month?: number;
}

/**
 * Ad-hoc spending per month, stacked by how it was paid. A parcelado purchase
 * counts in full in the month it was bought — this is "what did I buy on
 * credit", not "what hit the fatura" (that's Pagamentos → Cartões).
 */
export function PaymentMethodChart({ rows, year, title, month }: Props) {
  const ct = useChartTheme();
  const colors = paymentMethodColors(ct.isDark);
  const data = rows.map((r) => ({
    ...r,
    label: monthName(r.month),
    cashR: r.cash / 100,
    cardR: r.card / 100,
    installmentsR: r.installments / 100,
  }));
  const yearTotal = rows.reduce((s, r) => s + r.cash + r.card + r.installments, 0);
  const yearCredit = rows.reduce((s, r) => s + r.card + r.installments, 0);

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-4 shadow-sm mb-6">
      <div className="flex items-start justify-between gap-3 mb-3 flex-wrap">
        <div>
          <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200">{title}</h3>
          {yearTotal > 0 && (
            <p className="text-xs text-slate-400 dark:text-slate-500 mt-0.5">
              {t('insights.pm.summary', { amount: formatBRL(yearCredit), year, pct: Math.round((yearCredit / yearTotal) * 100) })}
            </p>
          )}
        </div>
        <div className="flex flex-wrap gap-x-3 gap-y-1 justify-end">
          {SERIES.map((k) => (
            <span key={k} className="flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
              <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: colors[k] }} />
              {t(PAYMENT_METHOD_LABEL[k])}
            </span>
          ))}
        </div>
      </div>
      {yearTotal === 0 ? (
        <div className="flex items-center justify-center h-32 text-slate-400 dark:text-slate-500 text-sm">
          {t('insights.pm.empty', { year })}
        </div>
      ) : (
        <ResponsiveContainer width="100%" height={220}>
          <BarChart data={data} stackOffset="sign" margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
            <CartesianGrid stroke={ct.grid} vertical={false} />
            <XAxis
              dataKey="label"
              tick={({ x, y, payload, index }) => (
                <text
                  x={x}
                  y={Number(y) + 12}
                  textAnchor="middle"
                  fontSize={11}
                  fontWeight={index + 1 === month ? 700 : 400}
                  fill={index + 1 === month ? colors.card : ct.tick}
                >
                  {payload.value}
                </text>
              )}
              axisLine={false}
              tickLine={false}
            />
            <YAxis tickFormatter={kAxis} tick={{ fontSize: 11, fill: ct.tick }} axisLine={false} tickLine={false} width={48} />
            <Tooltip
              cursor={{ fill: ct.cursor }}
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const r = payload[0].payload as MonthPaymentSplit;
                const total = r.cash + r.card + r.installments;
                const pct = (v: number) => (total > 0 ? ` · ${Math.round((v / total) * 100)}%` : '');
                return (
                  <ChartTooltipCard
                    title={`${monthNameFull(r.month)} ${year}`}
                    rows={[
                      ...SERIES.map((k) => ({
                        label: t(PAYMENT_METHOD_LABEL[k]),
                        value: `${formatBRL(r[k])}${pct(r[k])}`,
                        swatch: colors[k],
                      })),
                      { label: t('budgetA.year.total'), value: formatBRL(total), emphasis: true },
                    ]}
                  />
                );
              }}
            />
            {SERIES.map((k, i) => (
              <Bar
                key={k}
                dataKey={`${k}R`}
                stackId="m"
                fill={colors[k]}
                radius={i === SERIES.length - 1 ? [4, 4, 0, 0] : [0, 0, 0, 0]}
                maxBarSize={36}
              />
            ))}
          </BarChart>
        </ResponsiveContainer>
      )}
    </div>
  );
}
