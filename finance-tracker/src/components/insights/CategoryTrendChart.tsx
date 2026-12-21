import { useState } from 'react';
import { BarChart, Bar, Cell, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, ReferenceLine } from 'recharts';
import { X } from 'lucide-react';
import { formatBRL, monthName, monthNameFull } from '../../utils/formatters';
import type { CategoryYearStat } from '../../selectors/yearOverviewSelectors';
import { useChartTheme, kAxis } from './chartTheme';
import { ChartTooltipCard } from './ChartTooltipCard';
import { t } from '../../i18n';

interface Props {
  stats: CategoryYearStat[]; // biggest first
  currentMonth: number | null;
}

/** Past this many, the tail folds into "Outras" — more stacked colours stop being tellable apart. */
const MAX_SERIES = 6;
const OTHER = '__other__';

/**
 * Stacked monthly spending for the year's biggest categories. Built so a colour
 * never has to be decoded on its own:
 *  - the tooltip names every segment of the hovered month, biggest first, with
 *    its amount and share of that month;
 *  - hovering a legend chip fades every other category;
 *  - clicking one focuses the chart on that category alone, with its monthly
 *    average as a reference line (the dropdown reaches categories folded into
 *    "Outras").
 * Colours are the categories' own, so a category looks the same here as
 * everywhere else in the app.
 */
export function CategoryTrendChart({ stats, currentMonth }: Props) {
  const ct = useChartTheme();
  const [hovered, setHovered] = useState<string | null>(null);
  const [focusId, setFocusId] = useState<string | null>(null);

  if (stats.length === 0) {
    return <div className="flex items-center justify-center h-48 text-slate-400 dark:text-slate-500 text-sm">{t('insights.noneThisYear')}</div>;
  }

  const focused = focusId ? stats.find((s) => s.categoryId === focusId) ?? null : null;
  const top = stats.slice(0, MAX_SERIES);
  const rest = stats.slice(MAX_SERIES);
  const series: { id: string; name: string; color: string; monthly: number[] }[] = focused
    ? [{ id: focused.categoryId, name: focused.name, color: focused.color, monthly: focused.monthly }]
    : [
        ...top.map((s) => ({ id: s.categoryId, name: s.name, color: s.color, monthly: s.monthly })),
        ...(rest.length > 0
          ? [{ id: OTHER, name: t('flow.others', { n: rest.length }), color: ct.other, monthly: Array.from({ length: 12 }, (_, i) => rest.reduce((s, c) => s + c.monthly[i], 0)) }]
          : []),
      ];

  const data = Array.from({ length: 12 }, (_, i) => {
    const row: Record<string, number | string> = { label: monthName(i + 1), monthNum: i + 1 };
    for (const s of series) row[s.id] = s.monthly[i] / 100;
    return row;
  });
  const focusAvg = focused ? focused.monthly.reduce((a, b) => a + b, 0) / Math.max(1, focused.monthly.filter((v) => v > 0).length) / 100 : 0;
  const opacity = (id: string) => (hovered && hovered !== id ? 0.2 : 1);

  return (
    <div>
      <div className="flex flex-wrap items-center gap-1.5 mb-4">
        {series.map((s) => {
          const active = focused?.categoryId === s.id;
          const canFocus = s.id !== OTHER;
          return (
            <button
              key={s.id}
              onMouseEnter={() => setHovered(s.id)}
              onMouseLeave={() => setHovered(null)}
              onFocus={() => setHovered(s.id)}
              onBlur={() => setHovered(null)}
              onClick={() => canFocus && setFocusId(active ? null : s.id)}
              disabled={!canFocus}
              title={canFocus ? (active ? t('insights.trend.backAll') : t('insights.trend.only', { name: s.name })) : t('insights.trend.smaller')}
              className={`flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-full border transition-colors disabled:cursor-default ${
                active
                  ? 'border-blue-500 bg-blue-50 dark:bg-blue-500/10 text-blue-700 dark:text-blue-300'
                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-slate-400 hover:dark:border-slate-500'
              }`}
            >
              <span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: s.color }} />
              {s.name}
              {active && <X size={12} />}
            </button>
          );
        })}
        {!focused && rest.length > 0 && (
          <select
            value=""
            onChange={(e) => e.target.value && setFocusId(e.target.value)}
            className="text-xs px-2 py-1 rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-500 dark:text-slate-300"
            aria-label={t('insights.trend.another')}
          >
            <option value="">{t('insights.trend.another')}…</option>
            {rest.map((c) => (
              <option key={c.categoryId} value={c.categoryId}>{c.name}</option>
            ))}
          </select>
        )}
        {focused && (
          <span className="text-xs text-slate-500 dark:text-slate-400 ml-1">
            {t('insights.avgWord')} <span className="font-semibold tabular-nums text-slate-700 dark:text-slate-200">{formatBRL(Math.round(focusAvg * 100))}</span> {t('insights.trend.inMonthsWith')}
          </span>
        )}
      </div>
      <ResponsiveContainer width="100%" height={300}>
        <BarChart data={data} margin={{ top: 4, right: 8, bottom: 0, left: 8 }}>
          <CartesianGrid stroke={ct.grid} vertical={false} />
          <XAxis
            dataKey="label"
            tick={(props) => {
              const m = Number(props.index) + 1;
              const cur = m === currentMonth;
              return (
                <text x={props.x} y={Number(props.y) + 12} textAnchor="middle" fontSize={12} fontWeight={cur ? 700 : 400} fill={cur ? ct.spent : ct.tick}>
                  {monthName(m)}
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
              const m = Number((payload[0].payload as { monthNum: number }).monthNum);
              const rows = series
                .map((s) => ({ s, v: s.monthly[m - 1] }))
                .filter(({ v }) => v > 0)
                .sort((a, b) => b.v - a.v);
              const total = rows.reduce((sum, r) => sum + r.v, 0);
              if (total === 0) return <ChartTooltipCard title={monthNameFull(m)} rows={[{ label: t('insights.trend.nothing'), value: '—', tone: 'muted' }]} />;
              return (
                <ChartTooltipCard
                  title={monthNameFull(m)}
                  rows={[
                    ...rows.map(({ s, v }) => ({
                      label: s.name,
                      swatch: s.color,
                      value: rows.length > 1 ? `${formatBRL(v)} · ${Math.round((v / total) * 100)}%` : formatBRL(v),
                      emphasis: hovered === s.id,
                    })),
                    ...(rows.length > 1 ? [{ label: t('budgetA.year.total'), value: formatBRL(total), emphasis: true }] : []),
                  ]}
                />
              );
            }}
          />
          {focused && focusAvg > 0 && (
            <ReferenceLine y={focusAvg} stroke={ct.tick} strokeDasharray="4 4" label={{ value: t('insights.avgWord'), position: 'insideTopRight', fontSize: 10, fill: ct.tick }} />
          )}
          {series.map((s, idx) => (
            <Bar
              key={s.id}
              dataKey={s.id}
              name={s.name}
              stackId="a"
              fill={s.color}
              isAnimationActive={false}
              radius={idx === series.length - 1 ? [4, 4, 0, 0] : undefined}
              onMouseEnter={() => setHovered(s.id)}
              onMouseLeave={() => setHovered(null)}
            >
              {data.map((_, i) => (
                <Cell key={i} fillOpacity={opacity(s.id)} stroke={ct.isDark ? '#0f172a' : '#ffffff'} strokeWidth={1} />
              ))}
            </Bar>
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
