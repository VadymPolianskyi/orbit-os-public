import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

// Disk backups of the app's data. The app keeps everything in browser storage,
// which a code revert, a cleared profile or a bad migration can empty without
// a trace — this is the copy that lives outside all of that, in a folder the
// app's own source code (and `git stash`/`reset`/`clean`) never touches.
//
// Pure fs helpers; the HTTP side is in backupPlugin.ts.

export const BACKUP_DIR_ENV = 'FINANCA_BACKUP_DIR';
export const MAX_BODY_BYTES = 25 * 1024 * 1024;

export function defaultBackupDir(): string {
  return process.env[BACKUP_DIR_ENV] || join(homedir(), '.financa-backups');
}

// finance-YYYYMMDD-HHMMSS-e<entries>-m<monthConfigs>.json — the counts are in the
// name so listing and pruning never have to parse a 200 KB file.
const NAME_RE = /^finance-(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})-e(\d+)-m(\d+)\.json$/;

export interface BackupInfo {
  name: string;
  /** ISO timestamp (the file name is local time). */
  at: string;
  entries: number;
  monthConfigs: number;
  bytes: number;
}

export interface BackupPayloadSummary {
  entries: number;
  monthConfigs: number;
}

/** Shallow shape check of an export payload; null when it isn't one. */
export function summarizePayload(body: unknown): BackupPayloadSummary | null {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return null;
  const { entries, monthConfigs } = body as Record<string, unknown>;
  if (!Array.isArray(entries) || !Array.isArray(monthConfigs)) return null;
  return { entries: entries.length, monthConfigs: monthConfigs.length };
}

/** Hash of the data, ignoring when it was exported — equal data must not pile up files. */
export function contentHash(payload: unknown): string {
  const rest: Record<string, unknown> = { ...(payload as Record<string, unknown>) };
  delete rest.exportedAt;
  return createHash('sha256').update(JSON.stringify(rest)).digest('hex');
}

function pad(n: number, w = 2): string {
  return String(n).padStart(w, '0');
}

export function backupName(now: Date, s: BackupPayloadSummary): string {
  const date = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`;
  const time = `${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
  return `finance-${date}-${time}-e${s.entries}-m${s.monthConfigs}.json`;
}

export function parseBackupName(name: string): Omit<BackupInfo, 'bytes'> | null {
  const m = NAME_RE.exec(name);
  if (!m) return null;
  const [, y, mo, d, h, mi, s, entries, configs] = m;
  const at = new Date(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(s));
  return { name, at: at.toISOString(), entries: Number(entries), monthConfigs: Number(configs) };
}

export function isBackupName(name: string): boolean {
  return NAME_RE.test(name);
}

export function listBackups(dir: string): BackupInfo[] {
  if (!existsSync(dir)) return [];
  const out: BackupInfo[] = [];
  for (const name of readdirSync(dir)) {
    const info = parseBackupName(name);
    if (!info) continue;
    try {
      out.push({ ...info, bytes: statSync(join(dir, name)).size });
    } catch {
      // vanished between readdir and stat
    }
  }
  return out.sort((a, b) => b.at.localeCompare(a.at) || b.name.localeCompare(a.name));
}

export function readBackup(dir: string, name: string): string | null {
  if (!isBackupName(name)) return null; // also what keeps `../` out of the path
  try {
    return readFileSync(join(dir, name), 'utf8');
  } catch {
    return null;
  }
}

export const KEEP_NEWEST = 40;
export const KEEP_DAILY_FOR_DAYS = 120;
export const KEEP_LARGEST = 3;

/**
 * Which files to delete. What it keeps:
 *  - the newest KEEP_NEWEST — the recent history;
 *  - for each of the last KEEP_DAILY_FOR_DAYS days, that day's fullest file;
 *  - the KEEP_LARGEST fullest files ever.
 * The last two are the point. Pruning by recency alone would let a wipe push
 * the good copies out: a few dozen near-empty snapshots in a row and the real
 * data would be the oldest thing in the folder. "Fullest" beats "newest" for
 * exactly that reason.
 */
export function backupsToDelete(all: BackupInfo[], now: Date = new Date()): string[] {
  const keep = new Set<string>();
  const newestFirst = [...all].sort((a, b) => b.at.localeCompare(a.at) || b.name.localeCompare(a.name));
  newestFirst.slice(0, KEEP_NEWEST).forEach((b) => keep.add(b.name));

  const fuller = (a: BackupInfo, b: BackupInfo) =>
    b.entries - a.entries || b.monthConfigs - a.monthConfigs || b.at.localeCompare(a.at) || b.name.localeCompare(a.name);

  const cutoff = now.getTime() - KEEP_DAILY_FOR_DAYS * 24 * 60 * 60 * 1000;
  const byDay = new Map<string, BackupInfo>();
  for (const b of all) {
    if (new Date(b.at).getTime() < cutoff) continue;
    const day = b.name.slice(8, 16); // YYYYMMDD, local
    const best = byDay.get(day);
    if (!best || fuller(b, best) < 0) byDay.set(day, b);
  }
  byDay.forEach((b) => keep.add(b.name));

  [...all].sort(fuller).slice(0, KEEP_LARGEST).forEach((b) => keep.add(b.name));

  return all.filter((b) => !keep.has(b.name)).map((b) => b.name);
}

export type SaveResult =
  | { saved: true; name: string }
  | { saved: false; reason: 'unchanged' | 'empty' | 'invalid' };

/**
 * Writes one backup file (atomically: a crash mid-write can't leave a torn
 * file that looks like the newest backup), then prunes. Declines an empty
 * state — there is nothing to protect in it, and it must never be what a
 * restore offers — and data identical to the newest file.
 */
export function saveBackup(dir: string, payload: unknown, now: Date = new Date()): SaveResult {
  const summary = summarizePayload(payload);
  if (!summary) return { saved: false, reason: 'invalid' };
  if (summary.entries === 0 && summary.monthConfigs === 0) return { saved: false, reason: 'empty' };

  mkdirSync(dir, { recursive: true, mode: 0o700 });

  const newest = listBackups(dir)[0];
  if (newest) {
    const prev = readBackup(dir, newest.name);
    if (prev !== null) {
      try {
        if (contentHash(JSON.parse(prev)) === contentHash(payload)) return { saved: false, reason: 'unchanged' };
      } catch {
        // an unreadable newest file never blocks a fresh one
      }
    }
  }

  // Same-second collision: move to the next free second rather than overwrite.
  let when = new Date(now.getTime());
  let name = backupName(when, summary);
  while (existsSync(join(dir, name))) {
    when = new Date(when.getTime() + 1000);
    name = backupName(when, summary);
  }

  const tmp = join(dir, `.tmp-${process.pid}-${Date.now()}`);
  writeFileSync(tmp, JSON.stringify(payload), { mode: 0o600 });
  renameSync(tmp, join(dir, name));

  for (const old of backupsToDelete(listBackups(dir), now)) {
    try {
      unlinkSync(join(dir, old));
    } catch {
      // already gone
    }
  }
  return { saved: true, name };
}
