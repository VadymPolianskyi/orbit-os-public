import { Bar, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { CATEGORY_COLORS, INCOME_CATEGORIES, type IncomeCategory, type IncomeMonthPoint, type IncomeSlice, type IncomeYear } from '../../selectors/passiveIncome';
import { formatPercent, formatUSD } from '../../utils/formatters';
import { useTheme } from '../../hooks/useTheme';
import { ChartTooltip } from '../shared/ChartTooltip';
import { t } from '../../i18n';
import { shortMonth } from '../dashboard/monthNames';
import { incomeCategoryLabel } from './incomeCategoryLabel';

const MONTH_NUMBERS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

const monthName = (m: string) => `${shortMonth(Number(m.slice(5, 7)))} ${m.slice(0, 4)}`;
const AVG_KEY = 'avg12'; // i18n-ignore — chart data key

/** $1.2k / $85 — short enough for an axis tick or a grid cell. */
function compactUSD(v: number): string {
  const abs = Math.abs(v);
  if (abs >= 1000) return `$${(abs / 1000).toFixed(abs >= 10_000 ? 0 : 1)}k`;
  if (abs >= 10) return `$${Math.round(abs)}`;
  return `$${abs.toFixed(abs >= 1 ? 1 : 2)}`;
}

/** Categories that actually occur in the data, in display order. */
function present(rows: { byCategory: Partial<Record<IncomeCategory, number>> }[]): IncomeCategory[] {
  return INCOME_CATEGORIES.filter((c) => rows.some((r) => (r.byCategory[c] ?? 0) > 0));
}

/** Monthly income stacked by category, with the trailing 12-month average as a trend line. */
export function IncomeMonthlyChart({ data }: { data: IncomeMonthPoint[] }) {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const tickColor = isDark ? '#cbd5e1' : '#94a3b8';
  const gridColor = isDark ? '#334155' : '#f1f5f9';
  const cats = present(data);
  const rows = data.map((p) => ({ month: p.month, [AVG_KEY]: p.avg12, ...p.byCategory }));
  return (
    <ResponsiveContainer width="100%" height={300}>
      <ComposedChart data={rows} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
        <XAxis dataKey="month" tickFormatter={monthName} tick={{ fontSize: 11, fill: tickColor }} tickLine={false} axisLine={false} minTickGap={28} />
        <YAxis tickFormatter={(v) => compactUSD(Number(v))} tick={{ fontSize: 11, fill: tickColor }} tickLine={false} axisLine={false} width={52} />
        <Tooltip content={<ChartTooltip order="stack" labelFormat={(m) => monthName(String(m))} format={(v) => formatUSD(v)} />} />
        {cats.map((c) => (
          <Bar key={c} dataKey={c} name={incomeCategoryLabel(c)} stackId="1" fill={CATEGORY_COLORS[c]} isAnimationActive={false} />
        ))}
        <Line
          dataKey={AVG_KEY}
          name={t('passive.avg12')}
          type="monotone"
          stroke={isDark ? '#e2e8f0' : '#334155'}
          strokeWidth={2}
          strokeDasharray="5 3"
          dot={false}
          isAnimationActive={false}
        />
      </ComposedChart>
    </ResponsiveContainer>
  );
}

/** One coloured dot + label per category present, as the shared legend for the page's charts. */
export function CategoryLegend({ categories }: { categories: IncomeCategory[] }) {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
      {categories.map((c) => (
        <span key={c} className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm" style={{ background: CATEGORY_COLORS[c] }} />
          {incomeCategoryLabel(c)}
        </span>
      ))}
      <span className="flex items-center gap-1.5">
        <span className="w-4 border-t-2 border-dashed border-slate-600 dark:border-slate-300" />
        {t('passive.avg12')}
      </span>
    </div>
  );
}

/** Year rows: a stacked bar scaled to the best year, the total, and growth against the year before. */
export function IncomeYearBars({ years }: { years: IncomeYear[] }) {
  const max = Math.max(...years.map((y) => y.total), 0);
  const cats = present(years);
  return (
    <ul className="space-y-2.5">
      {[...years].reverse().map((y) => (
        <li key={y.year}>
          <div className="flex items-baseline justify-between gap-2 text-xs mb-1">
            <span className="font-semibold text-slate-700 dark:text-slate-200">
              {y.year}
              {y.partialMonths !== undefined && <span className="ml-1.5 font-normal text-slate-400 dark:text-slate-500">{t('passive.soFar', { count: y.partialMonths })}</span>}
            </span>
            <span className="flex items-baseline gap-2 tabular-nums">
              {y.growthPct !== null && y.partialMonths === undefined && (
                <span className={y.growthPct >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}>
                  {y.growthPct >= 0 ? '+' : '−'}
                  {Math.abs(y.growthPct).toFixed(0)}%
                </span>
              )}
              <span className="font-semibold text-slate-800 dark:text-slate-100">{formatUSD(y.total)}</span>
            </span>
          </div>
          <div className="flex h-3 rounded-full overflow-hidden bg-slate-100 dark:bg-slate-800" style={{ width: `${max > 0 ? Math.max((y.total / max) * 100, 2) : 0}%` }}>
            {cats.map((c) => {
              const v = y.byCategory[c] ?? 0;
              return v > 0 ? <span key={c} title={`${c}: ${formatUSD(v)}`} style={{ width: `${(v / y.total) * 100}%`, background: CATEGORY_COLORS[c] }} /> : null;
            })}
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Ranked horizontal bars (by wallet, by category…). */
export function ShareBars({ rows, colorOf, limit = 8 }: { rows: IncomeSlice[]; colorOf: (row: IncomeSlice, i: number) => string; limit?: number }) {
  const shown = rows.slice(0, limit);
  const rest = rows.slice(limit);
  const restValue = rest.reduce((s, r) => s + r.value, 0);
  const restShare = rest.reduce((s, r) => s + r.share, 0);
  const max = Math.max(...shown.map((r) => r.value), restValue, 0);
  const line = (key: string, label: string, value: number, share: number, color: string, count?: number) => (
    <li key={key}>
      <div className="flex items-baseline justify-between gap-2 text-xs mb-1">
        <span className="truncate text-slate-700 dark:text-slate-200">
          {label}
          {count !== undefined && <span className="ml-1.5 text-slate-400 dark:text-slate-500">{count}×</span>}
        </span>
        <span className="tabular-nums shrink-0">
          <span className="font-semibold text-slate-800 dark:text-slate-100">{formatUSD(value)}</span>
          <span className="ml-1.5 text-slate-400 dark:text-slate-500">{formatPercent(share, 0)}</span>
        </span>
      </div>
      <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800">
        <div className="h-full rounded-full" style={{ width: `${max > 0 ? (value / max) * 100 : 0}%`, background: color }} />
      </div>
    </li>
  );
  return (
    <ul className="space-y-2">
      {shown.map((r, i) => line(r.key, r.label, r.value, r.share, colorOf(r, i), r.count))}
      {rest.length > 0 && line('rest', `${rest.length} more`, restValue, restShare, '#94a3b8')}
    </ul>
  );
}

/** Year × month heatmap: which months pay, and whether a given month pays more each year. */
export function SeasonalityGrid({ grid }: { grid: { year: string; months: number[]; total: number }[] }) {
  const max = Math.max(...grid.flatMap((g) => g.months), 0);
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-[11px] tabular-nums border-separate" style={{ borderSpacing: 3 }}>
        <thead>
          <tr>
            <th />
            {MONTH_NUMBERS.map((m) => (
              <th key={m} className="font-medium text-slate-400 dark:text-slate-500 text-center">
                {shortMonth(m)}
              </th>
            ))}
            <th className="font-medium text-slate-400 dark:text-slate-500 text-right pl-2">{t('passive.year')}</th>
          </tr>
        </thead>
        <tbody>
          {grid.map((g) => (
            <tr key={g.year}>
              <td className="font-semibold text-slate-600 dark:text-slate-300 pr-1">{g.year}</td>
              {g.months.map((v, i) => {
                const intensity = max > 0 ? v / max : 0;
                return (
                  <td
                    key={i}
                    title={`${shortMonth(i + 1)} ${g.year}: ${formatUSD(v)}`}
                    className={`text-center rounded-md h-8 min-w-[2.75rem] ${v > 0 ? (intensity > 0.55 ? 'text-white' : 'text-emerald-900 dark:text-emerald-100') : 'text-slate-300 dark:text-slate-600 bg-slate-50 dark:bg-slate-800/40'}`}
                    style={v > 0 ? { background: `rgba(16, 185, 129, ${0.12 + intensity * 0.88})` } : undefined}
                  >
                    {v > 0 ? compactUSD(v) : '·'}
                  </td>
                );
              })}
              <td className="text-right font-semibold text-slate-700 dark:text-slate-200 pl-2">{formatUSD(g.total)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
