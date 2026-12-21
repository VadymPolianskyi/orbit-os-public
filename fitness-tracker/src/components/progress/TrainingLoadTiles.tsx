import { Flame, Timer, CalendarDays, Bed, TrendingUp, Dumbbell } from 'lucide-react';
import type { TrainingStats } from '../../hooks/useTrainingStats';
import { t } from '../../i18n';

interface TileProps {
  icon: React.ReactNode;
  label: string;
  value: string;
  hint?: string;
  accent?: boolean;
}

function Tile({ icon, label, value, hint, accent = false }: TileProps) {
  return (
    <div className={`rounded-xl border p-3 ${
      accent
        ? 'border-orange-200 dark:border-orange-400/30 bg-orange-50 dark:bg-orange-400/10'
        : 'border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900'
    }`}>
      <div className={`flex items-center gap-1.5 text-xs font-medium ${
        accent ? 'text-orange-600 dark:text-orange-400' : 'text-slate-400 dark:text-slate-500'
      }`}>
        {icon}
        {label}
      </div>
      <p className={`text-xl font-bold mt-1 ${
        accent ? 'text-orange-700 dark:text-orange-300' : 'text-slate-800 dark:text-slate-100'
      }`}>
        {value}
      </p>
      {hint && <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5">{hint}</p>}
    </div>
  );
}

export function TrainingLoadTiles({ stats }: { stats: TrainingStats }) {
  const hours = Math.floor(stats.totalMinutes / 60);
  const mins = stats.totalMinutes % 60;

  return (
    <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
      <Tile
        icon={<Dumbbell size={13} />}
        label={t('progress.sessions')}
        value={String(stats.totalSessions)}
        hint={t('progress.perWeek', { n: stats.avgSessionsPerWeek.toFixed(1) })}
      />
      <Tile
        icon={<Flame size={13} />}
        label={t('progress.burned')}
        value={stats.totalCalories > 0 ? `${stats.totalCalories.toLocaleString()}` : '—'}
        hint={stats.estimatedCalories > 0 ? t('progress.estimated', { n: stats.estimatedCalories.toLocaleString() }) : 'kcal'}
        accent
      />
      <Tile
        icon={<Timer size={13} />}
        label={t('progress.time')}
        value={hours > 0 ? `${hours}h ${mins}m` : `${mins}m`}
      />
      <Tile
        icon={<CalendarDays size={13} />}
        label={t('progress.activeDays')}
        value={String(stats.activeDays)}
        hint={t('progress.of', { n: stats.activeDays + stats.restDays })}
      />
      <Tile
        icon={<Bed size={13} />}
        label={t('progress.restDays')}
        value={String(stats.restDays)}
        hint={stats.currentRestStreak > 0 ? t('progress.inARow', { n: stats.currentRestStreak }) : t('progress.trainedToday')}
      />
      <Tile
        icon={<TrendingUp size={13} />}
        label={t('progress.bestStreak')}
        value={t('progress.days', { n: stats.longestActiveStreak })}
        hint={t('progress.consecutive')}
      />
    </div>
  );
}
