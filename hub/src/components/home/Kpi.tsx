import type { ReactNode } from 'react';
import { useCountUp } from '../../hooks/useCountUp';

interface Props {
  label: string;
  value: number | null;
  format: (n: number) => string;
  icon: ReactNode;
  accent: string; // tailwind classes for the icon chip
  /** Small line under the value. */
  note?: ReactNode;
  /** 0..1 progress shown as a thin bar, with an optional marker (e.g. how far into the month we are). */
  progress?: { value: number; marker?: number; tone: 'good' | 'warning' | 'danger' | 'neutral'; label: string };
  loading?: boolean;
  onClick?: () => void;
}

const BAR: Record<NonNullable<Props['progress']>['tone'], string> = {
  good: 'bg-emerald-500 dark:bg-emerald-400',
  warning: 'bg-amber-500 dark:bg-amber-400',
  danger: 'bg-red-500 dark:bg-red-400',
  neutral: 'bg-indigo-500 dark:bg-indigo-400',
};

/** A headline number. Animated count-up so a fresh summary reads as "updated". */
export function Kpi({ label, value, format, icon, accent, note, progress, loading, onClick }: Props) {
  const animated = useCountUp(value ?? 0);
  return (
    <button
      onClick={onClick}
      disabled={!onClick}
      className="text-left bg-white dark:bg-slate-900 rounded-3xl border border-slate-100 dark:border-slate-800 shadow-sm p-5 flex flex-col gap-3 min-w-0 enabled:hover:shadow-md dark:enabled:hover:border-slate-700 transition-all"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-slate-500 dark:text-slate-400">{label}</span>
        <span className={`w-8 h-8 rounded-xl flex items-center justify-center flex-shrink-0 ${accent}`}>{icon}</span>
      </div>
      {loading ? (
        <div className="h-8 w-32 rounded-lg bg-slate-100 dark:bg-slate-800 animate-pulse" />
      ) : (
        <span className="text-xl sm:text-[1.65rem] font-bold tracking-tight text-slate-900 dark:text-slate-50 truncate">
          {value == null ? '—' : format(animated)}
        </span>
      )}
      {progress && !loading && (
        <div className="space-y-1">
          <div className="relative h-1.5 rounded-full bg-slate-100 dark:bg-slate-800" role="img" aria-label={progress.label}>
            <div className={`absolute inset-y-0 left-0 rounded-full ${BAR[progress.tone]}`} style={{ width: `${Math.round(Math.min(1, Math.max(0, progress.value)) * 100)}%` }} />
            {progress.marker != null && (
              <div className="absolute -top-1 -bottom-1 w-0.5 rounded-full bg-slate-400 dark:bg-slate-500" style={{ left: `${Math.round(progress.marker * 100)}%` }} />
            )}
          </div>
        </div>
      )}
      {note && !loading && <span className="text-xs text-slate-500 dark:text-slate-400 leading-snug">{note}</span>}
    </button>
  );
}
