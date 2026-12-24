import { useEffect } from 'react';
import { useFinancialStore } from '../../store/financialStore';
import { useInvestmentSavingsStore } from '../../store/investmentSavingsStore';
import { usdSalaryUpdates } from '../../utils/usdSalary';
import { getCurrentYearMonth } from '../../utils/dateUtils';

/**
 * Keeps the expected salary in reais following the dollars set for that month: whenever
 * the Investment app's rate or the month configs change, each current or later month set
 * in dollars gets its own `plannedSalaryUSD × rate` (utils/usdSalary.ts decides which and
 * when). Renders nothing.
 */
export function UsdSalarySync() {
  const monthConfigs = useFinancialStore((s) => s.monthConfigs);
  const setMonthConfig = useFinancialStore((s) => s.setMonthConfig);
  const usdRate = useInvestmentSavingsStore((s) => s.usdRate);

  useEffect(() => {
    for (const u of usdSalaryUpdates(monthConfigs, usdRate, getCurrentYearMonth())) {
      setMonthConfig(u.year, u.month, { plannedSalary: u.plannedSalary, plannedRate: u.plannedRate });
    }
  }, [usdRate, monthConfigs, setMonthConfig]);

  return null;
}
