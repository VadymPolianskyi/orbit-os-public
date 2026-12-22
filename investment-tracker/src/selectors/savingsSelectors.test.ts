import { describe, it, expect } from 'vitest';
import { brlRateSeries, monthlySavingsContributions } from './savingsSelectors';
import { LAND_TOTAL_BRL } from '../utils/land';
import type { AssetDef, Transaction, TransactionType, Wallet } from '../types';

const BRL: AssetDef = { id: 'brl', symbol: 'BRL', assetClass: 'Cash' };
const USD: AssetDef = { id: 'usd', symbol: 'USD', assetClass: 'Cash' };
const BTC: AssetDef = { id: 'btc', symbol: 'BTC', assetClass: 'Crypto' };
const LAND: AssetDef = { id: 'plot', symbol: 'Plot', assetClass: 'Land' };
const ASSETS = [BRL, USD, BTC, LAND];
const WALLETS: Wallet[] = [{ id: 'xp', name: 'XP' }, { id: 'wise', name: 'Wise' }];

let n = 0;
function t(date: string, transactionType: TransactionType, assetId: string, amount: number, rate: number, walletId = 'xp', note?: string): Transaction {
  const asset = ASSETS.find((a) => a.id === assetId)!;
  return { id: `s${n++}`, date, transactionType, assetClass: asset.assetClass, walletId, assetId, amount, rate, currency: 'USD', note };
}

describe('brlRateSeries', () => {
  it('collects BRL rates only, sorted by date, skipping zero rates', () => {
    const txns = [
      t('2026-03-01', 'Deposit', 'brl', 100, 0.2),
      t('2026-01-01', 'Deposit', 'brl', 100, 0.18),
      t('2026-02-01', 'Deposit', 'brl', 100, 0),
      t('2026-02-01', 'Deposit', 'usd', 100, 1),
    ];
    expect(brlRateSeries(txns, ASSETS)).toEqual([['2026-01-01', 0.18], ['2026-03-01', 0.2]]);
  });
});

describe('monthlySavingsContributions', () => {
  it('counts only Deposit/Withdraw, per month, in USD and BRL', () => {
    const txns = [
      t('2026-01-10', 'Deposit', 'brl', 1000, 0.2), // BRL amount used verbatim
      t('2026-01-20', 'Buy', 'btc', 0.01, 50_000), // internal move, not saving
      t('2026-01-25', 'Withdraw', 'brl', 200, 0.2),
      t('2026-02-05', 'Deposit', 'usd', 100, 1, 'wise'),
    ];
    const [jan, feb] = monthlySavingsContributions(txns, ASSETS, WALLETS, 0.19);
    expect(jan.month).toBe('2026-01');
    expect(jan.depositsBRL).toBeCloseTo(1000, 6);
    expect(jan.withdrawalsBRL).toBeCloseTo(200, 6);
    expect(jan.netBRL).toBeCloseTo(800, 6);
    expect(jan.netUSD).toBeCloseTo(160, 6);
    // USD deposit converted at the BRL rate recorded on/before its date (0.2), not the live one.
    expect(feb.depositsUSD).toBeCloseTo(100, 6);
    expect(feb.depositsBRL).toBeCloseTo(500, 6);
    expect(feb.byDestination).toEqual([expect.objectContaining({ walletId: 'wise', wallet: 'Wise', assetClass: 'Cash' })]);
  });

  it('uses the earliest known rate before the first BRL record, and the live rate with no records at all', () => {
    const early = monthlySavingsContributions(
      [t('2025-12-01', 'Deposit', 'usd', 100, 1), t('2026-01-01', 'Deposit', 'brl', 10, 0.25)],
      ASSETS, WALLETS, 0.19,
    );
    expect(early[0].depositsBRL).toBeCloseTo(400, 6);
    const none = monthlySavingsContributions([t('2025-12-01', 'Deposit', 'usd', 95, 1)], ASSETS, WALLETS, 0.19);
    expect(none[0].depositsBRL).toBeCloseTo(500, 6);
  });

  it('excludes salary synced in from Finance', () => {
    const txns = [
      t('2026-01-05', 'Deposit', 'usd', 3000, 1, 'wise', 'Salary synced from Finance (salary-receipt:abc)'),
      t('2026-01-06', 'Deposit', 'usd', 500, 1, 'wise'),
    ];
    const [jan] = monthlySavingsContributions(txns, ASSETS, WALLETS, 0.2);
    expect(jan.depositsUSD).toBeCloseTo(500, 6);
  });

  it('sorts destinations by deposits, largest first, and months chronologically', () => {
    const txns = [
      t('2026-02-01', 'Deposit', 'usd', 10, 1, 'xp'),
      t('2026-01-01', 'Deposit', 'usd', 10, 1, 'xp'),
      t('2026-01-02', 'Deposit', 'usd', 50, 1, 'wise'),
    ];
    const res = monthlySavingsContributions(txns, ASSETS, WALLETS, 0.2);
    expect(res.map((m) => m.month)).toEqual(['2026-01', '2026-02']);
    expect(res[0].byDestination.map((d) => d.walletId)).toEqual(['wise', 'xp']);
  });
});

describe('caixinhas', () => {
  it('reports a caixinha as its own destination, under the id it had as a wallet', () => {
    const wallets: Wallet[] = [{ id: 'nu', name: 'NuBank', caixinhas: [{ id: 'wallet-20', name: 'Carro' }] }];
    const txns = [
      { ...t('2026-03-01', 'Deposit', 'brl', 500, 0.2, 'nu'), caixinhaId: 'wallet-20' },
      t('2026-03-02', 'Deposit', 'brl', 300, 0.2, 'nu'),
    ];
    const [mar] = monthlySavingsContributions(txns, ASSETS, wallets, 0.2);
    const byId = Object.fromEntries(mar.byDestination.map((d) => [d.walletId, d]));
    expect(byId['wallet-20'].wallet).toBe('NuBank · Carro');
    expect(byId['wallet-20'].depositsBRL).toBeCloseTo(500, 6);
    expect(byId['nu'].wallet).toBe('NuBank');
    expect(byId['nu'].depositsBRL).toBeCloseTo(300, 6);
    expect(mar.depositsBRL).toBeCloseTo(800, 6); // the month's total is the wallet's, unsplit
  });
});

describe('destination transactions', () => {
  it('lists the deposits and withdrawals behind a destination, oldest first, in BRL', () => {
    const txns = [
      t('2026-10-20', 'Withdraw', 'brl', 500, 0.2, 'xp', 'emergência'),
      t('2026-10-05', 'Deposit', 'brl', 500, 0.2),
      t('2026-10-06', 'Buy', 'btc', 0.01, 50_000), // not a contribution, not listed
    ];
    const [oct] = monthlySavingsContributions(txns, ASSETS, WALLETS, 0.19);
    const xp = oct.byDestination.find((d) => d.walletId === 'xp' && d.assetClass === 'Cash')!;
    expect(xp.netBRL).toBeCloseTo(0, 6);
    expect(xp.transactions.map((x) => [x.date, x.type, x.amountBRL, x.note])).toEqual([
      ['2026-10-05', 'deposit', 500, undefined],
      ['2026-10-20', 'withdrawal', 500, 'emergência'],
    ]);
  });
});

describe('foreign-currency transactions', () => {
  it('carry their currency and native amount, BRL ones do not', () => {
    const txns = [
      t('2026-10-01', 'Deposit', 'brl', 100, 0.2),
      t('2026-10-05', 'Deposit', 'usd', 904, 1, 'wise'),
    ];
    const [oct] = monthlySavingsContributions(txns, ASSETS, WALLETS, 0.19);
    const wise = oct.byDestination.find((d) => d.walletId === 'wise')!;
    expect(wise.transactions[0]).toMatchObject({ currency: 'USD', nativeAmount: 904 });
    const xp = oct.byDestination.find((d) => d.walletId === 'xp')!;
    expect(xp.transactions[0].currency).toBeUndefined();
  });
});

describe('land instalments', () => {
  it('report the exact reais paid, whatever rate the instalment was booked at', () => {
    const txns = [
      t('2026-03-01', 'Deposit', 'brl', 100, 0.2),
      // R$700 of the plot, booked at a dollar rate that differs from the series' 0.2.
      t('2026-03-10', 'Deposit', 'plot', 700 / LAND_TOTAL_BRL, LAND_TOTAL_BRL * 0.187, 'land'),
    ];
    const [mar] = monthlySavingsContributions(txns, ASSETS, [...WALLETS, { id: 'land', name: 'Land' }], 0.19);
    const land = mar.byDestination.find((d) => d.walletId === 'land')!;
    expect(land.netBRL).toBeCloseTo(700, 6);
    expect(land.transactions[0].amountBRL).toBeCloseTo(700, 6);
    expect(land.transactions[0].nativeAmount).toBeUndefined();
    expect(mar.depositsBRL).toBeCloseTo(800, 6);
  });
});
