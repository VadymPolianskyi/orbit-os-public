// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { useWalletStore } from './walletStore';
import { useTransactionStore } from './transactionStore';
import { applyImport } from './backup';
import { foldCaixinhaWalletsMigration } from '../migrations/foldCaixinhaWallets';
import { assetHoldings } from '../selectors/portfolioSelectors';
import { caixinhaKeyOf } from '../utils/caixinhas';
import type { AssetDef, Transaction } from '../types';

type Resettable = { setState: (x: unknown, replace: true) => void; getInitialState: () => unknown };
beforeEach(() => {
  localStorage.clear();
  for (const s of [useWalletStore, useTransactionStore]) (s as unknown as Resettable).setState(s.getInitialState(), true);
});

const BRL: AssetDef = { id: 'brl', symbol: 'BRL', assetClass: 'Cash', currentPrice: 0.2 };
const dep = (id: string, walletId: string, amount: number, caixinhaId?: string): Transaction => ({
  id, date: '2026-01-01', transactionType: 'Deposit', assetClass: 'Cash', walletId, caixinhaId,
  assetId: 'brl', amount, rate: 0.2, currency: 'BRL',
});

describe('wallet caixinha actions', () => {
  it('adds, renames and removes a caixinha inside a wallet', () => {
    const w = useWalletStore.getState().addWallet('NuBank');
    const car = useWalletStore.getState().addCaixinha(w.id, '  Car ')!;
    expect(car.name).toBe('Car');
    expect(useWalletStore.getState().wallets).toHaveLength(1); // not a second wallet

    useWalletStore.getState().renameCaixinha(w.id, car.id, 'Carro');
    expect(useWalletStore.getState().wallets[0].caixinhas).toEqual([{ id: car.id, name: 'Carro' }]);

    useWalletStore.getState().removeCaixinha(w.id, car.id);
    expect(useWalletStore.getState().wallets[0].caixinhas).toEqual([]);
  });

  it('refuses a blank, duplicate (any case) or unknown-wallet caixinha', () => {
    const w = useWalletStore.getState().addWallet('NuBank');
    useWalletStore.getState().addCaixinha(w.id, 'Car');
    expect(useWalletStore.getState().addCaixinha(w.id, 'car')).toBeUndefined();
    expect(useWalletStore.getState().addCaixinha(w.id, '   ')).toBeUndefined();
    expect(useWalletStore.getState().addCaixinha('nope', 'Car')).toBeUndefined();
    expect(useWalletStore.getState().wallets[0].caixinhas).toHaveLength(1);
  });

  it('clearCaixinha returns its transactions to the main balance without touching the rest', () => {
    useTransactionStore.setState({ transactions: [dep('a', 'n', 100, 'car'), dep('b', 'n', 50, 'other'), dep('c', 'n', 10)] });
    useTransactionStore.getState().clearCaixinha('n', 'car');
    const [a, b, c] = useTransactionStore.getState().transactions;
    expect('caixinhaId' in a).toBe(false);
    expect(b.caixinhaId).toBe('other');
    expect(c.caixinhaId).toBeUndefined();
  });
});

describe('a caixinha is part of its wallet, not a wallet', () => {
  it('wallet-level holdings count caixinha money; the split by caixinha adds up to them', () => {
    const wallet = { id: 'n', name: 'NuBank', caixinhas: [{ id: 'car', name: 'Car' }, { id: 'wed', name: 'Wedding' }] };
    const txns = [dep('a', 'n', 1000), dep('b', 'n', 400, 'car'), dep('c', 'n', 600, 'wed')];

    const whole = assetHoldings(txns.filter((t) => t.walletId === 'n'), [BRL]).reduce((s, h) => s + h.currentValue, 0);
    const parts = ['', 'car', 'wed'].map((key) =>
      assetHoldings(txns.filter((t) => caixinhaKeyOf(t, wallet) === key), [BRL]).reduce((s, h) => s + h.currentValue, 0)
    );

    expect(whole).toBeCloseTo(2000 * 0.2, 6);
    expect(parts).toEqual([200, 80, 120].map((v) => expect.closeTo(v, 6)));
    expect(parts.reduce((s, v) => s + v, 0)).toBeCloseTo(whole, 6);
  });

  it('a caixinha transfer (Rebalance pair inside the wallet) leaves the wallet total unchanged', () => {
    const wallet = { id: 'n', name: 'NuBank', caixinhas: [{ id: 'car', name: 'Car' }] };
    const base = dep('a', 'n', 1000);
    const out: Transaction = { ...dep('o', 'n', 300), transactionType: 'Rebalance-Out', linkGroupId: 'g' };
    const inn: Transaction = { ...dep('i', 'n', 300, 'car'), transactionType: 'Rebalance-In', linkGroupId: 'g' };
    const txns = [base, out, inn];

    const total = assetHoldings(txns, [BRL]).reduce((s, h) => s + h.currentValue, 0);
    const main = assetHoldings(txns.filter((t) => caixinhaKeyOf(t, wallet) === ''), [BRL]).reduce((s, h) => s + h.currentValue, 0);
    const car = assetHoldings(txns.filter((t) => caixinhaKeyOf(t, wallet) === 'car'), [BRL]).reduce((s, h) => s + h.currentValue, 0);
    expect(total).toBeCloseTo(200, 6);
    expect(main).toBeCloseTo(140, 6);
    expect(car).toBeCloseTo(60, 6);
  });
});

describe('legacy data', () => {
  const legacyWallets = [
    { id: 'wallet-19', name: 'NuBank' },
    { id: 'wallet-20', name: 'NuBank (Carro)', parentId: 'wallet-19' },
  ];

  it('boot migration folds stored sub-wallets once and sets its flag', () => {
    localStorage.setItem('investment-wallets', JSON.stringify({ state: { wallets: legacyWallets }, version: 1 }));
    localStorage.setItem('investment-transactions', JSON.stringify({ state: { transactions: [dep('x', 'wallet-20', 100)] }, version: 1 }));

    foldCaixinhaWalletsMigration();

    const wallets = JSON.parse(localStorage.getItem('investment-wallets')!).state.wallets;
    const txns = JSON.parse(localStorage.getItem('investment-transactions')!).state.transactions;
    expect(wallets).toEqual([{ id: 'wallet-19', name: 'NuBank', caixinhas: [{ id: 'wallet-20', name: 'Carro' }] }]);
    expect(txns[0]).toMatchObject({ walletId: 'wallet-19', caixinhaId: 'wallet-20' });
    expect(localStorage.getItem('migration:foldCaixinhaWallets:v1')).toBe('1');

    foldCaixinhaWalletsMigration(); // second run: no-op
    expect(JSON.parse(localStorage.getItem('investment-wallets')!).state.wallets).toEqual(wallets);
  });

  it('boot migration waits (and does not set its flag) until the stores exist', () => {
    localStorage.clear(); // resetting the stores above wrote their empty state back
    foldCaixinhaWalletsMigration();
    expect(localStorage.getItem('migration:foldCaixinhaWallets:v1')).toBeNull();
  });

  it('importing an old backup folds its sub-wallets instead of restoring them', () => {
    applyImport({ transactions: [dep('x', 'wallet-20', 100)], assets: [BRL], wallets: legacyWallets });
    expect(useWalletStore.getState().wallets.map((w) => w.id)).toEqual(['wallet-19']);
    expect(useWalletStore.getState().wallets[0].caixinhas).toEqual([{ id: 'wallet-20', name: 'Carro' }]);
    expect(useTransactionStore.getState().transactions[0]).toMatchObject({ walletId: 'wallet-19', caixinhaId: 'wallet-20' });
  });
});
