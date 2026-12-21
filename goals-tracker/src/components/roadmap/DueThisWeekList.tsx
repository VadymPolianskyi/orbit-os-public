import { useState } from 'react';
import { AlertCircle, Clock, CalendarClock, ChevronDown } from 'lucide-react';
import { useRoadmapData } from '../../hooks/useRoadmapData';
import { useDueThisWeek } from '../../hooks/useDueThisWeek';
import { dueDateLabel } from '../../utils/dueDateStatus';
import { t } from '../../i18n';

const badge = (overdue: boolean) =>
  `flex-shrink-0 text-[10px] font-medium px-1.5 py-0.5 rounded-full ${
    overdue ? 'bg-rose-50 dark:bg-rose-400/10 text-rose-600 dark:text-rose-400' : 'bg-amber-50 dark:bg-amber-400/10 text-amber-600 dark:text-amber-400'
  }`;

// "What needs attention soon" — overdue + due-within-7-days goals/sub-goals/tasks, most urgent first.
// One line until opened (it used to push the whole map below the fold), and nothing at all when
// everything's on track.
export function DueThisWeekList() {
  const goals = useRoadmapData();
  const items = useDueThisWeek(goals);
  const [open, setOpen] = useState(false);

  if (items.length === 0) return null;
  const first = items[0];
  const overdue = items.filter((i) => i.urgency === 'overdue').length;

  return (
    <div className="mb-5 bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl">
      <button
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex items-center gap-2 w-full px-4 py-3 text-left rounded-2xl"
      >
        <CalendarClock size={15} className="text-violet-500 dark:text-violet-400 flex-shrink-0" />
        <span className="text-sm font-semibold text-slate-800 dark:text-slate-100 flex-shrink-0">
          {t('roadmap.dueWeek', { count: items.length })}
        </span>
        {overdue > 0 && <span className={badge(true)}>{t('roadmap.overdueCount', { count: overdue })}</span>}
        {!open && (
          <span className="hidden sm:block flex-1 min-w-0 truncate text-sm text-slate-500 dark:text-slate-450">
            · {first.title}
            {first.context && ` — ${first.context}`}
          </span>
        )}
        <ChevronDown size={16} className={`ml-auto flex-shrink-0 text-slate-500 dark:text-slate-450 transition-transform duration-200 ${open ? 'rotate-180' : ''}`} />
      </button>
      <div className="collapsible" data-open={open}>
        <div inert={!open}>
          <div className="px-4 pb-3 space-y-2">
            {items.map((item) => {
              const isOverdue = item.urgency === 'overdue';
              const Icon = isOverdue ? AlertCircle : Clock;
              return (
                <div key={item.id} className="flex items-center gap-2 text-sm">
                  <Icon size={13} className={`flex-shrink-0 ${isOverdue ? 'text-rose-500 dark:text-rose-400' : 'text-amber-500 dark:text-amber-400'}`} />
                  <span className="flex-1 min-w-0 truncate text-slate-700 dark:text-slate-200">
                    {item.title}
                    {item.context && <span className="text-slate-500 dark:text-slate-450"> · {item.context}</span>}
                  </span>
                  <span className={badge(isOverdue)}>{dueDateLabel(item.dueDate)}</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
