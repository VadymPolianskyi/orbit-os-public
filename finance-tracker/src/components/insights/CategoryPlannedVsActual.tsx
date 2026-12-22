import { useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { formatBRL } from '../../utils/formatters';
import type { Category, MonthlyEntry, Subcategory } from '../../types';
import { categoryMonthStats, subcategoryMonthStats } from '../../selectors/insightSelectors';
import { CategoryEntriesModal, type EntriesTarget } from '../categories/CategoryEntriesModal';
import { t } from '../../i18n';

interface Props {
  entries: MonthlyEntry[]; // ALL entries — filtered internally to (year, month)
  categories: Category[];
  subcategories: Subcategory[];
  year: number;
  month: number;
}

interface BarStat {
  planned: number;
  paidPlanned: number;
  avulso: number;
  total: number;
}

// Light "planned" track behind a colored "actual" bar (paid-planned in blue,
// ad-hoc/avulso appended in amber) at the same scale — so a row that
// overspent its plan visibly sticks out past its own track.
function StatBar({ stat, maxScale }: { stat: BarStat; maxScale: number }) {
  const plannedPct = Math.min(100, (stat.planned / maxScale) * 100);
  const actualPct = Math.min(100, (stat.total / maxScale) * 100);
  return (
    <div className="relative h-3 rounded-full bg-slate-50 dark:bg-slate-800/60">
      {stat.planned > 0 && (
        <div className="absolute inset-y-0 left-0 rounded-full bg-slate-200 dark:bg-slate-700" style={{ width: `${plannedPct}%` }} />
      )}
      <div className="absolute inset-y-0 left-0 flex rounded-full overflow-hidden" style={{ width: `${actualPct}%` }}>
        {stat.paidPlanned > 0 && (
          <div className="h-full bg-blue-500" style={{ width: `${(stat.paidPlanned / stat.total) * 100}%` }} />
        )}
        {stat.avulso > 0 && <div className="h-full bg-amber-500" style={{ width: `${(stat.avulso / stat.total) * 100}%` }} />}
      </div>
    </div>
  );
}

/**
 * Per-category planned-vs-actual for one month, expandable to a per-
 * subcategory breakdown. Clicking a category/subcategory name opens
 * CategoryEntriesModal scoped to that (year, month) — same modal Categories.tsx
 * uses all-time, here scoped to a single period.
 */
export function CategoryPlannedVsActual({ entries, categories, subcategories, year, month }: Props) {
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [entriesTarget, setEntriesTarget] = useState<EntriesTarget | null>(null);

  const subName = (id?: string) => (id ? subcategories.find((s) => s.id === id)?.name : undefined) ?? t('insights.noSub');

  function toggleExpand(id: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const stats = categoryMonthStats(entries, year, month);
  const subStats = subcategoryMonthStats(entries, year, month);

  const rows = stats
    .filter((s) => s.planned > 0 || s.total > 0)
    .map((s) => ({ ...s, cat: categories.find((c) => c.id === s.categoryId) }))
    .sort((a, b) => b.total - a.total);

  if (rows.length === 0) {
    return (
      <div className="flex items-center justify-center h-24 text-slate-400 dark:text-slate-500 text-sm">
        {t('insights.pva.empty')}
      </div>
    );
  }

  const maxScale = Math.max(1, ...rows.map((r) => Math.max(r.planned, r.total)));

  return (
    <>
      <div>
        {rows.map((r) => {
          const overBudget = r.planned > 0 && r.total > r.planned;
          const subs = subStats.filter((s) => s.categoryId === r.categoryId).sort((a, b) => b.total - a.total);
          const showSubBreakdown = subs.length > 1;
          const isOpen = expanded.has(r.categoryId);
          const subMaxScale = Math.max(1, ...subs.map((s) => Math.max(s.planned, s.total)));

          return (
            <div key={r.categoryId} className="py-2">
              <div className="flex items-start gap-2">
                <button
                  onClick={() => showSubBreakdown && toggleExpand(r.categoryId)}
                  className={`flex-shrink-0 mt-0.5 text-slate-300 dark:text-slate-600 ${
                    showSubBreakdown ? 'hover:text-slate-500 hover:dark:text-slate-400 cursor-pointer' : 'invisible'
                  }`}
                >
                  {isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                </button>
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-x-2 mb-1">
                    <span
                      onClick={() => setEntriesTarget({ categoryId: r.categoryId, label: r.cat?.name ?? t('insights.other'), year, month })}
                      title={t('insights.viewEntries')}
                      className="text-sm text-slate-600 dark:text-slate-300 flex items-center gap-1.5 truncate cursor-pointer hover:underline decoration-dotted"
                    >
                      <span>{r.cat?.icon}</span>
                      <span className="truncate">{r.cat?.name ?? t('insights.other')}</span>
                    </span>
                    <span className="text-xs flex-shrink-0 ml-auto text-right">
                      <span className={`font-medium ${overBudget ? 'text-red-500 dark:text-red-400' : 'text-slate-700 dark:text-slate-200'}`}>
                        {formatBRL(r.total)}
                      </span>
                      {r.planned > 0 && <span className="text-slate-400 dark:text-slate-500"> / {formatBRL(r.planned)}</span>}
                      {r.avulso > 0 && <span className="text-amber-500 dark:text-amber-400"> {t('insights.pva.plusAvulso', { amount: formatBRL(r.avulso) })}</span>}
                    </span>
                  </div>
                  <StatBar stat={r} maxScale={maxScale} />
                </div>
              </div>

              {isOpen && (
                <div className="pl-6 mt-2 space-y-2">
                  {subs.map((s) => {
                    const subOverBudget = s.planned > 0 && s.total > s.planned;
                    return (
                      <div key={s.subcategoryId ?? 'none'}>
                        <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-x-2 mb-1">
                          <span
                            onClick={() =>
                              setEntriesTarget({
                                categoryId: r.categoryId,
                                subcategoryId: s.subcategoryId,
                                label: `${r.cat?.name ?? t('insights.other')} › ${subName(s.subcategoryId)}`,
                                year,
                                month,
                              })
                            }
                            title={t('insights.viewEntries')}
                            className="text-xs text-slate-500 dark:text-slate-400 truncate cursor-pointer hover:underline decoration-dotted"
                          >
                            {subName(s.subcategoryId)}
                          </span>
                          <span className="text-[11px] flex-shrink-0 ml-auto text-right">
                            <span className={`font-medium ${subOverBudget ? 'text-red-500 dark:text-red-400' : 'text-slate-600 dark:text-slate-300'}`}>
                              {formatBRL(s.total)}
                            </span>
                            {s.planned > 0 && <span className="text-slate-400 dark:text-slate-500"> / {formatBRL(s.planned)}</span>}
                            {s.avulso > 0 && <span className="text-amber-500 dark:text-amber-400"> (+{formatBRL(s.avulso)})</span>}
                          </span>
                        </div>
                        <StatBar stat={s} maxScale={subMaxScale} />
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="flex flex-wrap gap-x-4 gap-y-1 pt-3 text-[11px] text-slate-400 dark:text-slate-500">
        <span className="flex items-center gap-1">
          <span className="w-2 h-2 rounded-full bg-slate-200 dark:bg-slate-700" /> {t('insights.planned')}
        </span>
        <span className="flex items-center gap-1">
          <span className="w-2 h-2 rounded-full bg-blue-500" /> {t('insights.pva.paidPlanned')}
        </span>
        <span className="flex items-center gap-1">
          <span className="w-2 h-2 rounded-full bg-amber-500" /> {t('insights.avulso')}
        </span>
      </div>

      {entriesTarget && <CategoryEntriesModal target={entriesTarget} onClose={() => setEntriesTarget(null)} />}
    </>
  );
}
