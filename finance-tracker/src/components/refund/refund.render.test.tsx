// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { setLang } from '../../i18n/lang';
import { useFinancialStore } from '../../store/financialStore';
import { useCreditCardStore } from '../../store/creditCardStore';
import { QuickExpenseForm } from '../dashboard/QuickExpenseForm';
import { ConfirmDeleteEntry } from '../budget/ConfirmDeleteEntry';
import { RefundButton } from './RefundButton';
import { RefundBadge } from './RefundBadge';
import type { MonthlyEntry } from '../../types';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const roots: Root[] = [];
const tv: MonthlyEntry = { id: 'tv', name: 'TV', categoryId: 'casa', year: 2026, month: 11, plannedAmount: 30000, actualAmount: 30000, isPaid: true, paidDate: '2026-11-10', isQuickExpense: true };
const entries = () => useFinancialStore.getState().entries;
const refund = () => entries().find((e) => e.refundOf);
const dialog = () => document.body.querySelector('[role="dialog"]')!;
const button = (text: string) => [...document.body.querySelectorAll('button')].find((b) => (b.textContent || b.title).includes(text))!;
const submit = () => act(() => { document.body.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); });
function type(el: HTMLInputElement, value: string) {
  act(() => {
    el.focus();
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
function render(el: React.ReactElement) {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);
  roots.push(root);
  act(() => root.render(el));
  return host;
}

beforeAll(() => setLang('pt'));
beforeEach(() => {
  localStorage.clear();
  document.body.innerHTML = '';
  useFinancialStore.setState({ entries: [tv] });
  useCreditCardStore.setState({ cards: [{ id: 'c1', name: 'Roxo', color: '#808', closingDay: 5, dueDay: 12 }] });
});
afterEach(() => { act(() => roots.splice(0).forEach((r) => r.unmount())); });

describe('Estornar', () => {
  it('from a row: opens with the whole amount, says where it goes, records it and goes away', () => {
    render(<RefundButton entry={tv} />);
    act(() => button('Estornar esta compra').click());
    expect(dialog().textContent).toContain('volta para a conta');
    submit();
    expect(refund()).toMatchObject({ refundOf: 'tv', plannedAmount: -30000 });
    expect(document.body.querySelector('button')).toBeNull();
  });

  it('a card purchase says the limit comes back, and in which fatura', () => {
    const e = { ...tv, creditCardId: 'c1' };
    useFinancialStore.setState({ entries: [e] });
    render(<RefundButton entry={e} />);
    act(() => button('Estornar esta compra').click());
    type(dialog().querySelector('input[type="date"]')!, '2026-12-01');
    expect(dialog().textContent).toContain('de limite volta no Roxo, como crédito a partir da fatura de dezembro/2026');
  });

  it('refuses more than the purchase and a day before it', () => {
    render(<RefundButton entry={tv} />);
    act(() => button('Estornar esta compra').click());
    type(dialog().querySelector('input[aria-label="Valor devolvido"]')!, '300,01');
    expect(dialog().textContent).toContain('no máximo');
    submit();
    type(dialog().querySelector('input[aria-label="Valor devolvido"]')!, '100');
    type(dialog().querySelector('input[type="date"]')!, '2026-11-09');
    submit();
    expect(refund()).toBeUndefined();
    type(dialog().querySelector('input[type="date"]')!, '2026-11-10');
    submit();
    expect(refund()).toMatchObject({ plannedAmount: -10000, paidDate: '2026-11-10' });
  });

  it('from the edit form; the estorno then opens in its own form, where it can be removed', () => {
    render(<QuickExpenseForm entry={tv} onClose={() => {}} />);
    act(() => button('Estornar esta compra').click());
    submit();
    act(() => roots.splice(0).forEach((r) => r.unmount()));
    render(<QuickExpenseForm entry={refund()!} onClose={() => {}} />);
    expect(dialog().getAttribute('aria-label')).toBe('Editar estorno');
    act(() => button('Remover estorno').click());
    expect(entries()).toEqual([tv]);
  });

  it('marks both rows, and deleting the purchase says its estornos go too', () => {
    useFinancialStore.getState().refundEntry('tv', { amount: 10000, date: '2026-11-20' });
    expect(render(<RefundBadge entry={tv} />).textContent).toMatch(/100,00 estornado/);
    expect(render(<RefundBadge entry={refund()!} />).textContent).toContain('Estorno');
    render(<ConfirmDeleteEntry entry={tv} onConfirm={() => {}} onCancel={() => {}} />);
    expect(document.body.textContent).toContain('também são excluídos');
  });
});
