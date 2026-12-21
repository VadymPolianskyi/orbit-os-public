import { describe, it, expect } from 'vitest';
import { addMonths, goalProgress, goalWalletTotals, PACE_WINDOW_MONTHS, walletMonthFlow, walletMonthActual } from './goalProgressSelectors';
import type { MonthlySaving, SavingGoal, SavingsTarget, SyncedMonthSavings } from '../types';

const R = (reais: number) => Math.round(reais * 100);
const TODAY = { year: 2026, month: 9 };

/** A savings wallet linked to Investment-app wallets (its figures come from the sync). */
const linked = (id: string, ...investmentWalletIds: string[]): SavingGoal => ({
  id,
  name: id,
  color: '#10b981',
  linkedWalletIds: investmentWalletIds,
});

/** A savings wallet with no link — its figures come from the hand-kept grid. */
const manual = (id: string): SavingGoal => ({ id, name: id, color: '#3b82f6' });

function syncedMonth(key: string, perInvestmentWallet: Record<string, number>): SyncedMonthSavings {
  const net = Object.values(perInvestmentWallet).reduce((s, v) => s + v, 0);
  return {
    month: key,
    depositsBRL: net > 0 ? net : 0,
    withdrawalsBRL: net < 0 ? -net : 0,
    netBRL: net,
    depositsUSD: 0,
    netUSD: 0,
    byDestination: Object.entries(perInvestmentWallet).map(([walletId, netBRL]) => ({
      walletId,
      wallet: walletId,
      assetClass: 'Cash',
      depositsBRL: netBRL > 0 ? netBRL : 0,
      netBRL,
    })),
  };
}

const months = (...list: SyncedMonthSavings[]): Record<string, SyncedMonthSavings> =>
  Object.fromEntries(list.map((m) => [m.month, m]));

let seq = 0;
function saving(over: Partial<MonthlySaving> & { year: number; month: number; goalId: string }): MonthlySaving {
  return { id: `ms${seq++}`, plannedAmount: 0, isPaid: false, ...over };
}

const target = (over: Partial<SavingsTarget> = {}): SavingsTarget => ({
  id: 't1',
  name: 'Comprar carro',
  color: '#10b981',
  targetAmount: R(50000),
  walletIds: ['w-invest'],
  ...over,
});

describe('addMonths', () => {
  it('moves forward and backward across year boundaries', () => {
    expect(addMonths('2026-09', 4)).toBe('2027-01');
    expect(addMonths('2026-01', -1)).toBe('2025-12');
    expect(addMonths('2026-09', 28)).toBe('2029-01');
  });
});

describe('goalProgress', () => {
  it('sums every savings wallet the goal includes', () => {
    const p = goalProgress(
      target({ walletIds: ['w-invest', 'w-bank'] }),
      [linked('w-invest', 'inv-xp'), linked('w-bank', 'inv-nubank'), linked('w-other', 'inv-other')],
      months(
        syncedMonth('2026-07', { 'inv-xp': R(1000), 'inv-nubank': R(500), 'inv-other': R(9999) }),
        syncedMonth('2026-08', { 'inv-nubank': R(500) })
      ),
      [],
      TODAY
    );
    // the wallet outside the goal is ignored, even though it synced that month
    expect(p.contributed).toBe(R(2000));
    expect(p.history.map((h) => [h.month, h.cumulative])).toEqual([
      ['2026-07', R(1500)],
      ['2026-08', R(2000)],
    ]);
  });

  it('reads a wallet with no Investment link from its own logged movements', () => {
    const p = goalProgress(
      target({ walletIds: ['w-cash'] }),
      [manual('w-cash')],
      {},
      [
        saving({
          year: 2026, month: 8, goalId: 'w-cash', isPaid: true, actualAmount: R(900),
          movements: [
            { id: 'a', date: '2026-08-03', amount: R(1200), type: 'deposit' },
            { id: 'b', date: '2026-08-20', amount: R(300), type: 'withdrawal' },
          ],
        }),
      ],
      TODAY
    );
    expect(p.contributed).toBe(R(900));
  });

  it('falls back to the ✓-toggled amount when a manual wallet has no movement log', () => {
    const p = goalProgress(
      target({ walletIds: ['w-cash'] }),
      [manual('w-cash')],
      {},
      [
        saving({ year: 2026, month: 8, goalId: 'w-cash', plannedAmount: R(400), isPaid: true, actualAmount: R(400) }),
        // not ticked off — a plan is not money set aside
        saving({ year: 2026, month: 9, goalId: 'w-cash', plannedAmount: R(400), isPaid: false }),
      ],
      TODAY
    );
    expect(p.contributed).toBe(R(400));
  });

  it('never double-counts: a linked wallet ignores its own local rows', () => {
    const p = goalProgress(
      target({ walletIds: ['w-invest'] }),
      [linked('w-invest', 'inv-xp')],
      months(syncedMonth('2026-09', { 'inv-xp': R(1000) })),
      // the same money also typed into the grid by hand
      [saving({ year: 2026, month: 9, goalId: 'w-invest', isPaid: true, actualAmount: R(1000) })],
      TODAY
    );
    expect(p.contributed).toBe(R(1000));
  });

  it('mixes a linked and a manual wallet in the same goal', () => {
    const p = goalProgress(
      target({ walletIds: ['w-invest', 'w-cash'], targetAmount: R(10000) }),
      [linked('w-invest', 'inv-xp'), manual('w-cash')],
      months(syncedMonth('2026-09', { 'inv-xp': R(2000) })),
      [saving({ year: 2026, month: 9, goalId: 'w-cash', isPaid: true, actualAmount: R(1000) })],
      TODAY
    );
    expect(p.contributed).toBe(R(3000));
    expect(p.history).toEqual([{ month: '2026-09', net: R(3000), cumulative: R(3000) }]);
  });

  it('projects an ETA from the pace of the last six calendar months', () => {
    const window = Array.from({ length: PACE_WINDOW_MONTHS }, (_, i) =>
      syncedMonth(addMonths('2026-04', i), { 'inv-xp': R(1000) })
    );
    const p = goalProgress(target({ targetAmount: R(10000) }), [linked('w-invest', 'inv-xp')], months(...window), [], TODAY);

    expect(p.contributed).toBe(R(6000));
    expect(p.monthlyPace).toBe(R(1000));
    expect(p.monthsToTarget).toBe(4);
    expect(p.etaMonth).toBe('2027-01');
  });

  it('counts months with no contribution against the pace', () => {
    const p = goalProgress(
      target({ targetAmount: R(10000) }),
      [linked('w-invest', 'inv-xp')],
      months(syncedMonth('2026-09', { 'inv-xp': R(6000) })),
      [],
      TODAY
    );
    expect(p.monthlyPace).toBe(R(1000));
    expect(p.monthsToTarget).toBe(4);
  });

  it('ignores contributions older than the pace window when projecting', () => {
    const p = goalProgress(
      target({ targetAmount: R(10000) }),
      [linked('w-invest', 'inv-xp')],
      months(syncedMonth('2025-01', { 'inv-xp': R(6000) })),
      [],
      TODAY
    );
    expect(p.contributed).toBe(R(6000)); // still progress
    expect(p.monthlyPace).toBe(0); // but no pace
    expect(p.monthsToTarget).toBeNull();
    expect(p.etaMonth).toBeNull();
  });

  it('has no ETA once the target is reached', () => {
    const p = goalProgress(
      target({ targetAmount: R(1000) }),
      [linked('w-invest', 'inv-xp')],
      months(syncedMonth('2026-09', { 'inv-xp': R(2500) })),
      [],
      TODAY
    );
    expect(p.reached).toBe(true);
    expect(p.remaining).toBe(0);
    expect(p.pct).toBe(250);
    expect(p.monthsToTarget).toBeNull();
  });

  it('is empty for a goal with no wallets included', () => {
    const p = goalProgress(
      target({ walletIds: [] }),
      [linked('w-invest', 'inv-xp')],
      months(syncedMonth('2026-09', { 'inv-xp': R(700) })),
      [],
      TODAY
    );
    expect(p.contributed).toBe(0);
    expect(p.history).toEqual([]);
  });

  it('gives no ETA when the pace is negative (taking more out than putting in)', () => {
    const p = goalProgress(
      target(),
      [linked('w-invest', 'inv-xp')],
      months(syncedMonth('2026-09', { 'inv-xp': R(-500) })),
      [],
      TODAY
    );
    expect(p.monthlyPace).toBeLessThan(0);
    expect(p.monthsToTarget).toBeNull();
  });
});

describe('a wallet held in another currency', () => {
  // R$5.200 became US$1.000 back when the dollar was 5,20. It's 6,00 now, so
  // that balance is worth R$6.000 today — the whole point of the feature.
  const wise = (): SavingGoal => ({ id: 'w-wise', name: 'Wise', color: '#10b981', currency: 'USD' });
  const deposit = (over: Partial<MonthlySaving> = {}): MonthlySaving =>
    saving({
      year: 2026, month: 8, goalId: 'w-wise', isPaid: true, actualAmount: R(5200),
      movements: [{ id: 'm1', date: '2026-08-10', amount: R(5200), type: 'deposit', nativeAmount: 100000, rate: 5.2 }],
      ...over,
    });

  it('revalues the balance at today\'s rate instead of the rate it was bought at', () => {
    const p = goalProgress(
      target({ walletIds: ['w-wise'], targetAmount: R(50000) }),
      [wise()], {}, [deposit()], TODAY, { BRL: 1, USD: 6 }
    );
    expect(p.contributed).toBe(R(6000)); // not the R$5.200 that left the account
  });

  it('moves with the rate — a weaker real is worth more reais', () => {
    const at = (usdRate: number) =>
      goalProgress(target({ walletIds: ['w-wise'] }), [wise()], {}, [deposit()], TODAY, { BRL: 1, USD: usdRate }).contributed;
    expect(at(5.2)).toBe(R(5200)); // unchanged at the original rate
    expect(at(7)).toBe(R(7000));
    expect(at(4)).toBe(R(4000));
  });

  it('nets a withdrawal in the wallet currency, then converts', () => {
    const p = goalProgress(
      target({ walletIds: ['w-wise'] }),
      [wise()], {},
      [deposit({ movements: [
        { id: 'm1', date: '2026-08-10', amount: R(5200), type: 'deposit', nativeAmount: 100000, rate: 5.2 },
        { id: 'm2', date: '2026-09-02', amount: R(1200), type: 'withdrawal', nativeAmount: 20000, rate: 6 },
      ] })],
      TODAY, { BRL: 1, USD: 6 }
    );
    expect(p.contributed).toBe(R(4800)); // US$800 × 6
  });

  it('keeps the chart consistent with the headline — the last cumulative point IS the balance', () => {
    const p = goalProgress(
      target({ walletIds: ['w-wise'] }),
      [wise()], {},
      [deposit(), deposit({ month: 9, movements: [{ id: 'm2', date: '2026-09-05', amount: R(2600), type: 'deposit', nativeAmount: 50000, rate: 5.2 }] })],
      TODAY, { BRL: 1, USD: 6 }
    );
    expect(p.history.at(-1)!.cumulative).toBe(p.contributed);
    expect(p.contributed).toBe(R(9000)); // US$1.500 × 6
  });

  it('falls back to the rate the user actually transacted at when no quote loaded', () => {
    const p = goalProgress(
      target({ walletIds: ['w-wise'] }), [wise()], {}, [deposit()], TODAY,
      { BRL: 1 } // offline: no USD rate
    );
    expect(p.contributed).toBe(R(5200)); // US$1.000 × the recorded 5,20
  });

  it('shows what was actually paid when there is no rate anywhere', () => {
    const noRate = deposit({ movements: [{ id: 'm1', date: '2026-08-10', amount: R(5200), type: 'deposit', nativeAmount: 100000 }] });
    const p = goalProgress(target({ walletIds: ['w-wise'] }), [wise()], {}, [noRate], TODAY, { BRL: 1 });
    expect(p.contributed).toBe(R(5200)); // the historical BRL, rather than an invented number
  });

  it('leaves BRL wallets completely alone', () => {
    const p = goalProgress(
      target({ walletIds: ['w-cash'] }), [manual('w-cash')], {},
      [saving({ year: 2026, month: 8, goalId: 'w-cash', isPaid: true, actualAmount: R(1000),
                movements: [{ id: 'm1', date: '2026-08-01', amount: R(1000), type: 'deposit' }] })],
      TODAY, { BRL: 1, USD: 6 }
    );
    expect(p.contributed).toBe(R(1000));
  });

  it('reports the native balance and the rate used, per wallet', () => {
    const totals = goalWalletTotals(
      target({ walletIds: ['w-wise'] }), [wise()], {}, [deposit()], { BRL: 1, USD: 6 }
    );
    expect(totals[0]).toEqual({
      walletId: 'w-wise', contributed: R(6000), fromInvestment: false,
      currency: 'USD', nativeBalance: 100000, rate: 6,
    });
  });
});

describe('goalWalletTotals', () => {
  it('splits the all-time total per member wallet and says where each figure came from', () => {
    const totals = goalWalletTotals(
      target({ walletIds: ['w-invest', 'w-cash', 'w-idle'] }),
      [linked('w-invest', 'inv-xp'), manual('w-cash'), manual('w-idle')],
      months(syncedMonth('2026-07', { 'inv-xp': R(300) }), syncedMonth('2026-08', { 'inv-xp': R(200) })),
      [saving({ year: 2026, month: 8, goalId: 'w-cash', isPaid: true, actualAmount: R(900) })]
    );

    const brl = { currency: 'BRL', nativeBalance: null, rate: null };
    expect(totals).toEqual([
      { walletId: 'w-cash', contributed: R(900), fromInvestment: false, ...brl },
      { walletId: 'w-invest', contributed: R(500), fromInvestment: true, ...brl },
      { walletId: 'w-idle', contributed: 0, fromInvestment: false, ...brl },
    ]);
  });
});

describe('walletMonthFlow', () => {
  const tx = (id: string, date: string, type: 'deposit' | 'withdrawal', reais: number) => ({ id, date, type, amountBRL: R(reais) });
  const month: SyncedMonthSavings = {
    month: '2026-10',
    depositsBRL: R(800),
    withdrawalsBRL: R(500),
    netBRL: R(300),
    depositsUSD: 0,
    netUSD: 0,
    byDestination: [
      {
        walletId: 'nu-emergency', wallet: 'NuBank · Emergency', assetClass: 'Cash', depositsBRL: R(500), netBRL: 0,
        transactions: [tx('a', '2026-10-05', 'deposit', 500), tx('b', '2026-10-20', 'withdrawal', 500)],
      },
      {
        walletId: 'nu-car', wallet: 'NuBank · Car', assetClass: 'Cash', depositsBRL: R(300), netBRL: R(300),
        transactions: [tx('c', '2026-10-10', 'deposit', 300)],
      },
    ],
  };

  it('keeps a withdrawal visible when money went in and came straight back out', () => {
    const flow = walletMonthFlow(month, ['nu-emergency']);
    expect(flow).toMatchObject({ deposits: R(500), withdrawn: R(500), net: 0 });
    expect(flow.transactions?.map((t) => [t.id, t.wallet])).toEqual([['a', 'NuBank · Emergency'], ['b', 'NuBank · Emergency']]);
  });

  it('reports no withdrawal for a deposit-only wallet', () => {
    expect(walletMonthFlow(month, ['nu-car'])).toMatchObject({ deposits: R(300), withdrawn: 0, net: R(300) });
  });

  it('merges linked wallets by date and ignores unlinked ones', () => {
    const flow = walletMonthFlow(month, ['nu-emergency', 'nu-car']);
    expect(flow).toMatchObject({ deposits: R(800), withdrawn: R(500), net: R(300) });
    expect(flow.transactions?.map((t) => t.id)).toEqual(['a', 'c', 'b']);
    expect(walletMonthFlow(month, [])).toEqual({ deposits: 0, withdrawn: 0, net: 0, transactions: [] });
    expect(walletMonthFlow(undefined, ['nu-car'])).toEqual({ deposits: 0, withdrawn: 0, net: 0, transactions: [] });
  });

  it('says the detail is unknown (null) for a copy synced before transactions were sent', () => {
    const old: SyncedMonthSavings = {
      ...month,
      byDestination: month.byDestination.map((d) => ({ ...d, transactions: undefined })),
    };
    expect(walletMonthFlow(old, ['nu-car'])).toMatchObject({ net: R(300), transactions: null });
  });
});

describe('walletMonthFlow — foreign transfers re-priced from the log', () => {
  // The user's real October: US$98 + US$904 into Wise for R$522,01 + R$4.600,00.
  // Investment only knows the dollars and estimated R$5.231,99 at its own rate.
  const usd = (id: string, date: string, dollars: number, estimateReais: number) => ({
    id, date, type: 'deposit' as const, amountBRL: R(estimateReais), currency: 'USD', nativeAmount: R(dollars),
  });
  const oct: SyncedMonthSavings = {
    month: '2026-10', depositsBRL: R(5231.99), withdrawalsBRL: 0, netBRL: R(5231.99), depositsUSD: 1002, netUSD: 1002,
    byDestination: [{
      walletId: 'wise', wallet: 'Wise', assetClass: 'Cash', depositsBRL: R(5231.99), netBRL: R(5231.99),
      transactions: [usd('a', '2026-10-02', 98, 511.71), usd('b', '2026-10-05', 904, 4720.28)],
    }],
  };
  const logged = (id: string, dollars: number, reais: number) => ({
    id, date: '2026-10-05', type: 'deposit' as const, amount: R(reais), nativeAmount: R(dollars),
  });

  it('uses the reais actually paid when the log has the same transfer', () => {
    const flow = walletMonthFlow(oct, ['wise'], [logged('x', 904, 4600), logged('y', 98, 522.01)]);
    expect(flow).toMatchObject({ deposits: R(5122.01), withdrawn: 0, net: R(5122.01) });
    expect(flow.transactions?.map((t) => [t.amountBRL, t.brlFromLog])).toEqual([[R(522.01), true], [R(4600), true]]);
  });

  it('keeps and flags the estimate for a transfer the log does not have', () => {
    const flow = walletMonthFlow(oct, ['wise'], [logged('x', 904, 4600)]);
    expect(flow.net).toBe(R(511.71) + R(4600));
    expect(flow.transactions?.map((t) => t.brlFromLog)).toEqual([false, true]);
  });

  it('uses each logged movement once', () => {
    const twice: SyncedMonthSavings = {
      ...oct,
      byDestination: [{ ...oct.byDestination[0], transactions: [usd('a', '2026-10-02', 98, 500), usd('b', '2026-10-03', 98, 500)] }],
    };
    const flow = walletMonthFlow(twice, ['wise'], [logged('x', 98, 522.01)]);
    expect(flow.transactions?.map((t) => t.brlFromLog)).toEqual([true, false]);
  });

  it('reais typed on a row (forTxId) replace its estimate, deposit or withdrawal', () => {
    const withOut: SyncedMonthSavings = {
      ...oct,
      byDestination: [{ ...oct.byDestination[0], transactions: [usd('a', '2026-10-02', 341, 1897.39), { ...usd('b', '2026-10-18', 185.33, 1072.09), type: 'withdrawal' as const }] }],
    };
    const pin = (id: string, txId: string, type: 'deposit' | 'withdrawal', reais: number) => ({ id, date: '2026-10-02', type, amount: R(reais), forTxId: txId });
    const flow = walletMonthFlow(withOut, ['wise'], [pin('p1', 'a', 'deposit', 1850), pin('p2', 'b', 'withdrawal', 1000)]);
    expect(flow.transactions?.map((t) => [t.amountBRL, t.brlFromLog])).toEqual([[R(1850), true], [R(1000), true]]);
    expect(flow.deposits).toBe(oct.depositsBRL + R(1850) - R(1897.39));
  });

  it('a row\'s typed reais are never matched to another transfer by amount', () => {
    const flow = walletMonthFlow(oct, ['wise'], [{ id: 'p', date: '2026-10-02', type: 'deposit', amount: R(9), nativeAmount: R(904), forTxId: 'gone' }]);
    expect(flow.transactions?.map((t) => t.brlFromLog)).toEqual([false, false]);
  });

  it('feeds goal progress the same corrected figure', () => {
    const wise: SavingGoal = { id: 'g-wise', name: 'Wise', color: '#10b981', linkedWalletIds: ['wise'], currency: 'USD' };
    const target: SavingsTarget = { id: 't', name: 'Reserva USD', color: '#10b981', targetAmount: R(10000), walletIds: ['g-wise'] };
    const row: MonthlySaving = {
      id: 'r', year: 2026, month: 10, goalId: 'g-wise', plannedAmount: 0,
      movements: [logged('x', 904, 4600), logged('y', 98, 522.01)],
    } as MonthlySaving;
    const progress = goalProgress(target, [wise], { '2026-10': oct }, [row], { year: 2026, month: 10 }, {});
    expect(progress.contributed).toBe(R(5122.01));
  });
});

describe('a savings period (statsStart)', () => {
  // A wedding paid from older savings: big withdrawals in March/April, then
  // regular saving from May. TODAY is 2026-09.
  const history = months(
    syncedMonth('2026-03', { 'inv-xp': R(-46000) }),
    syncedMonth('2026-04', { 'inv-xp': R(-2000) }),
    syncedMonth('2026-05', { 'inv-xp': R(1000) }),
    syncedMonth('2026-08', { 'inv-xp': R(2000) }),
  );
  const wallets = [linked('w-invest', 'inv-xp')];

  it('ignores every month before the period, deposits and withdrawals alike', () => {
    const all = goalProgress(target(), wallets, history, [], TODAY);
    const period = goalProgress(target(), wallets, history, [], TODAY, undefined, '2026-05');
    expect(all.contributed).toBe(R(-45000));
    expect(period.contributed).toBe(R(3000));
    expect(period.history.map((p) => p.month)).toEqual(['2026-05', '2026-08']);
  });

  it('shortens the pace window when the period started inside it', () => {
    // May..Sep = 5 months, not 6 — April isn't "nothing saved", it's out of scope.
    const p = goalProgress(target(), wallets, history, [], TODAY, undefined, '2026-05');
    expect(p.monthlyPace).toBe(R(600));
  });

  it('leaves the window alone when the period started before it', () => {
    const p = goalProgress(target(), wallets, history, [], TODAY, undefined, '2025-01');
    expect(p.monthlyPace).toBe(Math.round(R(1000) / PACE_WINDOW_MONTHS));
  });

  it('applies to the per-wallet split too', () => {
    const [w] = goalWalletTotals(target(), wallets, history, [], undefined, '2026-05');
    expect(w.contributed).toBe(R(3000));
  });
});

describe('walletMonthActual', () => {
  const entry = (goalId: string, movements: MonthlySaving['movements'], plannedAmount = R(500)): MonthlySaving => ({
    id: `s-${goalId}`, year: 2026, month: 11, goalId, plannedAmount, isPaid: false, movements,
  });

  it('reads a connected wallet from the sync even though actualAmount is empty', () => {
    // Regression: the Dashboard card read actualAmount and showed R$0 here.
    const res = walletMonthActual(linked('caixinha', 'mp-1'), entry('caixinha', undefined), syncedMonth('2026-11', { 'mp-1': R(2000) }));
    expect(res).toMatchObject({ fromSync: true, realized: R(2000) });
  });

  it('falls back to the log for an unconnected wallet, netting withdrawals', () => {
    const res = walletMonthActual(manual('wise'), entry('wise', [
      { id: 'a', date: '2026-11-02', type: 'deposit', amount: R(3000) },
      { id: 'b', date: '2026-11-09', type: 'withdrawal', amount: R(500) },
    ]), undefined);
    expect(res).toMatchObject({ fromSync: false, realized: R(2500), withdrawn: R(500) });
  });

  it('is null when nothing happened that month', () => {
    expect(walletMonthActual(linked('x', 'nu'), entry('x', undefined), undefined).realized).toBeNull();
  });
});
