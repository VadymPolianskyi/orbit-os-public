import { useMemo, useState } from 'react';
import { format, parseISO } from 'date-fns';
import { Clock, Plus, Trash2 } from 'lucide-react';
import { useGoalStore } from '../../store/goalStore';
import { formatMinutes, newestFirst } from '../../utils/timeStats';
import { withUndo } from '../../utils/undo';
import type { RoadmapSubGoal } from '../../hooks/useRoadmapData';
import { t } from '../../i18n';
import { dfLocale } from '../../utils/dateLocale';

interface Props {
  node: RoadmapSubGoal;
  onLog: () => void;
}

const SHOWN = 5;

/**
 * Time spent on a sub-goal: the total (nested sub-goals included), a "Log time"
 * button, and the days it was spent — entries on the sub-goal itself and on its tasks.
 */
export function TimeSection({ node, onLog }: Props) {
  const entries = useGoalStore((s) => s.timeEntries);
  const deleteTimeEntry = useGoalStore((s) => s.deleteTimeEntry);
  const [all, setAll] = useState(false);

  const taskTitle = useMemo(() => new Map(node.tasks.map((t) => [t.id, t.title])), [node.tasks]);
  const mine = useMemo(
    () => newestFirst(entries.filter((e) => e.targetId === node.id || taskTitle.has(e.targetId))),
    [entries, node.id, taskTitle]
  );
  const shown = all ? mine : mine.slice(0, SHOWN);
  const nested = node.minutes - node.ownMinutes;

  return (
    <section className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800">
      <div className="flex items-center gap-2 mb-1">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-450">{t('roadmap.ts.time')}</h3>
        <span className="text-sm font-medium text-slate-700 dark:text-slate-200">{formatMinutes(node.minutes)}</span>
        {nested > 0 && <span className="text-[11px] text-slate-500 dark:text-slate-450">{t('roadmap.ts.inSubs', { time: formatMinutes(nested) })}</span>}
        <button
          onClick={onLog}
          className="ml-auto flex items-center gap-1 px-2 py-1 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 hover:dark:bg-slate-800 transition-colors"
        >
          <Plus size={12} /> {t('roadmap.logTime')}
        </button>
      </div>
      {mine.length === 0 ? (
        <p className="flex items-center gap-1.5 text-sm text-slate-500 dark:text-slate-450">
          <Clock size={13} /> {t('roadmap.ts.nothing')}
        </p>
      ) : (
        <ul>
          {shown.map((e) => (
            <li key={e.id} className="group flex items-center gap-2 py-1 text-sm">
              <span className="w-28 flex-shrink-0 text-slate-600 dark:text-slate-300">{format(parseISO(e.date), 'EEE, d MMM', { locale: dfLocale() })}</span>
              <span className="w-14 flex-shrink-0 font-medium text-slate-700 dark:text-slate-200">{formatMinutes(e.minutes)}</span>
              <span className="flex-1 min-w-0 truncate text-slate-500 dark:text-slate-450">
                {e.kind === 'task' && <span className="text-slate-600 dark:text-slate-300">{taskTitle.get(e.targetId)}</span>}
                {e.kind === 'task' && e.note ? ' · ' : ''}
                {e.note}
              </span>
              <button
                onClick={() => withUndo(t('roadmap.ts.removed', { time: formatMinutes(e.minutes), date: format(parseISO(e.date), 'd MMM', { locale: dfLocale() }) }), () => deleteTimeEntry(e.id))}
                title={t('roadmap.ts.deleteEntry')}
                className="opacity-0 group-hover:opacity-100 focus:opacity-100 [@media(hover:none)]:opacity-100 p-1 text-slate-300 dark:text-slate-600 hover:text-rose-500 hover:bg-rose-50 hover:dark:bg-rose-400/10 rounded transition-colors"
              >
                <Trash2 size={13} />
              </button>
            </li>
          ))}
          {mine.length > SHOWN && (
            <li>
              <button onClick={() => setAll((v) => !v)} className="text-xs text-slate-500 dark:text-slate-450 hover:text-violet-500 pt-1">
                {all ? t('roadmap.ts.showLess') : t('roadmap.ts.showAll', { count: mine.length })}
              </button>
            </li>
          )}
        </ul>
      )}
    </section>
  );
}
