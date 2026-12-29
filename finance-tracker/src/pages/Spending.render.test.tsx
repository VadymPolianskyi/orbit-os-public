// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { setLang } from '../i18n/lang';
import { useFinancialStore } from '../store/financialStore';
import { getCurrentYearMonth, getTodayISO } from '../utils/dateUtils';
import type { MonthlyEntry } from '../types';

// jsdom has no matchMedia; useTheme reads it when it loads.
vi.hoisted(() => { window.matchMedia = (() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) as never; });

import { Spending } from './Spending';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const roots: Root[] = [];
beforeAll(() => setLang('en'));
beforeEach(() => {
  localStorage.clear();
  document.body.innerHTML = '';
  const quick = (id: string, amount: number, extra: Partial<MonthlyEntry> = {}): MonthlyEntry => ({
    id, ...getCurrentYearMonth(), categoryId: 'c', name: id, plannedAmount: amount, actualAmount: amount,
    isPaid: true, isQuickExpense: true, paidDate: getTodayISO(), ...extra,
  });
  useFinancialStore.setState({
    entries: [quick('Bakery', 1_000), quick('Pharmacy', 2_500), quick('Shoes', 9_000, { creditCardId: 'nu' })],
    monthConfigs: [{ ...getCurrentYearMonth(), plannedSalary: 100_000 }],
  });
  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);
  roots.push(root);
  act(() => root.render(<MemoryRouter><Spending /></MemoryRouter>));
});
afterEach(() => { act(() => roots.splice(0).forEach((r) => r.unmount())); });

const dialog = () => document.body.querySelector('[role="dialog"]');
const open = (label: string) => {
  const b = [...document.body.querySelectorAll('button')].find((x) => x.textContent?.startsWith(label));
  if (!b) throw new Error(`no figure "${label}"`);
  act(() => b.click());
};

describe('Gastos avulsos: every figure opens its transactions', () => {
  it.each([
    ['Left for one-offs', ['Expected salary'], ['Bakery']],
    ['Spent on one-offs', ['Bakery', 'Pharmacy', '35,00'], ['Shoes']],
    ['Still free', ['Left for one-offs', 'Bakery'], ['Shoes']],
    ['Total in', ['Bakery', 'Pharmacy', 'Shoes', '125,00'], []],
    ['Cash', ['Bakery', 'Pharmacy', '35,00'], ['Shoes']],
    ['On card', ['Shoes', '90,00'], ['Bakery']],
    ['Installments on', ['Nothing here.'], ['Bakery']],
  ])('%s', (label, shown, hidden) => {
    expect(dialog()).toBeNull();
    open(label);
    for (const s of shown) expect(dialog()?.textContent).toContain(s);
    for (const s of hidden) expect(dialog()?.textContent).not.toContain(s);
  });
});
