// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { newestFirst, timeFor } from './entryTime';
import { useFinancialStore } from '../store/financialStore';
import { useCaixinhaStore } from '../store/caixinhaStore';
import { saveCardPurchase } from '../store/cardPurchase';
import { buildLedger } from '../selectors/ledgerSelectors';
import type { MonthlyEntry } from '../types';

const fin = () => useFinancialStore.getState();
const get = (id: string) => fin().entries.find((e) => e.id === id)!;
const bill = { year: 2026, month: 12, categoryId: 'c', name: 'Luz', plannedAmount: 100, isPaid: false };

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 11, 24, 22, 5)); // already the 25th in UTC
  localStorage.clear();
  useFinancialStore.setState(useFinancialStore.getInitialState(), true);
  useCaixinhaStore.setState(useCaixinhaStore.getInitialState(), true);
});
afterEach(() => vi.useRealTimers());

describe('recording the time', () => {
  it('is now for today, unknown for another day', () => {
    expect(timeFor('2026-12-24')).toBe('22:05');
    expect(timeFor('2026-12-23')).toBeUndefined();
    expect(timeFor(undefined)).toBeUndefined();
  });

  it('a spending keeps the time given; without one it gets the current time', () => {
    const p = { name: 'Uber', categoryId: 'c', amount: 100, date: '2026-12-24', installments: 1 };
    expect(get(saveCardPurchase({ ...p, time: '08:30' })).paidTime).toBe('08:30');
    expect(get(saveCardPurchase(p)).paidTime).toBe('22:05');
    expect(get(saveCardPurchase({ ...p, time: undefined })).paidTime).toBeUndefined();
  });

  it('paying a bill records the time, undoing it clears it; a planned bill has none', () => {
    const id = fin().addEntry(bill);
    expect(get(id).paidTime).toBeUndefined();
    fin().recordPayment(id, 100, true);
    expect(get(id).paidTime).toBe('22:05');
    fin().resetPayment(id);
    expect(get(id).paidTime).toBeUndefined();
    fin().togglePaid(id);
    expect(get(id).paidTime).toBe('22:05');
    fin().togglePaid(id);
    expect(get(id).paidTime).toBeUndefined();
  });

  it('a new date drops the old time; other edits keep it', () => {
    const id = fin().addEntry({ ...bill, isPaid: true, paidDate: '2026-12-24' });
    fin().updateEntry(id, { name: 'Luz 2', paidDate: '2026-12-24' });
    expect(get(id).paidTime).toBe('22:05');
    fin().updateEntry(id, { paidDate: '2026-12-20' });
    expect(get(id).paidTime).toBeUndefined();
  });

  it('caixinha movements too', () => {
    const c = useCaixinhaStore.getState().addCaixinha({ name: 'Ozzy', color: '#000' });
    const m = useCaixinhaStore.getState().addMovement(c, { type: 'deposit', date: '2026-12-24', amount: 100 });
    const time = () => useCaixinhaStore.getState().caixinhas[0].movements[0].time;
    expect(time()).toBe('22:05');
    useCaixinhaStore.getState().updateMovement(c, m, { date: '2026-12-01' });
    expect(time()).toBeUndefined();
  });
});

describe('order within a day', () => {
  const day = (id: string, name: string, paidTime?: string) =>
    ({ ...bill, id, name, isPaid: true, isQuickExpense: true, actualAmount: 100, paidDate: '2026-12-24', paidTime }) as MonthlyEntry;
  const entries = [day('1', 'Zoo'), day('2', 'Almoço', '12:10'), day('3', 'Mercado'), day('4', 'Café', '08:00'), day('5', 'Bar', '21:40')];

  it('timed newest first, then untimed with the last logged first', () => {
    const sorted = newestFirst(entries, (e) => ({ date: e.paidDate!, time: e.paidTime }));
    expect(sorted.map((e) => e.id)).toEqual(['5', '2', '4', '3', '1']);
  });

  it('the Extrato follows it, not the alphabet', () => {
    const rows = buildLedger({ entries, caixinhas: [], savings: [], goals: [] });
    expect(rows.map((r) => r.name)).toEqual(['Bar', 'Almoço', 'Café', 'Mercado', 'Zoo']);
    expect(rows[0].time).toBe('21:40');
  });
});
