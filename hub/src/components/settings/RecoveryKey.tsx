import { useState } from 'react';
import { KeyRound } from 'lucide-react';
import { backupCall, BackupError } from '../../utils/backup';
import { t } from '../../i18n';
import { Card } from '../home/Card';
import { errorText } from './backupText';
import { LABEL, MUTED, PRIMARY, SECONDARY, TEXT } from './styles';

type Key = { password: string; salt: string };

/** The two values that open the backups. Fetched only when asked for, and dropped on Hide. */
export function RecoveryKey({ saved, onSaved }: { saved: boolean; onSaved: () => Promise<boolean> }) {
  const [key, setKey] = useState<Key | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const show = () =>
    backupCall<Key>('/key', 'POST', {}).then(
      (k) => {
        setKey(k);
        setError(null);
      },
      (e: BackupError) => setError(e.code)
    );
  const copy = (k: Key) =>
    navigator.clipboard
      .writeText(`${t('key.password')}: ${k.password}\n${t('key.salt')}: ${k.salt}`)
      .then(() => setCopied(true))
      .catch(() => {}); // the values are on screen to select by hand

  return (
    <Card title={t('key.title')} icon={<KeyRound size={18} />} className={saved ? '' : '!border-amber-300 dark:!border-amber-600'}>
      <p className={TEXT}>{t(saved ? 'key.saved' : 'key.warn')}</p>
      {error && <p className="text-sm text-red-600 dark:text-red-400">{errorText(error)}</p>}
      {key && (
        <div className="space-y-3">
          {(['password', 'salt'] as const).map((k) => (
            <div key={k}>
              <span className={LABEL}>{t(`key.${k}`)}</span>
              <code className="block break-all select-all rounded-lg bg-slate-100 dark:bg-slate-800 px-3 py-2 text-xs text-slate-800 dark:text-slate-100">{key[k]}</code>
            </div>
          ))}
          <p className={MUTED}>{t('key.where')}</p>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {key ? (
          <>
            <button type="button" onClick={() => void copy(key)} className={SECONDARY}>
              {t(copied ? 'key.copied' : 'key.copy')}
            </button>
            {!saved && (
              <button type="button" onClick={() => void onSaved().then((ok) => ok && setKey(null))} className={PRIMARY}>
                {t('key.done')}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setKey(null);
                setCopied(false);
              }}
              className={SECONDARY}
            >
              {t('key.hide')}
            </button>
          </>
        ) : (
          <button type="button" onClick={() => void show()} className={saved ? SECONDARY : PRIMARY}>
            {t('key.show')}
          </button>
        )}
      </div>
    </Card>
  );
}
