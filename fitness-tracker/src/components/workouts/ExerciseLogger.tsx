import { Plus, Trash2 } from 'lucide-react';
import type { Exercise } from '../../types';
import { t } from '../../i18n';

interface Props {
  exercises: Exercise[];
  onChange: (exercises: Exercise[]) => void;
}

export function ExerciseLogger({ exercises, onChange }: Props) {
  function addExercise() {
    onChange([...exercises, { name: '', sets: [{ reps: undefined, weight: undefined }] }]);
  }

  function updateName(i: number, name: string) {
    const next = exercises.map((ex, idx) => idx === i ? { ...ex, name } : ex);
    onChange(next);
  }

  function addSet(i: number) {
    const next = exercises.map((ex, idx) =>
      idx === i ? { ...ex, sets: [...ex.sets, { reps: undefined, weight: undefined }] } : ex
    );
    onChange(next);
  }

  function updateSet(exIdx: number, setIdx: number, field: 'reps' | 'weight', value: string) {
    const next = exercises.map((ex, i) =>
      i === exIdx
        ? {
            ...ex,
            sets: ex.sets.map((s, j) =>
              j === setIdx ? { ...s, [field]: value ? Number(value) : undefined } : s
            ),
          }
        : ex
    );
    onChange(next);
  }

  function removeSet(exIdx: number, setIdx: number) {
    const next = exercises.map((ex, i) =>
      i === exIdx ? { ...ex, sets: ex.sets.filter((_, j) => j !== setIdx) } : ex
    );
    onChange(next.filter((ex) => ex.sets.length > 0));
  }

  function removeExercise(i: number) {
    onChange(exercises.filter((_, idx) => idx !== i));
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium text-slate-700 dark:text-slate-300">{t('workouts.exercises')}</span>
        <button type="button" onClick={addExercise} className="flex items-center gap-1 text-xs text-orange-600 dark:text-orange-400 hover:text-orange-700 font-medium">
          <Plus size={13} /> {t('workouts.addExercise')}
        </button>
      </div>

      {exercises.map((ex, i) => (
        <div key={i} className="bg-slate-50 dark:bg-slate-800/50 rounded-xl p-3 space-y-2">
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={ex.name}
              onChange={(e) => updateName(i, e.target.value)}
              placeholder={t('workouts.exerciseName')}
              className="flex-1 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-1.5 text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-orange-500"
            />
            <button type="button" onClick={() => removeExercise(i)} className="p-1.5 text-slate-400 hover:text-rose-500 transition-colors">
              <Trash2 size={13} />
            </button>
          </div>

          <div className="space-y-1">
            {ex.sets.map((set, j) => (
              <div key={j} className="flex items-center gap-2">
                <span className="text-xs text-slate-400 w-10">{t('workouts.set', { n: j + 1 })}</span>
                <input
                  type="number"
                  value={set.reps ?? ''}
                  onChange={(e) => updateSet(i, j, 'reps', e.target.value)}
                  placeholder={t('workouts.repsPlaceholder')}
                  min={0}
                  className="w-20 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 text-xs text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-orange-500"
                />
                <input
                  type="number"
                  value={set.weight ?? ''}
                  onChange={(e) => updateSet(i, j, 'weight', e.target.value)}
                  placeholder="kg"
                  min={0}
                  step={0.5}
                  className="w-20 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 text-xs text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-orange-500"
                />
                <button type="button" onClick={() => removeSet(i, j)} className="text-slate-300 hover:text-rose-400 transition-colors">
                  <Trash2 size={11} />
                </button>
              </div>
            ))}
          </div>

          <button type="button" onClick={() => addSet(i)} className="text-xs text-slate-400 hover:text-orange-500 transition-colors">
            {t('workouts.addSet')}
          </button>
        </div>
      ))}
    </div>
  );
}
