import { useState } from 'react';
import { Pencil, Trash2, Clock, Flame, ChevronDown, ChevronUp } from 'lucide-react';
import { ActivityIcon } from './ActivityIcon';
import { activityLabel, workoutDisplayName, isDefaultWorkoutName } from './activityMeta';
import { WorkoutForm } from './WorkoutForm';
import { ConfirmDialog } from '../shared/ConfirmDialog';
import { useWorkoutStore } from '../../store/workoutStore';
import { formatDate } from '../../utils/dates';
import type { WorkoutSession } from '../../types';
import { t } from '../../i18n';

interface Props {
  session: WorkoutSession;
  /** Off when the card sits under a day heading that already states the date. */
  showDate?: boolean;
}

export function WorkoutCard({ session, showDate = true }: Props) {
  const { deleteSession } = useWorkoutStore();
  const [editing, setEditing] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const hasExercises = session.exercises && session.exercises.length > 0;
  const displayName = workoutDisplayName(session);
  // Under a day heading the date is already stated, so the subtitle falls back to
  // the activity — unless the name IS the activity, which would just repeat it.
  const subtitle = showDate
    ? formatDate(session.date)
    : isDefaultWorkoutName(session)
      ? null
      : activityLabel(session.type);

  return (
    <>
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-100 dark:border-slate-800 p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 flex-1 min-w-0">
            <div className="w-10 h-10 bg-orange-50 dark:bg-orange-400/10 rounded-xl flex items-center justify-center text-orange-500 dark:text-orange-400 flex-shrink-0">
              <ActivityIcon type={session.type} size={20} />
            </div>
            <div className="min-w-0">
              <p className="font-semibold text-slate-800 dark:text-slate-100 truncate">{displayName}</p>
              {subtitle && <p className="text-xs text-slate-400 dark:text-slate-500">{subtitle}</p>}
            </div>
          </div>
          <div className="flex items-center gap-1">
            <button onClick={() => setEditing(true)} className="p-1.5 text-slate-400 hover:text-orange-500 hover:bg-orange-50 dark:hover:bg-orange-400/10 rounded-lg transition-colors">
              <Pencil size={13} />
            </button>
            <button onClick={() => setConfirming(true)} aria-label={t('workouts.delete')} className="p-1.5 text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-400/10 rounded-lg transition-colors">
              <Trash2 size={13} />
            </button>
          </div>
        </div>

        <div className="flex items-center gap-4 mt-3 text-xs text-slate-500 dark:text-slate-400">
          <span className="flex items-center gap-1"><Clock size={12} />{t('workouts.min', { min: session.durationMin })}</span>
          {session.caloriesBurned && (
            <span
              className="flex items-center gap-1"
              title={session.caloriesEstimated ? t('workouts.estimatedTitle') : undefined}
            >
              <Flame size={12} />
              {session.caloriesBurned} kcal
              {session.caloriesEstimated && <span className="text-slate-400 dark:text-slate-500">{t('workouts.estShort')}</span>}
            </span>
          )}
          {hasExercises && (
            <button onClick={() => setExpanded(!expanded)} className="flex items-center gap-1 text-orange-500 dark:text-orange-400 ml-auto">
              {t('workouts.exercises', { count: session.exercises!.length })}
              {expanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
            </button>
          )}
        </div>

        {session.note && <p className="mt-2 text-xs text-slate-400 dark:text-slate-500 italic">{session.note}</p>}

        {expanded && hasExercises && (
          <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
            {session.exercises!.map((ex, i) => (
              <div key={i}>
                <p className="text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">{ex.name}</p>
                <div className="flex flex-wrap gap-1">
                  {ex.sets.map((set, j) => (
                    <span key={j} className="text-xs bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 px-2 py-0.5 rounded-md">
                      {set.reps != null ? t('workouts.reps', { reps: set.reps }) : ''}
                      {set.weight != null ? ` × ${set.weight}kg` : ''}{/* i18n-ignore */}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
      {editing && <WorkoutForm initial={session} onClose={() => setEditing(false)} />}
      {confirming && (
        <ConfirmDialog
          title={t('workouts.deleteTitle')}
          message={t('workouts.deleteMessage', { name: displayName, date: formatDate(session.date), min: session.durationMin })}
          onConfirm={() => { deleteSession(session.id); setConfirming(false); }}
          onCancel={() => setConfirming(false)}
        />
      )}
    </>
  );
}
