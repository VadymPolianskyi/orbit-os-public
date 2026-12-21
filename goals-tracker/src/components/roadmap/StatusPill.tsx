import type { Status } from '../../types';
import { t } from '../../i18n';

const PILL = {
  'not-started': { label: 'roadmap.status.notStarted', classes: 'bg-slate-100 dark:bg-slate-700/50 text-slate-600 dark:text-slate-300' },
  'in-progress': { label: 'roadmap.status.inProgress', classes: 'bg-violet-50 dark:bg-violet-400/10 text-violet-600 dark:text-violet-400' },
  completed: { label: 'roadmap.status.completed', classes: 'bg-green-50 dark:bg-green-400/10 text-green-600 dark:text-green-400' },
} as const satisfies Record<Status, { label: string; classes: string }>;

export function StatusPill({ status }: { status: Status }) {
  const { label: key, classes } = PILL[status];
  const label = t(key);
  return <span className={`text-[10px] font-medium px-1.5 py-0.5 rounded-full ${classes}`}>{label}</span>;
}
