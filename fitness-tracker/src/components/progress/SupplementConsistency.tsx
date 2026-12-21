import { Flame } from 'lucide-react';
import { useSupplementStats, describeDay } from '../../hooks/useSupplementStats';
import { formatDate } from '../../utils/dates';
import type { SupplementSeries } from '../../hooks/useSupplementStats';
import { t } from '../../i18n';

const DAYS = 84; // 12 weeks, matching the rest of the Progress page

/**
 * Compressed adherence strip: one thin column per day over 12 weeks, opacity scaled
 * by how many doses were taken. Too narrow for the segmented bars used on the
 * Supplements page, so intensity carries the dose count here instead.
 */
function AdherenceStrip({ series }: { series: SupplementSeries }) {
  return (
    <div className="flex gap-[1px] h-6 items-stretch">
      {series.days.map((day) => {
        const ratio = series.maxDoses > 0 ? day.doses / series.maxDoses : 0;
        return (
          <div
            key={day.date}
            className={`flex-1 min-w-[2px] rounded-[1px] ${day.doses === 0 ? 'bg-slate-100 dark:bg-slate-800' : ''}`}
            style={
              day.doses > 0
                ? { backgroundColor: series.color, opacity: 0.35 + 0.65 * ratio }
                : undefined
            }
            title={`${series.name} · ${formatDate(day.date)} — ${describeDay(day)}`}
          />
        );
      })}
    </div>
  );
}

export function SupplementConsistency() {
  const series = useSupplementStats(DAYS);

  if (series.length === 0) {
    return (
      <p className="text-sm text-slate-400 dark:text-slate-500 py-6 text-center">
        {t('progress.noSupps')}
      </p>
    );
  }

  return (
    <div className="space-y-5">
      {series.map((supp) => (
        <div key={supp.name} className="space-y-2">
          <div className="flex items-baseline justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: supp.color }} />
              <span className="text-sm font-medium text-slate-700 dark:text-slate-200 truncate">{supp.name}</span>
              {supp.currentStreak > 1 && (
                <span className="flex items-center gap-0.5 text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-orange-100 dark:bg-orange-400/10 text-orange-600 dark:text-orange-400">
                  <Flame size={9} />
                  {t('progress.days', { n: supp.currentStreak })}
                </span>
              )}
            </div>
            <div className="flex items-center gap-3 text-[11px] text-slate-400 dark:text-slate-500">
              <span>
                <span className="font-semibold text-slate-600 dark:text-slate-300">{supp.adherencePct}%</span> {t('progress.ofDays')}
              </span>
              <span>{t('progress.doses', { n: supp.totalDoses })}</span>
              {supp.maxDoses > 1 && <span>{t('progress.perDay', { n: supp.avgDosesPerTakenDay.toFixed(1) })}</span>}
              <span>{t('progress.best', { n: supp.longestStreak })}</span>
            </div>
          </div>
          <AdherenceStrip series={supp} />
        </div>
      ))}
      <p className="text-[11px] text-slate-400 dark:text-slate-500 pt-1">
        {t('progress.suppLegend')}
      </p>
    </div>
  );
}
