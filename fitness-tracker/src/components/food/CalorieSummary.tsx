import { t } from '../../i18n';

interface Props {
  consumed: number;
  goal: number;
}

export function CalorieSummary({ consumed, goal }: Props) {
  const remaining = Math.max(0, goal - consumed);
  const over = consumed > goal ? consumed - goal : 0;
  const pct = goal > 0 ? Math.min(100, Math.round((consumed / goal) * 100)) : 0;

  // The orange arc's share of the ring: eaten of the goal, or the goal of what was eaten once over it.
  const share = goal > 0 ? Math.min(consumed, goal) / Math.max(consumed, goal) : 1;
  const bgColor = over > 0 ? '#fecaca' : '#e2e8f0';

  return (
    <div className="flex items-center gap-4">
      <div className="relative w-20 h-20 flex-shrink-0">
        <svg width={80} height={80} fill="none" strokeWidth={10} aria-hidden="true">
          <circle cx={40} cy={40} r={31} stroke={bgColor} />
          <circle cx={40} cy={40} r={31} stroke="#f97316" pathLength={1} strokeDasharray={`${share} 1`} transform="rotate(-90 40 40)" />
        </svg>
        <span className="absolute inset-0 flex items-center justify-center text-xs font-bold text-slate-700 dark:text-slate-200">
          {pct}%
        </span>
      </div>
      <div>
        <p className="text-2xl font-bold text-slate-800 dark:text-slate-100">{consumed.toLocaleString()}</p>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          {t('food.ofGoal', { goal: goal.toLocaleString() })}
        </p>
        {over > 0 ? (
          <p className="text-xs text-orange-600 dark:text-orange-400 font-medium">{t('food.overGoal', { kcal: over })}</p>
        ) : (
          <p className="text-xs text-slate-400 dark:text-slate-500">{t('food.remaining', { kcal: remaining })}</p>
        )}
      </div>
    </div>
  );
}
