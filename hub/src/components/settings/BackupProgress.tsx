import { percent, size, type BackupJob } from '../../utils/backup';
import { t, type TKey } from '../../i18n';
import { MUTED } from './styles';

function timeLeft(seconds: number): string {
  return seconds < 90 ? t('backup.left', { count: Math.round(seconds) }) : t('backup.leftMinutes', { count: Math.round(seconds / 60) });
}

/** The running job: which step, how far, how fast. */
export function BackupProgress({ job }: { job: BackupJob }) {
  const done = percent(job);
  const label = t(`backup.phase.${job.phase}` as TKey);
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3 mb-1.5">
        <span className="text-sm font-medium text-slate-800 dark:text-slate-100" aria-live="polite">
          {label}
        </span>
        {done !== null && <span className="text-sm tabular-nums text-slate-600 dark:text-slate-300">{done}%</span>}
      </div>
      <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={done ?? undefined} className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
        <div className={`h-full rounded-full bg-indigo-500 transition-[width] duration-700 ${done === null ? 'w-1/3 animate-pulse' : ''}`} style={done === null ? undefined : { width: `${done}%` }} />
      </div>
      <p className={`${MUTED} mt-1.5 min-h-4 tabular-nums`}>
        {[
          job.total ? t('backup.progress', { done: size(job.done), total: size(job.total) }) : '',
          job.speed ? t('backup.speed', { speed: size(job.speed) }) : '',
          job.eta ? timeLeft(job.eta) : '',
        ]
          .filter(Boolean)
          .join(' · ')}
      </p>
    </div>
  );
}
