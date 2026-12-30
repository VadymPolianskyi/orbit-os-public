import { useState } from 'react';
import { nanoid } from 'nanoid';
import { Trash2 } from 'lucide-react';
import { Modal } from '../shared/Modal';
import { useHobbyStore } from '../../store/hobbyStore';
import { positive } from '../../utils/hobbyForm';
import { weekdayName } from '../../utils/hobbyText';
import { INPUT, LABEL, PRIMARY, SECONDARY } from './ui';
import type { Hobby } from '../../types';
import { t } from '../../i18n';

interface Props {
  /** The hobbies that can be put in the week. */
  hobbies: Hobby[];
  hobbyId?: string; // fixed when the slot, or the hobby, is already known
  slotId?: string; // absent = new
  day?: number;
  onClose: () => void;
}

/** Puts a hobby on one or more days of the week, or changes one of them. */
export function SlotModal({ hobbies, hobbyId, slotId, day, onClose }: Props) {
  const { saveSlots, removeSlot } = useHobbyStore();
  const [chosen, setChosen] = useState(hobbyId ?? hobbies[0]?.id ?? '');
  const hobby = hobbies.find((h) => h.id === chosen);
  const slot = hobby?.slots.find((s) => s.id === slotId);
  const [days, setDays] = useState<number[]>(slot ? [slot.day] : day === undefined ? [] : [day]);
  const [time, setTime] = useState(slot?.time ?? '');
  const [minutes, setMinutes] = useState(String(slot?.minutes ?? hobby?.rhythm.minutes ?? 60));

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!hobby || days.length === 0) return;
    // Editing: the first day keeps the slot, any other day chosen is a new one like it.
    saveSlots(hobby.id, days.map((d, i) => ({ id: i === 0 && slot ? slot.id : nanoid(), day: d, time: time || undefined, minutes: positive(minutes) ?? 60 })));
    onClose();
  }

  return (
    <Modal
      title={hobbyId && hobby ? t('hobbies.slot.edit', { name: hobby.name }) : t('hobbies.slot.add')}
      onClose={onClose}
      size="sm"
      footer={
        <div className="flex gap-2">
          {slot && (
            <button
              type="button"
              onClick={() => {
                removeSlot(chosen, slot.id);
                onClose();
              }}
              className={`${SECONDARY} px-3 py-2.5 hover:text-rose-600 hover:dark:text-rose-400`}
            >
              <Trash2 size={14} /> {t('hobbies.slot.remove')}
            </button>
          )}
          <button type="submit" form="slot-form" disabled={!hobby || days.length === 0} className={`${PRIMARY} flex-1 py-2.5 disabled:opacity-40`}>
            {t('common.save')}
          </button>
        </div>
      }
    >
      <form id="slot-form" onSubmit={submit} className="space-y-4">
        {!hobbyId && (
          <label className="block">
            <span className={LABEL}>{t('hobbies.slot.which')}</span>
            <select
              value={chosen}
              onChange={(e) => {
                setChosen(e.target.value);
                const next = hobbies.find((h) => h.id === e.target.value);
                if (next) setMinutes(String(next.rhythm.minutes));
              }}
              className={INPUT}
            >
              {hobbies.map((h) => (
                <option key={h.id} value={h.id}>{h.emoji} {h.name}</option>
              ))}
            </select>
          </label>
        )}
        <div>
          <span className={LABEL}>{t('hobbies.slot.days')}</span>
          <div role="group" aria-label={t('hobbies.slot.days')} className="grid grid-cols-7 gap-1">
            {[1, 2, 3, 4, 5, 6, 0].map((d) => {
              const on = days.includes(d);
              return (
                <button
                  type="button"
                  key={d}
                  aria-pressed={on}
                  aria-label={weekdayName(d)}
                  onClick={() => setDays(on ? days.filter((x) => x !== d) : [...days, d])}
                  className={`py-2 rounded-lg text-xs font-medium border transition-colors ${
                    on
                      ? 'border-violet-500 bg-violet-50 dark:bg-violet-400/15 text-violet-700 dark:text-violet-300'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-violet-300'
                  }`}
                >
                  {weekdayName(d, 'short').replace('.', '')}
                </button>
              );
            })}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className={LABEL}>{t('hobbies.slot.time')}</span>
            <input type="time" value={time} onChange={(e) => setTime(e.target.value)} className={INPUT} />
          </label>
          <label className="block">
            <span className={LABEL}>{t('hobbies.slot.minutes')}</span>
            <input type="number" inputMode="numeric" min="1" step="1" value={minutes} onChange={(e) => setMinutes(e.target.value)} className={INPUT} />
          </label>
        </div>
      </form>
    </Modal>
  );
}
