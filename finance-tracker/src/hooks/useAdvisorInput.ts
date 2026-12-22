import { useMemo } from 'react';
import { useFinancialStore } from '../store/financialStore';
import { useCategoryStore } from '../store/categoryStore';
import { useCreditCardStore } from '../store/creditCardStore';
import { useResolvedSavings } from './useResolvedSavings';
import { useCaixinhaFlow } from './useCaixinhaFlow';
import { getCurrentYearMonth, getTodayDay } from '../utils/dateUtils';
import type { AdvisorInput } from '../selectors/advisorSelectors';

/** Everything the advisor's rules read, gathered from the stores. */
export function useAdvisorInput(): AdvisorInput {
  const entries = useFinancialStore((s) => s.entries);
  const monthConfigs = useFinancialStore((s) => s.monthConfigs);
  const categories = useCategoryStore((s) => s.categories);
  const cards = useCreditCardStore((s) => s.cards);
  const savings = useResolvedSavings();
  const flow = useCaixinhaFlow();
  const { year, month } = getCurrentYearMonth();
  const day = getTodayDay();
  return useMemo(
    () => ({ entries, monthConfigs, categories, cards, savings, caixinhaNet: flow(year, month).net, today: { year, month, day } }),
    [entries, monthConfigs, categories, cards, savings, flow, year, month, day],
  );
}
