import { useMemo } from 'react';
import { useCaixinhaStore } from '../store/caixinhaStore';
import { useFinancialStore } from '../store/financialStore';
import { useCreditCardStore } from '../store/creditCardStore';
import { getCurrentYearMonth } from '../utils/dateUtils';
import { caixinhaFlowByMonth, caixinhaPlan, flowFor, type CaixinhaMonthFlow, type CaixinhaPlan } from '../selectors/caixinhaSelectors';

/** The whole caixinha picture: what each fatura takes from each caixinha, and the Resto flow. */
export function useCaixinhaPlan(): { plan: CaixinhaPlan; flow: (year: number, month: number) => CaixinhaMonthFlow } {
  const caixinhas = useCaixinhaStore((s) => s.caixinhas);
  const entries = useFinancialStore((s) => s.entries);
  const cards = useCreditCardStore((s) => s.cards);
  return useMemo(() => {
    const plan = caixinhaPlan(caixinhas, entries, cards, getCurrentYearMonth());
    const map = caixinhaFlowByMonth(caixinhas, entries, cards, plan);
    return { plan, flow: (year: number, month: number) => flowFor(map, year, month) };
  }, [caixinhas, entries, cards]);
}

/** `(year, month) => that month's caixinha flow` — pass `.net` to monthResto(). */
export function useCaixinhaFlow(): (year: number, month: number) => CaixinhaMonthFlow {
  return useCaixinhaPlan().flow;
}
