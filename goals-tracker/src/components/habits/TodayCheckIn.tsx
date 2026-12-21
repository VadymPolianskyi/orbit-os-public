import { useMemo } from 'react';
import { format } from 'date-fns';
import { Check, X } from 'lucide-react';
import { useHabitStore } from '../../store/habitStore';
import { useToday } from '../../hooks/useToday';
import { getLog } from '../../utils/habitStats';
import { sortedHabits } from '../../utils/habitCharts';
import { readableOn } from '../../utils/color';
import type { Habit, LogStatus } from '../../types';
import { t } from '../../i18n';
import { dfLocale } from '../../utils/dateLocale';

function Choice({ active, tone, label, onClick, color }: { active: boolean; tone: 'success' | 'fail'; label: string; onClick: () => void; color?: string }) {
  const Icon = tone === 'success' ? Check : X;
  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      title={label}
      className={`flex items-center justify-center gap-1.5 min-w-11 h-9 px-2.5 rounded-lg text-xs font-medium border transition-all active:scale-95 ${
        active
          ? tone === 'success'
            ? 'border-transparent animate-pop'
            : 'bg-rose-500 text-white border-transparent animate-pop'
          : 'border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-450 hover:bg-slate-50 hover:dark:bg-slate-800'
      }`}
      style={active && tone === 'success' ? { backgroundColor: color ?? '#22c55e', color: readableOn(color ?? '#22c55e') } : undefined}
    >
      <Icon size={15} strokeWidth={2.5} />
      <span className="hidden sm:inline">{label}</span>
    </button>
  );
}

/** Today at a glance: every habit, one tap each. The grid below is for looking back; this is for doing. */
export function TodayCheckIn() {
  const habitsRaw = useHabitStore((s) => s.habits);
  const logs = useHabitStore((s) => s.logs);
  const setLog = useHabitStore((s) => s.setLog);
  const today = useToday();
  const habits = useMemo(() => sortedHabits(habitsRaw), [habitsRaw]);

  if (habits.length === 0) return null;

  const statusOf = (h: Habit): LogStatus | null => getLog(logs, today, h.id);
  const done = habits.filter((h) => statusOf(h) === 'success').length;
  const tracked = habits.filter((h) => statusOf(h) !== null).length;
  const allTracked = tracked === habits.length;

  return (
    <section aria-label={t('habits.today')} className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-4 sm:p-5">
      <div className="flex items-baseline justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-100">{t('habits.today')}</h2>
          <p className="text-xs text-slate-500 dark:text-slate-450">{format(new Date(`${today}T12:00:00`), t('habits.check.dateFormat'), { locale: dfLocale() })}</p>
        </div>
        <p className="text-sm text-slate-600 dark:text-slate-300">
          {t('habits.check.done', { done, total: habits.length })}
          {allTracked && done === habits.length && ' 🎉'}
        </p>
      </div>
      <div className="h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden mt-3">
        <div className="h-full bg-green-500 rounded-full transition-all duration-500" style={{ width: `${(done / habits.length) * 100}%` }} />
      </div>
      <ul className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
        {habits.map((h) => {
          const status = statusOf(h);
          const avoid = h.type === 'avoid';
          return (
            <li key={h.id} className="flex items-center gap-3 py-2">
              <span className="text-lg flex-shrink-0">{h.emoji}</span>
              <span className={`flex-1 min-w-0 truncate text-sm ${status === 'success' ? 'text-slate-500 dark:text-slate-450' : 'text-slate-700 dark:text-slate-200'}`}>{h.name}</span>
              <div className="flex gap-1.5">
                <Choice active={status === 'success'} tone="success" label={avoid ? t('habits.check.resisted') : t('habits.check.doneBtn')} color={h.color} onClick={() => setLog(today, h.id, 'success')} />
                <Choice active={status === 'fail'} tone="fail" label={avoid ? t('habits.check.slipped') : t('habits.check.missed')} onClick={() => setLog(today, h.id, 'fail')} />
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
