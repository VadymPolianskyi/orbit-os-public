import { useEffect, useState } from 'react';
import { ExternalLink, FolderOpen } from 'lucide-react';
import { backupCall, BackupError, size, type BackupStatus, type DriveFolder, type DriveSpace } from '../../utils/backup';
import { t } from '../../i18n';
import { Card } from '../home/Card';
import { errorText } from './backupText';
import { DANGER, FIELD, LABEL, MUTED, SECONDARY, TEXT } from './styles';

interface Props {
  status: BackupStatus;
  disabled: boolean;
  onChange: (path: string, method?: string, body?: unknown) => Promise<boolean>;
  onPick: () => void;
}

/** The connected account and the folder the copies go to. */
export function DriveTarget({ status, disabled, onChange, onPick }: Props) {
  const [space, setSpace] = useState<DriveSpace | null>(null);
  const [open, setOpen] = useState(false);
  const [folders, setFolders] = useState<DriveFolder[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState('');
  const email = status.account?.email;

  useEffect(() => {
    let gone = false;
    backupCall<{ space: DriveSpace | null }>('/space').then(
      (r) => !gone && setSpace(r.space),
      () => {}
    );
    return () => {
      gone = true;
    };
  }, [email]);

  function toggle() {
    setOpen(!open);
    if (open) return;
    backupCall<{ folders: DriveFolder[] }>('/folders').then(
      (r) => {
        setFolders(r.folders);
        setError(null);
      },
      (e: BackupError) => setError(e.code)
    );
  }
  const use = async (body: { id: string } | { name: string }) => {
    if (await onChange('/folder', 'POST', body)) {
      setOpen(false);
      setName('');
    }
  };
  const others = folders.filter((f) => f.id !== status.folder?.id);

  return (
    <Card title={t('drive.title')} icon={<FolderOpen size={18} />}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <span className={LABEL}>{t('drive.account')}</span>
          <p className={`${TEXT} truncate`}>{email}</p>
          {space?.limit && <p className={MUTED}>{t('drive.space', { free: size(Math.max(0, space.limit - (space.usage ?? 0))), total: size(space.limit) })}</p>}
        </div>
        <button type="button" disabled={disabled} onClick={() => window.confirm(t('drive.disconnectAsk')) && void onChange('/disconnect')} className={DANGER}>
          {t('drive.disconnect')}
        </button>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <span className={LABEL}>{t('drive.folder')}</span>
          <p className={`${TEXT} truncate font-medium`}>{status.folder?.name}</p>
          {status.folder?.link && (
            <a href={status.folder.link} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs text-indigo-600 dark:text-indigo-300 hover:underline">
              {t('drive.open')} <ExternalLink size={12} />
            </a>
          )}
        </div>
        <button type="button" aria-expanded={open} onClick={toggle} className={SECONDARY}>
          {t(open ? 'common.cancel' : 'drive.change')}
        </button>
      </div>
      {open && (
        <div className="space-y-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 p-4">
          <div>
            <button type="button" disabled={disabled} onClick={onPick} className={SECONDARY}>
              {t('drive.pick')}
            </button>
            <p className={`${MUTED} mt-1.5`}>{t('drive.pickHint')}</p>
          </div>
          {error && <p className="text-sm text-red-600 dark:text-red-400">{errorText(error)}</p>}
          {others.length > 0 && (
            <div>
              <span className={LABEL}>{t('drive.known')}</span>
              <ul className="space-y-1">
                {others.map((f) => (
                  <li key={f.id} className="flex items-center justify-between gap-3">
                    <span className={`${TEXT} truncate`}>{f.name}</span>
                    <button type="button" disabled={disabled} onClick={() => void use({ id: f.id })} className={SECONDARY}>
                      {t('drive.use')}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void use({ name });
            }}
          >
            <label htmlFor="drive-folder" className={LABEL}>
              {t('drive.new')}
            </label>
            <div className="flex gap-2">
              <input id="drive-folder" value={name} maxLength={100} placeholder={t('drive.newName')} onChange={(e) => setName(e.target.value)} className={FIELD} />
              <button type="submit" disabled={disabled || !name.trim()} className={SECONDARY}>
                {t('drive.create')}
              </button>
            </div>
          </form>
          <p className={MUTED}>{t('drive.moveNote')}</p>
        </div>
      )}
    </Card>
  );
}
