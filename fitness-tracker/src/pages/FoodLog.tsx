import { useCallback, useState } from 'react';
import { useOpenFromQuery } from '../hooks/useOpenFromQuery';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { subDays, addDays, format } from 'date-fns';
import { useFoodStore } from '../store/foodStore';
import { useBodyStore } from '../store/bodyStore';
import { MealGroup } from '../components/food/MealGroup';
import { CalorieSummary } from '../components/food/CalorieSummary';
import { MacroBar } from '../components/food/MacroBar';
import { MacroRecommendation } from '../components/food/MacroRecommendation';
import { PlateBreakdown } from '../components/food/PlateBreakdown';
import { FoodEntryForm } from '../components/food/FoodEntryForm';
import { formatDate, today } from '../utils/dates';
import { sumMacros } from '../utils/macros';
import { goalAt } from '../utils/goalTargets';
import type { MealType } from '../types';
import { t } from '../i18n';
import { lazyChart } from '../shell/lazyChart';

const CaloriesHistory = lazyChart(() => import('../components/food/CaloriesHistory'), 'CaloriesHistory', 240);

const MEALS: MealType[] = ['breakfast', 'lunch', 'dinner', 'snack', 'dessert', 'alcohol', 'other'];

export function FoodLog() {
  const todayStr = today();
  const [date, setDate] = useState(todayStr);
  const [adding, setAdding] = useState(false);
  // From the hub's "Registrar refeição": today's log, form open.
  useOpenFromQuery(
    useCallback(() => {
      setDate(today());
      setAdding(true);
    }, [])
  );
  const allEntries = useFoodStore((s) => s.entries);
  const goalTargets = useBodyStore((s) => s.goalTargets);
  // Resolved against the day being viewed, not "now" — so paging to a past day
  // shows the goal that was actually in effect then, even after it's changed since.
  const { calorieGoal, proteinGoal } = goalAt(goalTargets, date);

  const entries = allEntries.filter((e) => e.date === date);
  const macros = sumMacros(entries);

  function prev() { setDate(format(subDays(new Date(date + 'T12:00:00'), 1), 'yyyy-MM-dd')); }
  function next() {
    const n = format(addDays(new Date(date + 'T12:00:00'), 1), 'yyyy-MM-dd');
    if (n <= todayStr) setDate(n);
  }

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100">{t('food.title')}</h1>
        <button
          onClick={() => setAdding(true)}
          className="flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium bg-orange-500 hover:bg-orange-600 text-white rounded-lg transition-colors"
        >
          <Plus size={14} /> {t('food.addFood')}
        </button>
      </div>

      {/* Date navigator */}
      <div className="flex items-center gap-3">
        <button onClick={prev} className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors">
          <ChevronLeft size={16} />
        </button>
        <div className="flex-1 text-center">
          <p className="font-semibold text-slate-800 dark:text-slate-100">{formatDate(date)}</p>
          {date === todayStr && <p className="text-xs text-orange-500">{t('food.today')}</p>}
        </div>
        <button onClick={next} disabled={date === todayStr} className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors disabled:opacity-30 disabled:cursor-not-allowed">
          <ChevronRight size={16} />
        </button>
      </div>

      {/* Summary */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 p-5 space-y-4">
        <CalorieSummary consumed={macros.calories} goal={calorieGoal} />
        {(macros.protein > 0 || macros.carbs > 0 || macros.fat > 0) && (
          <MacroBar protein={macros.protein} carbs={macros.carbs} fat={macros.fat} />
        )}
        {proteinGoal != null && proteinGoal > 0 && (
          <div className="pt-1 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-600 dark:text-slate-300">{t('food.protein')}</span>
              <span className="text-slate-500 dark:text-slate-400">
                <span className="font-semibold text-slate-800 dark:text-slate-100">{macros.protein}g</span>
                {' / '}{proteinGoal}g
              </span>
            </div>
            <div className="h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
              <div
                className={`h-full rounded-full transition-all ${macros.protein >= proteinGoal ? 'bg-green-500' : 'bg-blue-500'}`}
                style={{ width: `${Math.min(100, Math.round((macros.protein / proteinGoal) * 100))}%` }}
              />
            </div>
            <p className="text-xs text-slate-400 dark:text-slate-500">
              {macros.protein >= proteinGoal
                ? t('food.proteinGoalReached', { g: Math.round((macros.protein - proteinGoal) * 10) / 10 })
                : t('food.proteinRemaining', { g: Math.round((proteinGoal - macros.protein) * 10) / 10 })}
            </p>
          </div>
        )}
      </div>

      {entries.length > 0 && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 p-5">
          <MacroRecommendation consumed={macros} />
        </div>
      )}

      {entries.length > 0 && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 p-5">
          <p className="text-sm font-semibold text-slate-700 dark:text-slate-300 mb-3">{t('food.plateComposition')}</p>
          <PlateBreakdown entries={entries} />
        </div>
      )}

      {/* Hidden on phones: the meals below are what you log; Progress has the same 30-day chart. */}
      <div className="hidden md:block">
        <CaloriesHistory />
      </div>

      {/* Meal groups */}
      <div className="space-y-3">
        {MEALS.map((meal) => (
          <MealGroup
            key={meal}
            meal={meal}
            entries={entries.filter((e) => e.meal === meal)}
            date={date}
          />
        ))}
      </div>

      {adding && <FoodEntryForm defaultDate={date} onClose={() => setAdding(false)} />}
    </div>
  );
}
