// Talks to the dev server's /__backups endpoints (server/backupPlugin.ts).
// `fetch` is injectable so the failure handling is testable without a server.

export const BACKUP_ENDPOINT = '/__backups';
import { t } from '../i18n';

export interface ServerBackup {
  name: string;
  /** ISO timestamp. */
  at: string;
  entries: number;
  monthConfigs: number;
  bytes: number;
}

export type BackupOutcome =
  | { ok: true; saved: boolean; reason?: 'unchanged' | 'empty'; name?: string }
  | { ok: false; kind: 'unavailable' | 'error'; message: string };

type FetchLike = typeof fetch;

/**
 * "Unavailable" is its own outcome because it is the one the user must be told
 * about: the dev server is running without the backup endpoints (an old
 * vite.config.ts, e.g. after a code revert), so nothing is being saved. Vite's
 * SPA fallback answers unknown URLs with index.html, so a 200 is not proof — the
 * body has to be JSON.
 */
async function readJson(res: Response): Promise<{ json: unknown } | { unavailable: true }> {
  const type = res.headers.get('content-type') ?? '';
  if (!type.includes('json')) return { unavailable: true };
  try {
    return { json: await res.json() };
  } catch {
    return { unavailable: true };
  }
}

export async function postBackup(payload: unknown, fetchImpl: FetchLike = fetch, keepalive = false): Promise<BackupOutcome> {
  try {
    const res = await fetchImpl(BACKUP_ENDPOINT, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
      // keepalive requests are capped at ~64 KB by browsers; only use it for the
      // pagehide flush when the payload is small enough, otherwise the periodic
      // saves are what covers us.
      keepalive: keepalive && JSON.stringify(payload).length < 60_000,
    });
    const body = await readJson(res);
    if ('unavailable' in body) return { ok: false, kind: 'unavailable', message: t('bbackup.noEndpoint') };
    if (!res.ok) return { ok: false, kind: 'error', message: `HTTP ${res.status}` /* i18n-ignore */ };
    const j = body.json as { saved?: boolean; reason?: 'unchanged' | 'empty'; name?: string };
    return { ok: true, saved: !!j.saved, reason: j.reason, name: j.name };
  } catch (err) {
    return { ok: false, kind: 'unavailable', message: err instanceof Error ? err.message : t('bbackup.offline') };
  }
}

export async function listServerBackups(fetchImpl: FetchLike = fetch): Promise<ServerBackup[] | null> {
  try {
    const res = await fetchImpl(BACKUP_ENDPOINT);
    const body = await readJson(res);
    if ('unavailable' in body || !res.ok || !Array.isArray(body.json)) return null;
    return body.json as ServerBackup[];
  } catch {
    return null;
  }
}

/** One backup's export payload, or null when it can't be fetched. */
export async function fetchServerBackup(name: string, fetchImpl: FetchLike = fetch): Promise<unknown | null> {
  try {
    const res = await fetchImpl(`${BACKUP_ENDPOINT}/${encodeURIComponent(name)}`);
    const body = await readJson(res);
    return 'unavailable' in body || !res.ok ? null : body.json;
  } catch {
    return null;
  }
}
