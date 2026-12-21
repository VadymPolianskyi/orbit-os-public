// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { useShoppingStore } from './shoppingStore';
import { useFinancialStore } from './financialStore';

beforeEach(() => {
  localStorage.clear();
  useShoppingStore.setState(useShoppingStore.getInitialState(), true);
  useFinancialStore.setState(useFinancialStore.getInitialState(), true);
});

const add = () =>
  useShoppingStore.getState().addItem({ name: 'Aspirador', categoryId: 'cat-casa', estimate: 45000, priority: 'need', createdAt: '2026-11-01' });
const item = (id: string) => useShoppingStore.getState().items.find((x) => x.id === id)!;

describe('shoppingStore', () => {
  it('adds an open item', () => {
    const id = add();
    expect(item(id)).toMatchObject({ status: 'open', estimate: 45000, createdAt: '2026-11-01' });
  });

  it('markBought records price, date and link; reopen clears all three', () => {
    const id = add();
    useShoppingStore.getState().markBought(id, { amount: 41990, date: '2026-11-20', entryId: 'e1' });
    expect(item(id)).toMatchObject({ status: 'bought', actualAmount: 41990, boughtDate: '2026-11-20', linkedEntryId: 'e1' });
    useShoppingStore.getState().reopen(id);
    expect(item(id).status).toBe('open');
    expect(item(id).actualAmount).toBeUndefined();
    expect(item(id).boughtDate).toBeUndefined();
    expect(item(id).linkedEntryId).toBeUndefined();
  });

  it('several items can share one lançamento', () => {
    const a = add();
    const b = add();
    useShoppingStore.getState().linkEntry([a, b], 'e9');
    expect(item(a).linkedEntryId).toBe('e9');
    expect(item(b).linkedEntryId).toBe('e9');
  });

  it('dropItem keeps the item for history', () => {
    const id = add();
    useShoppingStore.getState().dropItem(id);
    expect(item(id).status).toBe('dropped');
  });

  it('deleting the linked lançamento unlinks the item but keeps it bought with its frozen amount', () => {
    const entryId = useFinancialStore.getState().addEntry({
      year: 2026, month: 11, categoryId: 'cat-casa', name: 'Aspirador', plannedAmount: 41990, actualAmount: 41990,
      isPaid: true, paidDate: '2026-11-20', isQuickExpense: true,
    });
    const id = add();
    useShoppingStore.getState().markBought(id, { amount: 41990, date: '2026-11-20', entryId });
    useFinancialStore.getState().deleteEntry(entryId);
    expect(item(id)).toMatchObject({ status: 'bought', actualAmount: 41990, boughtDate: '2026-11-20' });
    expect(item(id).linkedEntryId).toBeUndefined();
  });
});
