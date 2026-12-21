import { useEffect, useState } from 'react';
import { RotateCcw, RefreshCw, ShieldCheck, ShieldAlert, Trash2 } from 'lucide-react';
import { deleteServerBackup, listServerBackups, saveBackup, type BackupInfo } from '../../utils/backupClient';
import { useAutoBackupStatus } from '../../store/autoBackupStatusStore';
import { t, locale, type TKey } from '../../i18n';

const buttonClass =
  'flex items-center gap-1.5 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 px-2.5 py-1.5 rounded-lg text-xs font-medium hover:bg-slate-50 hover:dark:bg-slate-800 transition-colors disabled:opacity-50';

const KIND_LABEL: Record<BackupInfo['kind'], TKey> = {
  auto: 'backup.kind.auto',
  manual: 'backup.kind.manual',
  'pre-restore': 'backup.kind.pre-restore',
};

const COLLAPSED_COUNT = 8;

function formatSize(bytes: number): string {
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function formatWhen(iso: string): string {
  return new Date(iso).toLocaleString(locale(), { dateStyle: 'medium', timeStyle: 'short' });
}

/**
 * The on-disk backups the dev server keeps (see vite-backup/). `onRestore`
 * hands one back to BackupSection, which owns the validate-then-confirm flow.
 */
export function BackupHistory({ onRestore, refreshKey }: { onRestore: (name: string) => void; refreshKey: number }) {
  const [state, setState] = useState<{ dir: string; backups: BackupInfo[] } | { error: string } | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const lastOkAt = useAutoBackupStatus((s) => s.lastOkAt);
  const shrunk = useAutoBackupStatus((s) => s.shrunk);

  const [tick, setTick] = useState(0);
  const reload = () => setTick((t) => t + 1);

  // Reload when a save (here or automatic) or a restore elsewhere changes the list.
  useEffect(() => {
    let live = true;
    listServerBackups().then(
      (r) => { if (live) setState(r); },
      (err) => { if (live) setState({ error: err instanceof Error ? err.message : t('backup.unreachable') }); },
    );
    return () => { live = false; };
  }, [refreshKey, lastOkAt, tick]);

  async function backUpNow() {
    setBusy(true);
    setNote(null);
    try {
      const result = await saveBackup('manual', true);
      setNote(result.status === 'unchanged' ? t('backup.upToDate') : t('backup.saved'));
      reload();
    } catch (err) {
      setNote(err instanceof Error ? err.message : t('backup.failed'));
    }
    setBusy(false);
  }

  async function remove(name: string) {
    setRemoving(name);
    setNote(null);
    try {
      await deleteServerBackup(name);
      setNote(t('backup.removed'));
    } catch (err) {
      setNote(err instanceof Error ? err.message : t('backup.removeFailed'));
    }
    setConfirming(null);
    setRemoving(null);
    reload();
  }

  if (!state) return <p className="text-sm text-slate-500 dark:text-slate-400">{t('backup.loading')}</p>;

  if ('error' in state) {
    return (
      <div className="flex items-start gap-2 text-sm text-red-600 dark:text-red-400" role="alert">
        <ShieldAlert size={16} className="mt-0.5 shrink-0" />
        <div>
          <p className="font-medium">{t('backup.notRunning', { error: state.error })}</p>
          <p className="text-red-500 dark:text-red-300">
            {t('backup.devServer', { cmd: 'npm run dev' })}
          </p>
          <button type="button" onClick={reload} className={`${buttonClass} mt-2`}>
            <RefreshCw size={12} /> {t('backup.retry')}
          </button>
        </div>
      </div>
    );
  }

  const shown = showAll ? state.backups : state.backups.slice(0, COLLAPSED_COUNT);
  const newest = state.backups[0];

  return (
    <div className="space-y-3">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="flex items-start gap-2 text-sm min-w-0 flex-1">
          {shrunk ? (
            <ShieldAlert size={16} className="mt-0.5 shrink-0 text-amber-600 dark:text-amber-400" />
          ) : (
            <ShieldCheck size={16} className="mt-0.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
          )}
          <div className="text-slate-600 dark:text-slate-300">
            <p className="font-medium">
              {shrunk
                ? t('backup.paused')
                : newest
                  ? t('backup.last', { when: formatWhen(newest.createdAt) })
                  : t('backup.none')}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t('backup.savedTo', { dir: state.dir })}
            </p>
          </div>
        </div>
        <button type="button" onClick={backUpNow} disabled={busy} className={`${buttonClass} shrink-0`}>
          {t('backup.now')}
        </button>
      </div>
      {note && <p role="status" className="text-sm text-slate-600 dark:text-slate-300">{note}</p>}

      {state.backups.length > 0 && (
        <div className="rounded-xl border border-slate-100 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
          {shown.map((b) => (
            <div key={b.name} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
              <div className="min-w-0">
                <span className="text-slate-800 dark:text-slate-100">{formatWhen(b.createdAt)}</span>
                <span className="ml-2 text-xs text-slate-500 dark:text-slate-400">
                  {t('backup.rowInfo', { kind: t(KIND_LABEL[b.kind]), count: b.transactions, size: formatSize(b.size) })}
                </span>
              </div>
              {confirming === b.name ? (
                <div className="flex shrink-0 items-center gap-2">
                  <span className="text-xs text-red-600 dark:text-red-400">{t('backup.confirmDelete')}</span>
                  <button type="button" onClick={() => setConfirming(null)} className={buttonClass}>
                    {t('common.cancel')}
                  </button>
                  <button
                    type="button"
                    onClick={() => remove(b.name)}
                    disabled={removing === b.name}
                    className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-red-600 dark:bg-red-500 text-white hover:bg-red-700 hover:dark:bg-red-600 disabled:opacity-50"
                  >
                    <Trash2 size={12} /> {t('common.delete')}
                  </button>
                </div>
              ) : (
                <div className="flex shrink-0 items-center gap-2">
                  <button type="button" onClick={() => onRestore(b.name)} className={buttonClass}>
                    <RotateCcw size={12} /> {t('backup.restore')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirming(b.name)}
                    className={`${buttonClass} hover:text-red-600 hover:dark:text-red-400`}
                    aria-label={t('backup.removeFrom', { when: formatWhen(b.createdAt) })}
                    title={t('backup.removeTitle')}
                  >
                    <Trash2 size={12} /> {t('backup.remove')}
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
      {state.backups.length > COLLAPSED_COUNT && (
        <button
          type="button"
          onClick={() => setShowAll((v) => !v)}
          className="text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-700 hover:dark:text-slate-200"
        >
          {showAll ? t('backup.showFewer') : t('backup.showAll', { count: state.backups.length })}
        </button>
      )}
    </div>
  );
}
