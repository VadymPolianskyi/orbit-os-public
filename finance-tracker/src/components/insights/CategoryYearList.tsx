import { useState } from 'react';
import { ChevronDown, ListOrdered } from 'lucide-react';
import type { CategoryYearStat } from '../../selectors/yearOverviewSelectors';
import type { Subcategory } from '../../types';
import { formatBRL, monthName, monthNameFull } from '../../utils/formatters';
import { CategoryEntriesModal, type EntriesTarget } from '../categories/CategoryEntriesModal';
import { t } from '../../i18n';

interface Props {
  stats: CategoryYearStat[];
  subcategories: Subcategory[];
  year: number;
  /** 1-12 when the year is the current one; highlighted in each drill-down. */
  currentMonth: number | null;
  /** Months that have started — the divisor for "por mês". */
  elapsedMonths: number;
}

const TOP = 8;

/**
 * Where the year's money went, as ranked horizontal bars rather than a donut.
 * Every row names its category next to its bar and prints the amount and share,
 * so nothing depends on telling two similar blues apart. All bars share one
 * scale and one hue — the length is the comparison; the small swatch is only
 * there to connect a row to the same category elsewhere in the app.
 *
 * Clicking a row opens its year: twelve monthly columns (click one for that
 * month's lançamentos), the subcategories behind it, and the full list.
 */
export function CategoryYearList({ stats, subcategories, year, currentMonth, elapsedMonths }: Props) {
  const [showAll, setShowAll] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [entriesTarget, setEntriesTarget] = useState<EntriesTarget | null>(null);

  if (stats.length === 0) {
    return <div className="h-48 flex items-center justify-center text-slate-400 dark:text-slate-500 text-sm">{t('insights.noneThisYear')}</div>;
  }

  const max = stats[0].total;
  const visible = showAll ? stats : stats.slice(0, TOP);
  const hidden = stats.slice(TOP);
  const hiddenTotal = hidden.reduce((s, c) => s + c.total, 0);
  const hiddenShare = hidden.reduce((s, c) => s + c.share, 0);
  const subName = (id: string | undefined) => (id ? subcategories.find((s) => s.id === id)?.name ?? t('insights.noSub') : t('insights.noSub'));
  const pct = (share: number) => `${(share * 100).toLocaleString('pt-BR', { maximumFractionDigits: share < 0.1 ? 1 : 0 })}%`;

  return (
    <>
      <div className="divide-y divide-slate-100 dark:divide-slate-800">
        {visible.map((c, i) => {
          const open = openId === c.categoryId;
          return (
            <div key={c.categoryId}>
              <button
                onClick={() => setOpenId(open ? null : c.categoryId)}
                aria-expanded={open}
                className="w-full grid grid-cols-[1.25rem_minmax(0,11rem)_minmax(0,1fr)_auto] items-center gap-3 py-2.5 px-1 text-left rounded-lg hover:bg-slate-50 hover:dark:bg-slate-800/50 transition-colors"
              >
                <span className="text-xs tabular-nums text-slate-400 dark:text-slate-500 text-right">{i + 1}</span>
                <span className="flex items-center gap-2 min-w-0">
                  <span className="w-2.5 h-2.5 rounded-sm flex-shrink-0" style={{ backgroundColor: c.color }} />
                  {c.icon && <span className="text-sm">{c.icon}</span>}
                  <span className="text-sm font-medium text-slate-700 dark:text-slate-200 truncate">{c.name}</span>
                </span>
                <span className="h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <span className="block h-full rounded-full bg-blue-500 dark:bg-blue-400" style={{ width: `${Math.max(1, (c.total / max) * 100)}%` }} />
                </span>
                <span className="flex items-center gap-3 justify-end">
                  <span className="text-sm font-semibold tabular-nums text-slate-800 dark:text-slate-100 w-28 text-right">{formatBRL(c.total)}</span>
                  <span className="text-xs tabular-nums text-slate-500 dark:text-slate-400 w-11 text-right">{pct(c.share)}</span>
                  <ChevronDown size={14} className={`text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`} />
                </span>
              </button>
              {open && (
                <CategoryYearDetail
                  stat={c}
                  year={year}
                  currentMonth={currentMonth}
                  elapsedMonths={elapsedMonths}
                  subName={subName}
                  onOpenEntries={setEntriesTarget}
                />
              )}
            </div>
          );
        })}
      </div>
      {hidden.length > 0 && (
        <button
          onClick={() => setShowAll((v) => !v)}
          className="mt-2 w-full text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline py-1.5"
        >
          {showAll
            ? t('insights.showTop')
            : `${t('insights.year.showMore', { count: hidden.length })} · ${formatBRL(hiddenTotal)} (${pct(hiddenShare)})`}
        </button>
      )}
      {entriesTarget && <CategoryEntriesModal target={entriesTarget} onClose={() => setEntriesTarget(null)} />}
    </>
  );
}

function CategoryYearDetail({
  stat,
  year,
  currentMonth,
  elapsedMonths,
  onOpenEntries,
  subName,
}: {
  stat: CategoryYearStat;
  year: number;
  currentMonth: number | null;
  elapsedMonths: number;
  subName: (id: string | undefined) => string;
  onOpenEntries: (t: EntriesTarget) => void;
}) {
  const peak = Math.max(...stat.monthly, 1);
  const avg = elapsedMonths > 0 ? stat.monthly.slice(0, elapsedMonths).reduce((a, b) => a + b, 0) / elapsedMonths : 0;
  const subMax = stat.subcategories[0]?.total ?? 1;
  return (
    <div className="pl-8 pr-1 pb-4 pt-1 grid grid-cols-1 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] gap-6">
      <div>
        <div className="flex items-baseline justify-between mb-2">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">{t('insights.year.monthByMonth')}</span>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            {t('insights.avgWord')} <span className="font-semibold text-slate-700 dark:text-slate-200 tabular-nums">{formatBRL(Math.round(avg))}</span>{t('dash.perMonth')}
          </span>
        </div>
        <div className="relative h-28 flex items-end gap-1">
          {avg > 0 && (
            <div
              className="absolute left-0 right-0 border-t border-dashed border-slate-400/60 dark:border-slate-500/60 pointer-events-none"
              style={{ bottom: `${(avg / peak) * 100}%` }}
              title={t('insights.year.avgTitle', { amount: formatBRL(Math.round(avg)) })}
            />
          )}
          {stat.monthly.map((v, i) => {
            const m = i + 1;
            const isCurrent = m === currentMonth;
            return (
              <button
                key={m}
                disabled={v === 0}
                onClick={() => onOpenEntries({ categoryId: stat.categoryId, label: `${stat.name} · ${monthNameFull(m)}`, year, month: m })}
                title={`${monthNameFull(m)}: ${formatBRL(v)}${v > 0 ? ` — ${t('insights.year.clickEntries')}` : ''}`}
                className="group/col flex-1 h-full flex items-end disabled:cursor-default"
              >
                <span
                  className={`w-full rounded-t ${isCurrent ? 'bg-blue-600 dark:bg-blue-400' : 'bg-blue-400/70 dark:bg-blue-400/50'} group-hover/col:bg-blue-600 group-hover/col:dark:bg-blue-300 transition-colors`}
                  style={{ height: v > 0 ? `${Math.max(3, (v / peak) * 100)}%` : '2px', opacity: v > 0 ? 1 : 0.3 }}
                />
              </button>
            );
          })}
        </div>
        <div className="flex gap-1 mt-1">
          {stat.monthly.map((_, i) => (
            <span
              key={i}
              className={`flex-1 text-center text-[10px] ${i + 1 === currentMonth ? 'font-bold text-blue-600 dark:text-blue-400' : 'text-slate-400 dark:text-slate-500'}`}
            >
              {monthName(i + 1)}
            </span>
          ))}
        </div>
      </div>
      <div>
        <div className="flex items-baseline justify-between mb-2">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">{t('insights.year.subcategories')}</span>
          <button
            onClick={() => onOpenEntries({ categoryId: stat.categoryId, label: `${stat.name} · ${year}`, year })}
            className="flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
          >
            <ListOrdered size={12} /> {t('insights.year.yearEntries')}
          </button>
        </div>
        <div className="space-y-1.5">
          {stat.subcategories.slice(0, 6).map((s) => (
            <button
              key={s.subcategoryId ?? '-'}
              onClick={() =>
                onOpenEntries({ categoryId: stat.categoryId, subcategoryId: s.subcategoryId, label: `${stat.name} › ${subName(s.subcategoryId)} · ${year}`, year })
              }
              className="w-full grid grid-cols-[minmax(0,8rem)_minmax(0,1fr)_auto] items-center gap-2 text-left text-xs rounded hover:bg-slate-50 hover:dark:bg-slate-800/50 px-1 py-0.5"
            >
              <span className="truncate text-slate-600 dark:text-slate-300">{subName(s.subcategoryId)}</span>
              <span className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <span className="block h-full rounded-full bg-blue-400 dark:bg-blue-400/80" style={{ width: `${Math.max(0, (s.total / subMax) * 100)}%` }} />
              </span>
              <span className="tabular-nums font-medium text-slate-700 dark:text-slate-200">{formatBRL(s.total)}</span>
            </button>
          ))}
          {stat.subcategories.length > 6 && (
            <div className="text-[11px] text-slate-400 dark:text-slate-500 px-1">+{t('insights.year.moreOthers', { n: stat.subcategories.length - 6 })}</div>
          )}
        </div>
      </div>
    </div>
  );
}
