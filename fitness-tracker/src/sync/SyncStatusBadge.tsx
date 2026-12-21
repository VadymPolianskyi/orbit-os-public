// Sidebar footer line: who is logged in and whether the data is saved on the server.
// SHARED FILE: same copy in every app that has src/sync/.
import { useSyncExternalStore } from 'react';
import type { SyncClient } from './syncClient';
import { initials, personColor } from './people';
import { t, locale } from '../i18n';

const LABEL = {
  starting: 'sync.starting',
  synced: 'sync.synced',
  saving: 'sync.saving',
  offline: 'sync.offline',
  blocked: 'sync.blocked',
  readonly: 'sync.readonly',
} as const;
const DOT: Record<string, string> = {
  starting: 'bg-slate-400',
  synced: 'bg-emerald-500',
  saving: 'bg-sky-500 animate-pulse',
  offline: 'bg-amber-500',
  blocked: 'bg-rose-500',
  readonly: 'bg-slate-400',
};

export function SyncStatusBadge({ client }: { client: SyncClient }) {
  const status = useSyncExternalStore(client.subscribe, client.getStatus);
  const me = status.me;
  const blocked = status.blocked;
  return (
    <div className="flex flex-col gap-1 text-xs text-slate-500 dark:text-slate-400" data-testid="sync-status">
      {me && (
        <div className="flex items-center gap-2">
          <span
            className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold text-white"
            style={{ backgroundColor: personColor(me.id) }}
            aria-hidden
          >
            {initials(me.name)}
          </span>
          <span className="truncate text-slate-700 dark:text-slate-200">{me.name}</span>
        </div>
      )}
      <div className="flex items-center gap-2" title={status.lastSyncedAt ? t('sync.lastSynced', { when: new Date(status.lastSyncedAt).toLocaleString(locale()) }) : undefined}>
        <span className={`h-2 w-2 shrink-0 rounded-full ${DOT[status.state]}`} aria-hidden />
        <span>{t(LABEL[status.state as keyof typeof LABEL] ?? 'sync.starting')}</span>
      </div>
      {status.state === 'blocked' && blocked && (
        <div className="rounded-md border border-rose-200 bg-rose-50 p-2 text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300">
          {t('sync.shrinkWarning', { removed: blocked.before - blocked.after, total: blocked.before })}
          <button
            type="button"
            className="mt-1 block font-semibold underline"
            onClick={() => {
              if (window.confirm(t('sync.forceConfirm'))) void client.forceSave();
            }}
          >
            {t('sync.forceSave')}
          </button>
        </div>
      )}
    </div>
  );
}
