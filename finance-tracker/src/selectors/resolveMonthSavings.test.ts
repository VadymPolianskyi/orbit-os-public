import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { resolveMonthSavings, realizedSavings } from './goalProgressSelectors';
import { monthResto } from './monthSelectors';
import { financeHubSummary, financeHistory } from './hubSummarySelectors';
import type { MonthConfig, MonthlySaving, SavingGoal, SyncedMonthSavings } from '../types';

const R = (reais: number) => Math.round(reais * 100);

const invest: SavingGoal = { id: 'g-invest', name: 'Investimentos', color: '#000', linkedWalletIds: ['w-broker'] } as SavingGoal;
const reserva: SavingGoal = { id: 'g-reserva', name: 'Reserva', color: '#000' } as SavingGoal;

const synced = (month: string, net: number, walletId = 'w-broker'): SyncedMonthSavings => ({
  month, depositsBRL: net, withdrawalsBRL: 0, netBRL: net, depositsUSD: 0, netUSD: 0,
  byDestination: [{ walletId, wallet: 'Corretora', assetClass: 'stocks', depositsBRL: net, netBRL: net, transactions: [] }],
});

describe('resolveMonthSavings — real savings come from the Investment sync too', () => {
  it('a connected wallet with no tick reads its synced result (the Dashboard showed Poupança real R$ 0)', () => {
    const rows: MonthlySaving[] = [{ id: 's1', year: 2026, month: 12, goalId: 'g-invest', plannedAmount: R(8500), isPaid: false }];
    const resolved = resolveMonthSavings([invest], rows, { '2026-12': synced('2026-12', R(8000)) });
    expect(resolved[0]).toMatchObject({ isPaid: true, actualAmount: R(8000), plannedAmount: R(8500) });
    expect(realizedSavings(resolved, 2026, 12)).toBe(R(8000));
  });

  it('feeds monthResto: real Resto subtracts what was really invested, not the plan', () => {
    const rows: MonthlySaving[] = [{ id: 's1', year: 2026, month: 12, goalId: 'g-invest', plannedAmount: R(8500), isPaid: false }];
    const resolved = resolveMonthSavings([invest], rows, { '2026-12': synced('2026-12', R(8000)) });
    const config: MonthConfig = { year: 2026, month: 12, plannedSalary: R(20000), actualSalary: R(20000) };
    const r = monthResto(config, [], resolved);
    expect(r.paidSavings).toBe(R(8000));
    expect(r.realResto).toBe(R(12000));
  });

  it('adds a row for a synced month that has no plan row at all', () => {
    const resolved = resolveMonthSavings([invest], [], { '2026-11': synced('2026-11', R(1500)) });
    expect(resolved).toHaveLength(1);
    expect(resolved[0]).toMatchObject({ year: 2026, month: 11, goalId: 'g-invest', plannedAmount: 0, actualAmount: R(1500), isPaid: true });
  });

  it('an unconnected wallet keeps its movement log; a wallet with nothing stays unpaid', () => {
    const rows: MonthlySaving[] = [
      { id: 's1', year: 2026, month: 12, goalId: 'g-reserva', plannedAmount: R(1000), isPaid: true, actualAmount: R(700),
        movements: [{ id: 'm', date: '2026-12-02', type: 'deposit', amount: R(700) }] } as MonthlySaving,
      { id: 's2', year: 2026, month: 12, goalId: 'g-invest', plannedAmount: R(500), isPaid: false },
    ];
    const resolved = resolveMonthSavings([invest, reserva], rows, {});
    expect(resolved.find((s) => s.id === 's1')).toMatchObject({ isPaid: true, actualAmount: R(700) });
    expect(resolved.find((s) => s.id === 's2')).toMatchObject({ isPaid: false, actualAmount: undefined });
  });
});

describe('hub summary — actual figures for the hub charts', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 16, 12)); // 16 Dec 2026
  });
  afterEach(() => vi.useRealTimers());

  it('the current month counts only salary received, and real savings (was: whole expected salary, no savings → "sobrou R$ 19,4 mil")', () => {
    const configs: MonthConfig[] = [
      { year: 2026, month: 11, plannedSalary: R(44000), actualSalary: R(44600) },
      { year: 2026, month: 12, plannedSalary: R(52000), actualSalary: R(48435) },
    ];
    const resolved = resolveMonthSavings([invest], [], { '2026-12': synced('2026-12', R(8000)) });
    const dec = financeHistory([], configs, 2026, 12, 6, resolved).at(-1)!;
    expect(dec).toMatchObject({ income: R(48435), expectedIncome: R(52000), saved: R(8000), inProgress: true });
    const nov = financeHistory([], configs, 2026, 12, 6, resolved).at(-2)!;
    expect(nov).toMatchObject({ income: R(44600), inProgress: false });
  });

  it('a current month with no receipt yet has received 0; a past one with none counts its plan', () => {
    const configs: MonthConfig[] = [
      { year: 2026, month: 11, plannedSalary: R(44000) },
      { year: 2026, month: 12, plannedSalary: R(52000) },
    ];
    const h = financeHistory([], configs, 2026, 12);
    expect(h.at(-1)!.income).toBe(0);
    expect(h.at(-2)!.income).toBe(R(44000));
  });

  it('carries received, real savings, caixinha moves and per-category actual spending (planned vs avulso)', () => {
    const config: MonthConfig = { year: 2026, month: 12, plannedSalary: R(52000), actualSalary: R(48435) };
    const entries = [
      { id: 'a', year: 2026, month: 12, categoryId: 'c1', name: 'Aluguel', plannedAmount: R(5000), isPaid: true },
      { id: 'b', year: 2026, month: 12, categoryId: 'c1', name: 'Luz', plannedAmount: R(400), isPaid: false },
      { id: 'c', year: 2026, month: 12, categoryId: 'c1', name: 'Mercado', plannedAmount: R(300), isPaid: true, isQuickExpense: true },
    ];
    const resolved = resolveMonthSavings([invest], [], { '2026-12': synced('2026-12', R(8000)) });
    const s = financeHubSummary(entries, [config], [{ id: 'c1', name: 'Casa', color: '#000' }], resolved, 2026, 12,
      { net: R(1500), deposited: R(1500), withdrawn: 0, paidFromCaixinha: 0 });
    expect(s.received).toBe(R(48435));
    expect(s.savingsReal).toBe(R(8000));
    expect(s.caixinhaNet).toBe(R(1500));
    expect(s.byCategory[0]).toMatchObject({ spentPlanned: R(5000), spentUnplanned: R(300) });
  });
});

describe('restoBar — the Resto card bar', () => {
  it('splits the month into spent, saved, still due and left, adding up to the month', async () => {
    const { restoBar } = await import('./monthSelectors');
    const config: MonthConfig = { year: 2026, month: 12, plannedSalary: R(10000), actualSalary: R(10000) };
    const entries = [
      { id: 'a', year: 2026, month: 12, categoryId: 'c', name: 'a', plannedAmount: R(3000), isPaid: true },
      { id: 'b', year: 2026, month: 12, categoryId: 'c', name: 'b', plannedAmount: R(1000), isPaid: false },
      { id: 'q', year: 2026, month: 12, categoryId: 'c', name: 'q', plannedAmount: R(500), isPaid: true, isQuickExpense: true },
    ];
    const savings: MonthlySaving[] = [{ id: 's', year: 2026, month: 12, goalId: 'g', plannedAmount: R(2000), isPaid: true, actualAmount: R(1500) }];
    const bar = restoBar(monthResto(config, entries, savings));
    expect(bar).toEqual({ total: R(10000), spent: R(3500), saved: R(1500), due: R(1000), left: R(4000) });
    expect(bar.spent + bar.saved + bar.due + bar.left).toBe(bar.total);
  });
});
