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
import { PayModal } from '../budget/PayModal';
import { EntryForm } from '../budget/EntryForm';
import { useTemplateStore } from '../../store/templateStore';
import { countableEntries } from '../../selectors/monthSelectors';
import { walletRemainders } from '../../selectors/walletSelectors';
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
  useTemplateStore.setState({ templates: [] });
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
const press = (label: string) => {
  const b = [...document.body.querySelectorAll('button')].find((x) => x.getAttribute('aria-label') === label);
  if (!b) throw new Error(`no button labelled "${label}"`);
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

  it('money from elsewhere can be corrected', () => {
    localStorage.setItem('finance:wallet-person', addCard());
    useForeignWalletStore.getState().addTopUp(card().id, { date: getTodayISO(), amount: 109_639, note: 'From Wise' });
    render(<Wallet />);
    press('Edit payment');
    type('Amount in ₴', '2000');
    click('Save');
    expect(card().topUps).toEqual([{ id: expect.any(String), date: getTodayISO(), amount: 200_000, note: 'From Wise' }]);
    expect(entries()).toEqual([]);
  });

  it('a spend takes a subcategory, and changing the category clears it', () => {
    useCategoryStore.setState({ categories: [{ id: 'fun', name: 'Fun', color: '#000' }, { id: 'home', name: 'Home', color: '#000' }], subcategories: [{ id: 'tv', categoryId: 'fun', name: 'TV' }] });
    localStorage.setItem('finance:wallet-person', addCard());
    render(<Wallet />);
    click('Spend');
    type('Amount in ₴', '500');
    type('Category', 'fun');
    type('Subcategory', 'tv');
    type('What for', 'Netflix');
    click('Save');
    expect(entries()[0]).toMatchObject({ categoryId: 'fun', subcategoryId: 'tv' });
    expect(text()).toContain('Fun › TV');
    press('Edit spend');
    type('Category', 'home');
    click('Save');
    expect(entries()[0].categoryId).toBe('home');
    expect(entries()[0].subcategoryId).toBeUndefined();
  });

  it('a logged spend can repeat every month, without a second one in its own month', () => {
    localStorage.setItem('finance:wallet-person', addCard());
    saveForeignMove(card(), { kind: 'spend', native: 30_000, brl: 3_781, date: getTodayISO(), name: 'Platinum', categoryId: 'fun' });
    render(<Wallet />);
    press('Repeat Platinum every month');
    expect(useTemplateStore.getState().templates[0]).toMatchObject({ name: 'Platinum', paidFromWallet: card().id, currency: 'UAH', nativePlannedAmount: 30_000 });
    expect(entries()).toHaveLength(1);
    const [y, m] = getTodayISO().split('-').map(Number);
    const next = m === 12 ? { y: y + 1, m: 1 } : { y, m: m + 1 };
    act(() => useFinancialStore.getState().generateFromTemplates(next.y, next.m, useTemplateStore.getState().getTemplatesForMonth(next.y, next.m)));
    const bill = entries()[1];
    expect(bill).toMatchObject({ isPaid: false, paidFromWallet: card().id, nativePlannedAmount: 30_000 });
    // Planned on the card: not money out of the account, and not owed yet.
    expect(countableEntries(entries())).toEqual([]);
    expect(text()).toContain('You owe₴ 10.300,00');
    // Editing the recurring payment never drops the spend already made.
    act(() => useTemplateStore.getState().updateTemplate(bill.templateId!, { recurringMonths: [next.m] }));
    expect(entries()).toHaveLength(2);
  });

  it('a connected payment is charged to the card when paid, and stays on it when un-paid', () => {
    localStorage.setItem('finance:wallet-person', addCard());
    useTemplateStore.setState({ templates: [{ id: 't1', name: 'Phone', categoryId: 'fun', plannedAmount: 2_400, isRecurring: true, recurringMonths: [], recurringYears: [] }] });
    render(<Wallet />);
    click('Connect a payment');
    type('Recurring payment', 't1');
    click('Connect');
    expect(useTemplateStore.getState().templates[0]).toMatchObject({ paidFromWallet: card().id, currency: 'UAH', nativePlannedAmount: 20_000 });
    click('Mark paid');
    click('Confirm paid');
    expect(entries()).toHaveLength(1);
    expect(entries()[0]).toMatchObject({ isPaid: true, paidFromWallet: card().id, nativePaidAmount: 20_000, actualAmount: 2_400 });
    expect(text()).toContain('You owe₴ 10.200,00');
    // Correcting it keeps the month and plan it was planned with.
    press('Edit spend');
    type('Amount in ₴', '300');
    type('In reais', '36');
    click('Save');
    expect(entries()[0]).toMatchObject({ plannedAmount: 2_400, actualAmount: 3_600, nativePaidAmount: 30_000 });
    act(() => useFinancialStore.getState().togglePaid(entries()[0].id));
    expect(entries()[0]).toMatchObject({ isPaid: false, paidFromWallet: card().id, currency: 'UAH' });
    press('Disconnect Phone from the card');
    expect(entries()[0].paidFromWallet).toBeUndefined();
    expect(entries()[0].currency).toBeUndefined();
  });

  it('any planned bill can be paid with the card, and goes back to reais when un-paid', () => {
    addCard();
    const [year, month] = getTodayISO().split('-').map(Number);
    const id = useFinancialStore.getState().addEntry({ year, month, categoryId: 'fun', name: 'Gift', plannedAmount: 12_000, isPaid: false });
    render(<PayModal entry={entries()[0]} onConfirm={() => {}} onReset={() => {}} onClose={() => {}} />);
    act(() => {
      const el = document.querySelector<HTMLSelectElement>('#pay-from')!;
      el.value = card().id;
      el.dispatchEvent(new Event('change', { bubbles: true }));
    });
    click('Confirm paid');
    expect(entries()[0]).toMatchObject({ paidFromWallet: card().id, currency: 'UAH', nativePaidAmount: 100_000, actualAmount: 12_000 });
    act(() => useFinancialStore.getState().resetPayment(id));
    expect(entries()[0].paidFromWallet).toBeUndefined();
    expect(entries()[0].currency).toBeUndefined();
  });

  it('an unpaid bill on the card keeps its normal form and does not explain a payment', () => {
    addCard();
    const base = { year: 2026, month: 12, categoryId: 'fun', plannedAmount: 5_000 };
    const pay = { ...base, id: 'p', name: 'Pay', isPaid: true, paidDate: '2026-12-01', walletTransferTo: card().id };
    const bill = { ...base, id: 'b', name: 'Bill', isPaid: false, paidFromWallet: card().id };
    expect(walletRemainders([pay, bill]).get('p')).toBe(5_000);
    expect(walletRemainders([pay, { ...bill, isPaid: true }]).get('p')).toBe(0);
    render(<EntryForm year={2026} month={12} entry={bill} onSave={() => {}} onClose={() => {}} />);
    expect(text()).not.toContain('Amount in ₴');
  });

  it('syncs with the rest of the household data', () => {
    expect(FINANCE_SYNC_KEYS).toContain(useForeignWalletStore.persist.getOptions().name);
  });
});
