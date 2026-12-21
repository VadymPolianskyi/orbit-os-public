import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle } from 'lucide-react';
import { useAutoBackupStatus } from '../../store/autoBackupStatusStore';
import { runAutoBackup } from '../../utils/autoBackupRunner';
import { t } from '../../i18n';

/**
 * Shown only when automatic backups paused themselves because the data holds
 * far fewer transactions than the newest backup — the signature of browser data
 * that was lost, not of a few rows deleted. Offers the two honest ways out.
 */
export function BackupGuardBanner() {
  const shrunk = useAutoBackupStatus((s) => s.shrunk);
  const [busy, setBusy] = useState(false);
  if (!shrunk) return null;

  async function backUpAnyway() {
    setBusy(true);
    await runAutoBackup(true);
    setBusy(false);
  }

  return (
    <div
      role="alert"
      className="mb-5 flex items-start gap-3 rounded-2xl border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/40 p-4 text-sm text-amber-800 dark:text-amber-200"
    >
      <AlertTriangle size={18} className="mt-0.5 shrink-0" />
      <div className="flex-1 space-y-1">
        <p className="font-medium">
          {t('layout.backup.shrunk', { current: shrunk.current, previous: shrunk.previous })}
        </p>
        <p className="text-amber-700 dark:text-amber-300">
          {t('layout.backup.paused')}
        </p>
        <div className="flex gap-2 pt-1">
          <Link
            to="/settings"
            className="px-3 py-1.5 rounded-lg text-sm font-medium bg-amber-600 dark:bg-amber-500 text-white hover:bg-amber-700 hover:dark:bg-amber-600"
          >
            {t('layout.backup.open')}
          </Link>
          <button
            type="button"
            disabled={busy}
            onClick={backUpAnyway}
            className="px-3 py-1.5 rounded-lg text-sm font-medium text-amber-800 dark:text-amber-200 hover:bg-amber-100 hover:dark:bg-amber-900/40 disabled:opacity-50"
          >
            {t('layout.backup.anyway')}
          </button>
        </div>
      </div>
    </div>
  );
}
