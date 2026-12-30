import { useState } from 'react';
import { Modal } from '../shared/Modal';
import { DatePicker } from '../shared/DatePicker';
import { today } from '../../utils/dates';
import { PHOTO_SIDE_LABELS } from '../../types';
import type { PhotoSide } from '../../types';
import { t } from '../../i18n';

const SIDES = Object.entries(PHOTO_SIDE_LABELS) as [PhotoSide, string][];

interface Props {
  dataUrl: string;
  saving?: boolean;
  error?: string | null;
  onSave: (meta: { date: string; side?: PhotoSide; note?: string }) => void;
  onClose: () => void;
}

export function PhotoUploadModal({ dataUrl, saving = false, error, onSave, onClose }: Props) {
  const [date, setDate] = useState(today());
  const [side, setSide] = useState<PhotoSide | undefined>(undefined);
  const [note, setNote] = useState('');

  return (
    <Modal title={t('body.addPhoto')} onClose={onClose}>
      <div className="space-y-4">
        <img
          src={dataUrl}
          alt="preview"
          className="w-full max-h-52 object-contain rounded-xl bg-slate-100 dark:bg-slate-800"
        />

        <DatePicker label={t('body.date')} value={date} onChange={setDate} required />

        <div>
          <span className="text-sm font-medium text-slate-700 dark:text-slate-300 mb-2 block">{t('body.side')}</span>
          <div className="grid grid-cols-4 gap-2">
            {SIDES.map(([value, label]) => (
              <button
                key={value}
                type="button"
                onClick={() => setSide(side === value ? undefined : value)}
                className={`py-2 text-sm font-medium rounded-lg border transition-colors ${
                  side === value
                    ? 'bg-orange-500 border-orange-500 text-white'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-orange-400 dark:hover:border-orange-500/50'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <label className="block">
          <span className="text-sm font-medium text-slate-700 dark:text-slate-300 mb-1 block">
            {t('body.note')} <span className="font-normal text-slate-400">{t('body.optional')}</span>
          </span>
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={t('body.photoNotePh')}
            className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-orange-500"
          />
        </label>

        {error && <p role="alert" className="text-sm text-rose-600 dark:text-rose-400">{error}</p>}

        <div className="flex gap-3 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
          >
            {t('common.cancel')}
          </button>
          <button
            type="button"
            onClick={() => onSave({ date, side, note: note.trim() || undefined })}
            disabled={saving}
            className="flex-1 px-4 py-2 rounded-lg bg-orange-500 hover:bg-orange-600 disabled:opacity-60 text-white text-sm font-medium transition-colors"
          >
            {saving ? t('body.saving') : t('body.savePhoto')}
          </button>
        </div>
      </div>
    </Modal>
  );
}
