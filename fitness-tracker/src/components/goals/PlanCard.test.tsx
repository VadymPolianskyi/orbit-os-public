// @vitest-environment jsdom
import { beforeEach, expect, test } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { useGoalStore } from '../../store/goalStore';
import { PlanCard } from './PlanCard';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function render() {
  const el = document.createElement('div');
  document.body.appendChild(el);
  const root = createRoot(el);
  act(() => root.render(<PlanCard />));
  return { el, unmount: () => act(() => root.unmount()) };
}

beforeEach(() => {
  localStorage.clear();
  useGoalStore.setState({ goals: [], plan: undefined });
});

test('shows nothing without a plan, and the plan text with its daily numbers', () => {
  const empty = render();
  expect(empty.el.innerHTML).toBe('');
  empty.unmount();
  act(() => useGoalStore.setState({ plan: { text: 'Breakfast: eggs\n- lunch: rice', updatedAt: '2026-12-20T10:00:00Z', by: 'chatgpt', calories: 2000, protein: 160 } }));
  const { el, unmount } = render();
  expect(el.textContent).toContain('Breakfast: eggs');
  expect(el.textContent).toContain('2000 kcal');
  expect(el.textContent).toContain('Protein 160 g');
  expect(el.textContent).toContain('ChatGPT');
  unmount();
});

test('a plan in the synced document survives the store (persisted with the goals)', () => {
  act(() => useGoalStore.setState({ plan: { text: 'x', updatedAt: '2026-12-20T10:00:00Z' } }));
  const saved = JSON.parse(localStorage.getItem('fitness-goals') || '{}');
  expect(saved.state.plan.text).toBe('x');
  useGoalStore.getState().clearPlan();
  expect(useGoalStore.getState().plan).toBeUndefined();
});
