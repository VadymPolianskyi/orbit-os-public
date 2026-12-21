import type { ReactNode } from 'react';
import { Check, Flame, Target } from 'lucide-react';
import type { FitnessSummary, GoalsSummary } from '../../types';
import { locale, t } from '../../i18n';

function Ring({ value, color, size = 96, children }: { value: number; color: string; size?: number; children: ReactNode }) {
  const r = size / 2 - 7;
  const c = 2 * Math.PI * r;
  const v = Math.min(1, Math.max(0, value));
  return (
    <div className="relative flex-shrink-0" style={{ width: size, height: size }}>
      <svg viewBox={`0 0 ${size} ${size}`} className="-rotate-90" width={size} height={size}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--chart-grid)" strokeWidth={8} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={8} strokeLinecap="round" strokeDasharray={`${c * v} ${c}`} className="transition-[stroke-dasharray] duration-700" />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">{children}</div>
    </div>
  );
}

/** One-letter weekday in the current language (D S T Q Q S S / S M T W T F S). */
const weekdayLetter = (iso: string) => new Date(iso + 'T12:00:00').toLocaleDateString(locale(), { weekday: 'narrow' });

/** Today's food against the goal, protein, and the last seven days. */
export function FoodToday({ fitness }: { fitness: FitnessSummary }) {
  const over = fitness.todayCalories > fitness.calorieGoal;
  const left = fitness.calorieGoal - fitness.todayCalories;
  const maxDay = Math.max(fitness.calorieGoal, ...fitness.week.map((d) => d.calories), 1);
  return (
    <div className="flex flex-col sm:flex-row gap-5 sm:items-center">
      <div className="flex items-center gap-4">
        <Ring value={fitness.todayCalories / Math.max(1, fitness.calorieGoal)} color={over ? 'var(--status-critical)' : 'var(--series-2)'}>
          <Flame size={14} className="text-orange-500 dark:text-orange-400" />
          <span className="text-lg font-bold text-slate-900 dark:text-slate-50 leading-none mt-0.5">{Math.round(fitness.todayCalories)}</span>
          <span className="text-[10px] text-slate-400 dark:text-slate-500">{t('food.of', { goal: fitness.calorieGoal })}</span>
        </Ring>
        <div className="space-y-1.5 text-sm">
          <p className={over ? 'text-red-600 dark:text-red-400 font-medium' : 'text-slate-700 dark:text-slate-200 font-medium'}>
            {over ? t('food.over', { kcal: Math.round(-left) }) : t('food.left', { kcal: Math.round(left) })}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {t('food.protein')} <span className="font-medium text-slate-700 dark:text-slate-200">{t('food.grams', { n: fitness.proteinToday })}</span>
            {fitness.proteinGoal ? t('food.proteinOf', { goal: fitness.proteinGoal }) : ''}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {t('food.workouts', { count: fitness.workoutsThisWeek })}
            {fitness.latestWeight != null ? t('food.weight', { kg: fitness.latestWeight }) : ''}
          </p>
        </div>
      </div>
      {fitness.week.length > 0 && (
        <div className="flex-1 min-w-0">
          <div className="relative flex items-end gap-1.5 h-20" role="img" aria-label={t('food.weekAria')}>
            <div className="absolute inset-x-0 border-t border-dashed border-slate-300 dark:border-slate-600" style={{ bottom: `${(fitness.calorieGoal / maxDay) * 100}%` }} title={t('food.goalTitle', { kcal: fitness.calorieGoal })} />
            {fitness.week.map((d, i) => (
              <div key={d.date} className="flex-1 flex flex-col items-center justify-end h-full" title={`${d.date}: ${d.calories} kcal`}>
                <div
                  className="w-full max-w-[18px] rounded-t-[4px]"
                  style={{
                    height: `${Math.max(d.calories > 0 ? 4 : 0, (d.calories / maxDay) * 100)}%`,
                    background: d.calories > fitness.calorieGoal ? 'var(--status-critical)' : 'var(--series-2)',
                    opacity: i === fitness.week.length - 1 ? 1 : 0.55,
                  }}
                />
              </div>
            ))}
          </div>
          <div className="flex gap-1.5 mt-1">
            {fitness.week.map((d) => (
              <span key={d.date} className="flex-1 text-center text-[10px] text-slate-400 dark:text-slate-500">
                {weekdayLetter(d.date)}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/** Today's habits as a checklist, plus the top roadmap goal. */
export function HabitsToday({ goals }: { goals: GoalsSummary }) {
  const habits = goals.topHabits.slice(0, 5);
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-4">
        <Ring value={goals.totalHabits ? goals.doneToday / goals.totalHabits : 0} color="var(--series-7)" size={72}>
          <span className="text-base font-bold text-slate-900 dark:text-slate-50 leading-none">
            {goals.doneToday}/{goals.totalHabits}
          </span>
        </Ring>
        <div className="text-sm">
          <p className="font-medium text-slate-700 dark:text-slate-200">
            {goals.totalHabits === 0 ? t('habitsToday.none') : goals.pendingToday === 0 ? t('habitsToday.allDone') : t('habitsToday.left', { count: goals.pendingToday })}
          </p>
          {goals.bestCurrentStreak && (
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {goals.bestCurrentStreak.emoji} {t('habitsToday.streak', { days: goals.bestCurrentStreak.days, name: goals.bestCurrentStreak.name })}
            </p>
          )}
        </div>
      </div>
      {habits.length > 0 && (
        <ul className="flex flex-wrap gap-1.5">
          {habits.map((h) => (
            <li
              key={h.id}
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs border ${
                h.doneToday
                  ? 'bg-violet-50 border-violet-200 text-violet-700 dark:bg-violet-400/10 dark:border-violet-400/30 dark:text-violet-200'
                  : 'border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'
              }`}
            >
              {h.doneToday ? <Check size={12} /> : <span>{h.emoji}</span>}
              {h.name}
            </li>
          ))}
        </ul>
      )}
      {goals.topGoal && (
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 text-xs">
            <Target size={13} className="text-violet-500 dark:text-violet-400" />
            <span className="text-slate-600 dark:text-slate-300 truncate">{goals.topGoal.title}</span>
            <span className="ml-auto font-semibold text-slate-700 dark:text-slate-200">{goals.topGoal.progress}%</span>
          </div>
          <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800">
            <div className="h-full rounded-full" style={{ width: `${goals.topGoal.progress}%`, background: 'var(--series-7)' }} />
          </div>
        </div>
      )}
    </div>
  );
}
