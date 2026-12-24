// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { CategoryPlan } from './CategoryPlan';
import { LimitHint } from '../components/plan/LimitHint';
import { useCategoryStore } from '../store/categoryStore';
import { useFinancialStore } from '../store/financialStore';
import { useTemplateStore } from '../store/templateStore';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let el: HTMLDivElement;
let root: Root;
const text = () => document.body.textContent!.replace(/\u00a0/g, ' ');
const render = (node: React.ReactNode, url = '/plan') => act(async () => root.render(<MemoryRouter initialEntries={[url]}>{node}</MemoryRouter>));
const button = (label: string) => [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === label || b.getAttribute('aria-label') === label);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 24, 12));
  localStorage.clear();
  useCategoryStore.setState({ ...useCategoryStore.getInitialState(), categories: [{ id: 'food', name: 'Groceries', color: '#00f', icon: '' }], subcategories: [] }, true);
  // Monthly bill not on January's board yet: opening the month puts it there.
  useTemplateStore.setState({ templates: [{ id: 't', categoryId: 'food', name: 'Basket', plannedAmount: 200000, isRecurring: true, recurringMonths: [], recurringYears: [] }] });
  useFinancialStore.setState(useFinancialStore.getInitialState(), true);
  el = document.createElement('div');
  document.body.append(el);
  root = createRoot(el);
});
afterEach(() => {
  act(() => root.unmount());
  el.remove();
  vi.useRealTimers();
});

describe('plan page', () => {
  it('sets a plan for next month in the form, and shows what the planned bills leave of it', async () => {
    await render(<CategoryPlan />, '/plan?ym=2027-01');
    await act(async () => button('Set a plan')!.click());
    const input = document.querySelector<HTMLInputElement>('[role=dialog] input:not([type=radio])')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, '5000');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => button('Save')!.click());
    expect(useCategoryStore.getState().categoryLimits).toEqual([expect.objectContaining({ categoryId: 'food', from: '2027-01', amount: 500000 })]);
    expect(text()).toContain('R$ 3.000,00 left');
  });

  it('a finished month cannot be changed', async () => {
    useCategoryStore.getState().setCategoryLimit({ categoryId: 'food', month: '2026-10', amount: 500000 });
    await render(<CategoryPlan />, '/plan?ym=2026-11');
    expect(text()).toContain('This month is over');
    expect(button('New plan')).toBeUndefined();
    expect(button('Change the plan of Groceries')).toBeUndefined();
  });

  it('the form hint warns when a spending passes the plan', async () => {
    useCategoryStore.getState().setCategoryLimit({ categoryId: 'food', month: '2026-12', amount: 500000 });
    const hint = (amount: number) => render(<LimitHint month={{ year: 2026, month: 12 }} categoryId="food" amount={amount} />);
    await hint(200000);
    expect(text()).toContain('Groceries: R$ 3.000,00 left of the R$ 5.000,00 planned');
    await hint(510000);
    expect(text()).toContain('passes the R$ 5.000,00 planned by R$ 100,00');
  });
});

describe('limits in the category store', () => {
  it('go away with their category', () => {
    useTemplateStore.setState({ templates: [] });
    useCategoryStore.getState().setCategoryLimit({ categoryId: 'food', month: '2026-12', amount: 1 });
    expect(useCategoryStore.getState().deleteCategory('food')).toBe(true);
    expect(useCategoryStore.getState().categoryLimits).toEqual([]);
  });

  it('data saved before plans existed loads with none', async () => {
    localStorage.setItem('finance-categories', JSON.stringify({ version: 3, state: { categories: [], subcategories: [] } }));
    await useCategoryStore.persist.rehydrate();
    expect(useCategoryStore.getState().categoryLimits).toEqual([]);
  });
});
