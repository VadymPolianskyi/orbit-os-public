import type { ReactNode } from 'react';

// Small pieces the Hobbies views share.

export const CARD = 'bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl';
export const INPUT =
  'w-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 rounded-lg px-3 py-2 text-sm dark:[color-scheme:dark] focus:outline-none focus:ring-2 focus:ring-violet-500';
export const LABEL = 'block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1';
export const PRIMARY = 'flex items-center justify-center gap-1.5 bg-violet-600 hover:bg-violet-700 text-white rounded-lg text-sm font-medium transition-colors whitespace-nowrap';
export const SECONDARY =
  'flex items-center justify-center gap-1.5 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 hover:dark:bg-slate-800/50 rounded-lg text-sm font-medium transition-colors whitespace-nowrap';

interface ChoiceProps<T extends string | number> {
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  label: string; // for screen readers
  columns?: string; // grid classes; default: one row, equal widths
}

/** One of a few: a row of buttons instead of a select, so every option is in sight. */
export function Choice<T extends string | number>({ options, value, onChange, label, columns }: ChoiceProps<T>) {
  return (
    <div role="group" aria-label={label} className={columns ? `grid gap-1.5 ${columns}` : 'flex gap-1.5'}>
      {options.map((o) => (
        <button
          type="button"
          key={o.value}
          aria-pressed={o.value === value}
          onClick={() => onChange(o.value)}
          className={`flex-1 min-w-0 px-2 py-2 rounded-lg text-xs sm:text-sm font-medium border transition-colors ${
            o.value === value
              ? 'border-violet-500 bg-violet-50 dark:bg-violet-400/15 text-violet-700 dark:text-violet-300'
              : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-violet-300 hover:dark:border-violet-500/50'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Chip({ children, tone = 'plain' }: { children: ReactNode; tone?: 'plain' | 'amber' | 'violet' | 'rose' | 'green' }) {
  const tones = {
    plain: 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300',
    amber: 'bg-amber-50 dark:bg-amber-400/10 text-amber-800 dark:text-amber-300',
    violet: 'bg-violet-50 dark:bg-violet-400/10 text-violet-700 dark:text-violet-300',
    rose: 'bg-rose-50 dark:bg-rose-400/10 text-rose-700 dark:text-rose-300',
    green: 'bg-emerald-50 dark:bg-emerald-400/10 text-emerald-800 dark:text-emerald-300',
  };
  return <span className={`inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full ${tones[tone]}`}>{children}</span>;
}

/** The hobby's emoji on a tint of its colour. */
export function HobbyIcon({ emoji, color, size = 'md' }: { emoji: string; color: string; size?: 'sm' | 'md' }) {
  return (
    <span
      aria-hidden
      className={`flex items-center justify-center flex-shrink-0 rounded-xl ${size === 'md' ? 'w-11 h-11 text-xl' : 'w-8 h-8 text-base'}`}
      style={{ backgroundColor: `${color}33` }}
    >
      {emoji}
    </span>
  );
}
