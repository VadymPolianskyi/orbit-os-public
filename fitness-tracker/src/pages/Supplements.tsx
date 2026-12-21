import { useState } from 'react';
import { Plus, Pill, ChevronLeft, ChevronRight } from 'lucide-react';
import { subDays, addDays, format } from 'date-fns';
import { useSupplementStore } from '../store/supplementStore';
import { SupplementForm } from '../components/supplements/SupplementForm';
import { SupplementRow } from '../components/supplements/SupplementRow';
import { SupplementTimeline } from '../components/supplements/SupplementTimeline';
import { EmptyState } from '../components/shared/EmptyState';
import { formatDate, today } from '../utils/dates';
import { t } from '../i18n';

export function Supplements() {
  const todayStr = today();
  const [date, setDate] = useState(todayStr);
  const [adding, setAdding] = useState(false);
  const allEntries = useSupplementStore((s) => s.entries);
  const entries = allEntries.filter((e) => e.date === date);

  function prev() { setDate(format(subDays(new Date(date + 'T12:00:00'), 1), 'yyyy-MM-dd')); }
  function next() {
    const n = format(addDays(new Date(date + 'T12:00:00'), 1), 'yyyy-MM-dd');
    if (n <= todayStr) setDate(n);
  }

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100">{t('pages.s.title')}</h1>
        <button
          onClick={() => setAdding(true)}
          className="flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium bg-orange-500 hover:bg-orange-600 text-white rounded-lg transition-colors"
        >
          <Plus size={14} /> {t('pages.s.add')}
        </button>
      </div>

      {/* Date navigator */}
      <div className="flex items-center gap-3">
        <button onClick={prev} className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors">
          <ChevronLeft size={16} />
        </button>
        <div className="flex-1 text-center">
          <p className="font-semibold text-slate-800 dark:text-slate-100">{formatDate(date)}</p>
          {date === todayStr && <p className="text-xs text-orange-500">{t('pages.s.today')}</p>}
        </div>
        <button onClick={next} disabled={date === todayStr} className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors disabled:opacity-30 disabled:cursor-not-allowed">
          <ChevronRight size={16} />
        </button>
      </div>

      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 overflow-hidden">
        {entries.length === 0 ? (
          <EmptyState
            icon={<Pill size={36} />}
            title={t('pages.s.empty')}
            description={t('pages.s.emptyDesc')}
            action={
              <button onClick={() => setAdding(true)} className="px-4 py-2 bg-orange-500 hover:bg-orange-600 text-white text-sm font-medium rounded-lg transition-colors">
                Log supplement
              </button>
            }
          />
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {entries.map((entry) => (
              <SupplementRow key={entry.id} entry={entry} />
            ))}
          </div>
        )}
      </div>

      <SupplementTimeline />

      {adding && <SupplementForm defaultDate={date} onClose={() => setAdding(false)} />}
    </div>
  );
}
