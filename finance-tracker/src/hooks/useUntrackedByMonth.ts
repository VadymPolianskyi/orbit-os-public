import { useMemo } from 'react';
import { useFinancialStore } from '../store/financialStore';
import { useResolvedSavings } from './useResolvedSavings';
import { useCaixinhaFlow } from './useCaixinhaFlow';
import { untrackedByMonth } from '../selectors/monthSelectors';

/** "Não rastreado" for every finished month, keyed `YYYY-MM` (see untrackedOf). */
export function useUntrackedByMonth(): Map<string, number> {
  const entries = useFinancialStore((s) => s.entries);
  const monthConfigs = useFinancialStore((s) => s.monthConfigs);
  const savings = useResolvedSavings();
  const caixinhaFlow = useCaixinhaFlow();
  return useMemo(
    () => untrackedByMonth(monthConfigs, entries, savings, (y, m) => caixinhaFlow(y, m).net),
    [monthConfigs, entries, savings, caixinhaFlow],
  );
}
