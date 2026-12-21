import { ArrowUp, ArrowDown, Minus } from 'lucide-react';
import { formatBRL } from '../../utils/formatters';
import type { Category } from '../../types';
import type { CategoryTrendRow } from '../../selectors/insightSelectors';
import { t } from '../../i18n';

interface Props {
  rows: CategoryTrendRow[];
  categories: Category[];
}

// Spending going UP is flagged red, DOWN is flagged green — the opposite of a
// typical "green = good" stock ticker, because for spending less is better.
export function CategoryMonthTrendList({ rows, categories }: Props) {
  if (rows.length === 0) {
    return (
      <div className="flex items-center justify-center h-24 text-slate-400 dark:text-slate-500 text-sm">
        {t('insights.trend.empty')}
      </div>
    );
  }

  return (
    <div>
      {rows.map((r) => {
        const cat = categories.find((c) => c.id === r.categoryId);
        const flat = r.delta === 0;
        const up = r.delta > 0;
        return (
          <div
            key={r.categoryId}
            className="flex items-center justify-between gap-3 py-2 border-b border-slate-50 dark:border-slate-800/60 last:border-0"
          >
            <span className="text-sm text-slate-600 dark:text-slate-300 flex items-center gap-1.5 min-w-0 truncate">
              <span>{cat?.icon}</span>
              <span className="truncate">{cat?.name ?? t('insights.other')}</span>
            </span>
            <div className="flex items-center gap-3 flex-shrink-0">
              <span className="text-xs text-slate-400 dark:text-slate-500 hidden sm:inline tabular-nums">
                {formatBRL(r.previous)} → {formatBRL(r.current)}
              </span>
              <span
                className={`flex items-center gap-0.5 text-xs font-medium tabular-nums w-16 justify-end ${
                  flat
                    ? 'text-slate-400 dark:text-slate-500'
                    : up
                      ? 'text-red-500 dark:text-red-400'
                      : 'text-emerald-500 dark:text-emerald-400'
                }`}
              >
                {flat ? <Minus size={12} /> : up ? <ArrowUp size={12} /> : <ArrowDown size={12} />}
                {r.deltaPct !== null ? `${Math.abs(Math.round(r.deltaPct * 100))}%` : formatBRL(Math.abs(r.delta))}
              </span>
            </div>
          </div>
        );
      })}
    </div>
  );
}
