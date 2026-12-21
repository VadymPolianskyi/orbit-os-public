import type { Category, DateRange } from '../types';
import { CATEGORY_META, categoryLabel } from '../utils/categories';
import { t } from '../i18n';
import { DATE_RANGE_LABELS } from '../utils/dateRange';

interface Props {
  categories: Category[];
  selectedCategories: Category[];
  onToggleCategory: (c: Category) => void;
  onClearCategories: () => void;
  dateRange: DateRange;
  onChangeDateRange: (r: DateRange) => void;
  counts: Partial<Record<Category, number>>;
}

const DATE_RANGES: DateRange[] = ['today', 'week', 'month', 'quarter', 'all'];

export function Filters({ categories, selectedCategories, onToggleCategory, onClearCategories, dateRange, onChangeDateRange, counts }: Props) {
  const allSelected = selectedCategories.length === 0;

  return (
    <div className="flex flex-col gap-3">
      <div>
        <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">{t('filters.categories')}</p>
        <div className="flex flex-wrap gap-1.5">
          <button
            onClick={onClearCategories}
            className={`text-xs px-3 py-1.5 rounded-full border font-medium transition-colors ${allSelected ? 'bg-indigo-600 text-white border-indigo-600' : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 hover:dark:bg-slate-800/50'}`}
          >
            {t('filters.all')}
          </button>
          {categories.map((c) => {
            const meta = CATEGORY_META[c];
            const active = selectedCategories.includes(c);
            const count = counts[c] ?? 0;
            return (
              <button
                key={c}
                onClick={() => onToggleCategory(c)}
                className={`text-xs px-3 py-1.5 rounded-full border font-medium transition-colors ${active ? 'text-white border-transparent' : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 hover:dark:bg-slate-800/50'}`}
                style={active ? { backgroundColor: meta.color } : undefined}
              >
                {meta.icon} {categoryLabel(c)}
                {count > 0 && <span className="ml-1 opacity-75">{count}</span>}
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">{t('filters.when')}</p>
        <div className="flex flex-wrap gap-1.5">
          {DATE_RANGES.map((r) => (
            <button
              key={r}
              onClick={() => onChangeDateRange(r)}
              className={`text-xs px-3 py-1.5 rounded-full border font-medium transition-colors ${dateRange === r ? 'bg-slate-800 text-white border-slate-800' : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 hover:dark:bg-slate-800/50'}`}
            >
              {t(DATE_RANGE_LABELS[r])}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
