import { useMemo } from 'react';
import { useSavingsStore } from '../store/savingsStore';
import { useInvestmentSavingsStore } from '../store/investmentSavingsStore';
import { resolveMonthSavings } from '../selectors/goalProgressSelectors';
import type { MonthlySaving } from '../types';

/**
 * Every MonthlySaving with its real result filled in from the Investment sync or the
 * log (see resolveMonthSavings). Use this, not `monthlySavings`, for anything that
 * feeds monthResto or shows money saved.
 */
export function useResolvedSavings(): MonthlySaving[] {
  const goals = useSavingsStore((s) => s.goals);
  const monthlySavings = useSavingsStore((s) => s.monthlySavings);
  const syncedMonths = useInvestmentSavingsStore((s) => s.months);
  return useMemo(() => resolveMonthSavings(goals, monthlySavings, syncedMonths), [goals, monthlySavings, syncedMonths]);
}
