import { buildExportPayload } from './exportImport';
import { snapshotStores } from '../store/backup';
import { t } from '../i18n';

// Client side of the dev server's /__backup endpoints (vite-backup/plugin.ts).
// The shapes below mirror vite-backup/backupFiles.ts; they are restated here
// because that module imports node:fs and must not end up in the browser bundle.

export type BackupKind = 'auto' | 'manual' | 'pre-restore';

export interface BackupInfo {
  name: string;
  kind: BackupKind;
  createdAt: string;
  transactions: number;
  size: number;
}

export type SaveResult =
  | { status: 'saved' | 'unchanged'; backup: BackupInfo }
  | { status: 'shrunk'; previous: number; current: number };

const ENDPOINT = '/__backup';

async function failure(res: Response): Promise<Error> {
  let detail = '';
  try {
    detail = ((await res.json()) as { error?: string }).error ?? '';
  } catch {
    // Not JSON — e.g. a static host answering 404 with HTML.
  }
  return new Error(detail || t('b-misc2.backupStatus', { status: res.status }));
}

export async function listServerBackups(): Promise<{ dir: string; backups: BackupInfo[] }> {
  const res = await fetch(ENDPOINT);
  if (!res.ok) throw await failure(res);
  return res.json();
}

export async function fetchServerBackup(name: string): Promise<unknown> {
  const res = await fetch(`${ENDPOINT}/${encodeURIComponent(name)}`);
  if (!res.ok) throw await failure(res);
  return res.json();
}

/** Removes one backup file from disk. */
export async function deleteServerBackup(name: string): Promise<void> {
  const res = await fetch(`${ENDPOINT}/${encodeURIComponent(name)}`, { method: 'DELETE' });
  if (!res.ok) throw await failure(res);
}

/** Writes the current contents of every store as a new backup on disk. */
export async function saveBackup(kind: BackupKind, force = false): Promise<SaveResult> {
  const body = JSON.stringify(buildExportPayload(snapshotStores()));
  const res = await fetch(`${ENDPOINT}?kind=${kind}${force ? '&force=1' : ''}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body,
  });
  // 409 is the data-loss guard answering, with a body worth reading.
  if (!res.ok && res.status !== 409) throw await failure(res);
  return res.json();
}
