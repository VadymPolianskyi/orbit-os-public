// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useCategoryStore } from './categoryStore';
import { useFinancialStore } from './financialStore';
import { useTemplateStore } from './templateStore';
import { billsForGoals, saveHobbyBill } from './hobbyBills';
// The other side of the messages, as goals-tracker really writes and reads them (pure files, no dependencies).
import { adoptBills, billOrder, ownBillId, type FinanceBill } from '../../../goals-tracker/src/utils/hobbyBills';
import { costIn, monthsFrom } from '../../../goals-tracker/src/utils/hobbyCosts';

type Hobby = Parameters<typeof adoptBills>[0];
type Cost = NonNullable<Hobby['costs']>[number];

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2027, 2, 15));
  localStorage.clear();
  useTemplateStore.setState(useTemplateStore.getInitialState(), true);
  useFinancialStore.setState(useFinancialStore.getInitialState(), true);
  useCategoryStore.setState({ categories: [{ id: 'fun', name: 'Lazer', color: '#000' }], subcategories: [] });
});
afterEach(() => vi.useRealTimers());

const CASES: Partial<Cost>[] = [
  { every: 'month' }, { every: 'month', lastOn: '2027-08-31' }, { every: 'month', firstOn: '2027-06-20' }, { every: 'quarter' },
  { every: 'half' }, { every: 'year', firstOn: '2027-11-05' }, { every: 'once', firstOn: '2027-05-02' }, { every: 'session', amount: 55.5 },
];

it.each(CASES)('Goals and Finança bill the same months and amounts: %j', (change) => {
  const cost = { id: 'c', title: 'Fee', amount: 200, every: 'month', firstOn: '2027-03-10', bill: { id: ownBillId('c'), own: true, categoryId: 'fun', since: '2027-03' }, ...change } as Cost;
  const hobby = { id: 'h', name: 'Chess', createdAt: '2027-01-01', slots: [{ id: 'a', day: 2, minutes: 60 }, { id: 'b', day: 4, minutes: 60 }], rhythm: { times: 1, per: 'week', minutes: 60 }, costs: [cost] } as unknown as Hobby;
  expect(saveHobbyBill(billOrder(hobby, cost), { id: 'p1', name: 'Ana' })).toBeNull();

  const told = JSON.parse(JSON.stringify(billsForGoals(useTemplateStore.getState().templates, useFinancialStore.getState().entries, useCategoryStore.getState().categories)));
  const bill: FinanceBill = told.bills[0];
  for (const month of monthsFrom('2027-03', 13)) expect([month, bill.amounts[month] ?? 0]).toEqual([month, costIn(hobby, cost, month)]);
  // What Finança says back is what Goals already has, so nothing is changed or sent again.
  expect(adoptBills(hobby, new Map([[bill.id, bill]]))).toBe(hobby);
});
