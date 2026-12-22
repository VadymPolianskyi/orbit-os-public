import { formatLocal } from '../../utils/dates';
import { ACTIVITY_COLORS, ACTIVITY_LABELS } from '../workouts/activityMeta';
import type { TrainingStats, TrainingDay } from '../../hooks/useTrainingStats';
import { t } from '../../i18n';

/** Mon, Wed, Fri and Sun in the person's language; the rows between stay blank. 1 January 2024 was a Monday. */
const dayNames = () => Array.from({ length: 7 }, (_, i) => (i % 2 ? '' : formatLocal(new Date(2024, 0, 1 + i), 'EEEEEE')));

/**
 * Rest days are the point of this chart, so they get a visible slot rather than
 * being blank space: every day in the window is a cell, trained days take their
 * activity's hue at an opacity scaled by effort, rest days stay flat grey.
 */
function dayColor(day: TrainingDay): string | undefined {
  if (day.isFuture || day.isRest) return undefined;
  // On a two-a-day, the session that burned most defines the cell's hue.
  const primary = day.sessions.reduce((best, s) =>
    (s.caloriesBurned ?? 0) > (best.caloriesBurned ?? 0) ? s : best
  , day.sessions[0]);
  return ACTIVITY_COLORS[primary.type];
}

function dayOpacity(day: TrainingDay, maxLoad: number): number {
  if (maxLoad <= 0) return 1;
  const load = day.calories > 0 ? day.calories : day.minutes * 8; // rough stand-in when kcal is missing
  return 0.35 + 0.65 * Math.min(1, load / maxLoad);
}

export function TrainingCalendar({ stats }: { stats: TrainingStats }) {
  const { days, typesPresent } = stats;

  const maxLoad = Math.max(
    ...days.map((d) => (d.calories > 0 ? d.calories : d.minutes * 8)),
    1
  );

  // Chunk into week columns of 7 (the hook already aligns day 0 to a Monday).
  const weeks: TrainingDay[][] = [];
  for (let i = 0; i < days.length; i += 7) weeks.push(days.slice(i, i + 7));

  // Month labels above the first column of each new month.
  const monthLabels = weeks.map((week, i) => {
    const first = week[0];
    if (!first) return '';
    const m = formatLocal(new Date(first.date + 'T00:00:00'), 'MMM');
    const prev = weeks[i - 1]?.[0];
    if (!prev) return m;
    return formatLocal(new Date(prev.date + 'T00:00:00'), 'MMM') === m ? '' : m;
  });

  return (
    <div className="space-y-3">
      <div className="overflow-x-auto">
        <div className="inline-flex gap-[3px] min-w-full">
          {/* Day-of-week gutter */}
          <div className="flex flex-col gap-[3px] pr-1 pt-[18px]">
            {dayNames().map((d, i) => (
              <div key={i} className="h-3.5 text-[9px] leading-[14px] text-slate-400 dark:text-slate-500 w-6 text-right">
                {d}
              </div>
            ))}
          </div>

          {weeks.map((week, wi) => (
            <div key={wi} className="flex flex-col gap-[3px]">
              <div className="h-[15px] text-[9px] text-slate-400 dark:text-slate-500 whitespace-nowrap">
                {monthLabels[wi]}
              </div>
              {Array.from({ length: 7 }, (_, di) => {
                const day = week[di];
                if (!day || day.isFuture) {
                  return <div key={di} className="w-3.5 h-3.5 rounded-[3px]" />;
                }
                const color = dayColor(day);
                const title = day.isRest
                  ? `${formatLocal(new Date(day.date + 'T00:00:00'), 'EEE, MMM d')} — Rest day`
                  : `${formatLocal(new Date(day.date + 'T00:00:00'), 'EEE, MMM d')} — ${day.types
                      .map((t) => ACTIVITY_LABELS[t])
                      .join(', ')} · ${day.minutes} min${day.calories > 0 ? ` · ${day.calories} kcal` : ''}`;
                return (
                  <div
                    key={di}
                    title={title}
                    className={`w-3.5 h-3.5 rounded-[3px] transition-transform hover:scale-125 ${
                      day.isRest ? 'bg-slate-100 dark:bg-slate-800' : ''
                    }`}
                    style={color ? { backgroundColor: color, opacity: dayOpacity(day, maxLoad) } : undefined}
                  />
                );
              })}
            </div>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[11px]">
        <span className="flex items-center gap-1 text-slate-500 dark:text-slate-400">
          <span className="inline-block w-2.5 h-2.5 rounded-[3px] bg-slate-100 dark:bg-slate-800" />
          {t('progress.rest')}
        </span>
        {typesPresent.map((t) => (
          <span key={t} className="flex items-center gap-1 text-slate-500 dark:text-slate-400">
            <span className="inline-block w-2.5 h-2.5 rounded-[3px]" style={{ backgroundColor: ACTIVITY_COLORS[t] }} />
            {ACTIVITY_LABELS[t]}
          </span>
        ))}
        <span className="text-slate-400 dark:text-slate-500 ml-auto">{t('progress.harder')}</span>
      </div>
    </div>
  );
}
