import { useState } from 'react';
import { Modal } from '../shared/Modal';
import { DatePicker } from '../shared/DatePicker';
import { NumberInput } from '../shared/NumberInput';
import { ExerciseLogger } from './ExerciseLogger';
import { CalorieEstimateHint } from './CalorieEstimateHint';
import { ACTIVITY_TYPES, ACTIVITY_LABELS, isDefaultWorkoutName } from './activityMeta';
import { useWorkoutStore } from '../../store/workoutStore';
import { useBodyStore } from '../../store/bodyStore';
import { estimateCalories } from '../../utils/calorieEstimate';
import { today } from '../../utils/dates';
import type { WorkoutSession, ActivityType, Exercise } from '../../types';
import { t } from '../../i18n';

interface Props {
  initial?: WorkoutSession;
  onClose: () => void;
}

export function WorkoutForm({ initial, onClose }: Props) {
  const { addSession, updateSession } = useWorkoutStore();
  const sessions = useWorkoutStore((s) => s.sessions);
  const bodyEntries = useBodyStore((s) => s.entries);
  const [date, setDate] = useState(initial?.date ?? today());
  const [type, setType] = useState<ActivityType>(initial?.type ?? 'gym');
  const [name, setName] = useState(initial && !isDefaultWorkoutName(initial) ? (initial.name ?? '') : '');
  const [duration, setDuration] = useState(String(initial?.durationMin ?? ''));
  const [calories, setCalories] = useState(String(initial?.caloriesBurned ?? ''));
  const [estimated, setEstimated] = useState(initial?.caloriesEstimated ?? false);
  const [note, setNote] = useState(initial?.note ?? '');
  const [exercises, setExercises] = useState<Exercise[]>(initial?.exercises ?? []);

  // Latest recorded bodyweight — the fallback when there aren't yet any
  // watch-recorded sessions to calibrate against. Sorted outside the selector
  // (Zustand v5: never derive inside one).
  const latestWeight = [...bodyEntries]
    .filter((e) => e.weight)
    .sort((a, b) => b.date.localeCompare(a.date))[0]?.weight;

  const durationMin = Number(duration) || 0;
  // Offer an estimate only when the user hasn't recorded a figure themselves.
  const showEstimate = !calories && durationMin > 0;
  const estimate = showEstimate
    ? estimateCalories(type, durationMin, sessions, latestWeight)
    : null;

  function applyEstimate() {
    if (!estimate?.total) return;
    setCalories(String(estimate.total));
    setEstimated(true);
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const data: Omit<WorkoutSession, 'id'> = {
      date,
      type,
      name: name.trim() || ACTIVITY_LABELS[type],
      durationMin: Number(duration),
      caloriesBurned: calories ? Number(calories) : undefined,
      caloriesEstimated: calories && estimated ? true : undefined,
      note: note.trim() || undefined,
      exercises: type === 'gym' && exercises.length > 0 ? exercises : undefined,
    };
    if (initial) {
      updateSession(initial.id, data);
    } else {
      addSession(data);
    }
    onClose();
  }

  return (
    <Modal title={initial ? t('workouts.edit') : t('workouts.log')} onClose={onClose} wide>
      <form onSubmit={handleSubmit} className="space-y-4">
        <DatePicker label={t('workouts.date')} value={date} onChange={setDate} required />

        <label className="block">
          <span className="text-sm font-medium text-slate-700 dark:text-slate-300 mb-1 block">{t('workouts.activityType')}</span>
          <select
            value={type}
            onChange={(e) => setType(e.target.value as ActivityType)}
            className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-orange-500"
          >
            {ACTIVITY_TYPES.map((a) => (
              <option key={a} value={a}>{ACTIVITY_LABELS[a]}</option>
            ))}
          </select>
        </label>

        <label className="block">
          <span className="text-sm font-medium text-slate-700 dark:text-slate-300 mb-1 block">{t('workouts.nameOptional')}</span>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={ACTIVITY_LABELS[type]}
            className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-orange-500"
          />
        </label>

        <div className="grid grid-cols-2 gap-3">
          <NumberInput label={t('workouts.duration')} value={duration} onChange={setDuration} unit="min" placeholder="60" min={1} required />
          <NumberInput
            label={t('workouts.caloriesBurned')}
            value={calories}
            onChange={(v) => { setCalories(v); setEstimated(false); }}
            unit="kcal"
            placeholder={t('workouts.optional')}
            min={0}
          />
        </div>

        {estimate && (
          <CalorieEstimateHint
            estimate={estimate}
            durationMin={durationMin}
            activityLabel={ACTIVITY_LABELS[type]}
            onApply={applyEstimate}
          />
        )}

        <label className="block">
          <span className="text-sm font-medium text-slate-700 dark:text-slate-300 mb-1 block">{t('workouts.note')}</span>
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={t('workouts.notePlaceholder')}
            className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-orange-500"
          />
        </label>

        {type === 'gym' && (
          <ExerciseLogger exercises={exercises} onChange={setExercises} />
        )}

        <div className="flex gap-3 pt-2">
          <button type="button" onClick={onClose} className="flex-1 px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors">
            {t('common.cancel')}
          </button>
          <button type="submit" className="flex-1 px-4 py-2 rounded-lg bg-orange-500 hover:bg-orange-600 text-white text-sm font-medium transition-colors">
            {initial ? t('common.save') : t('workouts.submitLog')}
          </button>
        </div>
      </form>
    </Modal>
  );
}
