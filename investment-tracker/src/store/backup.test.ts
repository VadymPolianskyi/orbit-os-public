// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { applyImport, snapshotStores } from './backup';
import { buildExportPayload, validateImport } from '../utils/exportImport';
import { useTransactionStore } from './transactionStore';
import { useAssetStore } from './assetStore';
import { useWalletStore } from './walletStore';
import { useIncomeStore } from './incomeStore';
import { useSnapshotStore } from './snapshotStore';
import { useStakingStore } from './stakingStore';
import { useSyncSettingsStore } from './syncSettingsStore';

const stores = [
  useTransactionStore, useAssetStore, useWalletStore, useIncomeStore,
  useSnapshotStore, useStakingStore, useSyncSettingsStore,
] as const;

type Resettable = { setState: (x: unknown, replace: true) => void; getInitialState: () => unknown };
const resetAll = () => {
  for (const s of stores) (s as unknown as Resettable).setState(s.getInitialState(), true);
};

beforeEach(() => {
  localStorage.clear();
  resetAll();
});

function seed() {
  const w = useWalletStore.getState().addWallet('IBKR');
  const a = useAssetStore.getState().addAsset('AAPL', 'Stock', 200);
  useTransactionStore.getState().addTransaction({
    date: '2026-09-01', transactionType: 'Buy', assetClass: 'Stock', walletId: w.id, assetId: a.id, amount: 1, rate: 190, currency: 'USD',
  });
  useIncomeStore.getState().addRecord({ month: '2026-08', amountUSD: 5000 });
  useSnapshotStore.getState().importSnapshots([{ id: 's1', date: '2026-08-31', assetClass: 'Stock', totalValueUSD: 190 }]);
  useStakingStore.getState().upsertPosition(a.id, { stakedAmount: 1, unlockDays: 0 });
  useSyncSettingsStore.getState().setSalarySyncTarget({ walletId: w.id, assetId: a.id });
  useSyncSettingsStore.getState().enqueueSalaryReceipt({ id: 'r1', date: '2026-09-05', amountUSD: 100 });
}

const fileFrom = () => JSON.parse(JSON.stringify(buildExportPayload(snapshotStores())));

describe('backup import applies to the stores', () => {
  it('restores every store after a full round trip', () => {
    seed();
    const before = snapshotStores();
    const file = fileFrom();
    resetAll();
    const result = validateImport(file);
    if (!result.ok) throw new Error(result.error);
    applyImport(result.data);
    expect(snapshotStores()).toEqual(before);
  });

  it('replaces (not appends to) existing data', () => {
    seed();
    const file = fileFrom();
    useWalletStore.getState().addWallet('Extra');
    useTransactionStore.getState().importTransactions(useTransactionStore.getState().transactions);
    const result = validateImport(file);
    if (!result.ok) throw new Error(result.error);
    applyImport(result.data);
    expect(useWalletStore.getState().wallets.map((w) => w.name)).toEqual(['IBKR']);
    expect(useTransactionStore.getState().transactions).toHaveLength(1);
  });

  it('leaves stores whose section is missing from the file untouched', () => {
    seed();
    const incomeBefore = useIncomeStore.getState().records;
    const syncBefore = useSyncSettingsStore.getState().salarySyncTarget;
    const result = validateImport({ transactions: [], assets: [], wallets: [] });
    if (!result.ok) throw new Error(result.error);
    applyImport(result.data);
    expect(useTransactionStore.getState().transactions).toEqual([]);
    expect(useIncomeStore.getState().records).toBe(incomeBefore);
    expect(useSyncSettingsStore.getState().salarySyncTarget).toBe(syncBefore);
  });

  it('persists imported data under the existing keys with version 1', () => {
    seed();
    const result = validateImport(fileFrom());
    if (!result.ok) throw new Error(result.error);
    resetAll();
    applyImport(result.data);
    for (const key of ['investment-transactions', 'investment-assets', 'investment-wallets', 'investment-income', 'investment-snapshots', 'investment-staking', 'investment-sync-settings']) {
      const stored = JSON.parse(localStorage.getItem(key)!);
      expect(stored.version, key).toBe(1);
    }
    expect(JSON.parse(localStorage.getItem('investment-transactions')!).state.transactions).toHaveLength(1);
  });
});

describe('store versions', () => {
  it('rehydrates an unversioned (v0) blob unchanged via the identity migrate', async () => {
    const wallets = [{ id: 'w', name: 'Old' }];
    localStorage.setItem('investment-wallets', JSON.stringify({ state: { wallets }, version: 0 }));
    await useWalletStore.persist.rehydrate();
    expect(useWalletStore.getState().wallets).toEqual(wallets);
    expect(JSON.parse(localStorage.getItem('investment-wallets')!).version).toBe(1);
  });
});
