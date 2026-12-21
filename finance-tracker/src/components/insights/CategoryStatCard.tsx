import { ArrowUp, ArrowDown, ArrowRight, Minus } from 'lucide-react';
import { formatBRL } from '../../utils/formatters';
import type { Category } from '../../types';
import type { CategoryPeriodStats } from '../../selectors/insightSelectors';
import { t } from '../../i18n';
import { compactBRL, trendEnds } from './sparkTrend';

interface Props {
  stats: CategoryPeriodStats;
  category?: Category;
  onOpen: () => void;
  /** Short name of the month being compared against, e.g. "Ago". */
  previousLabel: string;
  /** This category's share of the month's total real spending, 0–1. */
  shareOfMonth: number | null;
}

// Plain divs rather than a Recharts sparkline: a dozen of these render at once
// in the grid, and each ResponsiveContainer brings its own resize observer for
// what is ultimately six rectangles. The trend (least squares) and the average are
// one small SVG laid over the bars; each bar carries its value and its month.
function Sparkline({ points, color, average }: { points: { total: number; label: string }[]; color: string; average: number }) {
  const max = Math.max(1, ...points.map((p) => p.total));
  const trend = trendEnds(points.map((p) => p.total));
  const n = points.length;
  // y in % of the bar area, 0 = top. x at the centre of the first and last bar.
  const y = (v: number) => 100 - Math.min(100, Math.max(0, (v / max) * 100));
  const x0 = 50 / n;
  const x1 = 100 - 50 / n;
  return (
    <div>
      <div className="flex gap-[3px]" aria-hidden="true">
        {points.map((p, i) => (
          <div key={i} className={`flex-1 text-center text-[9px] leading-3 tabular-nums truncate ${i === n - 1 ? 'text-slate-600 dark:text-slate-300 font-medium' : 'text-slate-400 dark:text-slate-500'}`}>
            {p.total > 0 ? compactBRL(p.total) : ''}
          </div>
        ))}
      </div>
      <div className="relative h-10 mt-0.5">
        <div className="absolute inset-0 flex items-end gap-[3px]">
          {points.map((p, i) => (
            <div key={i} className="flex-1 flex items-end h-full" title={`${p.label}: ${formatBRL(p.total)}`}>
              <div
                className="w-full rounded-sm transition-all"
                style={{ height: `${Math.max(3, (p.total / max) * 100)}%`, backgroundColor: color, opacity: i === n - 1 ? 1 : 0.28 }}
              />
            </div>
          ))}
        </div>
        <svg className="absolute inset-0 w-full h-full pointer-events-none overflow-visible" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          {average > 0 && (
            <line x1="0" x2="100" y1={y(average)} y2={y(average)} className="stroke-slate-400 dark:stroke-slate-500" strokeWidth="1" strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />
          )}
          {trend && (
            <line x1={x0} x2={x1} y1={y(trend.start)} y2={y(trend.end)} className="stroke-slate-700 dark:stroke-slate-100" strokeWidth="1.5" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
          )}
        </svg>
      </div>
      <div className="flex gap-[3px] mt-0.5" aria-hidden="true">
        {points.map((p, i) => (
          <div key={i} className="flex-1 text-center text-[9px] leading-3 text-slate-400 dark:text-slate-500 truncate">{p.label}</div>
        ))}
      </div>
    </div>
  );
}

// Spending UP is red, DOWN is green — same inverted-ticker convention as
// CategoryMonthTrendList, because for spending less is the good direction.
export function CategoryStatCard({ stats, category, onOpen, previousLabel, shareOfMonth }: Props) {
  const color = category?.color ?? '#94a3b8';
  const flat = stats.delta === 0;
  const up = stats.delta > 0;
  const deltaColor = flat
    ? 'text-slate-400 dark:text-slate-500'
    : up
      ? 'text-red-500 dark:text-red-400'
      : 'text-emerald-500 dark:text-emerald-400';

  // Nothing in either month is a real state here (the category still ranks on
  // earlier months in the window) but it has no movement to describe. And with
  // no spending last month there's no percentage to show — the raw delta would
  // just repeat the headline figure verbatim, so say what happened instead;
  // "sem gasto em {mês}" right below carries the detail.
  const noActivity = stats.current === 0 && stats.previous === 0;
  const deltaLabel = noActivity
    ? '—'
    : stats.deltaPct === null
      ? 'novo'
      : `${Math.abs(Math.round(stats.deltaPct * 100))}%`;

  return (
    <button
      onClick={onOpen}
      title={t('insights.card.open')}
      className="group text-left bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-4 transition-all hover:shadow-md hover:-translate-y-px hover:border-slate-200 hover:dark:border-slate-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
    >
      <div className="flex items-start justify-between gap-2 mb-2">
        <span className="flex items-center gap-1.5 min-w-0 text-sm text-slate-600 dark:text-slate-300">
          <span className="flex-shrink-0">{category?.icon}</span>
          <span className="truncate font-medium">{category?.name ?? t('insights.other')}</span>
        </span>
        <span className={`flex items-center gap-0.5 text-xs font-medium tabular-nums flex-shrink-0 ${deltaColor}`}>
          {noActivity ? null : flat ? <Minus size={11} /> : up ? <ArrowUp size={11} /> : <ArrowDown size={11} />}
          {deltaLabel}
        </span>
      </div>

      <div className="text-lg font-bold text-slate-800 dark:text-slate-100 tabular-nums mb-0.5">
        {formatBRL(stats.current)}
      </div>
      <div className="text-[11px] text-slate-400 dark:text-slate-500 mb-3">
        {stats.previous > 0 ? `${previousLabel}: ${formatBRL(stats.previous)}` : t('insights.card.noneIn', { month: previousLabel })}
      </div>

      <Sparkline points={stats.points} color={color} average={stats.average} />

      <div className="flex items-center justify-between gap-2 mt-2">
        <span className="text-[11px] text-slate-400 dark:text-slate-500 truncate">
          {t('insights.card.avg', { amount: formatBRL(stats.average) })}
          {shareOfMonth !== null && ` · ${t('insights.card.ofMonth', { pct: Math.round(shareOfMonth * 100) })}`}
        </span>
        <span className="flex items-center gap-0.5 text-[11px] font-medium text-blue-600 dark:text-blue-400 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity flex-shrink-0">
          {t('insights.card.openShort')} <ArrowRight size={11} />
        </span>
      </div>
    </button>
  );
}
