import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  KEEP, listBackups, looksLikeDataLoss, namesToPrune, parseBackupName, readBackup, writeBackup, type BackupInfo,
} from './backupFiles';

let dir: string;
beforeEach(async () => { dir = await mkdtemp(path.join(tmpdir(), 'backup-test-')); });
afterEach(async () => { await rm(dir, { recursive: true, force: true }); });

const payload = (n: number, extra: Record<string, unknown> = {}, exportedAt = '2026-10-13T10:00:00.000Z') =>
  JSON.stringify({
    app: 'investment-tracker', exportedAt, version: 1,
    transactions: Array.from({ length: n }, (_, i) => ({ id: `t${i}` })), assets: [], wallets: [], ...extra,
  });

const at = (iso: string) => new Date(iso);

describe('writeBackup', () => {
  it('writes a named file and lists it', async () => {
    const r = await writeBackup(dir, payload(3), { kind: 'auto', now: at('2026-10-13T10:00:00Z') });
    expect(r.status).toBe('saved');
    const list = await listBackups(dir);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ kind: 'auto', createdAt: '2026-10-13T10:00:00Z', transactions: 3 });
    expect(await readBackup(dir, list[0].name)).toBe(payload(3));
  });

  it('leaves no temp file behind', async () => {
    await writeBackup(dir, payload(1), { kind: 'auto' });
    expect((await readdir(dir)).every((n) => !n.endsWith('.tmp'))).toBe(true);
  });

  it('skips a copy identical to the newest, whatever the export timestamp', async () => {
    await writeBackup(dir, payload(3, {}, '2026-10-13T10:00:00.000Z'), { kind: 'auto', now: at('2026-10-13T10:00:00Z') });
    const r = await writeBackup(dir, payload(3, {}, '2026-10-13T11:00:00.000Z'), { kind: 'auto', now: at('2026-10-13T11:00:00Z') });
    expect(r.status).toBe('unchanged');
    expect(await listBackups(dir)).toHaveLength(1);
  });

  it('writes again once the content differs', async () => {
    await writeBackup(dir, payload(3), { kind: 'auto', now: at('2026-10-13T10:00:00Z') });
    await writeBackup(dir, payload(4), { kind: 'auto', now: at('2026-10-13T10:10:00Z') });
    expect((await listBackups(dir)).map((b) => b.transactions)).toEqual([4, 3]);
  });

  it('refuses an automatic backup that looks like lost data, but not a forced or manual one', async () => {
    await writeBackup(dir, payload(100), { kind: 'auto', now: at('2026-10-13T10:00:00Z') });
    const refused = await writeBackup(dir, payload(20), { kind: 'auto', now: at('2026-10-13T10:10:00Z') });
    expect(refused).toEqual({ status: 'shrunk', previous: 100, current: 20 });
    expect(await listBackups(dir)).toHaveLength(1);

    const forced = await writeBackup(dir, payload(20), { kind: 'auto', force: true, now: at('2026-10-13T10:11:00Z') });
    expect(forced.status).toBe('saved');
    const manual = await writeBackup(dir, payload(5), { kind: 'manual', now: at('2026-10-13T10:12:00Z') });
    expect(manual.status).toBe('saved');
  });

  it('rejects bodies that are not an Investment Tracker export', async () => {
    await expect(writeBackup(dir, 'nope', { kind: 'auto' })).rejects.toThrow(/not valid JSON/);
    await expect(writeBackup(dir, JSON.stringify({ app: 'finance', transactions: [] }), { kind: 'auto' })).rejects.toThrow(/not an Investment Tracker/);
    await expect(writeBackup(dir, JSON.stringify({ app: 'investment-tracker', transactions: [] }), { kind: 'auto' })).rejects.toThrow(/not an Investment Tracker/);
    expect(await listBackups(dir)).toEqual([]);
  });
});

describe('readBackup', () => {
  it('only serves names the module wrote — no path traversal', async () => {
    await writeFile(path.join(dir, 'secret.json'), 'x');
    expect(await readBackup(dir, 'secret.json')).toBeNull();
    expect(await readBackup(dir, '../secret.json')).toBeNull();
    expect(await readBackup(dir, 'auto-20261013T100000Z-1tx-abcdef12.json')).toBeNull(); // valid name, no file
  });
});

describe('listBackups', () => {
  it('ignores files that are not backups and handles a missing directory', async () => {
    await writeFile(path.join(dir, 'notes.txt'), 'x');
    expect(await listBackups(dir)).toEqual([]);
    expect(await listBackups(path.join(dir, 'missing'))).toEqual([]);
  });
});

describe('looksLikeDataLoss', () => {
  it('flags a large drop only', () => {
    expect(looksLikeDataLoss(1000, 100)).toBe(true);
    expect(looksLikeDataLoss(2823, 2720)).toBe(true); // a fresh profile re-seeded from the import files
    expect(looksLikeDataLoss(1000, 991)).toBe(false); // a few deleted rows
    expect(looksLikeDataLoss(12, 3)).toBe(false); // fewer than 10 rows lost
    expect(looksLikeDataLoss(10, 20)).toBe(false); // growth
  });
});

describe('namesToPrune', () => {
  const info = (kind: BackupInfo['kind'], iso: string): BackupInfo => {
    const stamp = iso.replace(/[-:]/g, '');
    const name = `${kind}-${stamp}-1tx-abcdef12.json`;
    expect(parseBackupName(name)).not.toBeNull();
    return { name, kind, createdAt: iso, transactions: 1, size: 1 };
  };

  it('keeps everything under the limits', () => {
    expect(namesToPrune([info('auto', '2026-10-13T10:00:00Z')])).toEqual([]);
  });

  it('thins old automatic backups to one per day and drops anything past 90 days', () => {
    const recent = Array.from({ length: KEEP.auto }, (_, i) => info('auto', new Date(Date.UTC(2026, 9, 13, 12) - i * 60_000).toISOString().replace(/\.\d{3}/, '')));
    const old = [
      info('auto', '2026-10-10T20:00:00Z'), info('auto', '2026-10-10T08:00:00Z'), // same day
      info('auto', '2026-10-09T08:00:00Z'),
      info('auto', '2026-05-01T08:00:00Z'), // > 90 days older than the newest
    ];
    const doomed = namesToPrune([...recent, ...old]);
    expect(doomed).toEqual([old[1].name, old[3].name]);
  });

  it('caps manual and pre-restore backups independently', () => {
    const manual = Array.from({ length: KEEP.manual + 2 }, (_, i) => info('manual', `2026-10-${String(30 - i).padStart(2, '0')}T10:00:00Z`));
    const pre = Array.from({ length: KEEP['pre-restore'] + 1 }, (_, i) => info('pre-restore', `2026-09-${String(30 - i).padStart(2, '0')}T10:00:00Z`));
    const doomed = namesToPrune([...manual, ...pre]);
    expect(doomed).toEqual([...manual.slice(KEEP.manual), ...pre.slice(KEEP['pre-restore'])].map((b) => b.name));
  });
});
