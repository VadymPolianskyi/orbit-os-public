import { useState } from 'react';
import { Check } from 'lucide-react';
import { useHobbyStore } from '../../store/hobbyStore';
import { hobbyFromPreset, PRESET_KEYS, presetEmoji, presetName, type PresetKey } from '../../data/hobbyPresets';
import { HOBBY_STATUSES } from '../../utils/hobbies';
import { Choice } from './ui';
import type { HobbyStatus } from '../../types';
import { t } from '../../i18n';

/** Tap through the catalog: pick where they stand, then tap every hobby that fits. */
export function QuickAdd() {
  const hobbies = useHobbyStore((s) => s.hobbies);
  const addHobby = useHobbyStore((s) => s.addHobby);
  const deleteHobby = useHobbyStore((s) => s.deleteHobby);
  const [status, setStatus] = useState<HobbyStatus>('active');
  // What was added in this sitting, by preset: only those can be tapped away again. A hobby
  // from before may hold experience and sessions.
  const [added, setAdded] = useState<Partial<Record<PresetKey, string>>>({});

  function tap(key: PresetKey) {
    const id = added[key];
    if (id) {
      deleteHobby(id);
      setAdded({ ...added, [key]: undefined });
    } else {
      setAdded({ ...added, [key]: addHobby(hobbyFromPreset(key, status)) });
    }
  }

  return (
    <div className="space-y-4">
      <div>
        <p className="text-sm font-medium text-slate-700 dark:text-slate-200 mb-1.5">{t('hobbies.quick.pick')}</p>
        <Choice
          label={t('hobbies.quick.pick')}
          value={status}
          onChange={setStatus}
          options={HOBBY_STATUSES.map((s) => ({ value: s, label: t(`hobbies.quick.${s}`) }))}
          columns="grid-cols-2 sm:grid-cols-4"
        />
      </div>
      <div className="flex flex-wrap gap-2">
        {PRESET_KEYS.map((key) => {
          const name = presetName(key);
          const mine = hobbies.find((h) => h.id === added[key]) ?? hobbies.find((h) => h.name.trim().toLowerCase() === name.toLowerCase());
          const isNew = mine !== undefined && mine.id === added[key];
          return (
            <button
              key={key}
              type="button"
              onClick={() => tap(key)}
              disabled={mine !== undefined && !isNew}
              aria-pressed={mine !== undefined}
              className={`flex items-center gap-1.5 px-3 py-2 rounded-full text-sm border transition-colors ${
                mine
                  ? 'border-violet-500 bg-violet-50 dark:bg-violet-400/15 text-violet-700 dark:text-violet-300'
                  : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-violet-400'
              }`}
            >
              {presetEmoji(key)} {name}
              {mine && (
                <span className="flex items-center gap-1 text-xs opacity-90">
                  <Check size={13} /> {t(`hobbies.quick.${mine.status}`)}
                </span>
              )}
            </button>
          );
        })}
      </div>
      <p className="text-xs text-slate-500 dark:text-slate-450">{t('hobbies.quick.hint')}</p>
    </div>
  );
}
