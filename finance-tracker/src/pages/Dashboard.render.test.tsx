// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { Dashboard } from './Dashboard';

// jsdom lacks these; useTheme reads matchMedia at module load (hence hoisted)
// and Recharts' ResponsiveContainer needs ResizeObserver.
vi.hoisted(() => {
  window.matchMedia ??= (() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
});
import { useFinancialStore } from '../store/financialStore';
import { useTemplateStore } from '../store/templateStore';
import { useCategoryStore } from '../store/categoryStore';

// Any other component subscribed to the entries store (in the real app:
// ParentBridge, DueThisMonth, …) — a store write during Dashboard's render
// updates it mid-render, which React reports as an error.
function EntriesCount() {
  const entries = useFinancialStore((s) => s.entries);
  return <span data-testid="count">{entries.length}</span>;
}

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

beforeEach(() => {
  localStorage.clear();
  useFinancialStore.setState(useFinancialStore.getInitialState(), true);
  useCategoryStore.setState(useCategoryStore.getInitialState(), true);
  useTemplateStore.setState({
    templates: [{ id: 't1', categoryId: 'cat-casa', name: 'Internet', plannedAmount: 100, isRecurring: true, recurringMonths: [], recurringYears: [] }],
  });
});
afterEach(() => vi.restoreAllMocks());

describe('Dashboard (M4)', () => {
  it('generates template entries without writing to the store during render', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const container = document.createElement('div');
    const root = createRoot(container);
    await act(async () => {
      root.render(
        <MemoryRouter>
          <EntriesCount />
          <Dashboard />
        </MemoryRouter>
      );
    });
    // Initial mount: subscribers aren't attached yet, so the bug shows on the
    // first month navigation, when generation writes during a re-render.
    const next = container.querySelector('svg.lucide-chevron-right')!.closest('button')!;
    await act(async () => next.click());
    const renderPhaseUpdates = errors.mock.calls.filter((c) => String(c[0]).includes('while rendering a different component'));
    expect(renderPhaseUpdates).toEqual([]);
    expect(useFinancialStore.getState().entries.filter((e) => e.templateId === 't1')).toHaveLength(2);
    act(() => root.unmount());
  });
});
