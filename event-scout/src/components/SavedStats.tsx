import type { Category, MyEvent } from '../types';
import { CATEGORY_META, categoryLabel } from '../utils/categories';
import { STATUS_META, STATUSES, statusLabel } from '../utils/status';
import { categoryBreakdown, countByStatus } from '../utils/stats';

interface Props {
  myEvents: MyEvent[];
  categories: Category[];
}

export function SavedStats({ myEvents, categories }: Props) {
  if (myEvents.length === 0) return null;

  const counts = countByStatus(myEvents);
  const rows = categoryBreakdown(myEvents, categories);
  const maxTotal = Math.max(...rows.map((r) => r.total), 1);

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-4 mb-5 space-y-4">
      <div className="flex items-center gap-2 flex-wrap">
        {STATUSES.map((status) => (
          <span
            key={status}
            className="flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-full"
            style={{ backgroundColor: STATUS_META[status].color + '15', color: STATUS_META[status].color }}
          >
            {STATUS_META[status].icon} {statusLabel(status)}
            <span className="font-semibold">{counts[status]}</span>
          </span>
        ))}
      </div>

      {rows.length > 0 && (
        <div className="space-y-2">
          {rows.map((row) => {
            const meta = CATEGORY_META[row.category];
            const visitedPct = (row.visited / maxTotal) * 100;
            const dismissedPct = (row.dismissed / maxTotal) * 100;
            return (
              <div key={row.category} className="flex items-center gap-2 text-xs">
                <span className="w-28 flex-shrink-0 truncate text-slate-500 dark:text-slate-400 flex items-center gap-1">
                  {meta.icon} {categoryLabel(row.category)}
                </span>
                <div className="flex-1 h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden flex">
                  <div style={{ width: `${visitedPct}%`, backgroundColor: STATUS_META.visited.color }} />
                  <div style={{ width: `${dismissedPct}%`, backgroundColor: STATUS_META.dismissed.color }} />
                </div>
                <span className="w-8 flex-shrink-0 text-right text-slate-400 dark:text-slate-500">{row.total}</span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
