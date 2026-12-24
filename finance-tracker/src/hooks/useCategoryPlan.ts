import { useMemo } from 'react';
import { useCategoryStore } from '../store/categoryStore';
import { useCreditCardStore } from '../store/creditCardStore';
import { useFinancialStore } from '../store/financialStore';
import { useShoppingStore } from '../store/shoppingStore';
import { categoryPlan, type CategoryPlan } from '../selectors/categoryPlan';
import { getCurrentYearMonth } from '../utils/dateUtils';

/** Plano por categoria of one month, from the stores. */
export function useCategoryPlan(year: number, month: number): CategoryPlan {
  const { categories, subcategories, categoryLimits } = useCategoryStore();
  const entries = useFinancialStore((s) => s.entries);
  const cards = useCreditCardStore((s) => s.cards);
  const items = useShoppingStore((s) => s.items);
  return useMemo(
    () => categoryPlan({ limits: categoryLimits, entries, categories, subcategories, cards, items, month: { year, month }, today: getCurrentYearMonth() }),
    [categoryLimits, entries, categories, subcategories, cards, items, year, month],
  );
}
