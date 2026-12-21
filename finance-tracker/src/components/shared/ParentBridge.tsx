import { useEffect } from 'react';
import { useFinancialStore } from '../../store/financialStore';
import { useCategoryStore } from '../../store/categoryStore';
import { useResolvedSavings } from '../../hooks/useResolvedSavings';
import { getCurrentYearMonth } from '../../utils/dateUtils';
import { financeHubSummary } from '../../selectors/hubSummarySelectors';
import { postToHub, isFromHub } from '../../utils/orbitHub';
import { useCaixinhaFlow } from '../../hooks/useCaixinhaFlow';

// Sent to any parent window so it can surface Finance income data to
// other embedded apps (e.g. Investment tracker's income-sync modal).
// Salary values are in BRL centavos.
export interface FinanceIncomeMonth {
  year: number;
  month: number; // 1-based
  salary: number; // centavos
  isActual: boolean;
  // Sum of this month's receipts' own amountUSD, only present when at least
  // one receipt was synced to Investment (see SalaryModal's "Sincronizar"
  // checkbox) — a real historical conversion, not an estimate. Lets
  // Investment's income sync use the real number instead of guessing a rate.
  amountUSD?: number;
}

// finance-tracker has no backend — when embedded in the Orbit hub as an
// iframe, this posts a summary of the current month up to the parent window
// so the hub's dashboard can show it without needing its own copy of the data.
// A no-op when opened standalone (window.parent === window).
function buildIncomeHistory(monthConfigs: ReturnType<typeof useFinancialStore.getState>['monthConfigs']): FinanceIncomeMonth[] {
  return monthConfigs
    .filter((c) => c.plannedSalary > 0 || (c.actualSalary ?? 0) > 0)
    .map((c) => {
      const syncedUSD = (c.receipts ?? [])
        .filter((r) => r.amountUSD != null)
        .reduce((s, r) => s + r.amountUSD!, 0);
      return {
        year: c.year,
        month: c.month,
        salary: c.actualSalary ?? c.plannedSalary ?? 0,
        isActual: c.actualSalary != null && c.actualSalary > 0,
        amountUSD: syncedUSD > 0 ? syncedUSD : undefined,
      };
    });
}

export function ParentBridge() {
  const entries = useFinancialStore((s) => s.entries);
  const monthConfigs = useFinancialStore((s) => s.monthConfigs);
  const categories = useCategoryStore((s) => s.categories);
  // Resolved: real results from the Investment sync / log, not just ticks.
  const monthlySavings = useResolvedSavings();
  const caixinhaFlow = useCaixinhaFlow();

  // Broadcast full income history so the Hub can relay it to Investment app
  useEffect(() => {
    if (window.parent === window) return;
    const payload = buildIncomeHistory(monthConfigs);
    postToHub({ source: 'finance-tracker', type: 'income-history', payload });
  }, [monthConfigs]);

  // Investment tracker's IncomeSyncModal asks (via the hub, source 'orbit-hub')
  // for a fresh copy on mount if the hub has no cached copy yet to reply from
  // — reply with the same payload the periodic broadcast above sends, built
  // from whatever monthConfigs this app currently has (even an empty array,
  // so the modal at least gets a real reply instead of timing out).
  useEffect(() => {
    if (window.parent === window) return;
    function onMessage(e: MessageEvent) {
      if (!isFromHub(e)) return;
      if (e.data?.source !== 'orbit-hub' || e.data?.type !== 'request-income-data') return;
      const payload = buildIncomeHistory(useFinancialStore.getState().monthConfigs);
      postToHub({ source: 'finance-tracker', type: 'income-history', payload });
    }
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  useEffect(() => {
    if (window.parent === window) return;
    const { year, month } = getCurrentYearMonth();
    const payload = financeHubSummary(entries, monthConfigs, categories, monthlySavings, year, month, caixinhaFlow(year, month));
    postToHub({ source: 'finance-tracker', type: 'summary', payload });
  }, [entries, monthConfigs, categories, monthlySavings, caixinhaFlow]);

  return null;
}
