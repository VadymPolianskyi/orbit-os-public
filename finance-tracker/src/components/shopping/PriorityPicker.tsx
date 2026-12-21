import type { ShoppingPriority } from '../../types';
import { PRIORITIES } from '../../selectors/shoppingSelectors';
import { PRIORITY_DOT, priorityLabel } from './shoppingUi';
import { t } from '../../i18n';

interface Props {
  value: ShoppingPriority;
  onChange: (p: ShoppingPriority) => void;
  compact?: boolean;
}

/** Three-way segmented control: Urgente / Precisa / Desejo. */
export function PriorityPicker({ value, onChange, compact }: Props) {
  return (
    <div role="radiogroup" aria-label={t('bshop.priority')} className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-0.5">
      {PRIORITIES.map((p) => (
        <button
          key={p}
          type="button"
          role="radio"
          aria-checked={value === p}
          onClick={() => onChange(p)}
          title={priorityLabel(p)}
          className={`flex items-center gap-1.5 rounded-md ${compact ? 'px-2 py-1' : 'px-3 py-1.5'} text-xs font-medium transition-colors ${
            value === p
              ? 'bg-slate-100 dark:bg-slate-700 text-slate-800 dark:text-slate-100'
              : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 hover:dark:text-slate-200'
          }`}
        >
          <span className={`w-2 h-2 rounded-full ${PRIORITY_DOT[p]}`} />
          {priorityLabel(p)}
        </button>
      ))}
    </div>
  );
}
