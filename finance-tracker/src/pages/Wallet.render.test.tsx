// @vitest-environment jsdom
import { describe, it, expect, beforeEach, beforeAll, afterEach } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { setLang } from '../i18n/lang';
import { setMe } from '../sync/people';
import { useFinancialStore } from '../store/financialStore';
import { QuickExpenseForm } from '../components/dashboard/QuickExpenseForm';
import { useCategoryStore } from '../store/categoryStore';
import { categoryPlan, withLimit } from '../selectors/categoryPlan';
import { addWalletReturn, addWalletTransfer, startWalletCategories } from '../store/walletActions';
import { getTodayISO } from '../utils/dateUtils';
import { Wallet } from './Wallet';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const roots: Root[] = [];
afterEach(() => { act(() => roots.splice(0).forEach((r) => r.unmount())); });
beforeAll(() => setLang('pt'));
beforeEach(() => {
  localStorage.clear();
  document.body.innerHTML = '';
  useFinancialStore.setState({ entries: [], walletEarnings: [] });
  setMe({ id: 'vadym', name: 'Vadym Example', people: [{ id: 'vadym', name: 'Vadym Example' }, { id: 'joyce', name: 'Joyce Example' }] } as never);
});

function render(el: React.ReactElement) {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);
  roots.push(root);
  act(() => root.render(el));
}
const click = (text: string) => {
  const b = [...document.body.querySelectorAll('button')].filter((x) => x.textContent?.trim().startsWith(text)).at(-1);
  if (!b) throw new Error(`no button "${text}"`);
  act(() => b.click());
};
const entries = () => useFinancialStore.getState().entries;

describe("Carteiras: Vadym's own wallet", () => {
  it('opens on the wallet of whoever is signed in, and sending fills it, not Joyce\'s', () => {
    render(<Wallet />);
    click('Enviar para Vadym');
    const input = document.body.querySelector<HTMLInputElement>('input[aria-label="Valor"]')!;
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, '500,00');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    click('Salvar');
    expect(entries()[0]).toMatchObject({ walletTransferTo: 'vadym', actualAmount: 50_000, categoryId: 'cat-wallet-vadym', name: '→ Vadym' });
    expect([...document.body.querySelectorAll('[role="tab"]')].map((x) => x.textContent?.replace(/\u00a0/g, ' '))).toEqual(['👛 VadymR$ 500,00', '👛 JoyceR$ 0,00']);
  });

  it('is offered as the way a purchase was paid', () => {
    render(<QuickExpenseForm onClose={() => {}} />);
    const options = [...document.body.querySelectorAll('option')].map((o) => (o as HTMLOptionElement).value);
    expect(options).toEqual(expect.arrayContaining(['wallet:vadym', 'wallet:joyce']));
  });

  it('can be planned before any money is sent: both wallet categories exist from the start, once', () => {
    useCategoryStore.setState({ categories: [], subcategories: [], categoryLimits: [] });
    startWalletCategories();
    startWalletCategories();
    const { categories } = useCategoryStore.getState();
    expect(categories.map((c) => [c.id, c.name])).toEqual([['cat-wallet-vadym', 'Carteira Vadym'], ['cat-wallet-joyce', 'Carteira Joyce']]);
    addWalletTransfer('vadym', 60_000, getTodayISO(), '');
    const [year, month] = getTodayISO().split('-').map(Number);
    const limits = withLimit([], { categoryId: 'cat-wallet-vadym', month: getTodayISO().slice(0, 7), amount: 100_000 });
    const plan = categoryPlan({ limits, entries: entries(), categories, subcategories: [], cards: [], month: { year, month }, today: { year, month } });
    expect(plan.rows[0]).toMatchObject({ categoryId: 'cat-wallet-vadym', limit: 100_000, spent: 60_000, left: 40_000 });
  });
});

describe('Carteiras: sending money back', () => {
  it('"Devolver para a conta" records all she still has as money back to the account', () => {
    addWalletTransfer('joyce', 100_000, getTodayISO(), '');
    render(<Wallet />);
    click('👛 Joyce');
    click('Devolver para a conta');
    click('Tudo:');
    click('Salvar');
    expect(entries()[1]).toMatchObject({ walletTransferTo: 'joyce', actualAmount: -100_000, plannedAmount: -100_000, isPaid: true, isQuickExpense: true, categoryId: 'cat-wallet-joyce', name: '← Joyce' });
    expect(document.body.textContent).toContain('Devolvido por Joyce este mês');
  });

  it('editing it from any list opens its own form and keeps it money coming back', () => {
    addWalletTransfer('joyce', 100_000, getTodayISO(), '');
    addWalletReturn('joyce', 30_000, getTodayISO(), 'Pix');
    render(<QuickExpenseForm entry={entries()[1]} onClose={() => {}} />);
    expect(document.body.textContent).toContain('Editar devolução');
    click('Tudo:');
    click('Salvar');
    expect(entries()).toHaveLength(2);
    expect(entries()[1]).toMatchObject({ name: 'Pix', actualAmount: -100_000, walletTransferTo: 'joyce' });
  });
});
