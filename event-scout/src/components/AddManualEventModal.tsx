import { useState } from 'react';
import { format } from 'date-fns';
import { enUS, ptBR } from 'date-fns/locale';
import { X } from 'lucide-react';
import type { Category, Kind, ManualEventInput, PinnedCity } from '../types';
import { ACTIVITY_CATEGORIES, CATEGORY_META, EVENT_CATEGORIES, categoryLabel } from '../utils/categories';
import { getLang, t } from '../i18n';

interface Props {
  defaultCity?: PinnedCity;
  onAdd: (input: ManualEventInput) => Promise<void>;
  onClose: () => void;
}

export function AddManualEventModal({ defaultCity, onAdd, onClose }: Props) {
  const [title, setTitle] = useState('');
  const [url, setUrl] = useState('');
  const [kind, setKind] = useState<Kind>('event');
  const [category, setCategory] = useState<Category>('other');
  const [venue, setVenue] = useState('');
  const [city, setCity] = useState(defaultCity?.nome ?? '');
  const [uf, setUf] = useState(defaultCity?.uf ?? '');
  const [startDateInput, setStartDateInput] = useState('');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const categories = kind === 'event' ? EVENT_CATEGORIES : ACTIVITY_CATEGORIES;
  const canSubmit = title.trim().length > 0 && url.trim().length > 0;

  function handleKindChange(next: Kind) {
    setKind(next);
    setCategory('other');
  }

  async function handleSubmit() {
    if (!canSubmit || submitting) return;
    const startDate = startDateInput ? new Date(startDateInput).toISOString() : null;
    const dateLabel = startDate ? format(new Date(startDate), t('event.dateFormat'), { locale: getLang() === 'pt' ? ptBR : enUS }) : '';
    setSubmitting(true);
    setError(null);
    try {
      await onAdd({
        title: title.trim(),
        url: url.trim(),
        kind,
        category,
        venue: venue.trim() || undefined,
        city: city.trim() || undefined,
        uf: uf.trim() || undefined,
        startDate,
        dateLabel,
        description: description.trim() || undefined,
      });
    } catch (err) {
      // e.g. the server's 400 for a link without http(s)://
      setError((err as Error).message || t('addEvent.failed'));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center p-4 z-50" onClick={onClose}>
      <div
        className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-bold text-slate-800 dark:text-slate-100">{t('addEvent.title')}</h2>
          <button onClick={onClose} aria-label={t('common.close')} className="text-slate-400 dark:text-slate-500 hover:text-slate-600 hover:dark:text-slate-300">
            <X size={18} />
          </button>
        </div>

        <div className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">{t('addEvent.name')}</label>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={t('addEvent.namePlaceholder')}
              className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">{t('addEvent.link')}</label>
            <input
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://instagram.com/p/..."
              className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          <div className="flex gap-1.5">
            <button
              onClick={() => handleKindChange('event')}
              className={`flex-1 text-sm px-3 py-1.5 rounded-lg border font-medium transition-colors ${kind === 'event' ? 'bg-indigo-600 text-white border-indigo-600' : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 hover:dark:bg-slate-800/50'}`}
            >
              {t('addEvent.event')}
            </button>
            <button
              onClick={() => handleKindChange('activity')}
              className={`flex-1 text-sm px-3 py-1.5 rounded-lg border font-medium transition-colors ${kind === 'activity' ? 'bg-indigo-600 text-white border-indigo-600' : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 hover:dark:bg-slate-800/50'}`}
            >
              {t('addEvent.activity')}
            </button>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">{t('addEvent.category')}</label>
            <div className="flex flex-wrap gap-1.5">
              {categories.map((c) => {
                const meta = CATEGORY_META[c];
                const active = category === c;
                return (
                  <button
                    key={c}
                    onClick={() => setCategory(c)}
                    className={`text-xs px-2.5 py-1.5 rounded-full border font-medium transition-colors ${active ? 'text-white border-transparent' : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 hover:dark:bg-slate-800/50'}`}
                    style={active ? { backgroundColor: meta.color } : undefined}
                  >
                    {meta.icon} {categoryLabel(c)}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">{t('addEvent.venue')}</label>
              <input
                value={venue}
                onChange={(e) => setVenue(e.target.value)}
                className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">{t('addEvent.when')}</label>
              <input
                type="datetime-local"
                value={startDateInput}
                onChange={(e) => setStartDateInput(e.target.value)}
                className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">{t('addEvent.city')}</label>
              <input
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">{t('addEvent.uf')}</label>
              <input
                value={uf}
                onChange={(e) => setUf(e.target.value.toUpperCase().slice(0, 2))}
                className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">{t('addEvent.description')}</label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={2}
              className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm resize-none dark:bg-slate-800 dark:text-slate-100"
            />
          </div>
        </div>

        {error && <p role="alert" className="mt-3 text-xs text-rose-600 dark:text-rose-400">{error}</p>}

        <div className="mt-5 flex justify-end gap-2">
          <button onClick={onClose} className="text-sm px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 hover:dark:bg-slate-800/50 transition-colors">
            {t('common.cancel')}
          </button>
          <button
            onClick={handleSubmit}
            disabled={!canSubmit || submitting}
            className="text-sm px-4 py-2 rounded-lg bg-indigo-600 text-white font-medium hover:bg-indigo-700 disabled:opacity-50 transition-colors"
          >
            {t('addEvent.submit')}
          </button>
        </div>
      </div>
    </div>
  );
}
