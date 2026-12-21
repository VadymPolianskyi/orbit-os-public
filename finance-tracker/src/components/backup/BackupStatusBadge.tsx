import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useBackupStatus } from '../../utils/backupStatus';
import { t } from '../../i18n';

function ago(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return t('bbackup.agoNow');
  const m = Math.round(s / 60);
  if (m < 60) return t('bbackup.agoMin', { n: m });
  const h = Math.round(m / 60);
  return h < 24 ? t('bbackup.agoH', { n: h }) : t('bbackup.agoD', { n: Math.round(h / 24) });
}

// The line in the sidebar footer. A backup that silently stopped is worse than
// none — you stop doing it yourself — so "inativo" is shown in amber, not hidden.
export function BackupStatusBadge() {
  const { health, lastConfirmedAt } = useBackupStatus();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);

  const { dot, text, title } = (() => {
    if (health === 'ok' && lastConfirmedAt)
      return { dot: 'bg-emerald-500', text: t('bbackup.badgeOk', { ago: ago(now - lastConfirmedAt) }), title: t('bbackup.badgeOkTitle') };
    if (health === 'unavailable')
      return { dot: 'bg-amber-500', text: t('bbackup.badgeInactive'), title: t('bbackup.badgeInactiveTitle') };
    if (health === 'error')
      return { dot: 'bg-amber-500', text: t('bbackup.badgeError'), title: t('bbackup.badgeErrorTitle') };
    return { dot: 'bg-slate-300 dark:bg-slate-600', text: t('bbackup.badgeWaiting'), title: t('bbackup.badgeWaitingTitle') };
  })();

  return (
    <Link
      to="/insights?backups=1"
      title={title}
      className="flex items-center gap-1.5 px-5 pb-2 text-[11px] text-slate-400 dark:text-slate-500 hover:text-slate-600 hover:dark:text-slate-300 transition-colors"
    >
      <span className={`w-1.5 h-1.5 rounded-full ${dot}`} />
      {text}
    </Link>
  );
}
