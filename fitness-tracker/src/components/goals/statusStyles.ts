import type { GoalStatus } from '../../utils/goals';

/** Shared by the full `GoalCard` and the compact `GoalMiniList` on Today. */
export const STATUS_STYLES: Record<GoalStatus, { chip: string; bar: string; text: string }> = {
  achieved: {
    chip: 'bg-green-100 dark:bg-green-400/10 text-green-700 dark:text-green-400',
    bar: 'bg-green-500',
    text: 'text-green-600 dark:text-green-400',
  },
  in_progress: {
    chip: 'bg-orange-100 dark:bg-orange-400/10 text-orange-700 dark:text-orange-400',
    bar: 'bg-orange-500',
    text: 'text-orange-600 dark:text-orange-400',
  },
  over: {
    chip: 'bg-rose-100 dark:bg-rose-400/10 text-rose-700 dark:text-rose-400',
    bar: 'bg-rose-500',
    text: 'text-rose-600 dark:text-rose-400',
  },
  no_data: {
    chip: 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400',
    bar: 'bg-slate-300 dark:bg-slate-700',
    text: 'text-slate-400 dark:text-slate-500',
  },
};
