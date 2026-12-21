import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  KEEP_NEWEST,
  backupName,
  backupsToDelete,
  contentHash,
  listBackups,
  parseBackupName,
  readBackup,
  saveBackup,
  summarizePayload,
  type BackupInfo,
} from './backupStore.ts';

const payload = (entries: number, configs = 1, extra: Record<string, unknown> = {}) => ({
  version: 2,
  exportedAt: new Date().toISOString(),
  entries: Array.from({ length: entries }, (_, i) => ({ id: `e${i}` })),
  monthConfigs: Array.from({ length: configs }, (_, i) => ({ year: 2026, month: i + 1, plannedSalary: 1 })),
  ...extra,
});

const info = (day: string, time: string, entries: number, configs = 1): BackupInfo => {
  const name = `finance-${day}-${time}-e${entries}-m${configs}.json`;
  const parsed = parseBackupName(name)!;
  return { ...parsed, bytes: 1 };
};

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'financa-backups-'));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('names', () => {
  it('round-trips through backupName / parseBackupName', () => {
    const when = new Date(2026, 9, 13, 9, 18, 59);
    const name = backupName(when, { entries: 514, monthConfigs: 15 });
    expect(name).toBe('finance-20261013-091859-e514-m15.json');
    expect(parseBackupName(name)).toMatchObject({ name, entries: 514, monthConfigs: 15, at: when.toISOString() });
  });

  it('rejects anything that is not one of our files (path traversal included)', () => {
    for (const bad of ['../etc/passwd', 'finance-x.json', 'finance-20261013-091859-e1-m1.json/../x', '.tmp-1']) {
      expect(parseBackupName(bad)).toBeNull();
    }
  });
});

describe('summarizePayload', () => {
  it('needs entries and monthConfigs arrays', () => {
    expect(summarizePayload(payload(3, 2))).toEqual({ entries: 3, monthConfigs: 2 });
    expect(summarizePayload({ entries: [] })).toBeNull();
    expect(summarizePayload(null)).toBeNull();
    expect(summarizePayload([])).toBeNull();
  });
});

describe('contentHash', () => {
  it('ignores exportedAt but not data', () => {
    const a = payload(3);
    const b = { ...a, exportedAt: '1999-01-01T00:00:00.000Z' };
    expect(contentHash(a)).toBe(contentHash(b));
    expect(contentHash(a)).not.toBe(contentHash(payload(4)));
  });
});

describe('saveBackup', () => {
  it('writes a file that reads back identically', () => {
    const p = payload(5, 2);
    const r = saveBackup(dir, p, new Date(2026, 9, 13, 10, 0, 0));
    expect(r).toEqual({ saved: true, name: 'finance-20261013-100000-e5-m2.json' });
    expect(JSON.parse(readBackup(dir, 'finance-20261013-100000-e5-m2.json')!)).toEqual(p);
    expect(listBackups(dir)).toHaveLength(1);
  });

  it('never stores an empty state — a wipe must not become the newest backup', () => {
    expect(saveBackup(dir, payload(0, 0))).toEqual({ saved: false, reason: 'empty' });
    expect(listBackups(dir)).toHaveLength(0);
  });

  it('refuses things that are not an export', () => {
    expect(saveBackup(dir, { hello: 1 })).toEqual({ saved: false, reason: 'invalid' });
  });

  it('skips data identical to the newest file', () => {
    const p = payload(5);
    saveBackup(dir, p, new Date(2026, 9, 13, 10, 0, 0));
    expect(saveBackup(dir, { ...p, exportedAt: 'later' }, new Date(2026, 9, 13, 10, 5, 0))).toEqual({
      saved: false,
      reason: 'unchanged',
    });
    expect(listBackups(dir)).toHaveLength(1);
  });

  it('two different states in the same second do not overwrite each other', () => {
    const t = new Date(2026, 9, 13, 10, 0, 0);
    saveBackup(dir, payload(5, 1, { tag: 'a' }), t);
    saveBackup(dir, payload(5, 1, { tag: 'b' }), t);
    expect(listBackups(dir)).toHaveLength(2);
  });

  it('leaves no temp files behind and ignores strays when listing', () => {
    writeFileSync(join(dir, 'notes.txt'), 'x');
    saveBackup(dir, payload(5));
    expect(readdirSync(dir).filter((n) => n.startsWith('.tmp'))).toEqual([]);
    expect(listBackups(dir)).toHaveLength(1);
  });

  it('readBackup refuses names outside the pattern', () => {
    expect(readBackup(dir, '../../etc/passwd')).toBeNull();
  });
});

describe('backupsToDelete', () => {
  const now = new Date(2026, 9, 13, 12, 0, 0);

  it('deletes nothing while the history is short', () => {
    const all = [info('20261013', '100000', 500), info('20261012', '100000', 498)];
    expect(backupsToDelete(all, now)).toEqual([]);
  });

  it('keeps the newest KEEP_NEWEST', () => {
    const all: BackupInfo[] = [];
    for (let i = 0; i < KEEP_NEWEST + 20; i++) {
      all.push(info('20261013', `${String(Math.floor(i / 60)).padStart(2, '0')}${String(i % 60).padStart(2, '0')}00`, 100));
    }
    const del = new Set(backupsToDelete(all, now));
    const newest = [...all].sort((a, b) => b.at.localeCompare(a.at)).slice(0, KEEP_NEWEST);
    for (const b of newest) expect(del.has(b.name)).toBe(false);
  });

  it('a wipe cannot push the real data out: many near-empty snapshots after a full one', () => {
    const real = info('20261013', '091800', 514, 15);
    const all: BackupInfo[] = [real];
    // 200 tiny snapshots over later days, each newer than the real one
    for (let i = 0; i < 200; i++) {
      const d = new Date(2026, 9, 13, 9, 19, 0);
      d.setMinutes(d.getMinutes() + i);
      const day = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
      const t = `${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}00`;
      all.push(info(day, t, 46, 0));
    }
    expect(backupsToDelete(all, new Date(2026, 9, 14, 0, 0, 0))).not.toContain(real.name);
  });

  it('keeps each recent day’s fullest file, drops that day’s lesser ones beyond the newest window', () => {
    const all: BackupInfo[] = [];
    // 60 snapshots on an old day (past the newest-40 window by later ones)
    for (let i = 0; i < 60; i++) all.push(info('20260901', `10${String(i).padStart(2, '0')}00`, 100 + i));
    for (let i = 0; i < 45; i++) all.push(info('20261013', `09${String(i).padStart(2, '0')}00`, 500));
    const del = new Set(backupsToDelete(all, now));
    expect(del.has('finance-20260901-105900-e159-m1.json')).toBe(false); // that day's fullest
    expect(del.has('finance-20260901-100000-e100-m1.json')).toBe(true);
  });

  it('keeps the all-time fullest files even when they are older than the daily window', () => {
    const ancient = info('20250101', '100000', 900);
    const all = [ancient];
    for (let i = 0; i < 60; i++) all.push(info('20261013', `09${String(i).padStart(2, '0')}00`, 100 + i));
    expect(backupsToDelete(all, now)).not.toContain(ancient.name);
  });

  it('prunes on disk after saving', () => {
    for (let i = 0; i < KEEP_NEWEST + 15; i++) {
      saveBackup(dir, payload(10 + i, 1), new Date(2025, 0, 1, 0, i, 0));
    }
    const left = listBackups(dir);
    expect(left.length).toBeLessThan(KEEP_NEWEST + 15);
    expect(left.some((b) => b.entries === 10 + KEEP_NEWEST + 14)).toBe(true);
  });
});
