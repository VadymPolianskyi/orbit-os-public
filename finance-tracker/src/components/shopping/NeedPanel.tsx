import { AlertTriangle } from 'lucide-react';
import { useCategoryStore } from '../../store/categoryStore';
import { PRIORITIES, RECENT_DAYS, type CategoryNeed } from '../../selectors/shoppingSelectors';
import { formatBRL } from '../../utils/formatters';
import { PRIORITY_OPACITY, priorityLabel } from './shoppingUi';
import { t } from '../../i18n';

interface Props {
  rows: CategoryNeed[];
  activeCategoryId: string | null;
  onSelect: (categoryId: string | null) => void;
}

/**
 * "Onde está a necessidade" — one bar per category, the open estimate split by
 * priority in steps of the category's own colour, with what was bought from it
 * lately underneath. Answers "what do we mostly need" and "which category have
 * we been ignoring" in the same glance.
 */
export function NeedPanel({ rows, activeCategoryId, onSelect }: Props) {
  const { getCategoryById } = useCategoryStore();
  const max = Math.max(1, ...rows.map((r) => r.openEstimate));
  const neglected = rows.filter((r) => r.neglected);

  return (
    <section className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-5 shadow-sm">
      <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-100">{t('bshop.needTitle')}</h2>
      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{t('bshop.needHint')}</p>

      <div className="flex items-center gap-3 mt-3 text-[11px] text-slate-500 dark:text-slate-400">
        {PRIORITIES.map((p) => (
          <span key={p} className="flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-sm bg-slate-500 dark:bg-slate-300" style={{ opacity: PRIORITY_OPACITY[p] }} />
            {priorityLabel(p)}
          </span>
        ))}
      </div>

      {neglected.length > 0 && (
        <div className="mt-3 flex gap-2 text-xs text-amber-800 dark:text-amber-200 bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 rounded-lg px-3 py-2">
          <AlertTriangle size={14} className="shrink-0 mt-0.5" />
          <span>
            {neglected.map((r) => getCategoryById(r.categoryId)?.name ?? '?').join(', ')}{' '}
            {t('bshop.neglected', { count: neglected.length, n: RECENT_DAYS })}
          </span>
        </div>
      )}

      {rows.length === 0 ? (
        <p className="text-xs text-slate-400 dark:text-slate-500 mt-4">{t('bshop.addToSee')}</p>
      ) : (
        <ul className="mt-4 space-y-3">
          {rows.map((r) => {
            const cat = getCategoryById(r.categoryId);
            const color = cat?.color ?? '#64748b';
            const active = activeCategoryId === r.categoryId;
            const dimmed = activeCategoryId !== null && !active;
            return (
              <li key={r.categoryId}>
                <button
                  type="button"
                  onClick={() => onSelect(active ? null : r.categoryId)}
                  aria-pressed={active}
                  className={`w-full text-left rounded-lg -mx-2 px-2 py-1.5 transition-colors hover:bg-slate-50 hover:dark:bg-slate-800/60 ${active ? 'bg-slate-50 dark:bg-slate-800/60' : ''} ${dimmed ? 'opacity-50' : ''}`}
                >
                  <div className="flex items-center justify-between gap-2 text-sm">
                    <span className="flex items-center gap-1.5 min-w-0 font-medium text-slate-700 dark:text-slate-200">
                      <span className="truncate">{cat?.icon ? `${cat.icon} ` : ''}{cat?.name ?? t('bshop.noCategory')}</span>
                      {r.neglected && (
                        <span className="text-[10px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300">{t('bshop.forgotten')}</span>
                      )}
                    </span>
                    <span className="tabular-nums font-semibold text-slate-700 dark:text-slate-200">{formatBRL(r.openEstimate)}</span>
                  </div>
                  <div className="mt-1.5 h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden flex" style={{ width: '100%' }}>
                    {PRIORITIES.map((p) =>
                      r.byPriority[p] > 0 ? (
                        <span
                          key={p}
                          title={`${priorityLabel(p)}: ${formatBRL(r.byPriority[p])} (${r.countByPriority[p]})`}
                          style={{ width: `${(r.byPriority[p] / max) * 100}%`, backgroundColor: color, opacity: PRIORITY_OPACITY[p] }}
                        />
                      ) : null
                    )}
                  </div>
                  <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    {t('bshop.items', { count: r.openCount })}
                    {r.countByPriority.urgent > 0 && <span className="text-rose-600 dark:text-rose-400">{t('bshop.urgentCount', { count: r.countByPriority.urgent })}</span>}
                    {' · '}
                    {r.recentBoughtCount > 0 ? t('bshop.boughtRecent', { amount: formatBRL(r.recentBoughtAmount), n: RECENT_DAYS }) : t('bshop.noneRecent', { n: RECENT_DAYS })}
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
