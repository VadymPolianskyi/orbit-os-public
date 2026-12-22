// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';

vi.hoisted(() => {
  window.matchMedia ??= (() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
});
import { Budget } from './Budget';
import { useFinancialStore } from '../store/financialStore';
import { useTemplateStore } from '../store/templateStore';
import { useCategoryStore } from '../store/categoryStore';
import type { MonthlyEntry } from '../types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const e = (id: string, month: number, categoryId: string, amount: number): MonthlyEntry =>
  ({ id, year: 2026, month, categoryId, name: `item ${id}`, plannedAmount: amount, actualAmount: amount, isPaid: true });

let el: HTMLDivElement;
let root: Root;
const monthRow = (name: string) => [...el.querySelectorAll<HTMLButtonElement>('button[aria-expanded]')].find((b) => b.textContent?.includes(name))!;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 5, 15, 12));
  localStorage.clear();
  useCategoryStore.setState({ categories: [{ id: 'c1', name: 'Moradia', color: '#00f', icon: '' }, { id: 'c2', name: 'Passeio', color: '#f00', icon: '' }] });
  useTemplateStore.setState({ templates: [] });
  useFinancialStore.setState({ ...useFinancialStore.getInitialState(), entries: [e('a', 1, 'c1', 100000), e('b', 1, 'c2', 30000), e('c', 2, 'c1', 100000)] }, true);
  el = document.createElement('div');
  root = createRoot(el);
  await act(async () => root.render(<MemoryRouter><Budget /></MemoryRouter>));
});
afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
});

describe('Budget', () => {
  it('lists each month once, and only the running month starts open', () => {
    const rows = [...el.querySelectorAll('button[aria-expanded]')].filter((b) => b.className.includes('w-full transition-colors'));
    expect(rows).toHaveLength(12);
    expect(rows.filter((b) => b.getAttribute('aria-expanded') === 'true')).toHaveLength(1);
    expect(monthRow('June').getAttribute('aria-expanded')).toBe('true');
  });

  it('opens a month in place', async () => {
    expect(el.textContent).not.toContain('item a');
    await act(async () => monthRow('January').click());
    expect(el.textContent).toContain('item a');
  });

  it('picking a category narrows the spending column and the open months', async () => {
    await act(async () => monthRow('January').click());
    expect(monthRow('January').textContent).toContain('1.300,00');
    const pick = [...el.querySelectorAll<HTMLButtonElement>('li button')].find((b) => b.textContent?.includes('Passeio'))!;
    await act(async () => pick.click());
    expect(monthRow('January').textContent).toContain('300,00');
    expect(monthRow('January').textContent).not.toContain('1.300,00');
    expect(el.textContent).toContain('item b');
    expect(el.textContent).not.toContain('item a');
  });
});
