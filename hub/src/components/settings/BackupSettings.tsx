import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, CloudUpload, Loader2 } from 'lucide-react';
import { useDriveBackup } from '../../hooks/useDriveBackup';
import { backupCall, BackupError, lastBackup, size, type BackupStatus } from '../../utils/backup';
import { t, type TKey } from '../../i18n';
import { Card } from '../home/Card';
import { BackupProgress } from './BackupProgress';
import { BackupPlanForm } from './BackupPlanForm';
import { BackupCopies } from './BackupCopies';
import { DriveTarget } from './DriveTarget';
import { RecoveryKey } from './RecoveryKey';
import { errorText, whenText } from './backupText';
import { DANGER, MUTED, PRIMARY, TEXT } from './styles';

type Notice = { good: boolean; text: string };

/** What Google's sign-in came back with (?drive=…). */
function noticeFrom(code: string | null): Notice | null {
  if (!code) return null;
  if (code === 'CONNECTED' || code === 'FOLDER') return { good: true, text: t(`result.${code}` as TKey) };
  return { good: false, text: errorText(code) };
}

export function BackupSettings() {
  const { status, error, setStatus, reload } = useDriveBackup();
  const [notice, setNotice] = useState<Notice | null>(() => noticeFrom(new URLSearchParams(window.location.search).get('drive')));
  const [working, setWorking] = useState(false);
  useEffect(() => {
    // Shown once: a refresh must not say "connected" again.
    if (window.location.search) window.history.replaceState(window.history.state, '', window.location.pathname);
  }, []);

  /** Runs one change; the service answers with the new status. True when it worked. */
  async function change(path: string, method = 'POST', body: unknown = {}): Promise<boolean> {
    setWorking(true);
    setNotice(null);
    try {
      setStatus(await backupCall<BackupStatus>(path, method, body));
      return true;
    } catch (e) {
      setNotice({ good: false, text: errorText((e as BackupError).code) });
      void reload();
      return false;
    } finally {
      setWorking(false);
    }
  }
  async function signIn(pick: boolean) {
    setWorking(true);
    setNotice(null);
    try {
      const { url } = await backupCall<{ url: string }>('/connect', 'POST', { pick });
      window.location.assign(url);
    } catch (e) {
      setNotice({ good: false, text: errorText((e as BackupError).code) });
      setWorking(false);
    }
  }

  if (error === 'NOT_OWNER') return null; // the other person has nothing to set here
  const header = { title: t('backup.title'), subtitle: t('backup.subtitle'), icon: <CloudUpload size={18} /> };
  if (!status) {
    return <Card {...header}>{error ? <p className="text-sm text-red-600 dark:text-red-400">{errorText(error)}</p> : <p className={MUTED}>{t('backup.loading')}</p>}</Card>;
  }

  const last = lastBackup(status);
  const lastGood = lastBackup(status, true);
  const idle = !status.job && !working;
  return (
    <>
      <Card {...header}>
        {notice && (
          <p role="status" className={`flex items-start gap-2 rounded-xl px-3 py-2.5 text-sm ${notice.good ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200' : 'bg-red-50 text-red-800 dark:bg-red-950/50 dark:text-red-200'}`}>
            {notice.good ? <CheckCircle2 size={16} className="mt-0.5 flex-shrink-0" /> : <AlertTriangle size={16} className="mt-0.5 flex-shrink-0" />}
            {notice.text}
          </p>
        )}

        {!status.configured ? (
          <div className="space-y-2">
            <p className={TEXT}>{t('backup.notConfigured')}</p>
            <code className="block break-all rounded-lg bg-slate-100 dark:bg-slate-800 px-3 py-2 text-xs text-slate-700 dark:text-slate-200">{status.redirectUri}</code>
          </div>
        ) : !status.connected ? (
          <>
            <p className={TEXT}>{t('backup.intro')}</p>
            <div>
              <button type="button" disabled={working} onClick={() => void signIn(false)} className={PRIMARY}>
                {t(lastGood ? 'backup.reconnect' : 'backup.connect')}
              </button>
            </div>
          </>
        ) : (
          <>
            {last?.status === 'failed' && (
              <div className="rounded-xl bg-red-50 dark:bg-red-950/50 px-3 py-2.5 text-sm text-red-800 dark:text-red-200 space-y-2">
                <p>
                  <strong>{t('backup.lastFailed')}.</strong> {errorText(last.error ?? '')} {lastGood && t('backup.lastFailedSince', { when: whenText(lastGood.startedAt) })}
                </p>
                {last.error === 'RECONNECT' && (
                  <button type="button" disabled={working} onClick={() => void signIn(false)} className={PRIMARY}>
                    {t('backup.reconnect')}
                  </button>
                )}
              </div>
            )}
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <dt className={MUTED}>{t('backup.last')}</dt>
                <dd className="text-sm font-medium text-slate-800 dark:text-slate-100">
                  {lastGood ? `${whenText(lastGood.startedAt)} · ${size(lastGood.bytes ?? 0)}` : t('backup.never')}
                </dd>
              </div>
              <div>
                <dt className={MUTED}>{t(status.retrying ? 'backup.retrying' : 'backup.next')}</dt>
                <dd className="text-sm font-medium text-slate-800 dark:text-slate-100">{status.nextAt ? whenText(status.nextAt) : t('backup.off')}</dd>
              </div>
            </dl>
            {status.job ? (
              <div className="space-y-3">
                <BackupProgress job={status.job} />
                <button type="button" disabled={working} onClick={() => void change('/cancel')} className={DANGER}>
                  {t('backup.stop')}
                </button>
              </div>
            ) : (
              <div>
                <button type="button" disabled={!idle} onClick={() => void change('/run')} className={PRIMARY}>
                  {working ? <Loader2 size={16} className="animate-spin" /> : <CloudUpload size={16} />} {t('backup.runNow')}
                </button>
              </div>
            )}
          </>
        )}
      </Card>

      {status.hasKey && <RecoveryKey saved={status.keySaved} onSaved={() => change('/key/saved')} />}
      {status.connected && (
        <>
          <DriveTarget status={status} disabled={!idle} onChange={change} onPick={() => void signIn(true)} />
          <BackupPlanForm key={JSON.stringify(status.settings)} status={status} disabled={working} onSave={(plan) => change('/settings', 'PUT', plan)} />
          <BackupCopies status={status} disabled={!idle} onTest={(name) => change('/verify', 'POST', { name })} />
        </>
      )}
    </>
  );
}
