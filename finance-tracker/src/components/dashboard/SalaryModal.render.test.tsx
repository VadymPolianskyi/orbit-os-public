// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SalaryModal } from './SalaryModal';
import { UsdSalarySync } from '../shared/UsdSalarySync';
import { useFinancialStore } from '../../store/financialStore';
import { useInvestmentSavingsStore } from '../../store/investmentSavingsStore';
import { t } from '../../i18n';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let host: HTMLElement;
const config = (month: number) => useFinancialStore.getState().getMonthConfig(2027, month);

/** Opens the salary modal on a month, types the dollar salary and saves. */
function setDollars(month: number, value: string) {
  act(() => root.render(<><UsdSalarySync /><SalaryModal key={month} year={2027} month={month} onClose={() => {}} /></>));
  const input = document.querySelector<HTMLInputElement>(`input[aria-label="${t('dash.salaryUsd')}"]`)!;
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  act(() => input.focus());
  act(() => {
    setValue.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  act(() => input.blur());
  const save = [...document.querySelectorAll('button')].find((b) => b.textContent === t('dash.saveAndClose'))!;
  act(() => save.click());
  act(() => root.render(<UsdSalarySync />)); // closed
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2027-01-10T12:00:00-03:00'));
  localStorage.clear();
  useFinancialStore.setState({ monthConfigs: [], entries: [] });
  useInvestmentSavingsStore.setState({ usdRate: { brlPerUsd: 5, asOf: '2027-01-10T12:00:00Z' } });
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
});

describe('expected salary in dollars', () => {
  it("setting February's does not override January's", () => {
    setDollars(1, '8000');
    setDollars(2, '9000');
    expect(config(1)).toMatchObject({ plannedSalary: 4_000_000, plannedSalaryUSD: 800_000, plannedRate: 5 });
    expect(config(2)).toMatchObject({ plannedSalary: 4_500_000, plannedSalaryUSD: 900_000, plannedRate: 5 });
  });

  it('clearing one month leaves the other in dollars', () => {
    setDollars(1, '8000');
    setDollars(2, '9000');
    setDollars(2, '');
    expect(config(1)?.plannedSalaryUSD).toBe(800_000);
    expect(config(2)?.plannedSalaryUSD).toBeUndefined();
    expect(config(2)?.plannedSalary).toBe(4_500_000);
  });

  it('without a rate the dollars are kept and applied once one arrives', () => {
    useInvestmentSavingsStore.setState({ usdRate: null });
    setDollars(2, '9000');
    expect(config(2)).toMatchObject({ plannedSalary: 0, plannedSalaryUSD: 900_000 });
    act(() => useInvestmentSavingsStore.setState({ usdRate: { brlPerUsd: 5, asOf: '2027-01-11T12:00:00Z' } }));
    expect(config(2)).toMatchObject({ plannedSalary: 4_500_000, plannedRate: 5 });
  });
});
