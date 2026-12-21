import { useEffect, useMemo, useRef } from 'react';
import { subDays, format } from 'date-fns';
import { useSupplementStats, describeDay } from '../../hooks/useSupplementStats';
import { formatDate } from '../../utils/dates';
import type { SupplementDay, SupplementSeries } from '../../hooks/useSupplementStats';
import { useToday } from '../../hooks/useToday';
import { t } from '../../i18n';

const DAYS = 30;
/** Above this, segments get too thin to count — the cell switches to a filled bar. */
const MAX_SEGMENTS = 6;

/**
 * One day's doses as a fixed-height bar split into `segments` slots, filled from the
 * bottom. A binary dot can't distinguish one Omega-3 from three; this shows 1-of-3
 * versus 3-of-3 at a glance while keeping every row the same height.
 */
function DoseCell({ day, series, isToday }: { day: SupplementDay; series: SupplementSeries; isToday: boolean }) {
  const segments = Math.min(series.maxDoses, MAX_SEGMENTS);
  // When a day exceeds the segment cap, scale so a full bar still means "the most".
  const filled =
    series.maxDoses <= MAX_SEGMENTS
      ? day.doses
      : Math.ceil((day.doses / series.maxDoses) * MAX_SEGMENTS);

  return (
    <td
      className={`text-center px-[2px] py-1 ${isToday ? 'bg-orange-50 dark:bg-orange-950/20' : ''}`}
      title={`${series.name} · ${formatDate(day.date)} — ${describeDay(day)}`}
    >
      <div className="flex flex-col-reverse gap-[1px] w-3.5 h-4 mx-auto">
        {Array.from({ length: segments }, (_, i) => (
          <div
            key={i}
            className={`flex-1 rounded-[1px] ${i < filled ? '' : 'bg-slate-100 dark:bg-slate-800'}`}
            style={i < filled ? { backgroundColor: series.color } : undefined}
          />
        ))}
      </div>
    </td>
  );
}

export function SupplementTimeline() {
  const series = useSupplementStats(DAYS);
  const todayStr = useToday();

  const days = useMemo(
    () =>
      Array.from({ length: DAYS }, (_, i) => {
        const d = subDays(new Date(`${todayStr}T00:00:00`), DAYS - 1 - i);
        return {
          dateStr: format(d, 'yyyy-MM-dd'),
          dayNum: format(d, 'd'),
          monthLabel: format(d, 'MMM'),
          isFirstOfMonth: format(d, 'd') === '1',
        };
      }),
    [todayStr]
  );

  const scrollRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollLeft = scrollRef.current.scrollWidth;
  }, [series.length]);

  if (series.length === 0) return null;

  const anyMultiDose = series.some((s) => s.maxDoses > 1);

  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 p-5">
      <div className="flex items-baseline justify-between gap-3 mb-4">
        <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">{t('pages.s.hist')}</p>
        {anyMultiDose && (
          <p className="text-[11px] text-slate-400 dark:text-slate-500">{t('pages.s.bar')}</p>
        )}
      </div>

      <div ref={scrollRef} className="overflow-x-auto">
        <table className="border-separate border-spacing-0">
          <thead>
            <tr>
              <th className="sticky left-0 z-10 bg-white dark:bg-slate-900 min-w-[150px] w-[150px]" />
              {days.map((day) => (
                <th key={day.dateStr} className="text-center min-w-[22px] w-[22px] pb-1">
                  {day.isFirstOfMonth && (
                    <div className="text-[9px] font-normal text-orange-400 leading-none mb-0.5">{day.monthLabel}</div>
                  )}
                  <span
                    className={`text-[10px] leading-none ${
                      day.dateStr === todayStr ? 'font-bold text-orange-500' : 'text-slate-400 dark:text-slate-500'
                    }`}
                  >
                    {day.dayNum}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {series.map((supp) => (
              <tr key={supp.name}>
                <td className="sticky left-0 z-10 bg-white dark:bg-slate-900 py-1 pr-3 align-middle">
                  <div className="flex items-center gap-1.5">
                    <div className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: supp.color }} />
                    <div className="min-w-0">
                      <p className="text-xs text-slate-600 dark:text-slate-300 truncate max-w-[120px]" title={supp.name}>
                        {supp.name}
                      </p>
                      <p className="text-[10px] text-slate-400 dark:text-slate-500">
                        {t('pages.s.daysOf', { n: supp.daysTaken, total: DAYS })}
                        {supp.maxDoses > 1 && t('pages.s.perDay', { n: supp.avgDosesPerTakenDay.toFixed(1) })}
                      </p>
                    </div>
                  </div>
                </td>
                {days.map((day, i) => (
                  <DoseCell
                    key={day.dateStr}
                    day={supp.days[i]}
                    series={supp}
                    isToday={day.dateStr === todayStr}
                  />
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {anyMultiDose && (
        <div className="flex items-center gap-4 mt-4 pt-3 border-t border-slate-100 dark:border-slate-800">
          {series
            .filter((s) => s.maxDoses > 1)
            .map((s) => (
              <div key={s.name} className="flex items-center gap-2">
                <div className="flex items-end gap-[2px]">
                  {Array.from({ length: Math.min(s.maxDoses, MAX_SEGMENTS) }, (_, n) => (
                    <div key={n} className="flex flex-col-reverse gap-[1px] w-2 h-4">
                      {Array.from({ length: Math.min(s.maxDoses, MAX_SEGMENTS) }, (_, i) => (
                        <div
                          key={i}
                          className={`flex-1 rounded-[1px] ${i <= n ? '' : 'bg-slate-100 dark:bg-slate-800'}`}
                          style={i <= n ? { backgroundColor: s.color } : undefined}
                        />
                      ))}
                    </div>
                  ))}
                </div>
                <span className="text-[10px] text-slate-400 dark:text-slate-500">
                  {t('pages.s.doses', { n: Math.min(s.maxDoses, MAX_SEGMENTS) })}
                </span>
              </div>
            ))}
        </div>
      )}
    </div>
  );
}
