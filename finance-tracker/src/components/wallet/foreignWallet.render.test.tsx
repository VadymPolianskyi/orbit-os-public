// @vitest-environment jsdom
import { describe, it, expect, beforeEach, beforeAll, afterEach } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { setLang } from '../../i18n/lang';
import { useFinancialStore } from '../../store/financialStore';
import { useCategoryStore } from '../../store/categoryStore';
import { useForeignWalletStore } from '../../store/foreignWalletStore';
import { saveForeignMove, saveForeignWallet } from '../../store/foreignWalletActions';
import { QuickExpenseForm } from '../dashboard/QuickExpenseForm';
import { FINANCE_SYNC_KEYS } from '../../sync/appSync';
import { getTodayISO } from '../../utils/dateUtils';
import { Wallet } from '../../pages/Wallet';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const roots: Root[] = [];
afterEach(() => { act(() => roots.splice(0).forEach((r) => r.unmount())); });
beforeAll(() => setLang('en'));
beforeEach(() => {
  localStorage.clear();
  document.body.innerHTML = '';
  localStorage.setItem('finance-fx-rate-cache', JSON.stringify({ rates: { BRL: 1, USD: 5, UAH: 0.12 }, fetchedAt: new Date().toISOString() }));
  useFinancialStore.setState({ entries: [], walletEarnings: [] });
  useCategoryStore.setState({ categories: [{ id: 'fun', name: 'Fun', color: '#000' }], subcategories: [], categoryLimits: [] });
  useForeignWalletStore.setState({ wallets: [] });
});

function render(el: React.ReactElement) {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);
  roots.push(root);
  act(() => root.render(el));
}
const click = (text: string) => {
  const b = [...document.body.querySelectorAll('button')].filter((x) => x.textContent?.trim() === text).at(-1);
  if (!b) throw new Error(`no button "${text}"`);
  act(() => b.click());
};
function type(label: string, value: string) {
  const el = document.body.querySelector<HTMLInputElement | HTMLSelectElement>(`[aria-label="${label}"]`);
  if (!el) throw new Error(`no field "${label}"`);
  const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  act(() => {
    Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, value);
    el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
  });
}
const text = () => document.body.textContent!.replace(/\u00a0/g, ' ');
const entries = () => useFinancialStore.getState().entries;
const card = () => useForeignWalletStore.getState().wallets[0];
const addCard = () => saveForeignWallet({ name: 'Card UA', color: '#0891b2', currency: 'UAH', openingBalance: -1_000_000, openingDate: '2026-01-01', monthlyRate: 3 });

describe('a hryvnia credit card on Wallets', () => {
  it('is created with what is owed, then takes a spend, a payment and interest', () => {
    render(<Wallet />);
    click('Card in another currency');
    type('Name', 'Card UA');
    type('Starting amount', '10000');
    type('Credit limit', '50000');
    type('Interest, % per month', '3,1');
    click('Save');
    expect(card()).toMatchObject({ currency: 'UAH', openingBalance: -1_000_000, creditLimit: 5_000_000, monthlyRate: 3.1 });
    expect(text()).toContain('You owe₴ 10.000,00≈ R$ 1.200,00');

    click('Spend');
    type('Amount in ₴', '500');
    type('Category', 'fun');
    type('What for', 'Netflix');
    click('Save');
    expect(entries()[0]).toMatchObject({ paidFromWallet: card().id, currency: 'UAH', nativePaidAmount: 50_000, actualAmount: 6_000, categoryId: 'fun' });

    click('Pay the card');
    type('Amount in ₴', '2000');
    type('Reais that left the account', '250');
    click('Save');
    expect(entries()[1]).toMatchObject({ walletTransferTo: card().id, nativePaidAmount: 200_000, actualAmount: 25_000 });

    click('Record interest');
    type('Amount in ₴', '100');
    click('Save');
    expect(entries()[2]).toMatchObject({ paidFromWallet: card().id, cardInterest: true, nativePaidAmount: 10_000 });
    expect(text()).toContain('You owe₴ 8.600,00');
  });

  it('money from elsewhere lowers the debt without touching the account', () => {
    localStorage.setItem('finance:wallet-person', addCard());
    render(<Wallet />);
    click('Pay the card');
    type('Where the money came from', 'elsewhere');
    type('Amount in ₴', '1000');
    click('Save');
    expect(entries()).toEqual([]);
    expect(text()).toContain('You owe₴ 9.000,00');
  });

  it('is edited in its own form from the expense log, keeping both amounts together', () => {
    addCard();
    saveForeignMove(card(), { kind: 'spend', native: 50_000, brl: 6_000, date: getTodayISO(), name: 'Netflix', categoryId: 'fun' });
    render(<QuickExpenseForm entry={entries()[0]} onClose={() => {}} />);
    type('Amount in ₴', '700');
    type('In reais', '84');
    click('Save');
    expect(entries()).toHaveLength(1);
    expect(entries()[0]).toMatchObject({ nativePaidAmount: 70_000, actualAmount: 8_400, plannedAmount: 8_400, paidFromWallet: card().id });
  });

  it('syncs with the rest of the household data', () => {
    expect(FINANCE_SYNC_KEYS).toContain(useForeignWalletStore.persist.getOptions().name);
  });
});
