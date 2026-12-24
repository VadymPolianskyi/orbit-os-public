// @vitest-environment jsdom
import { describe, it, expect, beforeEach, beforeAll, afterEach } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { setLang } from '../i18n/lang';
import { setMe } from '../sync/people';
import { useFinancialStore } from '../store/financialStore';
import { QuickExpenseForm } from '../components/dashboard/QuickExpenseForm';
import { addWalletReturn, addWalletTransfer } from '../store/walletActions';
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

describe('Carteiras: sending money back', () => {
  it('"Devolver para Vadym" records all she still has as money back to the account', () => {
    addWalletTransfer('joyce', 100_000, getTodayISO(), '');
    render(<Wallet />);
    click('Devolver para Vadym');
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
