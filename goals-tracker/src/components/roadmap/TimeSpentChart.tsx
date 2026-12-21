import { useMemo } from 'react';
import { format, parseISO } from 'date-fns';
import { useGoalStore } from '../../store/goalStore';
import { useRoadmapData } from '../../hooks/useRoadmapData';
import { useToday } from '../../hooks/useToday';
import { dailyTotals, formatMinutes } from '../../utils/timeStats';
import { t } from '../../i18n';

const DAYS = 14;
const MAX_GOALS = 6;

/** Hours logged per day over the last two weeks, and the goals the time went into. Plain CSS bars, like the other progress bars here. */
export function TimeSpentChart() {
  const entries = useGoalStore((s) => s.timeEntries);
  const goals = useRoadmapData();
  const today = useToday();

  const days = useMemo(() => dailyTotals(entries, DAYS, today), [entries, today]);
  const peak = Math.max(1, ...days.map((d) => d.minutes));
  const weekTotal = days.slice(-7).reduce((n, d) => n + d.minutes, 0);
  const byGoal = useMemo(() => goals.filter((g) => g.minutes > 0).sort((a, b) => b.minutes - a.minutes).slice(0, MAX_GOALS), [goals]);
  const topMinutes = byGoal[0]?.minutes ?? 1;

  if (entries.length === 0) {
    return <p className="text-sm text-slate-500 dark:text-slate-450">{t('roadmap.chart.nothing')}</p>;
  }

  return (
    <div>
      <p className="text-sm text-slate-600 dark:text-slate-300">
        <span className="font-semibold text-slate-800 dark:text-slate-100">{formatMinutes(weekTotal)}</span> {t('roadmap.chart.last7')}
      </p>
      <div className="flex items-end gap-1 h-24 mt-3">
        {days.map((d) => (
          <div key={d.date} className="flex-1 h-full flex flex-col justify-end items-center gap-1" title={`${format(parseISO(d.date), 'EEE, d MMM')}: ${formatMinutes(d.minutes)}`}>
            <div className={`w-full rounded-t ${d.minutes > 0 ? 'bg-violet-500' : 'bg-slate-100 dark:bg-slate-800'}`} style={{ height: `${d.minutes > 0 ? Math.max(6, (d.minutes / peak) * 100) : 4}%` }} />
          </div>
        ))}
      </div>
      <div className="flex gap-1 mt-1">
        {days.map((d) => (
          <span key={d.date} className={`flex-1 text-center text-[10px] ${d.date === today ? 'font-semibold text-violet-500' : 'text-slate-500 dark:text-slate-450'}`}>
            {format(parseISO(d.date), 'EEEEE')}
          </span>
        ))}
      </div>
      {byGoal.length > 0 && (
        <div className="mt-5 space-y-2.5">
          {byGoal.map((g) => (
            <div key={g.id}>
              <div className="flex items-center justify-between text-sm mb-1">
                <span className="text-slate-700 dark:text-slate-200 truncate">
                  {g.icon ?? '🎯'} {g.title}
                </span>
                <span className="text-slate-500 dark:text-slate-450 flex-shrink-0">{formatMinutes(g.minutes)}</span>
              </div>
              <div className="h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                <div className="h-full bg-violet-500 rounded-full" style={{ width: `${(g.minutes / topMinutes) * 100}%` }} />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
