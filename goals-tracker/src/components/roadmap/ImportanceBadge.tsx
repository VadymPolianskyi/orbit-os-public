import { Flag } from 'lucide-react';
import { importanceLabel } from '../../utils/importance';
import type { Importance } from '../../types';

const COLORS: Record<Importance, string> = {
  low: 'bg-slate-100 dark:bg-slate-700/50 text-slate-600 dark:text-slate-300',
  medium: 'bg-sky-50 dark:bg-sky-400/10 text-sky-600 dark:text-sky-400',
  high: 'bg-amber-50 dark:bg-amber-400/10 text-amber-600 dark:text-amber-400',
  urgent: 'bg-rose-50 dark:bg-rose-400/10 text-rose-600 dark:text-rose-400',
};

// Same pill shape as DueDateBadge / the tag pills. Renders nothing when unset.
export function ImportanceBadge({ importance }: { importance?: Importance }) {
  if (!importance) return null;
  return (
    <span className={`inline-flex items-center gap-1 text-[10px] font-medium px-1.5 py-0.5 rounded-full flex-shrink-0 ${COLORS[importance]}`}>
      <Flag size={10} />
      {importanceLabel(importance)}
    </span>
  );
}
