import { useSyncExternalStore } from 'react';
import { t } from '../../i18n';
import { getMe, initials, personColor, personName, subscribeMe } from '../../sync/people';

/** Small round initials of who added a spending ("VP" / "JP"), name on hover. */
export function AddedByBadge({ personId, size = 'sm' }: { personId?: string; size?: 'sm' | 'xs' }) {
  // Re-render once the household's names arrive from the server.
  useSyncExternalStore(subscribeMe, getMe);
  if (!personId) return null;
  const name = personName(personId);
  const dim = size === 'xs' ? 'h-4 min-w-4 text-[9px]' : 'h-5 min-w-5 text-[9px]';
  return (
    <span
      className={`inline-flex ${dim} shrink-0 items-center justify-center rounded-full px-1 font-semibold leading-none text-white`}
      style={{ backgroundColor: personColor(personId) }}
      title={t('shared.addedByName', { name })}
      aria-label={t('shared.addedByName', { name })}
      data-testid="added-by"
    >
      {initials(name)}
    </span>
  );
}
