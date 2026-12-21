import { useCallback, useEffect, useState } from 'react';
import { DatabaseBackup, RotateCcw } from 'lucide-react';
import { Modal } from '../shared/Modal';
import { fetchServerBackup, listServerBackups, type ServerBackup } from '../../utils/backupClient';
import { describeImport, validateImport } from '../../utils/exportImport';
import { applyImport } from '../../store/backup';
import { backupNow } from '../../store/autoBackup';
import { useBackupStatus } from '../../utils/backupStatus';
import { t, locale } from '../../i18n';

const kb = (bytes: number) => `${Math.max(1, Math.round(bytes / 1024))} KB`;
const when = (iso: string) =>
  new Date(iso).toLocaleString(locale(), { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });

interface Props {
  onClose: () => void;
}

export function AutoBackupsModal({ onClose }: Props) {
  const [backups, setBackups] = useState<ServerBackup[] | null | undefined>(undefined); // undefined = loading, null = unavailable
  const [busy, setBusy] = useState(false);
  const { health } = useBackupStatus();

  const refresh = useCallback(async () => setBackups(await listServerBackups()), []);
  useEffect(() => {
    let cancelled = false;
    void listServerBackups().then((list) => {
      if (!cancelled) setBackups(list);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  async function saveNow() {
    setBusy(true);
    const outcome = await backupNow({ force: true });
    setBusy(false);
    if (!outcome.ok) alert(t('bbackup.saveFailed', { message: outcome.message }));
    await refresh();
  }

  async function restore(b: ServerBackup) {
    setBusy(true);
    try {
      const json = await fetchServerBackup(b.name);
      if (json === null) return alert(t('bbackup.readFailed'));
      const result = validateImport(json);
      if (!result.ok) return alert(result.error);
      if (!window.confirm(`${describeImport(result.data)}\n\n${t('bbackup.beforeRestore')}`)) return;
      // The current state goes to disk first, so a restore can itself be undone.
      const saved = await backupNow({ force: true });
      if (!saved.ok && !window.confirm(t('bbackup.saveCurrentFailed'))) return;
      applyImport(result.data);
      await refresh();
      alert(t('bbackup.restored'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={t('bbackup.modalTitle')} onClose={onClose} size="lg">
      <div className="space-y-4">
        <p className="text-sm text-slate-500 dark:text-slate-400">
          {t('bbackup.intro1')}{' '}
          {/* i18n-ignore: a folder path */}
          <code className="text-xs bg-slate-100 dark:bg-slate-800 px-1 py-0.5 rounded">~/.financa-backups</code>
          {t('bbackup.intro2')}
        </p>

        <div className="flex items-center justify-between">
          <span className="text-xs text-slate-400 dark:text-slate-500">
            {health === 'ok' ? t('bbackup.working') : health === 'unknown' ? t('bbackup.waitingFirst') : t('bbackup.inactiveRestart')}
          </span>
          <button
            onClick={saveNow}
            disabled={busy}
            className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white px-3 py-1.5 rounded-lg text-xs font-medium transition-colors"
          >
            <DatabaseBackup size={13} />
            {t('bbackup.saveNow')}
          </button>
        </div>

        {backups === undefined && <div className="text-sm text-slate-400 py-6 text-center">{t('bbackup.loading')}</div>}
        {backups === null && (
          <div className="text-sm text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 rounded-xl p-4">
            {t('bbackup.noServer1')} <code>{'npm run dev' /* i18n-ignore */}</code> {t('bbackup.noServer2')}{' '}
            <code>{'finance-tracker/' /* i18n-ignore */}</code> {t('bbackup.noServer3')} <code>{'server/backupPlugin.ts' /* i18n-ignore */}</code>
            {t('bbackup.noServer4')} <code>{'vite.config.ts' /* i18n-ignore */}</code>).
          </div>
        )}
        {backups && backups.length === 0 && (
          <div className="text-sm text-slate-400 py-6 text-center">{t('bbackup.none')}</div>
        )}
        {backups && backups.length > 0 && (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-100 dark:border-slate-800 rounded-xl max-h-[50vh] overflow-auto">
            {backups.map((b) => (
              <li key={b.name} className="flex items-center gap-3 px-4 py-2.5">
                <div className="flex-1 min-w-0">
                  <div className="text-sm text-slate-700 dark:text-slate-200">{when(b.at)}</div>
                  <div className="text-xs text-slate-400 dark:text-slate-500">
                    {t('bbackup.rowEntries', { count: b.entries })} · {t('bbackup.rowMonths', { count: b.monthConfigs })} · {kb(b.bytes)}
                  </div>
                </div>
                <button
                  onClick={() => restore(b)}
                  disabled={busy}
                  className="flex items-center gap-1.5 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 px-2.5 py-1.5 rounded-lg text-xs font-medium hover:bg-slate-50 hover:dark:bg-slate-800 disabled:opacity-50 transition-colors"
                >
                  <RotateCcw size={12} />
                  {t('bbackup.restore')}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Modal>
  );
}
