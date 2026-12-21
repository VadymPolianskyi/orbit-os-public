import { useState } from 'react';
import { Pencil, Trash2 } from 'lucide-react';
import { useGoalStore } from '../../store/goalStore';
import { GoalForm } from './GoalForm';
import { ConfirmDialog } from '../shared/ConfirmDialog';
import { evaluateGoal, goalLabel, goalUnit, DIRECTION_LABELS } from '../../utils/goals';
import { STATUS_STYLES } from './statusStyles';
import type { Goal } from '../../types';
import { t } from '../../i18n';

interface Props {
  goal: Goal;
  currentValue: number;
  hasData: boolean;
}

export function GoalCard({ goal, currentValue, hasData }: Props) {
  const { deleteGoal } = useGoalStore();
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const progress = evaluateGoal(goal, currentValue, hasData);
  const style = STATUS_STYLES[progress.status];

  return (
    <>
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-100 dark:border-slate-800 p-4">
        <div className="flex items-start justify-between gap-2 mb-3">
          <div className="min-w-0">
            <p className="font-semibold text-slate-800 dark:text-slate-100 text-sm">{goalLabel(goal.type)}</p>
            <p className="text-xs text-slate-400 dark:text-slate-500 mt-0.5">
              {DIRECTION_LABELS[goal.direction]} · {goal.target} {goalUnit(goal.type)}
            </p>
          </div>
          <div className="flex items-center gap-1 flex-shrink-0">
            <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${style.chip}`}>
              {progress.statusLabel}
            </span>
            <button onClick={() => setEditing(true)} className="p-1.5 text-slate-400 hover:text-orange-500 hover:bg-orange-50 dark:hover:bg-orange-400/10 rounded-lg transition-colors">
              <Pencil size={13} />
            </button>
            <button onClick={() => setConfirming(true)} aria-label={t('goals.delete')} className="p-1.5 text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-400/10 rounded-lg transition-colors">
              <Trash2 size={13} />
            </button>
          </div>
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-500 dark:text-slate-400">{t('goals.progress')}</span>
            <span className={`font-semibold ${style.text}`}>
              {progress.rawPct}%
            </span>
          </div>
          <div className="h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full transition-all ${style.bar}`}
              style={{ width: `${progress.pct}%` }}
            />
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 pt-1">{progress.detail}</p>
        </div>

        {goal.note && <p className="mt-2 text-xs text-slate-400 dark:text-slate-500 italic">{goal.note}</p>}
      </div>
      {editing && <GoalForm initial={goal} onClose={() => setEditing(false)} />}
      {confirming && (
        <ConfirmDialog
          title={t('goals.deleteQ')}
          message={t('goals.deleteMsg', { name: goalLabel(goal.type) })}
          onConfirm={() => { deleteGoal(goal.id); setConfirming(false); }}
          onCancel={() => setConfirming(false)}
        />
      )}
    </>
  );
}
