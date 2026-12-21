import type { AppId } from '../types';

/** A quick action's `orbit:open` that may not have reached its app yet. */
export interface PendingOpen {
  app: AppId;
  path: string; // as sent, e.g. '/spending?add=1'
  at: number; // ms
  resent: number;
}

const GIVE_UP_MS = 20_000;
const MAX_RESENDS = 2;

/**
 * What to do with a pending open when `app` reports its route. The open was sent straight away, but an
 * iframe still booting (hub just loaded) has no listener yet and drops it; its first route report is the
 * sign it's ready. Arrived (reported path is the asked page) → done. Another page → resend, a couple of
 * times at most. Too old, or another app → leave it.
 */
export function onRouteReport(p: PendingOpen | null, app: AppId, path: string, now: number): 'none' | 'done' | 'resend' {
  if (!p || p.app !== app) return 'none';
  if (now - p.at > GIVE_UP_MS) return 'done';
  if (path === p.path.split('?')[0]) return 'done';
  return p.resent < MAX_RESENDS ? 'resend' : 'done';
}
