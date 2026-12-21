import { useState } from 'react';
import { Modal } from '../shared/Modal';
import { useHabitStore } from '../../store/habitStore';
import { useGoalStore } from '../../store/goalStore';
import type { Habit, HabitType } from '../../types';
import { t } from '../../i18n';

const EMOJIS = [
  '🚫', '📵', '🍔', '🍬', '🚬', '🍺', '📱', '😴',
  '📚', '⚡', '🧠', '💪', '🏃', '🧘', '💧', '🥗',
  '✍️', '🎨', '🎸', '🧹', '💰', '🙏', '☀️', '🌙',
  '❤️', '🎯', '🔥', '⭐', '🌱', '✅',
];

const COLORS = [
  '#facc15', '#fb923c', '#f87171', '#e879f9', '#c084fc', '#a78bfa',
  '#818cf8', '#38bdf8', '#22d3ee', '#34d399', '#4ade80', '#fbbf24',
];

interface Props {
  habit?: Habit;
  onClose: () => void;
}

export function HabitFormModal({ habit, onClose }: Props) {
  const { addHabit, updateHabit, linkHabitToGoal } = useHabitStore();
  const goals = useGoalStore((s) => s.goals);

  const [name, setName] = useState(habit?.name ?? '');
  const [type, setType] = useState<HabitType>(habit?.type ?? 'avoid');
  const [emoji, setEmoji] = useState(habit?.emoji ?? EMOJIS[0]);
  const [color, setColor] = useState(habit?.color ?? COLORS[0]);
  const [linkedGoalId, setLinkedGoalId] = useState(habit?.linkedGoalId ?? '');
  const [nameError, setNameError] = useState(false);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setNameError(true);
      return;
    }
    if (habit) {
      updateHabit(habit.id, { name: trimmed, type, emoji, color });
      linkHabitToGoal(habit.id, linkedGoalId || null);
    } else {
      const id = addHabit({ name: trimmed, type, emoji, color });
      if (linkedGoalId) linkHabitToGoal(id, linkedGoalId);
    }
    onClose();
  }

  return (
    <Modal title={habit ? t('habits.form.editTitle') : t('habits.form.addTitle')} onClose={onClose} size="sm">
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">{t('habits.form.name')}</label>
          <input
            autoFocus
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setNameError(false);
            }}
            placeholder={t('habits.form.namePlaceholder')}
            className={`w-full border rounded-lg px-3 py-2 text-sm dark:bg-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-violet-500 ${
              nameError ? 'border-rose-400' : 'border-slate-200 dark:border-slate-700'
            }`}
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">{t('habits.form.type')}</label>
          <select
            value={type}
            onChange={(e) => setType(e.target.value as HabitType)}
            className="w-full border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500"
          >
            <option value="avoid">{t('habits.form.typeAvoid')}</option>
            <option value="do">{t('habits.form.typeDo')}</option>
          </select>
        </div>
        <div>
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">{t('habits.form.emoji')}</label>
          <div className="flex flex-wrap gap-1">
            {EMOJIS.map((e) => (
              <button
                type="button"
                key={e}
                onClick={() => setEmoji(e)}
                className={`w-8 h-8 rounded-lg flex items-center justify-center text-base transition-colors ${
                  emoji === e ? 'bg-violet-100 dark:bg-violet-400/20 ring-2 ring-violet-400' : 'hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {e}
              </button>
            ))}
          </div>
        </div>
        <div>
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">{t('habits.form.color')}</label>
          <div className="flex flex-wrap gap-1.5">
            {COLORS.map((c) => (
              <button
                type="button"
                key={c}
                onClick={() => setColor(c)}
                className={`w-7 h-7 rounded-full border-2 ${color === c ? 'border-white dark:border-slate-950 ring-2 ring-violet-400' : 'border-transparent'}`}
                style={{ backgroundColor: c }}
              />
            ))}
          </div>
        </div>
        <div>
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">{t('habits.form.linkGoal')}</label>
          <select
            value={linkedGoalId}
            onChange={(e) => setLinkedGoalId(e.target.value)}
            className="w-full border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500"
          >
            <option value="">{t('habits.form.none')}</option>
            {goals.map((g) => (
              <option key={g.id} value={g.id}>{g.icon ?? '🎯'} {g.title}</option>
            ))}
          </select>
          <p className="text-xs text-slate-500 dark:text-slate-450 mt-1">{t('habits.form.linkHint')}</p>
        </div>
        <div className="flex gap-2 pt-1">
          <button type="button" onClick={onClose} className="flex-1 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-xl py-2.5 text-sm font-medium hover:bg-slate-50 hover:dark:bg-slate-800/50 transition-colors">
            {t('common.cancel')}
          </button>
          <button type="submit" className="flex-1 bg-violet-500 hover:bg-violet-600 text-white rounded-xl py-2.5 text-sm font-medium transition-colors">
            {habit ? t('habits.form.saveChanges') : t('habits.form.addHabit')}
          </button>
        </div>
      </form>
    </Modal>
  );
}
