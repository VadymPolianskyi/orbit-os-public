import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { setLang } from '../i18n/lang';
import { walletRemainders, walletSummary, walletPeople, walletMonthStats, walletLeftInMonth } from './walletSelectors';
import { countableEntries, monthResto, quickSpentTotal, untrackedOf, untrackedByMonth } from './monthSelectors';
import { quickExpenseEntries } from './quickExpenseSelectors';
import { categorySpend, purchasePlanIds } from './categorySpend';
import { buildLedger } from './ledgerSelectors';
import { moneyFlow, type MoneyFlowInput } from './moneyFlowSelectors';
import type { MonthConfig, MonthlyEntry } from '../types';

const R = (reais: number) => Math.round(reais * 100);
const TODAY = { year: 2026, month: 12 };
let seq = 0;
function e(over: Partial<MonthlyEntry>): MonthlyEntry {
  return { id: `e${seq++}`, year: 2026, month: 11, categoryId: 'casa', name: 'x', plannedAmount: 0, isPaid: true, isQuickExpense: true, ...over };
}
const transfer = (amount: number, date: string) =>
  e({ categoryId: 'cat-wallet-joyce', walletTransferTo: 'joyce', plannedAmount: amount, actualAmount: amount, paidDate: date, month: Number(date.slice(5, 7)) });
const spend = (amount: number, date: string, categoryId = 'mercado') =>
  e({ categoryId, paidFromWallet: 'joyce', plannedAmount: amount, actualAmount: amount, paidDate: date, month: Number(date.slice(5, 7)) });

beforeAll(() => {
  setLang('pt');
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 11, 18, 12));
});
afterAll(() => vi.useRealTimers());

describe('Joyce wallet', () => {
  it('sending R$1.000 counts once in Resto; her spends never count there', () => {
    const entries = [transfer(R(1000), '2026-11-05'), spend(R(300), '2026-11-10'), spend(R(200), '2026-11-12', 'farmacia')];
    expect(countableEntries(entries).map((x) => x.walletTransferTo)).toEqual(['joyce']);
    expect(quickSpentTotal(entries)).toBe(R(1000));
    const r = monthResto({ year: 2026, month: 11, plannedSalary: R(5000), actualSalary: R(5000) }, entries, []);
    expect(r.realResto).toBe(R(4000));
  });

  it('by purpose, the transfer counts only what her spends do not explain', () => {
    const tr = transfer(R(1000), '2026-11-05');
    const entries = [tr, spend(R(300), '2026-11-10'), spend(R(200), '2026-11-12', 'farmacia')];
    const left = walletRemainders(entries);
    expect(left.get(tr.id)).toBe(R(500));
    const plans = purchasePlanIds(entries);
    const total = entries.reduce((s, x) => s + categorySpend(x, plans, TODAY, left), 0);
    expect(total).toBe(R(1000)); // counted exactly once
  });

  it('spends use up the oldest transfer first', () => {
    const a = transfer(R(400), '2026-10-01');
    const b = transfer(R(600), '2026-11-01');
    const left = walletRemainders([b, a, spend(R(500), '2026-11-20')]);
    expect(left.get(a.id)).toBe(0);
    expect(left.get(b.id)).toBe(R(500));
  });

  it('summary: sent, known and the balance with no detail', () => {
    const s = walletSummary([transfer(R(1000), '2026-11-05'), spend(R(300), '2026-11-10')], 'joyce');
    expect([s.sent, s.spent, s.balance]).toEqual([R(1000), R(300), R(700)]);
  });

  it('Gastos avulsos lists her spends, not the transfer; the Extrato only the transfer', () => {
    const entries = [transfer(R(1000), '2026-11-05'), spend(R(300), '2026-11-10')];
    expect(quickExpenseEntries(entries).map((x) => x.paidFromWallet)).toEqual(['joyce']);
    expect(buildLedger({ entries, caixinhas: [], savings: [], goals: [] }).map((r) => r.entry?.walletTransferTo)).toEqual(['joyce']);
  });

  it('wallet people: everyone but me and the owner, Joyce when unknown', () => {
    expect(walletPeople(['vadym', 'joyce'], 'vadym')).toEqual(['joyce']);
    expect(walletPeople([], null)).toEqual(['joyce']);
  });
});

describe('Não rastreado', () => {
  const cfg = (month: number, actual?: number, keptLeftover?: number): MonthConfig => ({ year: 2026, month, plannedSalary: R(5000), actualSalary: actual, keptLeftover });

  it('a finished month\'s positive Resto is untracked, less what stayed in the account', () => {
    const entries = [e({ plannedAmount: R(3000), actualAmount: R(3000) })];
    expect(untrackedOf(cfg(11, R(5000)), monthResto(cfg(11, R(5000)), entries, []))).toBe(R(2000));
    expect(untrackedOf(cfg(11, R(5000), R(500)), monthResto(cfg(11, R(5000), R(500)), entries, []))).toBe(R(1500));
  });

  it('nothing for the running month, no salary, or a negative Resto', () => {
    const big = [e({ month: 11, plannedAmount: R(9000), actualAmount: R(9000) })];
    expect(untrackedOf(cfg(12, R(5000)), monthResto(cfg(12, R(5000)), [], []))).toBe(0);
    expect(untrackedOf(cfg(11), monthResto(cfg(11), [], []))).toBe(0);
    expect(untrackedOf(cfg(11, R(5000)), monthResto(cfg(11, R(5000)), big, []))).toBe(0);
  });

  it('shows as its own bucket under Gastos in the money flow, taken from Sobra', () => {
    const configs = [cfg(11, R(5000))];
    const entries = [e({ plannedAmount: R(3000), actualAmount: R(3000) })];
    const untracked = untrackedByMonth(configs, entries, []);
    expect([...untracked]).toEqual([['2026-11', R(2000)]]);
    const input: MoneyFlowInput = { entries, monthConfigs: configs, monthlySavings: [], goals: [], syncedMonths: {}, categories: [], subcategories: [], untrackedByMonth: untracked };
    const flow = moneyFlow(input, { kind: 'month', year: 2026, month: 11 }, 'real', TODAY);
    const spending = flow.root.children!.find((c) => c.kind === 'spending')!;
    expect(spending.children!.find((c) => c.id.endsWith('untracked'))?.value).toBe(R(2000));
    expect(flow.totals.leftover).toBe(0);
  });
});

describe('Gastos avulsos budget', () => {
  it('a finished month: left for one-offs, spent, untracked and kept add up', async () => {
    const { avulsoBudget } = await import('./monthSelectors');
    const config: MonthConfig = { year: 2026, month: 11, plannedSalary: R(10000), actualSalary: R(10000), keptLeftover: R(500) };
    const entries = [
      e({ isQuickExpense: false, plannedAmount: R(6000), actualAmount: R(6000) }),
      e({ plannedAmount: R(1500), actualAmount: R(1500) }),
    ];
    const b = avulsoBudget(config, monthResto(config, entries, []));
    expect(b).toMatchObject({ available: R(4000), spent: R(1500), left: R(2500), untracked: R(2000), kept: R(500), monthOver: true });
  });

  it('a running month has no untracked yet', async () => {
    const { avulsoBudget } = await import('./monthSelectors');
    const config: MonthConfig = { year: 2026, month: 12, plannedSalary: R(10000), actualSalary: R(10000) };
    const b = avulsoBudget(config, monthResto(config, [], []));
    expect([b.untracked, b.kept, b.monthOver]).toEqual([0, 0, false]);
  });
});

describe('walletMonthStats', () => {
  it('scopes to the month, groups by day and category, averages per day so far', () => {
    const entries = [
      transfer(R(1000), '2026-12-07'), transfer(R(500), '2026-11-20'),
      spend(R(100), '2026-12-16', 'rest'), spend(R(50), '2026-12-16', 'mercado'), spend(R(300), '2026-12-14', 'rest'),
      spend(R(80), '2026-11-21'),
    ];
    const st = walletMonthStats(walletSummary(entries, 'joyce'), 2026, 12, '2026-12-18');
    expect(st).toMatchObject({ sent: R(1000), spent: R(450), unexplained: R(550), count: 3, perDay: R(25) });
    expect(st.biggest?.actualAmount).toBe(R(300));
    expect(st.byCategory).toEqual([['rest', R(400)], ['mercado', R(50)]]);
    expect(st.byDay.map((d) => [d.date, d.total])).toEqual([['2026-12-16', R(150)], ['2026-12-14', R(300)]]);
    // A past month averages over all its days.
    expect(walletMonthStats(walletSummary(entries, 'joyce'), 2026, 11, '2026-12-18').perDay).toBe(Math.round(R(80) / 30));
  });
});

describe('wallet earnings', () => {
  it('add to what the person has and show in their month, never in Resto', () => {
    const earnings = [
      { id: 'a', person: 'joyce', date: '2027-01-10', amount: 15_000, note: 'Roupas' },
      { id: 'b', person: 'joyce', date: '2027-02-02', amount: 5_000, note: 'Site' },
      { id: 'c', person: 'other', date: '2027-01-10', amount: 99_999, note: 'x' },
    ];
    const s = walletSummary([], 'joyce', earnings);
    expect(s.earned).toBe(20_000);
    expect(s.balance).toBe(20_000);
    const jan = walletMonthStats(s, 2027, 1, '2027-03-01');
    expect(jan.earned).toBe(15_000);
    expect(jan.earnings.map((e) => e.id)).toEqual(['a']);
  });
});

describe('walletLeftInMonth', () => {
  it('sent this month minus spent from it, split by where the transfer was logged', () => {
    const e = (o: Partial<MonthlyEntry>) => ({ id: Math.random().toString(), year: 2027, month: 1, categoryId: 'c', name: 'x', plannedAmount: 0, isPaid: true, ...o }) as MonthlyEntry;
    const m = walletLeftInMonth([
      e({ walletTransferTo: 'joyce', plannedAmount: 100_000, actualAmount: 100_000, isQuickExpense: true }),
      e({ paidFromWallet: 'joyce', plannedAmount: 30_000 }),
    ]);
    expect(m.get('joyce')).toEqual({ left: 70_000, inQuick: 70_000, earnedLeft: 0 });
  });
});

describe('walletLeftInMonth with earnings', () => {
  const e = (o: Partial<MonthlyEntry>) => ({ id: Math.random().toString(), year: 2027, month: 1, categoryId: 'c', name: 'x', plannedAmount: 0, isPaid: true, ...o }) as MonthlyEntry;
  const earn = (amount: number) => ({ id: String(amount), person: 'joyce', date: '2027-01-05', amount, note: 'Roupas' });

  it('spends use up what was sent first, then what she earned', () => {
    const entries = [
      e({ walletTransferTo: 'joyce', plannedAmount: 100_000, isQuickExpense: true }),
      e({ paidFromWallet: 'joyce', plannedAmount: 130_000 }),
    ];
    expect(walletLeftInMonth(entries, [earn(50_000)]).get('joyce')).toEqual({ left: 0, inQuick: 0, earnedLeft: 20_000 });
  });

  it('counts a month with earnings and no transfer', () => {
    expect(walletLeftInMonth([], [earn(40_000)]).get('joyce')).toEqual({ left: 0, inQuick: 0, earnedLeft: 40_000 });
  });
});
