import type { Period } from '../../utils/period';

const PERIOD_LABELS: Record<Period, string> = { '1M': '1M', '3M': '3M', '6M': '6M', '1Y': '1Y', '5Y': '5Y', all: 'All' };
const DEFAULT_OPTIONS: Period[] = ['1M', '3M', '6M', '1Y', 'all'];

export function PeriodSelector({
  value,
  onChange,
  options = DEFAULT_OPTIONS,
  size = 'sm',
}: {
  value: Period;
  onChange: (p: Period) => void;
  options?: Period[];
  size?: 'sm' | 'md';
}) {
  return (
    <div className="flex items-center gap-0.5">
      {options.map((p) => (
        <button
          key={p}
          onClick={() => onChange(p)}
          className={`${size === 'md' ? 'px-3 py-1 text-xs' : 'px-2 py-0.5 text-[11px]'} rounded font-medium transition-colors ${
            value === p
              ? 'bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-slate-100'
              : 'text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300'
          }`}
        >
          {PERIOD_LABELS[p]}
        </button>
      ))}
    </div>
  );
}
