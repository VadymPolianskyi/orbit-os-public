import { useHabitStore } from '../../store/habitStore';
import { currentStreak, bestStreak } from '../../utils/habitStats';
import { t } from '../../i18n';

// Plain CSS bars rather than a Recharts horizontal BarChart — this app's own
// progress bars (NodeDetailCard, ListView, HabitStatCard) already use this
// pattern reliably; a `layout="vertical"` Recharts BarChart with two
// ungrouped number series proved to compute a wildly wrong value-axis scale
// in this setup (bars a fraction of a pixel wide regardless of an explicit
// `domain`), so plain divs sidestep that entirely and guarantee bars are
// exactly proportional to the real values.
export function StreakLeaderboardChart() {
  const habits = useHabitStore((s) => s.habits);
  const logs = useHabitStore((s) => s.logs);

  if (habits.length === 0) return null;

  const data = habits
    .map((h) => ({ name: h.name, color: h.color, current: currentStreak(logs, h.id), best: bestStreak(logs, h.id) }))
    .sort((a, b) => b.current - a.current);

  const maxVal = Math.max(1, ...data.flatMap((d) => [d.current, d.best]));

  return (
    <div>
      <div className="flex items-center gap-3 mb-3 justify-center text-[11px] text-slate-600 dark:text-slate-300">
        <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-slate-300 dark:bg-slate-600" /> {t('habits.board.best')}</span>
        <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-violet-500" /> {t('habits.board.current')}</span>
      </div>
      <div className="space-y-3">
        {data.map((d) => (
          <div key={d.name}>
            <div className="flex items-center justify-between text-xs mb-1">
              <span className="text-slate-600 dark:text-slate-300 font-medium truncate">{d.name}</span>
              <span className="text-slate-500 dark:text-slate-450 flex-shrink-0">{t('habits.board.row', { current: d.current, best: d.best })}</span>
            </div>
            <div className="relative h-2.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
              <div
                className="absolute inset-y-0 left-0 rounded-full bg-slate-300 dark:bg-slate-600 transition-all"
                style={{ width: `${(d.best / maxVal) * 100}%` }}
              />
              <div
                className="absolute inset-y-0 left-0 rounded-full transition-all"
                style={{ width: `${(d.current / maxVal) * 100}%`, backgroundColor: d.color }}
              />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
