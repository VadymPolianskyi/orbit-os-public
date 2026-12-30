import { costText } from '../../utils/hobbyText';
import { BillStatus } from './BillStatus';
import type { HobbyCost } from '../../types';
import { t } from '../../i18n';

/** A hobby's costs, each one a button that opens it. */
export function CostRows({ costs, onOpen }: { costs: HobbyCost[]; onOpen: (c: HobbyCost) => void }) {
  if (costs.length === 0) return null;
  return (
    <ul className="space-y-1.5">
      {costs.map((c) => (
        <li key={c.id}>
          <button
            type="button"
            onClick={() => onOpen(c)}
            className="w-full flex flex-wrap items-center gap-x-2 gap-y-1 text-left rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2 text-sm text-slate-700 dark:text-slate-200 hover:border-violet-400 transition-colors"
          >
            <span className="font-medium">{c.title || t('hobbies.costForm.untitled')}</span>
            <span className="text-slate-500 dark:text-slate-450 flex-1 min-w-fit">{costText(c)}</span>
            <BillStatus cost={c} />
          </button>
        </li>
      ))}
    </ul>
  );
}
