import { useState } from 'react';
import { Plus, Target } from 'lucide-react';
import { useGoalStore } from '../store/goalStore';
import { useGoalValues, resolveBaseline } from '../hooks/useGoalValues';
import { GoalCard } from '../components/goals/GoalCard';
import { GoalForm } from '../components/goals/GoalForm';
import { PlanCard } from '../components/goals/PlanCard';
import { EmptyState } from '../components/shared/EmptyState';
import { goalHorizon, HORIZON_LABELS, HORIZON_BLURBS } from '../utils/goals';
import type { GoalHorizon } from '../types';
import { t } from '../i18n';

const HORIZONS: GoalHorizon[] = ['daily', 'weekly', 'long_term'];

export function Goals() {
  const goals = useGoalStore((s) => s.goals);
  const { values, baselineAt } = useGoalValues();
  const [adding, setAdding] = useState(false);

  // Grouped outside any selector (project rule), and only non-empty horizons render.
  const grouped = HORIZONS.map((h) => ({
    horizon: h,
    goals: goals.filter((g) => goalHorizon(g.type) === h),
  })).filter((g) => g.goals.length > 0);

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100">{t('goals.title')}</h1>
        <button
          onClick={() => setAdding(true)}
          className="flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium bg-orange-500 hover:bg-orange-600 text-white rounded-lg transition-colors"
        >
          <Plus size={14} /> {t('goals.addShort')}
        </button>
      </div>

      <PlanCard />

      {goals.length === 0 ? (
        <EmptyState
          icon={<Target size={40} />}
          title={t('goals.emptyTitle')}
          description={t('goals.emptyDesc')}
          action={
            <button onClick={() => setAdding(true)} className="px-4 py-2 bg-orange-500 hover:bg-orange-600 text-white text-sm font-medium rounded-lg transition-colors">
              Add your first goal
            </button>
          }
        />
      ) : (
        <div className="space-y-7">
          {grouped.map(({ horizon, goals: horizonGoals }) => (
            <section key={horizon} className="space-y-3">
              <div>
                <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">
                  {HORIZON_LABELS[horizon]}
                </h2>
                <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5">
                  {HORIZON_BLURBS[horizon]}
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {horizonGoals.map((goal) => (
                  <GoalCard
                    key={goal.id}
                    goal={resolveBaseline(goal, baselineAt)}
                    currentValue={values[goal.type].value}
                    hasData={values[goal.type].hasData}
                  />
                ))}
              </div>
            </section>
          ))}
        </div>
      )}

      {adding && <GoalForm onClose={() => setAdding(false)} />}
    </div>
  );
}
