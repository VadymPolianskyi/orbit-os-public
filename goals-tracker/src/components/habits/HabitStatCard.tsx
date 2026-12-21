import { Pencil, Trash2 } from 'lucide-react';
import { useHabitStore } from '../../store/habitStore';
import { useGoalStore } from '../../store/goalStore';
import { currentStreak, bestStreak, monthPct } from '../../utils/habitStats';
import type { Habit } from '../../types';
import { t } from '../../i18n';

interface Props {
  habit: Habit;
  onEdit: () => void;
  onDelete: () => void;
}

export function HabitStatCard({ habit, onEdit, onDelete }: Props) {
  const logs = useHabitStore((s) => s.logs);
  const goals = useGoalStore((s) => s.goals);
  const now = new Date();
  const s = currentStreak(logs, habit.id);
  const b = bestStreak(logs, habit.id);
  const p = monthPct(logs, habit.id, now.getFullYear(), now.getMonth());
  const linkedGoal = habit.linkedGoalId ? goals.find((g) => g.id === habit.linkedGoalId) : undefined;

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-xl p-4 group">
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-lg flex-shrink-0">{habit.emoji}</span>
          <span className="text-sm font-semibold text-slate-800 dark:text-slate-100 truncate">{habit.name}</span>
        </div>
        <div className="flex gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity flex-shrink-0">
          <button onClick={onEdit} aria-label={t('habits.grid.editHabit')} className="p-1 text-slate-500 dark:text-slate-450 hover:text-violet-500 hover:bg-violet-50 hover:dark:bg-violet-400/10 rounded transition-colors">
            <Pencil size={13} />
          </button>
          <button onClick={onDelete} aria-label={t('habits.grid.deleteHabit')} className="p-1 text-slate-500 dark:text-slate-450 hover:text-rose-500 hover:bg-rose-50 hover:dark:bg-rose-400/10 rounded transition-colors">
            <Trash2 size={13} />
          </button>
        </div>
      </div>
      {linkedGoal && (
        <div className="text-xs text-violet-600 dark:text-violet-400 mb-2 truncate">🎯 {linkedGoal.title}</div>
      )}
      <div className="text-xs text-slate-600 dark:text-slate-300 space-y-1">
        <div className="flex justify-between">
          <span>{t('habits.stat.current')}</span>
          <span className="font-medium text-slate-700 dark:text-slate-200">{s > 0 && '🔥 '}{t('habits.stat.days', { count: s })}</span>
        </div>
        <div className="flex justify-between">
          <span>{t('habits.stat.best')}</span>
          <span className="font-medium text-slate-700 dark:text-slate-200">{t('habits.stat.days', { count: b })}</span>
        </div>
        <div className="flex justify-between">
          <span>{t('habits.stat.month')}</span>
          <span className="font-medium text-green-600 dark:text-green-400">{p}%</span>
        </div>
      </div>
      <div className="h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden mt-2">
        <div className="h-full rounded-full transition-all" style={{ width: `${p}%`, backgroundColor: habit.color }} />
      </div>
    </div>
  );
}
