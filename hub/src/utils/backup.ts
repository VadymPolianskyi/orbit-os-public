// The Google Drive backup's API (drive-backup/, /__drive) as the settings page sees it, and the
// small sums the page shows. The service decides everything; this only asks and displays.
export type BackupMode = 'off' | 'hours' | 'daily' | 'weekly';

export interface BackupPlan {
  mode: BackupMode;
  everyHours: number;
  at: string;
  weekday: number;
  timeZone: string;
  keepDays: number;
  keepAtLeast: number;
  keepMonthly: number;
  exclude: string[];
}
export interface BackupJob {
  kind: 'backup' | 'verify';
  phase: string;
  startedAt: number;
  done: number;
  total: number | null;
  speed: number | null;
  eta: number | null;
}
export interface BackupRun {
  kind: 'backup' | 'verify';
  trigger: 'schedule' | 'manual';
  startedAt: number;
  endedAt: number;
  status: 'ok' | 'failed' | 'cancelled';
  name?: string;
  bytes?: number;
  removed?: number;
  files?: number;
  error?: string;
  warning?: string;
}
export interface DriveFolder {
  id: string;
  name: string;
  link: string | null;
}
export interface BackupStatus {
  configured: boolean;
  redirectUri: string;
  connected: boolean;
  account: { email: string; name: string } | null;
  folder: DriveFolder | null;
  settings: BackupPlan;
  hasKey: boolean;
  keySaved: boolean;
  job: BackupJob | null;
  nextAt: number | null;
  retrying: boolean;
  history: BackupRun[];
  parts: { id: string; bytes: number; optional: boolean }[];
}
export interface BackupFile {
  name: string;
  bytes: number;
  at: number;
  verified: { at: number; files: number } | null;
}
export interface DriveSpace {
  limit?: number | null;
  usage?: number | null;
  error?: string;
}

export class BackupError extends Error {
  readonly code: string;
  constructor(code: string) {
    super(code);
    this.code = code;
  }
}

/** One call to the service. Throws BackupError with the service's code, or OFFLINE. */
export async function backupCall<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/__drive${path}`, {
      method,
      credentials: 'same-origin',
      headers: { Accept: 'application/json', ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new BackupError('NO_SERVICE');
  }
  const answer = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!res.ok || answer === null) throw new BackupError(answer?.error ?? 'NO_SERVICE');
  return answer;
}

export const lastBackup = (s: BackupStatus, ok = false) => s.history.find((h) => h.kind === 'backup' && (ok ? h.status === 'ok' : h.status !== 'cancelled')) ?? null;

/** Does the owner have to do something? Drives the dot on the account button. */
export function needsAttention(s: BackupStatus): boolean {
  if (!s.connected) return s.history.length > 0; // it used to work
  if (!s.keySaved) return true;
  return lastBackup(s)?.status === 'failed' && !s.retrying;
}

/** 0–100, or null while the total isn't known yet. */
export function percent(job: BackupJob): number | null {
  if (!job.total) return null;
  return Math.min(100, Math.round((job.done / job.total) * 100));
}

export function size(bytes: number): string {
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let n = bytes;
  let u = 0;
  while (n >= 1000 && u < units.length - 1) {
    n /= 1000;
    u += 1;
  }
  return `${n >= 100 || u === 0 ? Math.round(n) : n.toFixed(1)} ${units[u]}`;
}

/** About how many copies this plan keeps in Drive once it has run for a while; null = no limit. */
export function copiesKept(p: BackupPlan): number | null {
  if (p.keepDays === 0) return null;
  const perDay = p.mode === 'hours' ? 24 / p.everyHours : p.mode === 'daily' ? 1 : p.mode === 'weekly' ? 1 / 7 : 0;
  const recent = Math.max(p.keepAtLeast, Math.ceil(p.keepDays * perDay));
  return recent + Math.max(0, p.keepMonthly - Math.ceil(p.keepDays / 30));
}
