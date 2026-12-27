import { addMonths, type StageTiming } from '../../selectors/projectSelectors';
import type { Ym } from '../../types/projects';
import { formatBRL, monthName } from '../../utils/formatters';
import { getCurrentYearMonth } from '../../utils/dateUtils';
import { t, type TKey } from '../../i18n';

// Classes, labels and formats shared by the big plans' screens (components in ui.tsx).

export const input =
  'w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500';
export const primaryBtn =
  'inline-flex items-center gap-2 bg-blue-600 text-white px-4 py-2 rounded-xl text-sm font-medium hover:bg-blue-700 transition-colors disabled:opacity-50';
export const ghostBtn =
  'inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors';
export const linkBtn =
  'inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap';
export const iconBtn =
  'p-1.5 rounded-lg text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors';

export const TIMING: Record<StageTiming, { label: TKey; chip: string; dot: string }> = {
  done: { label: 'proj.timing.done', chip: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-400/10 dark:text-emerald-300', dot: 'bg-emerald-500 border-emerald-500' },
  doing: { label: 'proj.timing.doing', chip: 'bg-blue-50 text-blue-700 dark:bg-blue-400/10 dark:text-blue-300', dot: 'bg-blue-500 border-blue-500' },
  late: { label: 'proj.timing.late', chip: 'bg-red-50 text-red-700 dark:bg-red-400/10 dark:text-red-300', dot: 'bg-red-500 border-red-500' },
  startLate: { label: 'proj.timing.startLate', chip: 'bg-amber-50 text-amber-800 dark:bg-amber-400/10 dark:text-amber-300', dot: 'bg-amber-500 border-amber-500' },
  planned: { label: 'proj.timing.planned', chip: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300', dot: 'bg-white dark:bg-slate-900 border-slate-400 dark:border-slate-500' },
  undated: { label: 'proj.timing.undated', chip: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300', dot: 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-600 border-dashed' },
};

export const ymLabel = (ym: Ym) => `${monthName(Number(ym.slice(5)))} ${ym.slice(0, 4)}`;
export function rangeLabel(start?: Ym, end?: Ym): string {
  if (!start || !end) return t('proj.noDates');
  if (start === end) return ymLabel(start);
  return start.slice(0, 4) === end.slice(0, 4) ? `${monthName(Number(start.slice(5)))} – ${ymLabel(end)}` : `${ymLabel(start)} – ${ymLabel(end)}`;
}

/** R$ without cents: the plan's figures are large and round. */
export const brl0 = (centavos: number) =>
  centavos % 100 === 0 ? formatBRL(centavos).replace(/,00$/, '') : formatBRL(centavos);

export const currentYm = (): Ym => {
  const { year, month } = getCurrentYearMonth();
  return `${year}-${String(month).padStart(2, '0')}`;
};

/** The usual stages of building a house; months are only a starting point to edit. */
export function houseStages(start: Ym) {
  const rows: [TKey, number, number][] = [
    ['proj.tpl.land', 0, 2],
    ['proj.tpl.project', 2, 3],
    ['proj.tpl.permits', 4, 2],
    ['proj.tpl.foundation', 6, 2],
    ['proj.tpl.structure', 8, 3],
    ['proj.tpl.roof', 11, 1],
    ['proj.tpl.utilities', 11, 2],
    ['proj.tpl.finishing', 13, 4],
    ['proj.tpl.outside', 16, 2],
    ['proj.tpl.moving', 18, 1],
  ];
  return rows.map(([key, from, months]) => ({ name: t(key), start: addMonths(start, from), end: addMonths(start, from + months - 1) }));
}
