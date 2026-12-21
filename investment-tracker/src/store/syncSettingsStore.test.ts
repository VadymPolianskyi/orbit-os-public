// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { useSyncSettingsStore } from './syncSettingsStore';

const initial = useSyncSettingsStore.getState();
const receipt = (id: string) => ({ id, date: '2026-09-05', amountUSD: 100 });

describe('syncSettingsStore salary-receipt queue', () => {
  beforeEach(() => {
    localStorage.clear();
    useSyncSettingsStore.setState(initial, true);
  });

  it('queues several receipts without overwriting, and persists them', () => {
    const s = useSyncSettingsStore.getState();
    s.enqueueSalaryReceipt(receipt('a'));
    s.enqueueSalaryReceipt(receipt('b'));
    s.enqueueSalaryReceipt(receipt('a'));
    expect(useSyncSettingsStore.getState().pendingSalaryReceipts.map((r) => r.id)).toEqual(['a', 'b']);
    const stored = JSON.parse(localStorage.getItem('investment-sync-settings')!);
    expect(stored.state.pendingSalaryReceipts).toHaveLength(2);
    expect(stored.version).toBe(1);
  });

  it('removes processed receipts', () => {
    const s = useSyncSettingsStore.getState();
    s.enqueueSalaryReceipt(receipt('a'));
    s.enqueueSalaryReceipt(receipt('b'));
    s.removeSalaryReceipts(['a']);
    expect(useSyncSettingsStore.getState().pendingSalaryReceipts.map((r) => r.id)).toEqual(['b']);
  });

  it('migrates a v0 blob (target only, no queue) on rehydrate', async () => {
    localStorage.setItem(
      'investment-sync-settings',
      JSON.stringify({ state: { salarySyncTarget: { walletId: 'w', assetId: 'a' } }, version: 0 }),
    );
    await useSyncSettingsStore.persist.rehydrate();
    const s = useSyncSettingsStore.getState();
    expect(s.salarySyncTarget).toEqual({ walletId: 'w', assetId: 'a' });
    expect(s.pendingSalaryReceipts).toEqual([]);
  });
});
