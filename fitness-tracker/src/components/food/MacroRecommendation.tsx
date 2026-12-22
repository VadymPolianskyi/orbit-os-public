import { useHealthMetrics } from '../../hooks/useHealthMetrics';
import { GOAL_TIPS } from '../../utils/healthMetrics';
import { useBodyStore } from '../../store/bodyStore';
import type { MacroTotals } from '../../utils/macros';
import { t, type TKey } from '../../i18n';

interface Props {
  consumed: MacroTotals;
  /** The box around it: nothing at all is drawn while there are no targets yet. */
  className?: string;
}

const ROWS: { key: 'proteinG' | 'carbsG' | 'fatG'; consumedKey: 'protein' | 'carbs' | 'fat'; label: TKey; colorClass: string }[] = [
  { key: 'proteinG', consumedKey: 'protein', label: 'food.protein', colorClass: 'bg-blue-500' },
  { key: 'carbsG', consumedKey: 'carbs', label: 'food.carbs', colorClass: 'bg-amber-400' },
  { key: 'fatG', consumedKey: 'fat', label: 'food.fat', colorClass: 'bg-rose-400' },
];

export function MacroRecommendation({ consumed, className = '' }: Props) {
  const metrics = useHealthMetrics();
  const goal = useBodyStore((s) => s.profile.bodyGoal);

  if (!metrics.ready || !metrics.macroTargets) return null;
  const targets = metrics.macroTargets;

  return (
    <div className={`space-y-2.5 ${className}`}>
      <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{t('food.recommendedBalance')}</p>
      {ROWS.map((row) => {
        const target = targets[row.key];
        const have = consumed[row.consumedKey];
        const pct = target > 0 ? Math.min(100, Math.round((have / target) * 100)) : 0;
        const diff = Math.round(have - target);
        return (
          <div key={row.key}>
            <div className="flex items-center justify-between text-xs mb-1">
              <span className="flex items-center gap-1.5 font-medium text-slate-600 dark:text-slate-300">
                <span className={`w-2 h-2 rounded-full inline-block ${row.colorClass}`} />
                {t(row.label)}
              </span>
              <span className="text-slate-400 dark:text-slate-500">
                <span className="font-semibold text-slate-700 dark:text-slate-200">{Math.round(have)}g</span> / {target}g
                {diff > 0 ? (
                  <span className="ml-1 text-amber-500 dark:text-amber-400">{t('food.macroOver', { g: diff })}</span>
                ) : diff < 0 ? (
                  <span className="ml-1">{t('food.macroLeft', { g: -diff })}</span>
                ) : (
                  <span className="ml-1 text-green-500 dark:text-green-400">{t('food.onTarget')}</span>
                )}
              </span>
            </div>
            <div className="h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
              <div className={`h-full rounded-full transition-all ${row.colorClass}`} style={{ width: `${pct}%` }} />
            </div>
          </div>
        );
      })}
      <p className="text-[11px] text-slate-400 dark:text-slate-500 pt-0.5 leading-snug">
        {GOAL_TIPS[goal ?? 'other']}
      </p>
    </div>
  );
}
