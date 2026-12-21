// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { useFinancialStore } from './financialStore';

describe('financialStore.setSalaryUSD', () => {
  beforeEach(() => {
    localStorage.clear();
    useFinancialStore.setState({ salaryUSD: 0, monthConfigs: [] });
  });

  it('stores the salary in US cents and refuses a non-positive one', () => {
    useFinancialStore.getState().setSalaryUSD(250_050);
    expect(useFinancialStore.getState().salaryUSD).toBe(250_050);
    useFinancialStore.getState().setSalaryUSD(-5);
    expect(useFinancialStore.getState().salaryUSD).toBe(0);
  });

  it('turning it off keeps each month\'s reais but drops the dollar link', () => {
    useFinancialStore.setState({
      salaryUSD: 100_000,
      monthConfigs: [{ year: 2027, month: 3, plannedSalary: 500_000, plannedSalaryUSD: 100_000, plannedRate: 5 }],
    });
    useFinancialStore.getState().setSalaryUSD(0);
    expect(useFinancialStore.getState().monthConfigs).toEqual([{ year: 2027, month: 3, plannedSalary: 500_000 }]);
  });
});
