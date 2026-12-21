import { useState } from 'react';
import type { HeatDay } from '../../selectors/moneyFlowSelectors';
import { formatBRL, monthName } from '../../utils/formatters';
import { toLocalISODate } from '../../utils/dateUtils';
import { useChartTheme } from '../insights/chartTheme';
import './flow.css';
import { t, locale } from '../../i18n';

interface Props {
  days: Map<string, HeatDay>;
  mode: 'month' | 'year';
  year: number;
  month: number;
  categoryName?: (id: string) => string;
}

/** Short weekday names, Monday first, in the person's language. 2024-01-01 was a Monday. */
const weekdayNames = () =>
  Array.from({ length: 7 }, (_, i) => new Date(2024, 0, 1 + i).toLocaleDateString(locale(), { weekday: 'short' }).replace('.', ''));
const mondayIndex = (d: Date) => (d.getDay() + 6) % 7;

/**
 * Calendar of ad-hoc spending: one cell per day, darker = more spent. Month mode
 * is a Monday-first calendar with amounts; year mode a compact week grid. Click
 * a day to see what was bought; the weekday strip shows spending habits.
 */
export function SpendingHeatmap({ days, mode, year, month, categoryName }: Props) {
  const ct = useChartTheme();
  const WEEKDAYS = weekdayNames();
  const [selected, setSelected] = useState<string | null>(null);
  const max = Math.max(1, ...[...days.values()].map((d) => d.total));
  const todayISO = toLocalISODate(new Date());

  const fill = (total: number) => {
    if (total <= 0) return ct.isDark ? '#1e293b' : '#f1f5f9';
    const k = Math.sqrt(total / max); // sqrt keeps small days visible next to one big one
    return `rgba(${ct.isDark ? '96,165,250' : '37,99,235'}, ${0.15 + k * 0.85})`;
  };

  // Every date of the period, as a list of Monday-first weeks.
  const first = mode === 'month' ? new Date(year, month - 1, 1) : new Date(year, 0, 1);
  const last = mode === 'month' ? new Date(year, month, 0) : new Date(year, 11, 31);
  const weeks: (string | null)[][] = [];
  let week: (string | null)[] = new Array(mondayIndex(first)).fill(null);
  for (const d = new Date(first); d <= last; d.setDate(d.getDate() + 1)) {
    week.push(toLocalISODate(d));
    if (week.length === 7) { weeks.push(week); week = []; }
  }
  if (week.length) weeks.push([...week, ...new Array(7 - week.length).fill(null)]);

  // Average per weekday over the period's days that have already happened.
  const byWeekday = WEEKDAYS.map(() => ({ total: 0, days: 0 }));
  for (const w of weeks) w.forEach((iso, i) => {
    if (!iso || iso > todayISO) return;
    byWeekday[i].days++;
    byWeekday[i].total += days.get(iso)?.total ?? 0;
  });
  const avg = byWeekday.map((w) => (w.days ? w.total / w.days : 0));
  const maxAvg = Math.max(1, ...avg);

  const sel = selected ? days.get(selected) : undefined;
  const periodTotal = [...days.values()].reduce((s, d) => s + d.total, 0);
  const activeDays = [...days.values()].filter((d) => d.total > 0).length;

  return (
    <div>
      <div className="flex gap-4 text-xs text-slate-500 dark:text-slate-400 mb-3 flex-wrap">
        <span>{t('flow.hmTotal')} <strong className="text-slate-700 dark:text-slate-200">{formatBRL(periodTotal)}</strong></span>
        <span>{t('flow.hmDays')} <strong className="text-slate-700 dark:text-slate-200">{activeDays}</strong></span>
        {activeDays > 0 && <span>{t('flow.hmAvg')} <strong className="text-slate-700 dark:text-slate-200">{formatBRL(Math.round(periodTotal / activeDays))}</strong></span>}
      </div>

      {mode === 'month' ? (
        <div className="grid grid-cols-7 gap-1.5">
          {WEEKDAYS.map((w, i) => (
            <div key={w} className={`text-[11px] text-center font-medium ${i >= 5 ? 'text-violet-500 dark:text-violet-400' : 'text-slate-400 dark:text-slate-500'}`}>{w}</div>
          ))}
          {weeks.flat().map((iso, i) => {
            if (!iso) return <div key={`x${i}`} />;
            const d = days.get(iso);
            const total = d?.total ?? 0;
            const strong = total > 0 && Math.sqrt(total / max) > 0.55;
            return (
              <button
                key={iso}
                type="button"
                onClick={() => setSelected(iso === selected ? null : iso)}
                className={`flow-pop h-14 rounded-lg p-1.5 text-left transition-transform hover:scale-105 ${selected === iso ? 'ring-2 ring-blue-500' : ''} ${iso === todayISO ? 'outline outline-1 outline-blue-400' : ''} ${i % 7 >= 5 ? 'border border-violet-200/70 dark:border-violet-400/20' : ''}`}
                style={{ backgroundColor: fill(total), animationDelay: `${i * 0.012}s` }}
                title={total ? `${iso}: ${formatBRL(total)}` : iso}
              >
                <div className={`text-[10px] font-semibold ${strong ? 'text-white' : 'text-slate-500 dark:text-slate-400'}`}>{Number(iso.slice(8))}</div>
                {total > 0 && (
                  <div className={`text-[10px] tabular-nums mt-1 truncate ${strong ? 'text-white' : 'text-slate-700 dark:text-slate-200'}`}>
                    {formatBRL(total).replace(/,\d\d$/, '')}
                  </div>
                )}
              </button>
            );
          })}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <div className="inline-flex gap-[3px]">
            <div className="flex flex-col gap-[3px] mr-1">
              {WEEKDAYS.map((w, i) => <div key={w} className="h-3 text-[9px] leading-3 text-slate-400 dark:text-slate-500">{i % 2 === 0 ? w : ''}</div>)}
            </div>
            {weeks.map((w, wi) => (
              <div key={wi} className="flex flex-col gap-[3px]">
                {w.map((iso, di) =>
                  iso ? (
                    <button
                      key={iso}
                      type="button"
                      onClick={() => setSelected(iso === selected ? null : iso)}
                      className={`w-3 h-3 rounded-[3px] transition-transform hover:scale-150 ${selected === iso ? 'ring-1 ring-blue-500' : ''}`}
                      style={{ backgroundColor: fill(days.get(iso)?.total ?? 0) }}
                      title={`${iso}${days.get(iso) ? `: ${formatBRL(days.get(iso)!.total)}` : ''}`}
                    />
                  ) : (
                    <div key={`x${di}`} className="w-3 h-3" />
                  ),
                )}
              </div>
            ))}
          </div>
          <div className="flex gap-[3px] ml-7 mt-1 text-[9px] text-slate-400 dark:text-slate-500">
            {Array.from({ length: 12 }, (_, m) => <span key={m} style={{ width: `${(53 / 12) * 15 - 3}px` }}>{monthName(m + 1)}</span>)}
          </div>
        </div>
      )}

      {sel && (
        <div className="flow-fade mt-3 rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 p-3">
          <div className="flex justify-between text-xs font-semibold text-slate-700 dark:text-slate-200 mb-2">
            <span>{new Date(`${sel.date}T12:00:00`).toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long' })}</span>
            <span className="tabular-nums">{formatBRL(sel.total)}</span>
          </div>
          <ul className="space-y-1">
            {[...sel.entries].sort((a, b) => (b.actualAmount ?? b.plannedAmount) - (a.actualAmount ?? a.plannedAmount)).map((e) => (
              <li key={e.id} className="flex justify-between gap-3 text-xs text-slate-600 dark:text-slate-300">
                <span className="truncate">{e.name}{categoryName && <span className="text-slate-400 dark:text-slate-500"> · {categoryName(e.categoryId)}</span>}</span>
                <span className="tabular-nums whitespace-nowrap">{formatBRL(e.actualAmount ?? e.plannedAmount)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {selected && !sel && <p className="mt-3 text-xs text-slate-400 dark:text-slate-500">{t('flow.hmNone', { date: new Date(`${selected}T12:00:00`).toLocaleDateString(locale()) })}</p>}

      <div className="mt-4">
        <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1.5">{t('flow.hmWeekday')}</div>
        <div className="grid grid-cols-7 gap-1.5 items-end h-20">
          {avg.map((v, i) => (
            <div key={i} className="flex flex-col items-center justify-end h-full gap-1">
              <span className="text-[9px] tabular-nums text-slate-400 dark:text-slate-500">{v > 0 ? formatBRL(Math.round(v)).replace(/,\d\d$/, '') : ''}</span>
              <div
                className="w-full rounded-t-md transition-all duration-700"
                style={{ height: `${Math.max(2, (v / maxAvg) * 44)}px`, backgroundColor: i >= 5 ? '#8b5cf6' : ct.spent, opacity: 0.85 }}
              />
              <span className={`text-[10px] ${i >= 5 ? 'text-violet-500 dark:text-violet-400' : 'text-slate-400 dark:text-slate-500'}`}>{WEEKDAYS[i]}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
