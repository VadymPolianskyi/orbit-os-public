// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';

const saveBackup = vi.fn();
const syncState = { state: 'synced' };
vi.mock('./backupClient', () => ({ saveBackup: (...a: unknown[]) => saveBackup(...a) }));
vi.mock('../sync/appSync', () => ({ SYNC_ENABLED: true, investmentSync: { getStatus: () => syncState } }));

import { runAutoBackup, guardApplies } from './autoBackupRunner';
import { useAutoBackupStatus } from '../store/autoBackupStatusStore';

describe('guardApplies', () => {
  it('is off only for a synced browser with sync enabled', () => {
    expect(guardApplies(true, 'synced')).toBe(false);
    expect(guardApplies(true, 'offline')).toBe(true);
    expect(guardApplies(true, 'saving')).toBe(true);
    expect(guardApplies(false, 'synced')).toBe(true);
  });
});

describe('runAutoBackup', () => {
  beforeEach(() => {
    saveBackup.mockReset();
    useAutoBackupStatus.setState({ shrunk: null, error: null });
  });

  // 2026-12-16: the newest backup on orbitos.live was the broken 2987-transaction state,
  // and every backup of the restored 2895 was refused, so backups stopped for good.
  it('a synced browser backs up the server data even when it has fewer transactions', async () => {
    syncState.state = 'synced';
    saveBackup.mockImplementation(async (_kind: string, force: boolean) =>
      force ? { status: 'saved', backup: { name: 'auto-x' } } : { status: 'shrunk', previous: 2987, current: 2895 });
    expect(await runAutoBackup()).toBe(true);
    expect(saveBackup).toHaveBeenCalledWith('auto', true);
    expect(useAutoBackupStatus.getState().shrunk).toBeNull();
  });

  it('an offline browser is still guarded', async () => {
    syncState.state = 'offline';
    saveBackup.mockResolvedValue({ status: 'shrunk', previous: 2987, current: 2895 });
    expect(await runAutoBackup()).toBe(false);
    expect(saveBackup).toHaveBeenCalledWith('auto', false);
    expect(useAutoBackupStatus.getState().shrunk).toEqual({ previous: 2987, current: 2895 });
  });
});
