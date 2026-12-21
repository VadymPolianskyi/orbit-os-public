import { useEffect } from 'react';
import { useCabinet } from '../store/cabinetStore';
import { buildSummary } from '../utils/summary';
import { toDay } from '../utils/dates';
import { t } from '../i18n';

/**
 * At most one system notification per day about expired / expiring boxes.
 * Runs in the iframe the hub keeps mounted, so it fires while Orbit is open.
 * Permission is asked from Settings (needs a click), never on load.
 */
export function useExpiryNotifications() {
  const data = useCabinet((s) => s.data);
  const offline = useCabinet((s) => s.offline);

  useEffect(() => {
    if (!data || offline || !data.settings.notifications) return;
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
    const today = toDay(new Date());
    if (data.settings.lastNotifiedOn === today) return;
    const s = buildSummary(data, new Date());
    if (s.expiredCount === 0 && s.expiringCount === 0) return;
    new Notification(t('notif.title'), { body: `${t('alert.expired', { count: s.expiredCount })}, ${t('alert.expiring', { count: s.expiringCount })}.`, tag: 'saude-expiry' });
    void useCabinet.getState().mutate('PATCH', '/settings', { lastNotifiedOn: today }).catch(() => {});
  }, [data, offline]);
}
