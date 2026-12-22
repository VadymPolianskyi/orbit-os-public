import { useState } from 'react';
import { Plus, Dumbbell } from 'lucide-react';
import { useFoodStore } from '../store/foodStore';
import { useWorkoutStore } from '../store/workoutStore';
import { useBodyStore } from '../store/bodyStore';
import { CalorieSummary } from '../components/food/CalorieSummary';
import { MacroBar } from '../components/food/MacroBar';
import { MacroRecommendation } from '../components/food/MacroRecommendation';
import { PlateBreakdown } from '../components/food/PlateBreakdown';
import { HealthMetrics } from '../components/body/HealthMetrics';
import { GoalMiniList } from '../components/goals/GoalMiniList';
import { CoachStrip } from '../components/coach/CoachStrip';
import { CATEGORY_COLORS, CATEGORY_LABELS, describeBreakdown } from '../data/foodCategories';
import { FoodEntryForm } from '../components/food/FoodEntryForm';
import { WorkoutCard } from '../components/workouts/WorkoutCard';
import { WorkoutForm } from '../components/workouts/WorkoutForm';
import { today, formatDate } from '../utils/dates';
import { sumMacros } from '../utils/macros';
import { goalAt } from '../utils/goalTargets';
import { t } from '../i18n';

export function Today() {
  const todayStr = today();
  const allFood = useFoodStore((s) => s.entries);
  const allSessions = useWorkoutStore((s) => s.sessions);
  const foodEntries = allFood.filter((e) => e.date === todayStr);
  const sessions = allSessions.filter((s) => s.date === todayStr);
  const goalTargets = useBodyStore((s) => s.goalTargets);
  const [addingFood, setAddingFood] = useState(false);
  const [addingWorkout, setAddingWorkout] = useState(false);

  const macros = sumMacros(foodEntries);
  const calorieGoal = goalAt(goalTargets, todayStr).calorieGoal;

  return (
    <div className="max-w-3xl mx-auto flex flex-col gap-6 md:gap-8">
      <div>
        <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100">{t('pages.t.title')}</h1>
        <p className="text-sm text-slate-400 dark:text-slate-500 mt-0.5">{formatDate(todayStr)}</p>
      </div>

      {/* On a phone the eight reference tiles go last: today's calories, food and workouts are what you open it for. */}
      <div className="order-last md:order-none">
        <HealthMetrics />
      </div>

      <GoalMiniList />

      <CoachStrip />

      {/* Calorie summary */}
      <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 p-5">
        <h2 className="text-sm font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide mb-4">{t('pages.t.cal')}</h2>
        <CalorieSummary consumed={macros.calories} goal={calorieGoal} />
        {(macros.protein > 0 || macros.carbs > 0 || macros.fat > 0) && (
          <div className="mt-4">
            <MacroBar protein={macros.protein} carbs={macros.carbs} fat={macros.fat} />
          </div>
        )}
        {foodEntries.length > 0 && (
          <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800">
            <MacroRecommendation consumed={macros} />
          </div>
        )}
        {foodEntries.length > 0 && (
          <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">{t('pages.t.plate')}</p>
            <PlateBreakdown entries={foodEntries} />
          </div>
        )}
      </section>

      {/* Today's food */}
      <section>
        <div className="flex items-center justify-between mb-3">
          <h2 className="font-semibold text-slate-800 dark:text-slate-100">{t('pages.t.food')}</h2>
          <button
            onClick={() => setAddingFood(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium bg-orange-500 hover:bg-orange-600 text-white rounded-lg transition-colors"
          >
            <Plus size={14} /> {t('pages.t.addFood')}
          </button>
        </div>
        {foodEntries.length === 0 ? (
          <p className="text-sm text-slate-400 dark:text-slate-500">{t('pages.t.nothing')}</p>
        ) : (
          <div className="space-y-1.5">
            {foodEntries.map((entry) => (
              <div key={entry.id} className="bg-white dark:bg-slate-900 rounded-xl border border-slate-100 dark:border-slate-800 px-4 py-2.5 flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <span
                    className="inline-block w-1.5 h-1.5 rounded-full flex-shrink-0"
                    style={{ backgroundColor: CATEGORY_COLORS[entry.category ?? 'other'] }}
                    title={entry.categoryBreakdown ? describeBreakdown(entry.categoryBreakdown) : CATEGORY_LABELS[entry.category ?? 'other']}
                  />
                  <span className="text-sm font-medium text-slate-700 dark:text-slate-200">{entry.name}</span>
                  <span className="ml-1 text-xs text-slate-400 dark:text-slate-500 capitalize">{entry.meal}</span>
                </div>
                <span className="text-sm font-semibold text-orange-600 dark:text-orange-400">{entry.calories} kcal</span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Today's workouts */}
      <section>
        <div className="flex items-center justify-between mb-3">
          <h2 className="font-semibold text-slate-800 dark:text-slate-100">{t('pages.t.wk')}</h2>
          <button
            onClick={() => setAddingWorkout(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
          >
            <Dumbbell size={14} /> {t('pages.t.logWk')}
          </button>
        </div>
        {sessions.length === 0 ? (
          <p className="text-sm text-slate-400 dark:text-slate-500">{t('pages.t.noWk')}</p>
        ) : (
          <div className="space-y-3">
            {sessions.map((s) => <WorkoutCard key={s.id} session={s} />)}
          </div>
        )}
      </section>

      {addingFood && <FoodEntryForm defaultDate={todayStr} onClose={() => setAddingFood(false)} />}
      {addingWorkout && <WorkoutForm onClose={() => setAddingWorkout(false)} />}
    </div>
  );
}
