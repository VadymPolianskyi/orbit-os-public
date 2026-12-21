// @vitest-environment jsdom
import { describe, it, expect, beforeEach, beforeAll, afterEach } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

const roots: Root[] = [];
afterEach(() => { act(() => roots.splice(0).forEach((r) => r.unmount())); });
import { setLang } from '../../i18n/lang';
import { setMe } from '../../sync/people';
import { useFinancialStore } from '../../store/financialStore';
import { QuickExpenseForm } from '../dashboard/QuickExpenseForm';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

beforeAll(() => setLang('pt'));
beforeEach(() => {
  localStorage.clear();
  useFinancialStore.setState({ entries: [] });
  setMe({ id: 'vadym', name: 'Vadym Polianskyi', people: [{ id: 'vadym', name: 'Vadym Polianskyi' }, { id: 'joyce', name: 'Joyce Example' }] } as never);
});

function render(el: React.ReactElement) {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);
  roots.push(root);
  act(() => root.render(el));
  return host;
}

describe('Quem gastou', () => {
  it('defaults to whoever is signed in and can be changed on an existing expense', () => {
    useFinancialStore.setState({
      entries: [{ id: 'a', year: 2026, month: 11, categoryId: 'c', name: 'Mercado', plannedAmount: 1000, actualAmount: 1000, isPaid: true, paidDate: '2026-11-10', isQuickExpense: true, addedBy: 'vadym' }],
    });
    render(<QuickExpenseForm entry={useFinancialStore.getState().entries[0]} onClose={() => {}} />);
    const group = document.body.querySelector('[role="radiogroup"]')!;
    const [vadym, joyce] = [...group.querySelectorAll('[role="radio"]')] as HTMLButtonElement[];
    expect(vadym.getAttribute('aria-checked')).toBe('true');
    act(() => joyce.click());
    const form = document.body.querySelector('form')!;
    act(() => { form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); });
    expect(useFinancialStore.getState().entries.find((e) => e.id === 'a')?.addedBy).toBe('joyce');
  });

  it('clicking the chosen person again (or Comum) saves it as nobody\'s', () => {
    useFinancialStore.setState({
      entries: [{ id: 'c', year: 2026, month: 11, categoryId: 'casa', name: 'Faxina', plannedAmount: 1000, actualAmount: 1000, isPaid: true, paidDate: '2026-11-10', isQuickExpense: true, addedBy: 'vadym' }],
    });
    render(<QuickExpenseForm entry={useFinancialStore.getState().entries[0]} onClose={() => {}} />);
    const who = () => [...document.body.querySelector('[role="radiogroup"][aria-label="Quem gastou"]')!.querySelectorAll('[role="radio"]')] as HTMLButtonElement[];
    act(() => who()[0].click());
    expect(who().map((r) => r.getAttribute('aria-checked'))).toEqual(['false', 'false', 'true']);
    act(() => { document.body.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); });
    expect(useFinancialStore.getState().entries[0].addedBy).toBeUndefined();
  });

  it('"Como pagou? → Carteira da Joyce" takes it from her wallet, whoever spent it; back to the account clears it', () => {
    useFinancialStore.setState({
      entries: [{ id: 'b', year: 2026, month: 11, categoryId: 'c', name: 'Farmácia', plannedAmount: 1000, actualAmount: 1000, isPaid: true, paidDate: '2026-11-10', isQuickExpense: true, addedBy: 'vadym' }],
    });
    const submit = () => act(() => { document.body.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); });
    const pick = (value: string) => {
      const select = [...document.body.querySelectorAll('select')].find((s) => [...s.options].some((o) => o.value === 'wallet:joyce'))!;
      act(() => { select.value = value; select.dispatchEvent(new Event('change', { bubbles: true })); });
    };
    render(<QuickExpenseForm entry={useFinancialStore.getState().entries[0]} onClose={() => {}} />);
    pick('wallet:joyce');
    submit();
    expect(useFinancialStore.getState().entries[0]).toMatchObject({ paidFromWallet: 'joyce', addedBy: 'vadym' });
    act(() => roots.splice(0).forEach((r) => r.unmount()));
    render(<QuickExpenseForm entry={useFinancialStore.getState().entries[0]} onClose={() => {}} />);
    pick('');
    submit();
    expect(useFinancialStore.getState().entries[0].paidFromWallet).toBeUndefined();
  });
});
