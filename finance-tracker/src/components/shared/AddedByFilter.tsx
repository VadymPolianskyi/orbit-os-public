import { useSyncExternalStore } from 'react';
import { getMe, personName, subscribeMe } from '../../sync/people';
import { AddedByBadge } from './AddedByBadge';
import { t } from '../../i18n';

/** "Adicionado por: Todos · VP · JP" chips. Hidden until there is more than one person to pick. */
export function AddedByFilter({
  entries,
  value,
  onChange,
}: {
  entries: { addedBy?: string }[];
  value: string | null;
  onChange: (personId: string | null) => void;
}) {
  const me = useSyncExternalStore(subscribeMe, getMe);
  const ids = new Set<string>(me?.people.map((p) => p.id) ?? []);
  for (const e of entries) if (e.addedBy) ids.add(e.addedBy);
  if (ids.size < 2 && !value) return null;
  const chip = (active: boolean) =>
    `inline-flex shrink-0 whitespace-nowrap items-center gap-1 rounded-full border px-2 py-0.5 text-xs transition-colors ${
      active
        ? 'border-blue-500 bg-blue-50 text-blue-700 dark:border-blue-400 dark:bg-blue-400/10 dark:text-blue-300'
        : 'border-slate-200 text-slate-500 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-400 hover:dark:bg-slate-800'
    }`;
  return (
    <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={t('shared.addedBy')}>
      <span className="text-xs text-slate-400 dark:text-slate-500 whitespace-nowrap">{t('shared.addedBy')}</span>
      <button type="button" className={chip(value === null)} aria-pressed={value === null} onClick={() => onChange(null)}>
        {t('shared.everyone')}
      </button>
      {[...ids].map((id) => (
        <button key={id} type="button" className={chip(value === id)} aria-pressed={value === id} onClick={() => onChange(value === id ? null : id)} title={personName(id)}>
          <AddedByBadge personId={id} size="xs" />
          {personName(id).split(' ')[0]}
        </button>
      ))}
    </div>
  );
}
