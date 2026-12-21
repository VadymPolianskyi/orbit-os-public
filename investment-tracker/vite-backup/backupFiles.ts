import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, rename, stat, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';

// Backup files on disk. The app keeps its data in the browser's localStorage,
// which a profile reset, "clear site data" or a corrupted store takes away
// together with anything else kept in that browser — so the only copy worth
// having lives outside it. The dev server (which this app always runs under)
// is the one thing that can write to disk.

export const BACKUP_KINDS = ['auto', 'manual', 'pre-restore'] as const;
export type BackupKind = (typeof BACKUP_KINDS)[number];

export interface BackupInfo {
  name: string;
  kind: BackupKind;
  /** ISO timestamp taken from the file name. */
  createdAt: string;
  transactions: number;
  size: number;
}

export type WriteResult =
  | { status: 'saved'; backup: BackupInfo }
  /** Identical to the newest backup already on disk — nothing written. */
  | { status: 'unchanged'; backup: BackupInfo }
  /** Refused: far fewer transactions than the newest backup (see `looksLikeDataLoss`). */
  | { status: 'shrunk'; previous: number; current: number };

// kind-YYYYMMDDTHHMMSSZ-<transactions>tx-<8 hex of content hash>.json
// Everything the listing and the guards need is in the name, so neither has
// to open multi-megabyte files. The pattern doubles as the allow-list that
// keeps a request from naming any other file.
const NAME_RE = /^(auto|manual|pre-restore)-(\d{8}T\d{6}Z)-(\d+)tx-([0-9a-f]{8})\.json$/;

/** How many of each kind survive pruning, newest first. */
export const KEEP = { auto: 48, manual: 20, 'pre-restore': 10 } as const;
/** Beyond the newest `KEEP.auto`, one auto backup per day is kept this long. */
export const KEEP_DAILY_DAYS = 90;

const compactStamp = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

function isoFromStamp(s: string): string {
  return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}T${s.slice(9, 11)}:${s.slice(11, 13)}:${s.slice(13, 15)}Z`;
}

export function parseBackupName(name: string): Omit<BackupInfo, 'size'> | null {
  const m = NAME_RE.exec(name);
  if (!m) return null;
  return { name, kind: m[1] as BackupKind, createdAt: isoFromStamp(m[2]), transactions: Number(m[3]) };
}

const hashOf = (name: string) => NAME_RE.exec(name)?.[4] ?? '';

export function isBackupName(name: string): boolean {
  return NAME_RE.test(name);
}

/**
 * True when `current` transactions is a drop big enough to suggest the browser
 * lost its data (cleared storage; a failed rehydrate re-seeding from the import
 * files, which brings back history but not what was entered since) rather than
 * the user deleting a few rows. The re-seed case is only a few percent short,
 * so this is an absolute count, not a ratio. Writing that state as a new backup
 * is harmless on its own, but it is the state the app would then keep saving
 * over and over — so the caller pauses and asks first; a deliberate bulk delete
 * costs one "Back up anyway" click.
 */
export function looksLikeDataLoss(previous: number, current: number): boolean {
  return previous - current >= 10;
}

export async function listBackups(dir: string): Promise<BackupInfo[]> {
  let names: string[];
  try {
    names = await readdir(dir);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw err;
  }
  const out: BackupInfo[] = [];
  for (const name of names) {
    const parsed = parseBackupName(name);
    if (!parsed) continue;
    try {
      out.push({ ...parsed, size: (await stat(path.join(dir, name))).size });
    } catch {
      // Removed between readdir and stat (a concurrent prune) — not listed.
    }
  }
  // Newest first; the name breaks ties between two writes in the same second.
  return out.sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.name.localeCompare(a.name));
}

/** The names a prune would delete. Pure, so the retention policy is testable. */
export function namesToPrune(backups: BackupInfo[]): string[] {
  const doomed: string[] = [];
  for (const kind of BACKUP_KINDS) {
    const ofKind = backups.filter((b) => b.kind === kind); // already newest first
    const rest = ofKind.slice(KEEP[kind]);
    if (kind !== 'auto') {
      doomed.push(...rest.map((b) => b.name));
      continue;
    }
    // Older auto backups thin out to the newest one of each day.
    const seenDays = new Set<string>();
    const newest = ofKind[0] ? Date.parse(ofKind[0].createdAt) : 0;
    for (const b of rest) {
      const day = b.createdAt.slice(0, 10);
      const ageDays = (newest - Date.parse(b.createdAt)) / 86_400_000;
      if (ageDays <= KEEP_DAILY_DAYS && !seenDays.has(day)) seenDays.add(day);
      else doomed.push(b.name);
    }
  }
  return doomed;
}

async function prune(dir: string): Promise<void> {
  for (const name of namesToPrune(await listBackups(dir))) {
    await unlink(path.join(dir, name)).catch(() => {});
  }
}

/** Throws a short message when `text` is not a usable Investment Tracker export. */
function parsePayload(text: string): { transactions: number; fingerprint: string } {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error('Backup body is not valid JSON.');
  }
  const o = json as Record<string, unknown> | null;
  if (!o || typeof o !== 'object' || o.app !== 'investment-tracker'
    || !Array.isArray(o.transactions) || !Array.isArray(o.assets) || !Array.isArray(o.wallets)) {
    throw new Error('Backup body is not an Investment Tracker export.');
  }
  // The timestamp changes on every export; the content is what identifies a backup.
  const { exportedAt: _ignored, ...content } = o;
  void _ignored;
  const fingerprint = createHash('sha256').update(JSON.stringify(content)).digest('hex').slice(0, 8);
  return { transactions: o.transactions.length, fingerprint };
}

export interface WriteOptions {
  kind: BackupKind;
  /** Skip the data-loss guard (the user chose to back up the smaller data). */
  force?: boolean;
  now?: Date;
}

export async function writeBackup(dir: string, text: string, opts: WriteOptions): Promise<WriteResult> {
  const { transactions, fingerprint } = parsePayload(text);
  await mkdir(dir, { recursive: true });

  const existing = await listBackups(dir);
  const newest = existing[0];
  if (newest && hashOf(newest.name) === fingerprint) return { status: 'unchanged', backup: newest };

  // Guards the *automatic* path only: an explicit backup (manual, or the safety
  // copy taken before a restore) is something the user asked for.
  if (opts.kind === 'auto' && !opts.force && newest && looksLikeDataLoss(newest.transactions, transactions)) {
    return { status: 'shrunk', previous: newest.transactions, current: transactions };
  }

  const now = opts.now ?? new Date();
  const name = `${opts.kind}-${compactStamp(now)}-${transactions}tx-${fingerprint}.json`;
  const final = path.join(dir, name);
  // Write beside, then rename: a crash mid-write leaves a stray temp file,
  // never a truncated backup that looks valid.
  const tmp = path.join(dir, `.${name}.tmp`);
  await writeFile(tmp, text, 'utf8');
  await rename(tmp, final);
  await prune(dir);
  return { status: 'saved', backup: { ...parseBackupName(name)!, size: Buffer.byteLength(text) } };
}

/** Contents of one backup, or null if the name isn't a backup this module wrote. */
export async function readBackup(dir: string, name: string): Promise<string | null> {
  if (!isBackupName(name)) return null;
  try {
    return await readFile(path.join(dir, name), 'utf8');
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw err;
  }
}

/**
 * Deletes one backup. False when the name isn't a backup this module wrote or
 * the file is already gone, so nothing else in the folder can be named.
 */
export async function deleteBackup(dir: string, name: string): Promise<boolean> {
  if (!isBackupName(name)) return false;
  try {
    await unlink(path.join(dir, name));
    return true;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return false;
    throw err;
  }
}
