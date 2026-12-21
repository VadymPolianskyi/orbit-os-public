import { useEffect } from 'react';
import { useFinancialStore } from '../../store/financialStore';
import { useInvestmentSavingsStore } from '../../store/investmentSavingsStore';
import { usdSalaryUpdates } from '../../utils/usdSalary';
import { getCurrentYearMonth } from '../../utils/dateUtils';

/**
 * Keeps the expected salary in reais following a salary set in dollars: whenever
 * the dollar salary, the Investment app's rate or the month configs change, the
 * current and later months get `salaryUSD × rate` (utils/usdSalary.ts decides
 * which and when). Renders nothing.
 */
export function UsdSalarySync() {
  const salaryUSD = useFinancialStore((s) => s.salaryUSD);
  const monthConfigs = useFinancialStore((s) => s.monthConfigs);
  const setMonthConfig = useFinancialStore((s) => s.setMonthConfig);
  const usdRate = useInvestmentSavingsStore((s) => s.usdRate);

  useEffect(() => {
    for (const u of usdSalaryUpdates(monthConfigs, salaryUSD, usdRate, getCurrentYearMonth())) {
      setMonthConfig(u.year, u.month, { plannedSalary: u.plannedSalary, plannedSalaryUSD: u.plannedSalaryUSD, plannedRate: u.plannedRate });
    }
  }, [salaryUSD, usdRate, monthConfigs, setMonthConfig]);

  return null;
}
