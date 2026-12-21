import { useEffect, useState } from 'react';
import { Lock } from 'lucide-react';
import { switchView } from './appSync';
import { personName } from './people';
import { useSyncStatus } from './useSyncStatus';
import { t } from '../i18n';

/**
 * Shown while viewing the other person's data. Also stops every form on the page from
 * submitting (each add/edit in this app is a form), so nothing can be changed by
 * accident; the sync client never saves a read-only view either way.
 */
export function ReadOnlyBanner() {
  const status = useSyncStatus();
  const [blockedAt, setBlockedAt] = useState(0);

  useEffect(() => {
    if (!status.readOnly) return;
    function stop(e: Event) {
      e.preventDefault();
      e.stopPropagation();
      setBlockedAt(Date.now());
    }
    // Capture on window runs before React's own listener on the root.
    window.addEventListener('submit', stop, true);
    return () => window.removeEventListener('submit', stop, true);
  }, [status.readOnly]);

  if (!status.readOnly || !status.scope) return null;
  const owner = personName(status.scope).split(' ')[0];
  const mine = status.me && status.me.id !== status.scope;
  return (
    <div
      role="status"
      className="mb-6 flex flex-wrap items-center gap-3 rounded-xl border border-orange-200 bg-orange-50 px-4 py-3 text-sm text-orange-800 dark:border-orange-400/30 dark:bg-orange-400/10 dark:text-orange-200"
      data-testid="readonly-banner"
    >
      <Lock size={15} className="shrink-0" />
      <span className="flex-1">
        {t('layout.ro.viewing', { name: owner })}
        {blockedAt > 0 && <span className="ml-1">{t('layout.ro.nothingSaved')}</span>}
      </span>
      {mine && (
        <button
          type="button"
          onClick={() => void switchView(null)}
          className="rounded-lg bg-orange-500 px-3 py-1 text-xs font-medium text-white hover:bg-orange-600"
        >
          {t('layout.ro.back')}
        </button>
      )}
    </div>
  );
}
