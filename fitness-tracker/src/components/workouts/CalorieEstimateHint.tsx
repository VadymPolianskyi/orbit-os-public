import { useState } from 'react';
import { Sparkles, ChevronDown, ChevronUp } from 'lucide-react';
import { ACTIVITY_LABELS } from './activityMeta';
import type { CalorieEstimate } from '../../utils/calorieEstimate';
import { t, type TKey } from '../../i18n';

interface Props {
  estimate: CalorieEstimate;
  durationMin: number;
  activityLabel: string;
  onApply: () => void;
}

const BASIS_BLURB: Record<CalorieEstimate['basis'], TKey> = {
  personal: 'workouts.est.basis.personal',
  bodyweight: 'workouts.est.basis.bodyweight',
  default: 'workouts.est.basis.default',
};

/**
 * Shows the estimated burn for an activity the watch didn't measure, and — expanded —
 * the full derivation, so the number is auditable rather than magic.
 */
export function CalorieEstimateHint({ estimate, durationMin, activityLabel, onApply }: Props) {
  const [open, setOpen] = useState(false);

  return (
    <div className="rounded-xl border border-orange-200 dark:border-orange-400/30 bg-orange-50 dark:bg-orange-400/10 p-3 space-y-2">
      <div className="flex items-center gap-2 flex-wrap">
        <Sparkles size={14} className="text-orange-500 flex-shrink-0" />
        <span className="text-sm text-orange-800 dark:text-orange-300">
          {t('workouts.est.estimated')}{' '}
          <span className="font-bold">{estimate.total ?? '—'} kcal</span>
          {durationMin > 0 && (
            <span className="text-orange-600 dark:text-orange-400/80">
              {' '}{t('workouts.est.forDuration', { min: durationMin, rate: estimate.kcalPerMin })}
            </span>
          )}
        </span>
        <button
          type="button"
          onClick={onApply}
          disabled={!estimate.total}
          className="ml-auto px-2.5 py-1 text-xs font-semibold rounded-lg bg-orange-500 hover:bg-orange-600 disabled:opacity-40 disabled:cursor-not-allowed text-white transition-colors"
        >
          {t('workouts.est.useThis')}
        </button>
      </div>

      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-1 text-xs font-medium text-orange-600 dark:text-orange-400 hover:text-orange-700 dark:hover:text-orange-300"
      >
        {open ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
        {open ? t('workouts.est.hideCalc') : t('workouts.est.showCalc')}
      </button>

      {open && (
        <div className="text-xs text-orange-800/90 dark:text-orange-300/90 space-y-2 pt-1 border-t border-orange-200 dark:border-orange-400/20">
          <p className="pt-2">
            <span className="font-semibold">{activityLabel}</span> {t('workouts.est.isWorth')}{' '}
            <span className="font-mono font-semibold">{estimate.met} MET</span> {t('workouts.est.inCompendium')}{' '}
            <span className="font-mono font-semibold">{estimate.kcalPerMetMin}</span> {t('workouts.est.perMetMinute')} ({t(BASIS_BLURB[estimate.basis])}
            {/* i18n-ignore */}
            {estimate.basis !== 'personal' && `, ~${estimate.impliedWeightKg} kg`}).
          </p>

          <p className="font-mono bg-white/60 dark:bg-slate-900/40 rounded-lg px-2 py-1.5 leading-relaxed">
            {estimate.met} MET × {estimate.kcalPerMetMin} = {estimate.kcalPerMin} kcal/min
            {durationMin > 0 && (
              <>
                <br />
                {estimate.kcalPerMin} × {durationMin} min = <b>{estimate.total} kcal</b>
              </>
            )}
          </p>

          {estimate.samples.length > 0 && (
            <div className="space-y-1">
              <p className="font-semibold">
                {t('workouts.est.calibratedOn', { hours: Math.round(estimate.calibratedMinutes / 60) })}
              </p>
              <table className="w-full text-[11px] font-mono">
                <thead className="text-orange-600/70 dark:text-orange-400/60">
                  <tr>
                    <th className="text-left font-normal">{t('workouts.est.colActivity')}</th>
                    <th className="text-right font-normal">min</th>
                    <th className="text-right font-normal">kcal/min</th>
                    <th className="text-right font-normal">MET</th>
                    <th className="text-right font-normal">{t('workouts.est.colPerMetMin')}</th>
                  </tr>
                </thead>
                <tbody>
                  {estimate.samples.map((s) => (
                    <tr key={s.type}>
                      <td className="text-left">{ACTIVITY_LABELS[s.type]}</td>
                      <td className="text-right">{s.minutes}</td>
                      <td className="text-right">{s.kcalPerMin}</td>
                      <td className="text-right">{s.met}</td>
                      <td className="text-right font-semibold">{s.kcalPerMetMin}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="text-orange-600/80 dark:text-orange-400/70">
                {t('workouts.est.averaged', { value: estimate.kcalPerMetMin })}
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
