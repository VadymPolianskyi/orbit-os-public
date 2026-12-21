import { beforeEach, describe, expect, it } from 'vitest';
import { getBackupStatus, recordOutcome, resetBackupStatus } from './backupStatus';

beforeEach(resetBackupStatus);

describe('backup status', () => {
  it('starts unknown', () => {
    expect(getBackupStatus()).toEqual({ health: 'unknown', lastConfirmedAt: null, lastSavedAt: null });
  });

  it('a saved backup confirms and stamps both times', () => {
    recordOutcome({ ok: true, saved: true }, 1000);
    expect(getBackupStatus()).toEqual({ health: 'ok', lastConfirmedAt: 1000, lastSavedAt: 1000 });
  });

  it('"unchanged" confirms without claiming a new file', () => {
    recordOutcome({ ok: true, saved: true }, 1000);
    recordOutcome({ ok: true, saved: false, reason: 'unchanged' }, 2000);
    expect(getBackupStatus()).toEqual({ health: 'ok', lastConfirmedAt: 2000, lastSavedAt: 1000 });
  });

  it('an empty state confirms nothing', () => {
    recordOutcome({ ok: true, saved: false, reason: 'empty' }, 3000);
    expect(getBackupStatus().health).toBe('unknown');
  });

  it('failures flip health but keep when it last worked', () => {
    recordOutcome({ ok: true, saved: true }, 1000);
    recordOutcome({ ok: false, kind: 'unavailable', message: 'x' }, 2000);
    expect(getBackupStatus()).toEqual({ health: 'unavailable', lastConfirmedAt: 1000, lastSavedAt: 1000 });
    recordOutcome({ ok: false, kind: 'error', message: 'x' });
    expect(getBackupStatus().health).toBe('error');
  });
});
