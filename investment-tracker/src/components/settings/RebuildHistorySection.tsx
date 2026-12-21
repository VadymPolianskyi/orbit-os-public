import { History, Loader2 } from 'lucide-react';
import { useSnapshotStore } from '../../store/snapshotStore';
import { useRebuildStatus } from '../../store/rebuildStatusStore';
import { longestRecordingGap, valueOverTime } from '../../selectors/portfolioSelectors';
import { isCurrentRebuildRow } from '../../selectors/rebuildSnapshots';
import { runRebuild, runFullRebuild } from '../../utils/runRebuild';
import { formatDateShort } from '../../utils/dateUtils';
import { t, type TKey } from '../../i18n';

const PHASE_LABEL = {
  prices: 'rebuild.phase.prices',
  fx: 'rebuild.phase.fx',
  building: 'rebuild.phase.building',
} as const satisfies Record<string, TKey>;

/**
 * Status of the history rebuild, plus a manual re-run. The rebuild itself runs
 * automatically (see HistoryRebuilder); this is for refining a pass where a
 * price source was rate-limited.
 */
export function RebuildHistorySection() {
  const snapshots = useSnapshotStore((s) => s.snapshots);
  const { running, progress, lastReport, error } = useRebuildStatus();

  const gap = longestRecordingGap(valueOverTime(snapshots.filter((s) => !s.estimated)));
  const rebuiltDays = new Set(snapshots.filter(isCurrentRebuildRow).map((s) => s.date)).size;
  const cal = lastReport?.calibration;

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-5 mb-5">
      <div className="flex items-start gap-3 mb-3">
        <History size={18} className="text-slate-400 dark:text-slate-500 mt-0.5 shrink-0" />
        <div>
          <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-200">{t('rebuild.title')}</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {t('rebuild.desc')}
          </p>
        </div>
      </div>

      {gap ? (
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {t('rebuild.gap')} <span className="font-medium text-slate-700 dark:text-slate-200">{t('rebuild.days', { count: gap.days })}</span>,{' '}
          {formatDateShort(gap.from)} → {formatDateShort(gap.to)}
          {rebuiltDays > 0 ? t('rebuild.reconstructedCount', { count: rebuiltDays }) : t('rebuild.notYet')}
        </p>
      ) : (
        <p className="text-xs text-slate-500 dark:text-slate-400">{t('rebuild.noGaps')}</p>
      )}

      <button
        onClick={() => void runFullRebuild()}
        disabled={running}
        className="inline-flex items-center gap-2 px-3 py-2 mt-3 mr-2 rounded-lg text-sm font-medium bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-60 disabled:cursor-not-allowed transition-colors"
      >
        {t('rebuild.sixMonths')}
      </button>

      {gap && (
        <button
          onClick={() => void runRebuild(true)}
          disabled={running}
          className="inline-flex items-center gap-2 px-3 py-2 mt-3 rounded-lg text-sm font-medium bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-60 disabled:cursor-not-allowed transition-colors"
        >
          {running && <Loader2 size={14} className="animate-spin" />}
          {running ? (progress ? t(PHASE_LABEL[progress.phase]) : t('rebuild.starting')) : t('rebuild.again')}
        </button>
      )}

      {running && progress && progress.total > 0 && (
        <div className="mt-3">
          <div className="h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
            <div className="h-full bg-emerald-500 transition-all" style={{ width: `${Math.round((progress.done / progress.total) * 100)}%` }} />
          </div>
          <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-1">
            {t(PHASE_LABEL[progress.phase])} · {progress.done}/{progress.total} {progress.label}
          </p>
        </div>
      )}

      {lastReport && lastReport.days > 0 && cal && (
        <div className="mt-3 text-xs text-slate-600 dark:text-slate-300 space-y-1">
          <p>
            {t('rebuild.report', { days: lastReport.days, from: formatDateShort(lastReport.from), to: formatDateShort(lastReport.to), count: lastReport.priced.length })}
          </p>
          {Object.keys(cal.offset).length > 0 && (
            <p className="text-slate-500 dark:text-slate-400">{t('rebuild.moving', { list: Object.keys(cal.offset).join(', ') })}</p>
          )}
          {Object.keys(cal.carried).length > 0 && (
            <p className="text-amber-600 dark:text-amber-400">
              {t('rebuild.carried', { list: Object.keys(cal.carried).join(', ') })}
            </p>
          )}
        </div>
      )}

      {error && <p className="mt-3 text-xs text-red-600 dark:text-red-400">{error}</p>}
    </div>
  );
}
