import { useEffect, useState } from 'react';
import { History } from 'lucide-react';
import { backupCall, BackupError, size, type BackupFile, type BackupRun, type BackupStatus } from '../../utils/backup';
import { t } from '../../i18n';
import { Card } from '../home/Card';
import { errorText, whenText } from './backupText';
import { LABEL, MUTED, SECONDARY, TEXT } from './styles';

const SHOWN = 8;

function runDetail(r: BackupRun): string {
  if (r.status === 'failed') return errorText(r.error ?? '');
  return [
    r.trigger === 'schedule' ? t('runs.auto') : '',
    r.bytes && r.status === 'ok' ? size(r.bytes) : '',
    r.removed ? t('runs.removed', { count: r.removed }) : '',
    r.warning ? t('runs.cleanup') : '',
  ]
    .filter(Boolean)
    .join(' · ');
}
const DOT = { ok: 'bg-emerald-500', failed: 'bg-red-500', cancelled: 'bg-slate-400' };

interface Props {
  status: BackupStatus;
  disabled: boolean;
  onTest: (name: string) => Promise<boolean>;
}

/** What is in the Drive folder, with a restore test for each copy, and what happened lately. */
export function BackupCopies({ status, disabled, onTest }: Props) {
  const [copies, setCopies] = useState<BackupFile[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [asked, setAsked] = useState(false);
  const [all, setAll] = useState(false);
  const newest = status.history[0]?.endedAt;
  const folder = status.folder?.id;

  useEffect(() => {
    if (!asked) return;
    let gone = false;
    backupCall<{ backups: BackupFile[] }>('/backups').then(
      (r) => {
        if (gone) return;
        setCopies(r.backups);
        setError(null);
      },
      (e: BackupError) => !gone && setError(e.code)
    );
    return () => {
      gone = true;
    };
  }, [asked, newest, folder]); // again after every finished job

  return (
    <Card title={t('copies.title')} subtitle={t('copies.testHint')} icon={<History size={18} />}>
      {!asked ? (
        <div>
          <button type="button" onClick={() => setAsked(true)} className={SECONDARY}>
            {t('copies.load')}
          </button>
        </div>
      ) : error ? (
        <p className="text-sm text-red-600 dark:text-red-400">{errorText(error)}</p>
      ) : !copies ? (
        <p className={MUTED}>{t('backup.loading')}</p>
      ) : copies.length === 0 ? (
        <p className={MUTED}>{t('copies.none')}</p>
      ) : (
        <>
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {(all ? copies : copies.slice(0, SHOWN)).map((c) => (
              <li key={c.name} className="flex items-center justify-between gap-3 py-2">
                <div className="min-w-0">
                  <p className={TEXT}>
                    {whenText(c.at)} · {size(c.bytes)}
                  </p>
                  {c.verified && <p className="text-xs text-emerald-700 dark:text-emerald-400">{t('copies.tested', { when: whenText(c.verified.at), files: c.verified.files })}</p>}
                </div>
                <button type="button" disabled={disabled} onClick={() => void onTest(c.name)} className={`${SECONDARY} flex-shrink-0`}>
                  {t('copies.test')}
                </button>
              </li>
            ))}
          </ul>
          {copies.length > SHOWN && !all && (
            <button type="button" onClick={() => setAll(true)} className={SECONDARY}>
              {t('copies.load')} ({copies.length})
            </button>
          )}
        </>
      )}
      <div>
        <span className={LABEL}>{t('runs.title')}</span>
        {status.history.length === 0 ? (
          <p className={MUTED}>{t('runs.none')}</p>
        ) : (
          <ul className="space-y-2">
            {status.history.slice(0, SHOWN).map((r) => (
              <li key={`${r.startedAt}-${r.kind}`} className="flex items-start gap-2.5">
                <span className={`mt-1.5 h-2 w-2 rounded-full flex-shrink-0 ${DOT[r.status]}`} />
                <div className="min-w-0">
                  <p className={TEXT}>
                    {t(`runs.${r.kind}`)}: {t(`runs.${r.status}`)} · {whenText(r.startedAt)}
                  </p>
                  <p className={MUTED}>{runDetail(r)}</p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Card>
  );
}
