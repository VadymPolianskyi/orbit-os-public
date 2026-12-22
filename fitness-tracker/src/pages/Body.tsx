import { useCallback, useState } from 'react';
import { useOpenFromQuery } from '../hooks/useOpenFromQuery';
import { Plus, Pencil, Trash2, Scale } from 'lucide-react';
import { useBodyStore } from '../store/bodyStore';
import { MeasurementForm } from '../components/body/MeasurementForm';
import { BodyComparison } from '../components/body/BodyComparison';
import { PhotoGallery } from '../components/body/PhotoGallery';
import { EmptyState } from '../components/shared/EmptyState';
import { ConfirmDialog } from '../components/shared/ConfirmDialog';
import { skinfoldSum } from '../utils/anthropometry';
import { formatDate } from '../utils/dates';
import type { BodyEntry } from '../types';
import { t } from '../i18n';
import { lazyChart } from '../shell/lazyChart';

const WeightChart = lazyChart(() => import('../components/body/WeightChart'), 'WeightChart', 220);

export function Body() {
  const { entries, deleteEntry } = useBodyStore();
  const [adding, setAdding] = useState(false);
  useOpenFromQuery(useCallback(() => setAdding(true), []));
  const [editing, setEditing] = useState<BodyEntry | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<BodyEntry | null>(null);
  const [tab, setTab] = useState<'measurements' | 'photos'>('measurements');

  const sorted = [...entries].sort((a, b) => b.date.localeCompare(a.date));

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100">{t('body.title')}</h1>
        <button
          onClick={() => setAdding(true)}
          className="flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium bg-orange-500 hover:bg-orange-600 text-white rounded-lg transition-colors"
        >
          <Plus size={14} /> {t('body.logMeasurement')}
        </button>
      </div>

      {/* Weight chart */}
      {entries.some((e) => e.weight != null) && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 p-5">
          <h2 className="text-sm font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide mb-4">{t('body.weightOverTime')}</h2>
          <WeightChart entries={entries} />
        </div>
      )}

      {/* Tab switcher */}
      <div className="flex gap-1 bg-slate-100/70 dark:bg-slate-800/60 rounded-xl p-1 w-fit">
        {(['measurements', 'photos'] as const).map((k) => (
          <button
            key={k}
            onClick={() => setTab(k)}
            className={`px-4 py-1.5 rounded-lg text-sm font-medium transition-colors capitalize ${
              tab === k
                ? 'bg-white dark:bg-slate-700 text-orange-600 dark:text-orange-400 shadow-sm'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
            }`}
          >
            {t(`body.tab.${k}`)}
          </button>
        ))}
      </div>

      {tab === 'measurements' && (
        <>
          <BodyComparison entries={entries} />
          {sorted.length === 0 ? (
            <EmptyState icon={<Scale size={40} />} title={t('body.noMeas')} description={t('body.noMeasDesc')} />
          ) : (
            <div className="space-y-2">
              {sorted.map((entry) => (
                <div key={entry.id} className="bg-white dark:bg-slate-900 rounded-xl border border-slate-100 dark:border-slate-800 px-4 py-3 flex items-center justify-between group">
                  <div>
                    <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">{formatDate(entry.date)}</p>
                    <div className="flex flex-wrap gap-3 mt-1 text-xs text-slate-500 dark:text-slate-400">
                      {entry.weight != null && <span className="font-medium text-slate-700 dark:text-slate-200">{entry.weight} kg</span>}
                      {entry.bodyFat != null && <span>{t('body.pctFat', { v: entry.bodyFat })}</span>}
                      {entry.chest != null && <span>{t('body.chestV', { v: entry.chest })}</span>}
                      {entry.waist != null && <span>{t('body.waistV', { v: entry.waist })}</span>}
                      {entry.hips != null && <span>{t('body.hipsV', { v: entry.hips })}</span>}
                      {entry.thigh != null && <span>{t('body.thighV', { v: entry.thigh })}</span>}
                      {entry.arm != null && <span>{t('body.armV', { v: entry.arm })}</span>}
                      {entry.skinfolds && <span>{t('body.sfV', { v: skinfoldSum(entry.skinfolds) ?? 0 })}</span>}
                    </div>
                    {entry.note && <p className="text-xs text-slate-400 dark:text-slate-500 mt-0.5 italic">{entry.note}</p>}
                  </div>
                  <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                    <button onClick={() => setEditing(entry)} className="p-1.5 text-slate-400 hover:text-orange-500 hover:bg-orange-50 dark:hover:bg-orange-400/10 rounded-lg transition-colors">
                      <Pencil size={13} />
                    </button>
                    <button onClick={() => setConfirmDelete(entry)} aria-label={t('body.delM')} className="p-1.5 text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-400/10 rounded-lg transition-colors">
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {tab === 'photos' && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 p-5">
          <PhotoGallery />
        </div>
      )}

      {adding && <MeasurementForm onClose={() => setAdding(false)} />}
      {editing && <MeasurementForm initial={editing} onClose={() => setEditing(null)} />}
      {confirmDelete && (
        <ConfirmDialog
          title={t('body.delMQ')}
          message={t('body.delMMsg', { date: formatDate(confirmDelete.date) })}
          onConfirm={() => { deleteEntry(confirmDelete.id); setConfirmDelete(null); }}
          onCancel={() => setConfirmDelete(null)}
        />
      )}
    </div>
  );
}
