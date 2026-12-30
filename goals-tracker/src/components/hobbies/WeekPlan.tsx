import { weekPlan } from '../../utils/hobbies';
import { rhythmText, weekdayName } from '../../utils/hobbyText';
import { formatMinutes } from '../../utils/timeStats';
import { useToday } from '../../hooks/useToday';
import { CARD } from './ui';
import type { Hobby } from '../../types';
import { t } from '../../i18n';

/** The week as the current hobbies fill it: seven columns, or a list of days on a phone. */
export function WeekPlan({ active, onOpen }: { active: Hobby[]; onOpen: (h: Hobby) => void }) {
  const todayDay = new Date(`${useToday()}T12:00:00`).getDay();
  const flexible = active.filter((h) => h.slots.length === 0);
  const days = weekPlan(active);

  return (
    <div className="space-y-4">
      {flexible.length === active.length && <p className={`${CARD} p-4 text-sm text-slate-600 dark:text-slate-300`}>{t('hobbies.week.empty')}</p>}
      <div className="grid grid-cols-1 lg:grid-cols-7 gap-2">
        {days.map(({ day, items, minutes }) => (
          <section key={day} className={`${CARD} p-3 lg:min-h-40 ${day === todayDay ? '!border-violet-400 dark:!border-violet-500' : ''}`}>
            <h2 className="flex lg:block items-baseline justify-between text-sm font-semibold text-slate-800 dark:text-slate-100">
              {weekdayName(day)}
              <span className="lg:block text-xs font-normal text-slate-500 dark:text-slate-450">{minutes > 0 ? formatMinutes(minutes) : t('hobbies.week.free')}</span>
            </h2>
            {items.length > 0 && (
              <ul className="mt-2 space-y-1.5">
                {items.map(({ hobby, slotId, time, minutes: length }) => (
                  <li key={slotId}>
                    <button
                      onClick={() => onOpen(hobby)}
                      className="w-full text-left rounded-lg px-2.5 py-1.5 border-l-4 text-xs text-slate-700 dark:text-slate-200"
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
          </section>
        ))}
      </div>
      {flexible.length > 0 && (
        <section className={`${CARD} p-4`}>
          <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-100 mb-2">{t('hobbies.week.flexible')}</h2>
          <div className="flex flex-wrap gap-2">
            {flexible.map((h) => (
              <button key={h.id} onClick={() => onOpen(h)} className="px-3 py-1.5 rounded-lg text-xs text-slate-700 dark:text-slate-200" style={{ backgroundColor: `${h.color}26` }}>
                {h.emoji} {h.name} · {rhythmText(h)}
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
