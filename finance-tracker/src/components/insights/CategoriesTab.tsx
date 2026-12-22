import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { formatBRL, monthName } from '../../utils/formatters';
import { formatYearMonth } from '../../utils/yearMonthParam';
import type { Category, MonthlyEntry } from '../../types';
import { categoryPeriodStats } from '../../selectors/insightSelectors';
import { useCreditCardStore } from '../../store/creditCardStore';
import { getCurrentYearMonth } from '../../utils/dateUtils';
import { CategoryStatCard } from './CategoryStatCard';
import { t } from '../../i18n';

interface Props {
  /** ALL entries — every window/month slice is derived internally. */
  entries: MonthlyEntry[];
  categories: Category[];
  year: number;
  month: number;
}

const WINDOWS = [6, 12] as const;
const TOP_N = 6;

type SortMode = 'value' | 'change';

function Segmented<T extends string | number>({
  options,
  value,
  onChange,
  labelOf,
}: {
  options: readonly T[];
  value: T;
  onChange: (v: T) => void;
  labelOf: (v: T) => string;
}) {
  return (
    <div className="flex rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden flex-shrink-0">
      {options.map((o) => (
        <button
          key={String(o)}
          onClick={() => onChange(o)}
          className={`px-3 py-1 text-xs font-medium transition-colors ${
            value === o ? 'bg-blue-600 text-white' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 hover:dark:bg-slate-800/50'
          }`}
        >
          {labelOf(o)}
        </button>
      ))}
    </div>
  );
}

/**
 * "Categorias" tab — the day-to-day categories that actually move month to
 * month (mercado, restaurantes, carro…), ranked by what was spent on them over
 * a trailing window (by purpose: card purchases count, faturas don't), each
 * with its own trend and a month-over-month delta. Clicking one opens its own
 * page (/insights/category/:id) with the full analysis and every lançamento —
 * it used to render a detail panel below the grid, which meant scrolling past
 * every card to reach it.
 */
export function CategoriesTab({ entries, categories, year, month }: Props) {
  const [monthsBack, setMonthsBack] = useState<number>(6);
  const [sort, setSort] = useState<SortMode>('value');
  const [showAll, setShowAll] = useState(false);
  const navigate = useNavigate();

  const cards = useCreditCardStore((s) => s.cards);
  const stats = categoryPeriodStats(entries, year, month, monthsBack, getCurrentYearMonth(), cards);
  const monthTotal = stats.reduce((s, c) => s + c.current, 0);

  const ranked =
    sort === 'value'
      ? stats // categoryPeriodStats already sorts by window total
      : [...stats].sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));

  if (ranked.length === 0) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-8 shadow-sm text-center">
        <p className="text-sm text-slate-500 dark:text-slate-400">
          {t('insights.cat.emptyTitle', { n: monthsBack })}
        </p>
        <p className="text-xs text-slate-400 dark:text-slate-500 mt-1">
          {t('insights.cat.emptyHint')}
        </p>
      </div>
    );
  }

  const visible = showAll ? ranked : ranked.slice(0, TOP_N);
  const open = (categoryId: string) => navigate(`/insights/category/${categoryId}?ym=${formatYearMonth(year, month)}`);

  const prevMonthNum = month === 1 ? 12 : month - 1;
  const previousLabel = monthName(prevMonthNum);

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200">{t('insights.cat.title')}</h3>
          <p className="text-xs text-slate-400 dark:text-slate-500 mt-0.5">
            {t('insights.cat.subtitle', { total: formatBRL(monthTotal) })}
            <span className="inline-flex items-center gap-1 ml-2 whitespace-nowrap">
              <span className="inline-block w-4 h-0.5 bg-slate-700 dark:bg-slate-100 rounded" /> {t('insights.cat.legendTrend')}
              <span className="inline-block w-4 border-t border-dashed border-slate-400 dark:border-slate-500 ml-2" /> {t('insights.cat.legendAvg')}
            </span>
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Segmented
            options={(['value', 'change'] as const)}
            value={sort}
            onChange={setSort}
            labelOf={(v) => (v === 'value' ? t('insights.cat.sortValue') : t('insights.cat.sortChange'))}
          />
          <Segmented options={WINDOWS} value={monthsBack} onChange={setMonthsBack} labelOf={(v) => `${v}m`} />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {visible.map((s) => (
          <CategoryStatCard
            key={s.categoryId}
            stats={s}
            category={categories.find((c) => c.id === s.categoryId)}
            onOpen={() => open(s.categoryId)}
            previousLabel={previousLabel}
            shareOfMonth={monthTotal > 0 ? s.current / monthTotal : null}
          />
        ))}
      </div>

      {ranked.length > TOP_N && (
        <button
          onClick={() => setShowAll((v) => !v)}
          className="text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-700 hover:dark:text-slate-200 transition-colors"
        >
          {showAll ? t('insights.showTop') : t('insights.cat.showAll', { n: ranked.length })}
        </button>
      )}
    </div>
  );
}
