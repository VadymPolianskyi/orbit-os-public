import { Link } from 'react-router-dom';
import { Target, ChevronRight } from 'lucide-react';
import { useGoalStore } from '../../store/goalStore';
import { useGoalValues, resolveBaseline } from '../../hooks/useGoalValues';
import { evaluateGoal, goalLabel, goalHorizon, HORIZON_LABELS } from '../../utils/goals';
import { STATUS_STYLES } from './statusStyles';
import type { Goal, GoalHorizon } from '../../types';
import { t } from '../../i18n';

const HORIZONS: GoalHorizon[] = ['daily', 'weekly', 'long_term'];

function GoalRow({ goal, value, hasData }: { goal: Goal; value: number; hasData: boolean }) {
  const progress = evaluateGoal(goal, value, hasData);
  const style = STATUS_STYLES[progress.status];

  return (
    <div className="space-y-1">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-sm text-slate-700 dark:text-slate-200 truncate">{goalLabel(goal.type)}</span>
        <span className={`text-xs font-semibold flex-shrink-0 ${style.text}`}>{progress.rawPct}%</span>
      </div>
      <div className="h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
        <div className={`h-full rounded-full transition-all ${style.bar}`} style={{ width: `${progress.pct}%` }} />
      </div>
      <p className="text-[11px] text-slate-400 dark:text-slate-500 truncate" title={progress.detail}>
        {progress.detail}
      </p>
    </div>
  );
}

/**
 * Compact goal readout for the Today page. Shows the same scoring as the Goals
 * page (via the shared `evaluateGoal` + `resolveBaseline`) but as slim rows, since
 * Today is already dense with the calorie, food and workout sections.
 */
export function GoalMiniList() {
  const goals = useGoalStore((s) => s.goals);
  const { values, baselineAt } = useGoalValues();

  if (goals.length === 0) {
    return (
      <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 p-5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-slate-400 dark:text-slate-500">
            <Target size={16} />
            <p className="text-sm">{t('goals.none')}</p>
          </div>
          <Link
            to="/goals"
            className="text-sm font-medium text-orange-600 dark:text-orange-400 hover:text-orange-700 dark:hover:text-orange-300 flex-shrink-0"
          >
            {t('goals.set')}
          </Link>
        </div>
      </section>
    );
  }

  // Grouped outside the selector (project rule); empty horizons are dropped.
  const grouped = HORIZONS.map((h) => ({
    horizon: h,
    goals: goals.filter((g) => goalHorizon(g.type) === h),
  })).filter((g) => g.goals.length > 0);

  return (
    <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 p-5">
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-sm font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide">{t('goals.title')}</h2>
        <Link
          to="/goals"
          className="flex items-center gap-0.5 text-xs font-medium text-orange-600 dark:text-orange-400 hover:text-orange-700 dark:hover:text-orange-300"
        >
          {t('goals.manage')} <ChevronRight size={13} />
        </Link>
      </div>

      <div className="space-y-5">
        {grouped.map(({ horizon, goals: horizonGoals }) => (
          <div key={horizon} className="space-y-3">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">
              {HORIZON_LABELS[horizon]}
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3">
              {horizonGoals.map((goal) => (
                <GoalRow
                  key={goal.id}
                  goal={resolveBaseline(goal, baselineAt)}
                  value={values[goal.type].value}
                  hasData={values[goal.type].hasData}
                />
              ))}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
