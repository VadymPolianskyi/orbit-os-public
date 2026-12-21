import { useState } from 'react';
import { Eye } from 'lucide-react';
import { switchView } from './appSync';
import { initials, personColor } from './people';
import { useSyncStatus } from './useSyncStatus';
import { t } from '../i18n';

/** "Dados de: Vadym · Joyce" — your own data, or the other person's, view only. */
export function ViewSwitch() {
  const status = useSyncStatus();
  const [error, setError] = useState<string | null>(null);
  const me = status.me;
  if (!me || me.people.length < 2) return null;
  const shown = status.scope ?? me.id;

  async function pick(personId: string) {
    if (personId === shown) return;
    setError(null);
    const ok = await switchView(personId === me!.id ? null : personId);
    if (!ok) setError(t('layout.vs.error'));
  }

  return (
    <div className="flex flex-col gap-1.5" data-testid="view-switch">
      <span className="flex items-center gap-1 text-[11px] uppercase tracking-wide text-slate-400 dark:text-slate-500">
        <Eye size={11} /> {t('layout.vs.dataOf')}
      </span>
      <div className="flex gap-1" role="group" aria-label={t('layout.vs.see')}>
        {me.people.map((p) => {
          const active = p.id === shown;
          return (
            <button
              key={p.id}
              type="button"
              aria-pressed={active}
              onClick={() => void pick(p.id)}
              title={p.id === me.id ? t('layout.vs.yours') : t('layout.vs.seeName', { name: p.name })}
              className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg border px-2 py-1 text-xs transition-colors ${
                active
                  ? 'border-orange-500 bg-orange-50 text-orange-700 dark:border-orange-400 dark:bg-orange-400/10 dark:text-orange-300'
                  : 'border-slate-200 text-slate-500 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-400 hover:dark:bg-slate-800'
              }`}
            >
              <span
                className="inline-flex h-4 w-4 items-center justify-center rounded-full text-[8px] font-semibold text-white"
                style={{ backgroundColor: personColor(p.id) }}
                aria-hidden
              >
                {initials(p.name)}
              </span>
              {p.name.split(' ')[0]}
            </button>
          );
        })}
      </div>
      {error && <p className="text-[11px] text-rose-600 dark:text-rose-400">{error}</p>}
    </div>
  );
}
