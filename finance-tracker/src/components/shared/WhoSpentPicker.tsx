import { useSyncExternalStore } from 'react';
import { getMe, personName, subscribeMe } from '../../sync/people';
import { AddedByBadge } from './AddedByBadge';
import { t } from '../../i18n';

/**
 * "Quem gastou: Vadym · Joyce · Comum" — sets an entry's `addedBy`. Forms default it to whoever
 * is signed in (or the entry's own value when editing). Clicking the chosen person again, or
 * Comum, leaves it with nobody: a shared cost (house, faxina). Hidden while only one person is known.
 */
export function WhoSpentPicker({ value, onChange }: { value: string | undefined; onChange: (id: string | undefined) => void }) {
  const me = useSyncExternalStore(subscribeMe, getMe);
  const ids = me?.people.map((p) => p.id) ?? [];
  if (value && !ids.includes(value)) ids.push(value);
  if (ids.length < 2) return null;
  return (
    <div>
      <div className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">{t('shared.whoSpent')}</div>
      <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={t('shared.whoSpent')}>
        {ids.map((id) => {
          const active = value === id;
          return (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => onChange(active ? undefined : id)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm transition-colors ${
                active
                  ? 'border-blue-500 bg-blue-50 text-blue-700 dark:border-blue-400 dark:bg-blue-400/10 dark:text-blue-300'
                  : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <AddedByBadge personId={id} size="xs" />
              {personName(id).split(' ')[0]}
            </button>
          );
        })}
        <button
          type="button"
          role="radio"
          aria-checked={!value}
          onClick={() => onChange(undefined)}
          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm transition-colors ${
            !value
              ? 'border-blue-500 bg-blue-50 text-blue-700 dark:border-blue-400 dark:bg-blue-400/10 dark:text-blue-300'
              : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
          }`}
        >
          🏠 {t('shared.common')}
        </button>
      </div>
    </div>
  );
}
