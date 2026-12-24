import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { formatBRL, monthName } from '../../utils/formatters';
import { useTheme } from '../../hooks/useTheme';
import type { MonthlyEntry, Category } from '../../types';
import { t } from '../../i18n';

// Capped to the top categories by yearly total + one "Outras" bucket so the
// chart stays glanceable even once someone has 20+ categories — this cap is a
// chart-legibility grouping only, it never touches the real category data.
const MAX_SERIES = 8;
const OTHER_COLOR = '#94a3b8';

interface Props {
  /**
   * Entries for the year, ALREADY filtered to whatever this chart should count.
   * Left to the caller on purpose: the budget page wants real spending off the
   * planned board, while Gastos avulsos wants only its own ad-hoc entries, and
   * baking either rule in here would make the component untruthful for the
   * other.
   */
  entries: MonthlyEntry[];
  categories: Category[];
  year: number;
  title?: string;
  emptyLabel?: string;
}

export function MonthlySpendingByCategoryChart({
  entries: paidEntries,
  categories,
  year,
  title,
  emptyLabel,
}: Props) {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const gridColor = isDark ? '#334155' : '#f1f5f9';
  // #94a3b8 (slate-400) reads fine on a white card but is too dim against the
  // dark-mode card background — axis labels need their own lighter shade there.
  const tickColor = isDark ? '#cbd5e1' : '#94a3b8';
  const tooltipStyle = isDark
    ? { borderRadius: '12px', border: '1px solid #334155', fontSize: 12, background: '#0f172a', color: '#f1f5f9' }
    : { borderRadius: '12px', border: '1px solid #e2e8f0', fontSize: 12 };
  const labelStyle = { color: isDark ? '#f1f5f9' : '#1e293b' };

  const yearlyTotals = categories
    .map((cat) => ({
      cat,
      total: paidEntries
        .filter((e) => e.categoryId === cat.id)
        .reduce((s, e) => s + (e.actualAmount ?? e.plannedAmount), 0),
    }))
    .filter((x) => x.total > 0)
    .sort((a, b) => b.total - a.total);

  if (yearlyTotals.length === 0) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-4 shadow-sm mb-6">
        <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200 mb-2">{title ?? t('insights.monthly.title')}</h3>
        <div className="flex items-center justify-center h-32 text-slate-400 dark:text-slate-500 text-sm">
          {emptyLabel ?? t('insights.monthly.empty', { year })}
        </div>
      </div>
    );
  }

  const top = yearlyTotals.slice(0, MAX_SERIES);
  const rest = yearlyTotals.slice(MAX_SERIES);
  const restIds = new Set(rest.map((r) => r.cat.id));
  const otherName = t('flow.othersPlain');
  const series = [
    ...top.map(({ cat }) => ({ name: cat.name, color: cat.color })),
    ...(rest.length > 0 ? [{ name: otherName, color: OTHER_COLOR }] : []),
  ];

  const data = Array.from({ length: 12 }, (_, i) => {
    const month = i + 1;
    const monthEntries = paidEntries.filter((e) => e.year === year && e.month === month);
    const point: Record<string, number | string> = { month: monthName(month) };
    for (const { cat } of top) {
      point[cat.name] =
        monthEntries.filter((e) => e.categoryId === cat.id).reduce((s, e) => s + (e.actualAmount ?? e.plannedAmount), 0) / 100;
    }
    if (rest.length > 0) {
      point[otherName] =
        monthEntries.filter((e) => restIds.has(e.categoryId)).reduce((s, e) => s + (e.actualAmount ?? e.plannedAmount), 0) / 100;
    }
    return point;
  });

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-4 shadow-sm mb-6">
      <div className="flex items-center justify-between gap-3 mb-3 flex-wrap">
        <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200">{title ?? t('insights.monthly.title')}</h3>
        <div className="flex flex-wrap gap-x-3 gap-y-1 justify-end">
          {series.map((s) => (
            <span key={s.name} className="flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
              <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: s.color }} />
              {s.name}
            </span>
          ))}
        </div>
      </div>
      <ResponsiveContainer width="100%" height={220}>
        <BarChart data={data} stackOffset="sign" margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
          <XAxis dataKey="month" tick={{ fontSize: 11, fill: tickColor }} axisLine={false} tickLine={false} />
          <YAxis
            // i18n-ignore (money axis)
            tickFormatter={(v) => (v >= 1000 ? `R$${(v / 1000).toFixed(0)}k` : `R$${v}`)}
            tick={{ fontSize: 11, fill: tickColor }}
            axisLine={false}
            tickLine={false}
            width={48}
          />
          <Tooltip
            contentStyle={tooltipStyle}
            labelStyle={labelStyle}
            formatter={(value) => [formatBRL(Math.round(Number(value) * 100))]}
          />
          {series.map((s, idx) => (
            <Bar
              key={s.name}
              dataKey={s.name}
              stackId="a"
              fill={s.color}
              isAnimationActive={false}
              radius={idx === series.length - 1 ? [3, 3, 0, 0] : undefined}
            />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
