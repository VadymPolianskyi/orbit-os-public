import { useState, useMemo } from 'react';
import { Plus, Dumbbell, Flame, Timer } from 'lucide-react';
import { useWorkoutStore } from '../store/workoutStore';
import { WorkoutCard } from '../components/workouts/WorkoutCard';
import { WorkoutForm } from '../components/workouts/WorkoutForm';
import { ActivityIcon } from '../components/workouts/ActivityIcon';
import { ACTIVITY_LABELS, ACTIVITY_COLORS, ACTIVITY_TYPES } from '../components/workouts/activityMeta';
import { EmptyState } from '../components/shared/EmptyState';
import { formatDayLabel, formatMonthLabel } from '../utils/dates';
import type { ActivityType, WorkoutSession } from '../types';
import { t } from '../i18n';

interface DayGroup {
  date: string;
  sessions: WorkoutSession[];
  minutes: number;
  calories: number;
  /** Month heading to render above this day, when the list crosses into a new month. */
  monthLabel?: string;
}

function groupByDay(sessions: WorkoutSession[]): DayGroup[] {
  const byDate = new Map<string, WorkoutSession[]>();
  for (const s of sessions) {
    const list = byDate.get(s.date);
    if (list) list.push(s);
    else byDate.set(s.date, [s]);
  }

  const groups = [...byDate.entries()]
    .sort((a, b) => b[0].localeCompare(a[0])) // newest day first
    .map(([date, daySessions]) => ({
      date,
      sessions: daySessions,
      minutes: daySessions.reduce((sum, s) => sum + (s.durationMin || 0), 0),
      calories: daySessions.reduce((sum, s) => sum + (s.caloriesBurned || 0), 0),
    }));

  // Tag the first day of each month so long histories stay navigable.
  let lastMonth = '';
  for (const g of groups) {
    const month = g.date.slice(0, 7);
    if (month !== lastMonth) {
      (g as DayGroup).monthLabel = formatMonthLabel(g.date);
      lastMonth = month;
    }
  }
  return groups;
}

export function Workouts() {
  const sessions = useWorkoutStore((s) => s.sessions);
  const [adding, setAdding] = useState(false);
  const [filter, setFilter] = useState<ActivityType | 'all'>('all');

  const { groups, counts, typesPresent } = useMemo(() => {
    const counts = {} as Record<ActivityType, number>;
    for (const s of sessions) counts[s.type] = (counts[s.type] ?? 0) + 1;
    const typesPresent = ACTIVITY_TYPES.filter((t) => counts[t] > 0);
    const visible = filter === 'all' ? sessions : sessions.filter((s) => s.type === filter);
    return { groups: groupByDay(visible), counts, typesPresent };
  }, [sessions, filter]);

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100">{t('workouts.title')}</h1>
        <button
          onClick={() => setAdding(true)}
          className="flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium bg-orange-500 hover:bg-orange-600 text-white rounded-lg transition-colors"
        >
          <Plus size={14} /> {t('workouts.logWorkout')}
        </button>
      </div>

      {sessions.length === 0 ? (
        <EmptyState
          icon={<Dumbbell size={40} />}
          title={t('workouts.emptyTitle')}
          description={t('workouts.emptyBody')}
          action={
            <button onClick={() => setAdding(true)} className="px-4 py-2 bg-orange-500 hover:bg-orange-600 text-white text-sm font-medium rounded-lg transition-colors">
              {t('workouts.logFirst')}
            </button>
          }
        />
      ) : (
        <>
          {/* Activity filter — only offers types that actually appear in the log. */}
          <div className="flex flex-wrap gap-1.5">
            <button
              onClick={() => setFilter('all')}
              className={`px-2.5 py-1 rounded-full text-xs font-medium border transition-colors ${
                filter === 'all'
                  ? 'bg-slate-800 dark:bg-slate-100 text-white dark:text-slate-900 border-transparent'
                  : 'border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              {t('workouts.all', { count: sessions.length })}
            </button>
            {typesPresent.map((type) => (
              <button
                key={type}
                onClick={() => setFilter(filter === type ? 'all' : type)}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border transition-colors ${
                  filter === type
                    ? 'text-white border-transparent'
                    : 'border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
                style={filter === type ? { backgroundColor: ACTIVITY_COLORS[type] } : undefined}
              >
                <span style={filter === type ? undefined : { color: ACTIVITY_COLORS[type] }}>
                  <ActivityIcon type={type} size={12} />
                </span>
                {ACTIVITY_LABELS[type]} {counts[type]}
              </button>
            ))}
          </div>

          {groups.length === 0 ? (
            <p className="text-sm text-slate-400 dark:text-slate-500 py-8 text-center">
              {t('workouts.noneOfType', { type: filter !== 'all' ? ACTIVITY_LABELS[filter] : '' })}
            </p>
          ) : (
            <div className="space-y-6">
              {groups.map((group) => (
                <div key={group.date}>
                  {group.monthLabel && (
                    <div className="flex items-center gap-3 mb-4 mt-2 first:mt-0">
                      <span className="text-xs font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">
                        {group.monthLabel}
                      </span>
                      <span className="flex-1 h-px bg-slate-100 dark:bg-slate-800" />
                    </div>
                  )}

                  {/* Sticky so the day you're looking at stays identified while scrolling. */}
                  <div className="sticky top-0 z-10 -mx-1 px-1 py-1.5 bg-slate-50/95 dark:bg-slate-950/95 backdrop-blur-sm">
                    <div className="flex items-baseline justify-between gap-3">
                      <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                        {formatDayLabel(group.date)}
                      </h2>
                      <div className="flex items-center gap-3 text-[11px] text-slate-400 dark:text-slate-500">
                        <span>{t('workouts.sessions', { count: group.sessions.length })}</span>
                        <span className="flex items-center gap-1"><Timer size={11} />{t('workouts.min', { min: group.minutes })}</span>
                        {group.calories > 0 && (
                          <span className="flex items-center gap-1"><Flame size={11} />{group.calories.toLocaleString()} kcal</span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="space-y-3 mt-2">
                    {group.sessions.map((session) => (
                      <WorkoutCard key={session.id} session={session} showDate={false} />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {adding && <WorkoutForm onClose={() => setAdding(false)} />}
    </div>
  );
}
