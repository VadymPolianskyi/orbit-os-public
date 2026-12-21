// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';

vi.hoisted(() => {
  window.matchMedia ??= (() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
});
import { MoneySankey } from './MoneySankey';
import { moneyFlow } from '../../selectors/moneyFlowSelectors';
import { setLang } from '../../i18n/lang';

// Asserts the Portuguese UI text.
void setLang('pt');

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const flow = moneyFlow(
  {
    entries: [{ id: 'e1', year: 2026, month: 11, categoryId: 'casa', name: 'Aluguel', plannedAmount: 300000, isPaid: true }],
    monthConfigs: [{ year: 2026, month: 11, plannedSalary: 1000000, actualSalary: 1000000 }],
    monthlySavings: [],
    goals: [],
    syncedMonths: {},
    categories: [{ id: 'casa', name: 'Casa', color: '#3b82f6' }],
    subcategories: [],
  },
  { kind: 'month', year: 2026, month: 11 },
  'real',
  { year: 2026, month: 11 },
);

async function render(el: React.ReactElement) {
  const container = document.createElement('div');
  await act(async () => { createRoot(container).render(el); });
  return container;
}

describe('MoneySankey', () => {
  it('draws a node per level and a link per flow, labelled with name and amount', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const c = await render(<MoneySankey inflows={flow.inflows} root={flow.root} depth={3} animKey="k" total={flow.root.value} />);
    // Salário (as root) → Gastos, Sobra → Casa → Sem subcategoria
    expect(c.querySelectorAll('rect.flow-node')).toHaveLength(5);
    expect(c.querySelectorAll('path.flow-link')).toHaveLength(4);
    expect(c.textContent).toContain('Salário recebido');
    expect(c.textContent).toContain('Sobra');
    expect(errors).not.toHaveBeenCalled();
  });

  it('shows the empty message when nothing flowed', async () => {
    const c = await render(<MoneySankey inflows={[]} root={{ ...flow.root, value: 0, children: [] }} depth={3} animKey="k" emptyText="vazio" />);
    expect(c.textContent).toContain('vazio');
  });
});
