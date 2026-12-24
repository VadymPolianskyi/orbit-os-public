import type { LimitStatus } from '../../selectors/categoryPlan';

export const STATUS_TEXT: Record<LimitStatus, string> = {
  over: 'text-red-600 dark:text-red-400',
  near: 'text-amber-600 dark:text-amber-400',
  ok: 'text-emerald-600 dark:text-emerald-400',
  none: 'text-slate-500 dark:text-slate-400',
};

export const STATUS_BAR: Record<LimitStatus, string> = {
  over: 'bg-red-500 dark:bg-red-400',
  near: 'bg-amber-500 dark:bg-amber-400',
  ok: 'bg-emerald-500 dark:bg-emerald-400',
  none: 'bg-slate-300 dark:bg-slate-600',
};

export const INPUT =
  'w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500';

/** R$ 5.000 instead of R$ 5.000,00: these lines are for comparing, not for the cents. */
export const formatWhole = (centavos: number): string =>
  (centavos / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
