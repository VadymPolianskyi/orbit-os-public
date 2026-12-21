import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { useHealthMetrics } from '../../hooks/useHealthMetrics';
import { useBodyStore } from '../../store/bodyStore';
import { GOAL_TIPS, BODY_GOALS } from '../../utils/healthMetrics';
import { t } from '../../i18n';

interface Tile {
  label: string;
  value: string;
  unit?: string;
  sub?: { text: string; colorClass: string };
  description: string;
}

function StatTile({ tile }: { tile: Tile }) {
  return (
    <div className="bg-slate-50 dark:bg-slate-800 rounded-xl p-3">
      <p className="text-[11px] font-medium text-slate-400 dark:text-slate-500 uppercase tracking-wide">{tile.label}</p>
      <p className="text-xl font-bold text-slate-800 dark:text-slate-100 mt-0.5">
        {tile.value}
        {tile.unit && <span className="text-xs font-normal text-slate-400 dark:text-slate-500 ml-1">{tile.unit}</span>}
      </p>
      {tile.sub && <p className={`text-xs font-medium mt-0.5 ${tile.sub.colorClass}`}>{tile.sub.text}</p>}
      <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-1.5 leading-snug">{tile.description}</p>
    </div>
  );
}

export function HealthMetrics() {
  const metrics = useHealthMetrics();
  const profile = useBodyStore((s) => s.profile);

  if (!metrics.ready) {
    return (
      <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 p-5">
        <h2 className="text-sm font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide mb-2">{t('body.hm.title')}</h2>
        <p className="text-sm text-slate-500 dark:text-slate-400 mb-3">
          {t('body.hm.incomplete')}
        </p>
        <Link
          to="/settings"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-orange-600 dark:text-orange-400 hover:text-orange-700 dark:hover:text-orange-300"
        >
          {t('body.hm.complete')} <ArrowRight size={14} />
        </Link>
      </section>
    );
  }

  const tiles: Tile[] = [
    {
      label: t('body.bmi'),
      value: metrics.bmi!.toFixed(1),
      sub: metrics.bmiLabel && { text: metrics.bmiLabel.label, colorClass: metrics.bmiLabel.colorClass },
      description: t('body.hm.bmiDesc'),
    },
    {
      label: t('body.hm.ideal'),
      value: `${metrics.idealWeightRange![0].toFixed(0)}–${metrics.idealWeightRange![1].toFixed(0)}`,
      unit: 'kg',
      description: t('body.hm.idealDesc'),
    },
    {
      label: t('body.bmr'),
      value: Math.round(metrics.bmr!).toLocaleString(),
      unit: 'kcal',
      description: t('body.hm.bmrDesc'),
    },
    {
      label: 'TDEE',
      value: Math.round(metrics.tdee!).toLocaleString(),
      unit: 'kcal',
      description: t('body.hm.tdeeDesc'),
    },
    {
      label: t('body.hm.water'),
      value: (metrics.waterMl! / 1000).toFixed(1),
      unit: t('body.hm.perDay'),
      description: t('body.hm.waterDesc'),
    },
  ];

  if (metrics.waistToHeightRatio != null) {
    tiles.push({
      label: t('body.hm.wth'),
      value: metrics.waistToHeightRatio.toFixed(2),
      sub: metrics.waistLabel && { text: metrics.waistLabel.label, colorClass: metrics.waistLabel.colorClass },
      description: t('body.hm.wthDesc'),
    });
  }

  if (metrics.leanBodyMassKg != null) {
    tiles.push({
      label: t('body.hm.lbm'),
      value: metrics.leanBodyMassKg.toFixed(1),
      unit: 'kg',
      description: t('body.hm.lbmDesc', { fat: metrics.fatMassKg!.toFixed(1) }),
    });
  }

  if (metrics.ffmi != null) {
    tiles.push({
      label: 'FFMI',
      value: metrics.ffmi.toFixed(1),
      description: t('body.hm.ffmiDesc'),
    });
  }

  const goal = profile.bodyGoal;
  const goalLabel = goal ? BODY_GOALS.find((g) => g.value === goal)?.label : undefined;
  const targets = metrics.macroTargets!;

  return (
    <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 p-5 space-y-5">
      <h2 className="text-sm font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide">{t('body.hm.title')}</h2>

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        {tiles.map((tile) => <StatTile key={tile.label} tile={tile} />)}
      </div>

      <div className="pt-4 border-t border-slate-100 dark:border-slate-800">
        <div className="flex items-center justify-between mb-2">
          <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
            {t('body.hm.recFor', { goal: goalLabel ?? t('body.hm.you') })}
          </p>
          <p className="text-sm font-bold text-orange-600 dark:text-orange-400">{targets.calories.toLocaleString()} kcal</p>
        </div>
        <div className="flex h-2 rounded-full overflow-hidden gap-px">
          <div className="bg-blue-500" style={{ width: `${targets.proteinPct}%` }} />
          <div className="bg-amber-400" style={{ width: `${targets.carbsPct}%` }} />
          <div className="bg-rose-400" style={{ width: `${targets.fatPct}%` }} />
        </div>
        <div className="flex gap-3 text-xs text-slate-500 dark:text-slate-400 mt-1.5">
          <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-blue-500 inline-block" />{t('body.hm.p', { g: targets.proteinG })}</span>
          <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-amber-400 inline-block" />{t('body.hm.c', { g: targets.carbsG })}</span>
          <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-rose-400 inline-block" />{t('body.hm.f', { g: targets.fatG })}</span>
        </div>
        <p className="text-xs text-slate-400 dark:text-slate-500 mt-2 leading-snug">
          {GOAL_TIPS[goal ?? 'other']}
        </p>
      </div>
    </section>
  );
}
