import { useState } from 'react';
import { Modal } from '../shared/Modal';
import { NumberInput } from '../shared/NumberInput';
import { useGoalStore } from '../../store/goalStore';
import { useBodyStore } from '../../store/bodyStore';
import { useGoalValues } from '../../hooks/useGoalValues';
import { today } from '../../utils/dates';
import {
  goalLabel,
  goalUnit,
  goalHorizon,
  allowedDirections,
  defaultDirection,
  DIRECTION_LABELS,
  GOAL_TYPES_BY_HORIZON,
  HORIZON_LABELS,
  HORIZON_BLURBS,
} from '../../utils/goals';
import type { Goal, GoalDirection, GoalHorizon, GoalType } from '../../types';
import { t } from '../../i18n';

interface Props {
  initial?: Goal;
  onClose: () => void;
}

const HORIZONS: GoalHorizon[] = ['daily', 'weekly', 'long_term'];

export function GoalForm({ initial, onClose }: Props) {
  const { addGoal, updateGoal } = useGoalStore();
  const bodyGoal = useBodyStore((s) => s.profile.bodyGoal);
  const { values } = useGoalValues();

  const [type, setType] = useState<GoalType>(initial?.type ?? 'daily_calories');
  const [direction, setDirection] = useState<GoalDirection>(
    initial?.direction ?? defaultDirection(initial?.type ?? 'daily_calories', bodyGoal)
  );
  const [target, setTarget] = useState(String(initial?.target ?? ''));
  const [note, setNote] = useState(initial?.note ?? '');

  const horizon = goalHorizon(type);
  const directions = allowedDirections(type);
  const current = values[type];

  // Changing type can invalidate the chosen direction, so re-seed it from the new
  // type's default rather than leaving an option that isn't offered anymore.
  function handleTypeChange(next: GoalType) {
    setType(next);
    setDirection(defaultDirection(next, bodyGoal));
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const data: Omit<Goal, 'id'> = {
      type,
      target: Number(target),
      direction,
      startDate: initial?.startDate ?? today(),
      // `reach` scores from where you started, so capture that now. Editing an
      // existing goal keeps its original anchor — otherwise progress resets to 0%.
      baseline:
        direction === 'reach'
          ? (initial?.direction === 'reach' ? initial.baseline : undefined) ??
            (current.hasData ? current.value : undefined)
          : undefined,
      note: note.trim() || undefined,
    };
    if (initial) updateGoal(initial.id, data);
    else addGoal(data);
    onClose();
  }

  return (
    <Modal title={initial ? t('goals.edit') : t('goals.add')} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <label className="block">
          <span className="text-sm font-medium text-slate-700 dark:text-slate-300 mb-1 block">{t('goals.type')}</span>
          <select
            value={type}
            onChange={(e) => handleTypeChange(e.target.value as GoalType)}
            className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-orange-500"
          >
            {HORIZONS.map((h) => (
              <optgroup key={h} label={HORIZON_LABELS[h]}>
                {GOAL_TYPES_BY_HORIZON[h].map((t) => (
                  <option key={t} value={t}>{goalLabel(t)}</option>
                ))}
              </optgroup>
            ))}
          </select>
          <p className="text-xs text-slate-400 dark:text-slate-500 mt-1">
            {HORIZON_LABELS[horizon]} — {HORIZON_BLURBS[horizon]}
          </p>
        </label>

        <label className="block">
          <span className="text-sm font-medium text-slate-700 dark:text-slate-300 mb-1 block">{t('goals.scored')}</span>
          <select
            value={direction}
            onChange={(e) => setDirection(e.target.value as GoalDirection)}
            disabled={directions.length === 1}
            className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800 disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-orange-500"
          >
            {directions.map((d) => (
              <option key={d} value={d}>{DIRECTION_LABELS[d]}</option>
            ))}
          </select>
        </label>

        <NumberInput
          label={t('goals.target', { unit: goalUnit(type) })}
          value={target}
          onChange={setTarget}
          unit={goalUnit(type)}
          placeholder="0"
          min={0}
          step={type === 'weekly_workouts' || type === 'total_workouts' || type === 'weekly_rest_days' ? 1 : 0.1}
          required
        />

        <div className="rounded-lg bg-slate-50 dark:bg-slate-800/50 px-3 py-2 text-xs text-slate-500 dark:text-slate-400">
          {current.hasData ? (
            <>
              {t('goals.currently')} <span className="font-semibold text-slate-700 dark:text-slate-200">
                {current.value} {goalUnit(type)}
              </span>
              {horizon !== 'long_term' && (horizon === 'daily' ? t('goals.today') : t('goals.week'))}
              {direction === 'reach' && !initial && t('goals.start')}
            </>
          ) : (
            <>{t('goals.noMeasure')}</>
          )}
        </div>

        <label className="block">
          <span className="text-sm font-medium text-slate-700 dark:text-slate-300 mb-1 block">{t('goals.note')}</span>
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={t('goals.notePh')}
            className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-orange-500"
          />
        </label>

        <div className="flex gap-3 pt-2">
          <button type="button" onClick={onClose} className="flex-1 px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors">
            {t('common.cancel')}
          </button>
          <button type="submit" className="flex-1 px-4 py-2 rounded-lg bg-orange-500 hover:bg-orange-600 text-white text-sm font-medium transition-colors">
            {initial ? t('common.save') : t('goals.add')}
          </button>
        </div>
      </form>
    </Modal>
  );
}
