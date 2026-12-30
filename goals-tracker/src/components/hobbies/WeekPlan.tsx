import { useState } from 'react';
import { CalendarPlus, Plus } from 'lucide-react';
import { useHobbyStore } from '../../store/hobbyStore';
import { weekPlan } from '../../utils/hobbies';
import { stageOf } from '../../utils/hobbyPlan';
import { rhythmText, weekdayName } from '../../utils/hobbyText';
import { formatMinutes } from '../../utils/timeStats';
import { useToday } from '../../hooks/useToday';
import { nanoid } from 'nanoid';
import { SlotModal } from './SlotModal';
import { CARD } from './ui';
import type { Hobby } from '../../types';
import { t } from '../../i18n';

type Editing = { hobbyId?: string; slotId?: string; day?: number } | null;

const DRAG = 'application/x-orbit-slot';

/**
 * The week: tap a day to put a hobby on it, tap a hobby to change its day or time, or drag it to
 * another day. Seven columns, or a list of days on a phone. Planned hobbies can be tried out too.
 */
export function WeekPlan() {
  const { hobbies, saveSlots } = useHobbyStore();
  const todayDay = new Date(`${useToday()}T12:00:00`).getDay();
  const [withPlanned, setWithPlanned] = useState(true);
  const [editing, setEditing] = useState<Editing>(null);
  const [over, setOver] = useState<number | null>(null);

  const anyPlanned = hobbies.some((h) => stageOf(h) === 'planned');
  const shown = hobbies.filter((h) => stageOf(h) === 'now' || (withPlanned && stageOf(h) === 'planned'));
  const flexible = shown.filter((h) => h.slots.length === 0);
  const days = weekPlan(shown);
  const total = days.reduce((sum, d) => sum + d.minutes, 0);

  function drop(e: React.DragEvent, day: number) {
    e.preventDefault();
    setOver(null);
    const [hobbyId, slotId] = e.dataTransfer.getData(DRAG).split('|');
    const hobby = shown.find((h) => h.id === hobbyId);
    if (!hobby) return;
    const slot = hobby.slots.find((s) => s.id === slotId);
    saveSlots(hobby.id, [slot ? { ...slot, day } : { id: nanoid(), day, minutes: hobby.rhythm.minutes }]);
  }
  const drag = (h: Hobby, slotId = '') => ({
    draggable: true,
    onDragStart: (e: React.DragEvent) => {
      e.dataTransfer.setData(DRAG, `${h.id}|${slotId}`);
      e.dataTransfer.effectAllowed = 'move';
    },
  });

  if (shown.length === 0) return <p className={`${CARD} p-6 text-sm text-center text-slate-600 dark:text-slate-300`}>{t('hobbies.week.none')}</p>;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3 flex-wrap text-sm text-slate-600 dark:text-slate-300">
        <p>{total > 0 ? t('hobbies.week.total', { time: formatMinutes(total) }) : t('hobbies.week.empty')}</p>
        {anyPlanned && (
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={withPlanned} onChange={() => setWithPlanned(!withPlanned)} className="w-4 h-4 accent-violet-600" />
            {t('hobbies.week.withPlanned')}
          </label>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-7 gap-2">
        {days.map(({ day, items, minutes }) => (
          <section
            key={day}
            aria-label={weekdayName(day)}
            onDragOver={(e) => {
              if (!e.dataTransfer.types.includes(DRAG)) return;
              e.preventDefault();
              setOver(day);
            }}
            onDragLeave={() => setOver(null)}
            onDrop={(e) => drop(e, day)}
            className={`${CARD} p-3 lg:min-h-48 flex flex-col ${day === todayDay || over === day ? '!border-violet-400 dark:!border-violet-500' : ''} ${over === day ? 'ring-2 ring-violet-400/40' : ''}`}
          >
            <h2 className="flex lg:block items-baseline justify-between text-sm font-semibold text-slate-800 dark:text-slate-100">
              {weekdayName(day)}
              <span className="lg:block text-xs font-normal text-slate-500 dark:text-slate-450">{minutes > 0 ? formatMinutes(minutes) : t('hobbies.week.free')}</span>
            </h2>
            {items.length > 0 && (
              <ul className="mt-2 space-y-1.5">
                {items.map(({ hobby, slotId, time, minutes: length }) => (
                  <li key={slotId}>
                    <button
                      {...drag(hobby, slotId)}
                      onClick={() => setEditing({ hobbyId: hobby.id, slotId })}
                      className={`w-full text-left rounded-lg px-2.5 py-1.5 border-l-4 text-xs text-slate-700 dark:text-slate-200 lg:cursor-grab ${stageOf(hobby) === 'planned' ? 'border-dashed opacity-75' : ''}`}
                      style={{ borderColor: hobby.color, backgroundColor: `${hobby.color}26` }}
                    >
                      <span className="block font-medium break-words">
                        {hobby.emoji} {hobby.name}
                      </span>
                      <span className="text-slate-600 dark:text-slate-300">{[time, formatMinutes(length)].filter(Boolean).join(' · ')}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <button
              onClick={() => setEditing({ day })}
              aria-label={t('hobbies.week.addOn', { day: weekdayName(day) })}
              className="mt-2 lg:mt-auto lg:pt-2 flex items-center lg:justify-center gap-1 py-1 text-xs font-medium text-slate-500 dark:text-slate-450 hover:text-violet-700 hover:dark:text-violet-300 transition-colors"
            >
              <Plus size={13} /> {t('hobbies.week.add')}
            </button>
          </section>
        ))}
      </div>

      {flexible.length > 0 && (
        <section className={`${CARD} p-4`}>
          <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-100">{t('hobbies.week.flexible')}</h2>
          <p className="text-xs text-slate-500 dark:text-slate-450 mb-2.5">{t('hobbies.week.flexibleHint')}</p>
          <div className="flex flex-wrap gap-2">
            {flexible.map((h) => (
              <button
                key={h.id}
                {...drag(h)}
                onClick={() => setEditing({ hobbyId: h.id })}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs text-slate-700 dark:text-slate-200 lg:cursor-grab"
                style={{ backgroundColor: `${h.color}26` }}
              >
                {h.emoji} {h.name} · {rhythmText(h)} <CalendarPlus size={13} aria-label={t('hobbies.week.setDays')} />
              </button>
            ))}
          </div>
        </section>
      )}
      {editing && <SlotModal hobbies={shown} {...editing} onClose={() => setEditing(null)} />}
    </div>
  );
}
