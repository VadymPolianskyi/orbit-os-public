import { useMemo } from 'react';
import { useFinancialStore } from '../store/financialStore';
import { useCategoryStore } from '../store/categoryStore';
import { useCreditCardStore } from '../store/creditCardStore';
import { useSavingsStore } from '../store/savingsStore';
import { useInvestmentSavingsStore } from '../store/investmentSavingsStore';
import { useUntrackedByMonth } from './useUntrackedByMonth';
import type { MoneyFlowInput } from '../selectors/moneyFlowSelectors';

/** Everything the money-flow selectors read, gathered once so they stay pure. */
export function useMoneyFlowInputs(): MoneyFlowInput {
  const entries = useFinancialStore((s) => s.entries);
  const monthConfigs = useFinancialStore((s) => s.monthConfigs);
  const categories = useCategoryStore((s) => s.categories);
  const subcategories = useCategoryStore((s) => s.subcategories);
  const cards = useCreditCardStore((s) => s.cards);
  const goals = useSavingsStore((s) => s.goals);
  const monthlySavings = useSavingsStore((s) => s.monthlySavings);
  const syncedMonths = useInvestmentSavingsStore((s) => s.months);
  const untrackedByMonth = useUntrackedByMonth();
  return useMemo(
    () => ({ entries, monthConfigs, categories, subcategories, cards, goals, monthlySavings, syncedMonths, untrackedByMonth }),
    [entries, monthConfigs, categories, subcategories, cards, goals, monthlySavings, syncedMonths, untrackedByMonth],
  );
}
