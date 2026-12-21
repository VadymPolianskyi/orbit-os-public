// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { useFinancialStore } from './financialStore';
import { useCaixinhaStore } from './caixinhaStore';
import { advanceTargets } from '../selectors/caixinhaSelectors';
import type { CreditCard, MonthlyEntry } from '../types';

const MP: CreditCard = { id: 'card-mercadopago', name: 'Mercado Pago', color: '#009ee3', dueDay: 14, closingDay: 12 };
const fat = (id: string, month: number, plannedAmount: number, extra: Partial<MonthlyEntry> = {}): MonthlyEntry => ({
  id, year: 2027, month, categoryId: 'cat-dividas', subcategoryId: 'sub-cartao-credito', name: 'Fatura Mercado Pago',
  plannedAmount, isPaid: false, paysCardId: MP.id, ...extra,
});
const get = (id: string) => useFinancialStore.getState().entries.find((e) => e.id === id)!;

beforeEach(() => {
  localStorage.clear();
  useCaixinhaStore.setState(useCaixinhaStore.getInitialState(), true);
  useFinancialStore.setState({ ...useFinancialStore.getInitialState(), entries: [fat('jan', 1, 13449), fat('feb', 2, 13449), fat('mar', 3, 13449)] }, true);
});

function payJanAhead(paid: number) {
  const s = useFinancialStore.getState();
  s.recordPayment('jan', paid, true, '2027-01-14');
  const { targets } = advanceTargets(get('jan'), MP.id, paid - 13449, useFinancialStore.getState().entries, [MP]);
  s.recordAdvance('jan', targets.map((t) => ({ entryId: t.entry.id, amount: t.amount })));
}

describe('paying a fatura adiantado', () => {
  it('the extra comes off the next fatura, and is recorded on both', () => {
    payJanAhead(20000);
    expect(get('jan')).toMatchObject({ isPaid: true, actualAmount: 20000, advancedTo: [{ entryId: 'feb', amount: 6551 }] });
    expect(get('feb')).toMatchObject({ plannedAmount: 6898, advanceCredits: [{ fromEntryId: 'jan', amount: 6551 }] });
    expect(get('mar').plannedAmount).toBe(13449);
  });

  it('more than the next fatura: spills over to the one after, and reports what fits nowhere', () => {
    payJanAhead(13449 + 20000);
    expect(get('feb').plannedAmount).toBe(0);
    expect(get('mar').plannedAmount).toBe(13449 - 6551);
    const { left } = advanceTargets(fat('x', 1, 0), MP.id, 50000, [fat('feb2', 2, 100)], [MP]);
    expect(left).toBe(49900);
  });

  it('skips faturas already paid and earlier months', () => {
    const { targets } = advanceTargets(get('feb'), MP.id, 1000, [get('jan'), get('feb'), fat('mar', 3, 13449, { isPaid: true }), fat('apr', 4, 500)], [MP]);
    expect(targets.map((t) => [t.entry.id, t.amount])).toEqual([['apr', 500]]);
  });

  it('un-paying, resetting or deleting the paid fatura gives the discount back', () => {
    payJanAhead(20000);
    useFinancialStore.getState().togglePaid('jan');
    expect(get('feb')).toMatchObject({ plannedAmount: 13449, advanceCredits: undefined });
    expect(get('jan').advancedTo).toBeUndefined();

    payJanAhead(20000);
    useFinancialStore.getState().resetPayment('jan');
    expect(get('feb').plannedAmount).toBe(13449);

    payJanAhead(20000);
    useFinancialStore.getState().deleteEntry('jan');
    expect(get('feb').plannedAmount).toBe(13449);
  });

  it('deleting the discounted fatura: the paid one forgets it', () => {
    payJanAhead(20000);
    useFinancialStore.getState().deleteEntry('feb');
    expect(get('jan').advancedTo).toEqual([]);
  });

  it('a template edit keeps the discount off the new amount', () => {
    useFinancialStore.setState({ entries: [fat('jan', 1, 300000, { templateId: 't' }), fat('feb', 2, 300000, { templateId: 't' })] });
    useFinancialStore.getState().recordPayment('jan', 350000, true, '2027-01-04');
    useFinancialStore.getState().recordAdvance('jan', [{ entryId: 'feb', amount: 50000 }]);
    useFinancialStore.getState().syncTemplateEntries('t', { name: 'Fatura Mercado Pago', plannedAmount: 320000, categoryId: 'cat-dividas', paysCardId: MP.id, recurringMonths: [], recurringYears: [] });
    expect(get('feb').plannedAmount).toBe(270000);
  });
});
