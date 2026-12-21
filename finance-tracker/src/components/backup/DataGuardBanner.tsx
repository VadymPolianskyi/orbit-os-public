import { useMemo, useSyncExternalStore } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle } from 'lucide-react';
import { ALERT_EVENT, ALERT_KEY, dismissAlert, type DataAlerts } from '../../utils/guardedStorage';
import { guardLabel, rescueSize, restoreFromRescue } from '../../store/dataGuard';
import { t } from '../../i18n';

// Shown when a store lost more than half its rows in one save (see
// utils/guardedStorage.ts). The old copy is already safe by the time this renders;
// the banner is what makes sure someone notices, and offers the one-click way back.

function subscribe(cb: () => void) {
  window.addEventListener(ALERT_EVENT, cb);
  window.addEventListener('storage', cb); // another tab (or the hub's iframe) raised it
  return () => {
    window.removeEventListener(ALERT_EVENT, cb);
    window.removeEventListener('storage', cb);
  };
}
// A string, not the parsed object: useSyncExternalStore needs a stable snapshot.
const snapshot = () => localStorage.getItem(ALERT_KEY) ?? '';

export function DataGuardBanner() {
  const raw = useSyncExternalStore(subscribe, snapshot);
  const alerts = useMemo<DataAlerts>(() => {
    try {
      return raw ? (JSON.parse(raw) as DataAlerts) : {};
    } catch {
      return {};
    }
  }, [raw]);
  const names = Object.keys(alerts);
  if (names.length === 0) return null;

  return (
    <div className="space-y-2 mb-5" role="alert">
      {names.map((name) => {
        const { from, to } = alerts[name];
        const saved = rescueSize(name);
        return (
          <div
            key={name}
            className="flex items-start gap-3 rounded-2xl border border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/10 px-4 py-3"
          >
            <AlertTriangle size={18} className="text-amber-600 dark:text-amber-400 mt-0.5 flex-shrink-0" />
            <div className="flex-1 min-w-0 text-sm text-amber-900 dark:text-amber-200">
              <div className="font-semibold">{t('bbackup.shrankTitle', { label: guardLabel(name) })}</div>
              <p className="mt-0.5 text-amber-800 dark:text-amber-300/90">
                {t('bbackup.shrankFromTo', { from, to })} {saved > 0 ? `${t('bbackup.shrankSaved', { saved })} ` : ''}
                {t('bbackup.shrankAdvice')}{' '}
                <Link to="/insights?backups=1" className="underline font-medium">
                  {t('bbackup.diskBackups')}
                </Link>
                .
              </p>
              <div className="flex items-center gap-2 mt-2">
                {saved > 0 && (
                  <button
                    onClick={async () => {
                      if (!window.confirm(t('bbackup.restoreConfirm', { label: guardLabel(name), saved, to }))) return;
                      if (!(await restoreFromRescue(name))) alert(t('bbackup.copyNotFound'));
                    }}
                    className="bg-amber-600 hover:bg-amber-700 text-white px-3 py-1.5 rounded-lg text-xs font-medium transition-colors"
                  >
                    {t('bbackup.restoreCopy')}
                  </button>
                )}
                <button
                  onClick={() => dismissAlert(name)}
                  className="border border-amber-300 dark:border-amber-500/40 text-amber-800 dark:text-amber-200 px-3 py-1.5 rounded-lg text-xs font-medium hover:bg-amber-100 hover:dark:bg-amber-500/10 transition-colors"
                >
                  {t('bbackup.onPurpose')}
                </button>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
