import { useMemo } from 'react';
import { useCategoryStore } from '../../store/categoryStore';
import { useCreditCardStore } from '../../store/creditCardStore';
import { useFinancialStore } from '../../store/financialStore';
import { limitImpact, type LimitImpact } from '../../selectors/categoryPlan';
import type { YearMonth } from '../../selectors/categorySpend';
import { getCurrentYearMonth } from '../../utils/dateUtils';
import { formatBRL, monthNameFull } from '../../utils/formatters';
import type { MonthlyEntry } from '../../types';
import { t } from '../../i18n';

interface Props {
  month: YearMonth;
  categoryId: string;
  subcategoryId?: string;
  amount: number;
  /** The entry being edited: it is already in the month, so it isn't counted twice. */
  entry?: MonthlyEntry;
}

/** In a spending form: what this one leaves of the category's plan. Nothing when there is no plan. */
export function LimitHint({ month, categoryId, subcategoryId, amount, entry }: Props) {
  const { categories, subcategories, categoryLimits } = useCategoryStore();
  const entries = useFinancialStore((s) => s.entries);
  const cards = useCreditCardStore((s) => s.cards);
  const { year, month: m } = month;
  const impacts = useMemo(() => {
    const planId = entry?.purchaseInstallmentPlanId;
    const others = entry ? entries.filter((e) => e.id !== entry.id && !(planId && e.installmentPlanId === planId)) : entries;
    return limitImpact({ limits: categoryLimits, entries: others, cards, month: { year, month: m }, today: getCurrentYearMonth(), categoryId, subcategoryId: subcategoryId || undefined, amount });
  }, [categoryLimits, entries, cards, year, m, categoryId, subcategoryId, amount, entry]);
  if (impacts.length === 0) return null;

  const today = getCurrentYearMonth();
  const other = year !== today.year || m !== today.month;
  const nameOf = (i: LimitImpact) =>
    (i.subcategoryId ? subcategories.find((s) => s.id === i.subcategoryId) : categories.find((c) => c.id === i.categoryId))?.name ?? '';
  return (
    <ul className="space-y-1" aria-live="polite">
      {impacts.map((i) => (
        <li
          key={i.subcategoryId ?? i.categoryId}
          className={`text-xs rounded-lg px-3 py-1.5 ${
            i.left < 0
              ? 'bg-red-50 dark:bg-red-400/10 text-red-700 dark:text-red-300'
              : 'bg-emerald-50 dark:bg-emerald-400/10 text-emerald-700 dark:text-emerald-300'
          }`}
        >
          {t(i.left < 0 ? 'limits.hintOver' : 'limits.hintLeft', { name: nameOf(i), amount: formatBRL(Math.abs(i.left)), limit: formatBRL(i.limit) })}
          {other && ` ${t('limits.hintMonth', { month: `${monthNameFull(m)}/${year}` })}`}
        </li>
      ))}
    </ul>
  );
}
