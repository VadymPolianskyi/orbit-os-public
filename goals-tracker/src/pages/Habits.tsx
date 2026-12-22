import { useState } from 'react';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { useHabitStore } from '../store/habitStore';
import { sortedHabits } from '../utils/habitCharts';
import { monthLabel } from '../utils/habitStats';
import { HabitGrid } from '../components/habits/HabitGrid';
import { HabitStatCard } from '../components/habits/HabitStatCard';
import { HabitFormModal } from '../components/habits/HabitFormModal';
import { TodayCheckIn } from '../components/habits/TodayCheckIn';
import { ConfirmDialog } from '../components/shared/ConfirmDialog';
import { StreakLeaderboardChart } from '../components/habits/StreakLeaderboardChart';
import type { Habit } from '../types';
import { t } from '../i18n';
import { lazyChart } from '../shell/lazyChart';

const WeeklyCompletionChart = lazyChart(() => import('../components/habits/WeeklyCompletionChart'), 'WeeklyCompletionChart', 250);
const DayOfWeekChart = lazyChart(() => import('../components/habits/DayOfWeekChart'), 'DayOfWeekChart', 250);

export function Habits() {
  const habitsRaw = useHabitStore((s) => s.habits);
  const deleteHabit = useHabitStore((s) => s.deleteHabit);
  const habits = sortedHabits(habitsRaw);
  const avoidHabits = habits.filter((h) => h.type === 'avoid');
  const doHabits = habits.filter((h) => h.type === 'do');

  const now = new Date();
  const [viewYear, setViewYear] = useState(now.getFullYear());
  const [viewMonth, setViewMonth] = useState(now.getMonth());
  const [editingHabit, setEditingHabit] = useState<Habit | null | undefined>(undefined);
  const [deletingHabit, setDeletingHabit] = useState<Habit | null>(null);

  function prevMonth() {
    if (viewMonth === 0) { setViewMonth(11); setViewYear((y) => y - 1); } else setViewMonth((m) => m - 1);
  }
  function nextMonth() {
    if (viewMonth === 11) { setViewMonth(0); setViewYear((y) => y + 1); } else setViewMonth((m) => m + 1);
  }
  function goToday() {
    setViewYear(now.getFullYear());
    setViewMonth(now.getMonth());
  }

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-x-4 gap-y-3">
        <div className="min-w-0">
          <h1 className="sr-only md:not-sr-only text-2xl font-bold text-slate-800 dark:text-slate-100">{t('habits.title')}</h1>
          <p className="text-sm text-slate-600 dark:text-slate-300 mt-0.5">{t('habits.subtitle')}</p>
        </div>
        <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
          <button onClick={prevMonth} aria-label={t('habits.prevMonth')} className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 hover:dark:bg-slate-800 transition-colors">
            <ChevronLeft size={16} />
          </button>
          <span className="text-sm font-medium text-slate-700 dark:text-slate-200 w-28 sm:w-36 text-center capitalize">{monthLabel(viewYear, viewMonth)}</span>
          <button onClick={nextMonth} aria-label={t('habits.nextMonth')} className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 hover:dark:bg-slate-800 transition-colors">
            <ChevronRight size={16} />
          </button>
          <button onClick={goToday} className="px-3 py-2 text-sm text-slate-600 dark:text-slate-300 hover:text-violet-600 hover:dark:text-violet-400 transition-colors">
            {t('habits.today')}
          </button>
          <button
            onClick={() => setEditingHabit(null)}
            className="flex items-center gap-1.5 px-3 py-2 bg-violet-500 hover:bg-violet-600 active:scale-95 text-white rounded-lg text-sm font-medium transition-all whitespace-nowrap"
          >
            <Plus size={14} /> {t('habits.add')}
          </button>
        </div>
      </div>

      <TodayCheckIn />

      <HabitGrid
        year={viewYear}
        month={viewMonth}
        onEdit={(h) => setEditingHabit(h)}
        onDelete={(h) => setDeletingHabit(h)}
      />

      {habits.length > 0 && (
        <>
          {avoidHabits.length > 0 && (
            <div>
              <h3 className="text-sm font-semibold text-slate-600 dark:text-slate-300 mb-2">{t('habits.toAvoid')}</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {avoidHabits.map((h) => (
                  <HabitStatCard key={h.id} habit={h} onEdit={() => setEditingHabit(h)} onDelete={() => setDeletingHabit(h)} />
                ))}
              </div>
            </div>
          )}
          {doHabits.length > 0 && (
            <div>
              <h3 className="text-sm font-semibold text-slate-600 dark:text-slate-300 mb-2">{t('habits.toDo')}</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {doHabits.map((h) => (
                  <HabitStatCard key={h.id} habit={h} onEdit={() => setEditingHabit(h)} onDelete={() => setDeletingHabit(h)} />
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="lg:col-span-2 bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-5">
              <h3 className="font-semibold text-slate-800 dark:text-slate-100 text-sm mb-3">{t('habits.weeklyRate')}</h3>
              <WeeklyCompletionChart />
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-5">
              <h3 className="font-semibold text-slate-800 dark:text-slate-100 text-sm mb-3">{t('habits.leaderboard')}</h3>
              <StreakLeaderboardChart />
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-5">
              <h3 className="font-semibold text-slate-800 dark:text-slate-100 text-sm mb-3">{t('habits.dowRate')}</h3>
              <DayOfWeekChart />
            </div>
          </div>
        </>
      )}

      {editingHabit !== undefined && (
        <HabitFormModal habit={editingHabit ?? undefined} onClose={() => setEditingHabit(undefined)} />
      )}

      {deletingHabit && (
        <ConfirmDialog
          message={
            <>
              {t('habits.deleteBefore')} <span className="font-semibold">"{deletingHabit.name}"</span> {t('habits.deleteAfter')}
            </>
          }
          onCancel={() => setDeletingHabit(null)}
          onConfirm={() => {
            deleteHabit(deletingHabit.id);
            setDeletingHabit(null);
          }}
        />
      )}
    </div>
  );
}
