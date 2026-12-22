import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import { useContainerSize } from '../../hooks/useContainerWidth';
import { Pencil, Trash2 } from 'lucide-react';
import { useHabitStore } from '../../store/habitStore';
import { daysIn, getLog, todayKey } from '../../utils/habitStats';
import { sortedHabits } from '../../utils/habitCharts';
import { EmptyState } from '../shared/EmptyState';
import { Sparkles } from 'lucide-react';
import type { Habit } from '../../types';
import { t, locale } from '../../i18n';

const LABEL_COL_WIDE = 220; // px — the sticky habit-name column
const LABEL_COL_NARROW = 128; // …on a phone, where 220 would leave room for four days
const NARROW_BELOW = 520;
const DAY_COL = 32; // px — one day; also the tap target

interface Props {
  year: number;
  month: number; // 0-11
  onEdit: (habit: Habit) => void;
  onDelete: (habit: Habit) => void;
}

function tipLabel(status: 'success' | 'fail' | null, dateLabel: string) {
  const state = status === 'success' ? t('habits.grid.done') : status === 'fail' ? t('habits.grid.missed') : t('habits.grid.notTracked');
  return `${dateLabel}: ${state}`;
}

export function HabitGrid({ year, month, onEdit, onDelete }: Props) {
  const habits = sortedHabits(useHabitStore((s) => s.habits));
  const logs = useHabitStore((s) => s.logs);
  const cycleLog = useHabitStore((s) => s.cycleLog);
  const [hoveredHabit, setHoveredHabit] = useState<string | null>(null);
  const { ref: sizeRef, width } = useContainerSize<HTMLDivElement>();
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const setRefs = useCallback(
    (el: HTMLDivElement | null) => {
      sizeRef(el);
      scrollRef.current = el;
    },
    [sizeRef]
  );
  const labelCol = width > 0 && width < NARROW_BELOW ? LABEL_COL_NARROW : LABEL_COL_WIDE;
  const habitCount = habits.length;

  // On the current month, bring today's column into view — otherwise a narrow screen opens on the 1st.
  useEffect(() => {
    const el = scrollRef.current;
    const now = new Date();
    if (!el || habitCount === 0 || now.getFullYear() !== year || now.getMonth() !== month) return;
    // The name column sticks to the left, so the visible days are what's right of it: centre today there.
    const todayCentre = labelCol + (now.getDate() - 1) * DAY_COL + DAY_COL / 2;
    el.scrollLeft = Math.max(0, todayCentre - (el.clientWidth + labelCol) / 2);
  }, [year, month, habitCount, labelCol]);

  if (habits.length === 0) {
    return (
      <EmptyState icon={<Sparkles size={40} />} title={t('habits.grid.emptyTitle')} description={t('habits.grid.emptyText')} />
    );
  }

  const days = daysIn(year, month);
  // One-letter weekday initials in the person's language (S M T … / D S T …).
  const wdFmt = new Intl.DateTimeFormat(locale(), { weekday: 'narrow' });
  const dateFmt = new Intl.DateTimeFormat(locale(), { month: 'short', day: 'numeric' });
  const today = todayKey();

  return (
    <div ref={setRefs} className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl overflow-x-auto">
      <div className="inline-grid" style={{ gridTemplateColumns: `${labelCol}px repeat(${days}, ${DAY_COL}px)` }}>
        <div className="sticky left-0 z-10 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs font-medium text-slate-500 dark:text-slate-450 border-b border-r border-slate-100 dark:border-slate-800">
          {t('habits.grid.habit')}
        </div>
        {Array.from({ length: days }, (_, i) => i + 1).map((d) => {
          const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
          const dow = new Date(year, month, d).getDay();
          const isToday = dateStr === today;
          const isWeekend = dow === 0 || dow === 6;
          return (
            <div
              key={d}
              className={`px-1 py-2 text-center text-[10px] border-b border-slate-100 dark:border-slate-800 ${
                isToday
                  ? 'text-violet-600 dark:text-violet-400 font-semibold border-b-2 border-b-violet-500'
                  : isWeekend
                  ? 'text-slate-500 dark:text-slate-450 bg-slate-50/50 dark:bg-slate-800/30'
                  : 'text-slate-500 dark:text-slate-450'
              }`}
            >
              <div>{d}</div>
              <div>{wdFmt.format(new Date(year, month, d))}</div>
            </div>
          );
        })}

        {habits.map((habit, i) => {
          const showHeader = habit.type !== habits[i - 1]?.type;
          return (
            <Fragment key={habit.id}>
              {showHeader && (
                <div
                  key={`header-${habit.type}`}
                  className="col-span-full bg-slate-50 dark:bg-slate-800/40 px-3 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 border-b border-slate-100 dark:border-slate-800"
                  style={{ gridColumn: `1 / -1` }}
                >
                  {/* The row spans every day of the month: the label itself stays in view, not the row. */}
                  <span className="sticky left-3">{habit.type === 'avoid' ? t('habits.toAvoid') : t('habits.toDo')}</span>
                </div>
              )}
              <div
                key={habit.id}
                onMouseEnter={() => setHoveredHabit(habit.id)}
                onMouseLeave={() => setHoveredHabit(null)}
                className="sticky left-0 z-10 bg-white dark:bg-slate-900 flex items-center justify-between gap-1 px-3 py-1.5 border-b border-r border-slate-100 dark:border-slate-800"
              >
                <span className="flex items-center gap-1.5 min-w-0 text-sm text-slate-700 dark:text-slate-200">
                  <span className="flex-shrink-0">{habit.emoji}</span>
                  <span className="truncate" title={habit.name}>{habit.name}</span>
                </span>
                {hoveredHabit === habit.id && (
                  <span className="flex gap-0.5 flex-shrink-0">
                    <button onClick={() => onEdit(habit)} aria-label={t('habits.grid.editHabit')} className="p-0.5 text-slate-400 hover:text-violet-500">
                      <Pencil size={12} />
                    </button>
                    <button onClick={() => onDelete(habit)} aria-label={t('habits.grid.deleteHabit')} className="p-0.5 text-slate-400 hover:text-rose-500">
                      <Trash2 size={12} />
                    </button>
                  </span>
                )}
              </div>
              {Array.from({ length: days }, (_, i) => i + 1).map((d) => {
                const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
                const isFuture = dateStr > today;
                const status = getLog(logs, dateStr, habit.id);
                const dateLabel = dateFmt.format(new Date(year, month, d));
                return (
                  <div key={d} className="flex items-center justify-center border-b border-slate-50 dark:border-slate-800/60 py-1.5">
                    {isFuture ? (
                      <div className="w-3.5 h-3.5 rounded-full bg-slate-100 dark:bg-slate-800 opacity-30" />
                    ) : (
                      <button
                        onClick={() => cycleLog(dateStr, habit.id)}
                        title={tipLabel(status, dateLabel)}
                        aria-label={`${habit.name}, ${tipLabel(status, dateLabel)}`}
                        // The whole 32px cell is the target; the dot is just what you see.
                        className="group w-8 h-8 -my-1.5 flex items-center justify-center rounded-lg"
                      >
                        <span
                          className={`w-3.5 h-3.5 rounded-full transition-transform duration-150 group-hover:scale-125 group-active:scale-90 ${
                            status ? '' : 'bg-slate-100 dark:bg-slate-800 group-hover:bg-slate-200 group-hover:dark:bg-slate-700'
                          }`}
                          style={{ backgroundColor: status === 'success' ? habit.color : status === 'fail' ? '#f87171' : undefined }}
                        />
                      </button>
                    )}
                  </div>
                );
              })}
            </Fragment>
          );
        })}
      </div>
    </div>
  );
}
