import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { useT } from '../../i18n';
import { Sheet } from '../shared/Sheet';
import { LabChart } from './LabChart';
import { formatLabValue, historyRows, type LabSeries } from '../../utils/trends';
import { formatDay } from '../../utils/dates';

const dmy = (iso: string) => formatDay(iso);

/** Everything about one measure over time: chart, every value with its change, and the reports. */
export function MeasureHistory({ series, currentDocId, onClose }: { series: LabSeries | null; currentDocId?: string; onClose: () => void }) {
  const { t, tl, locale } = useT();
  const fmt = (n: number) => formatLabValue(n, locale);
  const rows = series ? historyRows(series) : [];
  const first = series?.points[0];
  const last = series?.points[series.points.length - 1];
  const ref =
    series && (series.refLow != null || series.refHigh != null)
      ? series.refLow != null && series.refHigh != null
        ? `${fmt(series.refLow)} – ${fmt(series.refHigh)}`
        : series.refLow != null
          ? `≥ ${fmt(series.refLow)}`
          : `≤ ${fmt(series.refHigh!)}`
      : '—';

  return (
    <Sheet open={Boolean(series)} onClose={onClose} title={series ? tl(series.label) : ''} wide>
      {series && first && last && (
        <>
          {series.points.length > 1 ? (
            <p className="text-sm text-slate-600 dark:text-slate-300 mb-2">
              {t('hist.since', { d: dmy(first.date), from: fmt(first.value), to: fmt(last.value), unit: series.unit ?? '', n: series.points.length })}
            </p>
          ) : (
            <p className="text-sm text-slate-500 dark:text-slate-400 mb-2">{t('hist.single')}</p>
          )}
          <LabChart series={series} height={240} />
          <p className="mt-1 mb-4 text-xs text-slate-500 dark:text-slate-400">
            {t('rec.reference')}: {ref} {series.unit}
          </p>

          <div className="rounded-xl border border-slate-100 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
            {rows.map((r) => {
              const off = r.flag === 'high' || r.flag === 'low';
              const current = r.docId === currentDocId;
              const up = (r.change ?? 0) > 0;
              return (
                <Link
                  key={`${r.docId}-${r.date}`}
                  to={`/exames/${r.docId}`}
                  onClick={onClose}
                  className={`flex items-center gap-3 px-3 py-2.5 hover:bg-slate-50 hover:dark:bg-slate-800/40 ${current ? 'bg-teal-50/70 dark:bg-teal-500/10' : ''}`}
                >
                  <span className="w-24 text-sm tabular-nums text-slate-600 dark:text-slate-300">{dmy(r.date)}</span>
                  <span className={`flex-1 text-sm font-semibold tabular-nums ${off ? 'text-red-700 dark:text-red-300' : 'text-slate-900 dark:text-slate-50'}`}>
                    {fmt(r.value)} <span className="font-normal text-xs text-slate-500">{series.unit}</span> {r.flag === 'high' ? '↑' : r.flag === 'low' ? '↓' : ''}
                  </span>
                  <span className="text-xs tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                    {r.change == null ? t('hist.first') : r.change === 0 ? t('hist.same') : `${up ? '+' : '−'}${fmt(Math.abs(r.change))}${r.changePct != null ? ` (${up ? '+' : '−'}${Math.abs(r.changePct)}%)` : ''}`}
                  </span>
                  {current ? <span className="text-[11px] font-medium text-teal-700 dark:text-teal-300">{t('hist.thisOne')}</span> : <ChevronRight size={15} className="text-slate-400" />}
                </Link>
              );
            })}
          </div>
        </>
      )}
    </Sheet>
  );
}
