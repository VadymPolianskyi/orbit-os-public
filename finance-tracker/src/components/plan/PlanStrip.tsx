import { Link } from 'react-router-dom';
import { Target } from 'lucide-react';
import { useCategoryPlan } from '../../hooks/useCategoryPlan';
import { useCategoryStore } from '../../store/categoryStore';
import { limitedLines } from '../../selectors/categoryPlan';
import { formatBRL } from '../../utils/formatters';
import { formatYearMonth } from '../../utils/yearMonthParam';
import { LimitBar } from './LimitBar';
import { STATUS_TEXT } from './planUi';
import { t } from '../../i18n';

const SHOWN = 6;

/** The month against its category plans, the ones that need attention first. Hidden without plans. */
export function PlanStrip({ year, month, className = '' }: { year: number; month: number; className?: string }) {
  const plan = useCategoryPlan(year, month);
  const { categories, subcategories } = useCategoryStore();
  const lines = limitedLines(plan);
  if (lines.length === 0) return null;

  return (
    <section aria-label={t('limits.stripTitle')} className={`bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-4 shadow-sm ${className}`}>
      <div className="flex items-center justify-between gap-3 mb-3">
        <h3 className="flex items-center gap-1.5 text-sm font-semibold text-slate-700 dark:text-slate-200">
          <Target size={15} className="text-blue-500 dark:text-blue-400" />{t('limits.stripTitle')}
        </h3>
        <Link to={`/plan?ym=${formatYearMonth(year, month)}`} className="text-xs text-blue-600 dark:text-blue-400 hover:underline">
          {lines.length > SHOWN ? `${t('limits.stripMore', { count: lines.length - SHOWN })} · ` : ''}{t('limits.stripSee')}
        </Link>
      </div>
      <ul className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-x-6 gap-y-3">
        {lines.slice(0, SHOWN).map((l) => {
          const cat = categories.find((c) => c.id === l.categoryId);
          const sub = l.subcategoryId ? subcategories.find((s) => s.id === l.subcategoryId) : undefined;
          return (
            <li key={`${l.categoryId}/${l.subcategoryId ?? ''}`} className="min-w-0">
              <div className="flex items-baseline justify-between gap-2 mb-1 text-xs">
                <span className="truncate text-slate-600 dark:text-slate-300">{cat?.icon} {sub?.name ?? cat?.name}</span>
                <span className={`shrink-0 font-semibold tabular-nums ${STATUS_TEXT[l.status]}`}>
                  {l.left! < 0 ? t('limits.over', { amount: formatBRL(-l.left!) }) : t('limits.left', { amount: formatBRL(l.left!) })}
                </span>
              </div>
              <LimitBar line={l} />
            </li>
          );
        })}
      </ul>
    </section>
  );
}
