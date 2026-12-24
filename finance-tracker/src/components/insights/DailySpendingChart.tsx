import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { formatBRL } from '../../utils/formatters';
import { useTheme } from '../../hooks/useTheme';
import type { MonthlyEntry, Category } from '../../types';
import { t } from '../../i18n';

// Same legibility cap as MonthlySpendingByCategoryChart, applied per-month instead of per-year.
const MAX_SERIES = 6;
const OTHER_COLOR = '#94a3b8';
const OTHER_KEY = '__other__';

interface Props {
  /** Entries already filtered to whatever scope the caller wants (category filter, etc). Filtered to `year`/`month` internally. */
  entries: MonthlyEntry[];
  categories: Category[];
  year: number;
  month: number; // 1-12
  title?: string;
  emptyLabel?: string;
  /** Extra controls (e.g. month prev/next) rendered next to the title. */
  controls?: React.ReactNode;
}

function daysInMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate();
}

function entryDay(e: MonthlyEntry): number {
  const day = e.paidDate ? Number(e.paidDate.slice(8, 10)) : NaN;
  return Number.isFinite(day) && day >= 1 && day <= 31 ? day : 1;
}

interface DayTooltipProps {
  active?: boolean;
  label?: number;
  entriesByDay: Map<number, MonthlyEntry[]>;
  categories: Category[];
  colors: { bg: string; border: string; text: string; subtext: string };
}

// Module-level (not defined inside DailySpendingChart) so React keeps one
// component identity across renders; Recharts injects active/label.
function DayTooltip({ active, label, entriesByDay, categories, colors }: DayTooltipProps) {
  if (!active || label === undefined) return null;
  const dayEntries = [...(entriesByDay.get(label) ?? [])].sort(
    (a, b) => (b.actualAmount ?? b.plannedAmount) - (a.actualAmount ?? a.plannedAmount)
  );
  if (dayEntries.length === 0) return null;
  const total = dayEntries.reduce((s, e) => s + (e.actualAmount ?? e.plannedAmount), 0);
  return (
    <div
      style={{
        background: colors.bg,
        border: `1px solid ${colors.border}`,
        borderRadius: 12,
        padding: '8px 10px',
        fontSize: 12,
        minWidth: 190,
        maxWidth: 260,
      }}
    >
      <div style={{ fontWeight: 600, marginBottom: 4, color: colors.text }}>
        {t('dash.dayN', { n: String(label) })} — {formatBRL(total)}
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
        {dayEntries.map((e) => {
          const cat = categories.find((c) => c.id === e.categoryId);
          return (
            <div key={e.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, color: colors.subtext }}>
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {cat?.icon} {e.name}
              </span>
              <span style={{ fontWeight: 500, flexShrink: 0 }}>{formatBRL(e.actualAmount ?? e.plannedAmount)}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function DailySpendingChart({
  entries,
  categories,
  year,
  month,
  title,
  emptyLabel,
  controls,
}: Props) {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const gridColor = isDark ? '#334155' : '#f1f5f9';
  const tickColor = isDark ? '#cbd5e1' : '#94a3b8';
  const tooltipBg = isDark ? '#0f172a' : '#ffffff';
  const tooltipBorder = isDark ? '#334155' : '#e2e8f0';
  const tooltipText = isDark ? '#f1f5f9' : '#1e293b';
  const tooltipSubtext = isDark ? '#cbd5e1' : '#475569';

  const monthEntries = entries.filter((e) => e.year === year && e.month === month);

  const catTotals = categories
    .map((cat) => ({
      cat,
      total: monthEntries.filter((e) => e.categoryId === cat.id).reduce((s, e) => s + (e.actualAmount ?? e.plannedAmount), 0),
    }))
    .filter((x) => x.total > 0)
    .sort((a, b) => b.total - a.total);

  if (catTotals.length === 0) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-4 shadow-sm mb-5">
        <div className="flex items-center justify-between gap-3 mb-2 flex-wrap">
          <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200">{title ?? t('insights.daily.title')}</h3>
          {controls}
        </div>
        <div className="flex items-center justify-center h-32 text-slate-400 dark:text-slate-500 text-sm">
          {emptyLabel ?? t('insights.daily.empty')}
        </div>
      </div>
    );
  }

  const top = catTotals.slice(0, MAX_SERIES);
  const rest = catTotals.slice(MAX_SERIES);
  const restIds = new Set(rest.map((r) => r.cat.id));
  const series = [
    ...top.map(({ cat }) => ({ name: cat.name, id: cat.id, color: cat.color })),
    ...(rest.length > 0 ? [{ name: t('flow.othersPlain'), id: OTHER_KEY, color: OTHER_COLOR }] : []),
  ];

  const numDays = daysInMonth(year, month);
  const entriesByDay = new Map<number, MonthlyEntry[]>();
  for (const e of monthEntries) {
    const day = entryDay(e);
    if (!entriesByDay.has(day)) entriesByDay.set(day, []);
    entriesByDay.get(day)!.push(e);
  }

  const data = Array.from({ length: numDays }, (_, i) => {
    const day = i + 1;
    const dayEntries = entriesByDay.get(day) ?? [];
    const point: Record<string, number | string> = { day };
    for (const s of series) {
      const matches = s.id === OTHER_KEY ? (e: MonthlyEntry) => restIds.has(e.categoryId) : (e: MonthlyEntry) => e.categoryId === s.id;
      point[s.name] = dayEntries.filter(matches).reduce((sum, e) => sum + (e.actualAmount ?? e.plannedAmount), 0) / 100;
    }
    return point;
  });

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-4 shadow-sm mb-5">
      <div className="flex items-center justify-between gap-3 mb-1 flex-wrap">
        <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200">{title ?? t('insights.daily.title')}</h3>
        {controls}
      </div>
      <div className="flex flex-wrap gap-x-3 gap-y-1 mb-3">
        {series.map((s) => (
          <span key={s.name} className="flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
            <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: s.color }} />
            {s.name}
          </span>
        ))}
      </div>
      <ResponsiveContainer width="100%" height={220}>
        <BarChart data={data} stackOffset="sign" margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
          <XAxis
            dataKey="day"
            tick={{ fontSize: 10, fill: tickColor }}
            axisLine={false}
            tickLine={false}
            interval={numDays > 20 ? 1 : 0}
          />
          <YAxis
            // i18n-ignore (money axis)
            tickFormatter={(v) => (v >= 1000 ? `R$${(v / 1000).toFixed(0)}k` : `R$${v}`)}
            tick={{ fontSize: 11, fill: tickColor }}
            axisLine={false}
            tickLine={false}
            width={48}
          />
          <Tooltip
            content={
              <DayTooltip
                entriesByDay={entriesByDay}
                categories={categories}
                colors={{ bg: tooltipBg, border: tooltipBorder, text: tooltipText, subtext: tooltipSubtext }}
              />
            }
            cursor={{ fill: isDark ? '#1e293b80' : '#f1f5f980' }}
          />
          {series.map((s, idx) => (
            <Bar
              key={s.name}
              dataKey={s.name}
              stackId="a"
              fill={s.color}
              isAnimationActive={false}
              radius={idx === series.length - 1 ? [2, 2, 0, 0] : undefined}
            />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
