import { useState } from 'react';
import { Modal } from '../shared/Modal';
import { DatePicker } from '../shared/DatePicker';
import { NumberInput } from '../shared/NumberInput';
import { useBodyStore } from '../../store/bodyStore';
import { today } from '../../utils/dates';
import { SKINFOLD_SITES } from '../../utils/anthropometry';
import type { BodyEntry, SkinfoldSite } from '../../types';
import { t } from '../../i18n';

interface Props {
  initial?: BodyEntry;
  onClose: () => void;
}

export function MeasurementForm({ initial, onClose }: Props) {
  const { addEntry, updateEntry } = useBodyStore();
  const [date, setDate] = useState(initial?.date ?? today());
  const [weight, setWeight] = useState(String(initial?.weight ?? ''));
  const [bodyFat, setBodyFat] = useState(String(initial?.bodyFat ?? ''));
  const [chest, setChest] = useState(String(initial?.chest ?? ''));
  const [waist, setWaist] = useState(String(initial?.waist ?? ''));
  const [hips, setHips] = useState(String(initial?.hips ?? ''));
  const [thigh, setThigh] = useState(String(initial?.thigh ?? ''));
  const [arm, setArm] = useState(String(initial?.arm ?? ''));
  const [bodyDensity, setBodyDensity] = useState(String(initial?.bodyDensity ?? ''));
  const [folds, setFolds] = useState<Record<SkinfoldSite, string>>(() => {
    const init = {} as Record<SkinfoldSite, string>;
    for (const { key } of SKINFOLD_SITES) init[key] = String(initial?.skinfolds?.[key] ?? '');
    return init;
  });
  const [note, setNote] = useState(initial?.note ?? '');

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const skinfolds: BodyEntry['skinfolds'] = {};
    for (const { key } of SKINFOLD_SITES) if (folds[key]) skinfolds[key] = Number(folds[key]);
    const data = {
      date,
      weight: weight ? Number(weight) : undefined,
      bodyFat: bodyFat ? Number(bodyFat) : undefined,
      chest: chest ? Number(chest) : undefined,
      waist: waist ? Number(waist) : undefined,
      hips: hips ? Number(hips) : undefined,
      thigh: thigh ? Number(thigh) : undefined,
      arm: arm ? Number(arm) : undefined,
      bodyDensity: bodyDensity ? Number(bodyDensity) : undefined,
      skinfolds: Object.keys(skinfolds).length ? skinfolds : undefined,
      note: note.trim() || undefined,
    };
    if (initial) {
      updateEntry(initial.id, data);
    } else {
      addEntry(data);
    }
    onClose();
  }

  return (
    <Modal title={initial ? t('body.editM') : t('body.logM')} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <DatePicker label={t('body.date')} value={date} onChange={setDate} required />

        <div className="grid grid-cols-2 gap-3">
          <NumberInput label={t('body.weight')} value={weight} onChange={setWeight} unit="kg" placeholder="75.0" min={0} step={0.1} />
          <NumberInput label={t('body.bodyFat')} value={bodyFat} onChange={setBodyFat} unit="%" placeholder="20.0" min={0} step={0.1} />
        </div>

        <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide">{t('body.measCm')}</p>
        <div className="grid grid-cols-3 gap-3">
          <NumberInput label={t('body.chest')} value={chest} onChange={setChest} unit="cm" placeholder="0" min={0} step={0.5} />
          <NumberInput label={t('body.waist')} value={waist} onChange={setWaist} unit="cm" placeholder="0" min={0} step={0.5} />
          <NumberInput label={t('body.hips')} value={hips} onChange={setHips} unit="cm" placeholder="0" min={0} step={0.5} />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <NumberInput label={t('body.thigh')} value={thigh} onChange={setThigh} unit="cm" placeholder="0" min={0} step={0.5} />
          <NumberInput label={t('body.arm')} value={arm} onChange={setArm} unit="cm" placeholder="0" min={0} step={0.5} />
        </div>

        <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide">{t('body.sfMm')}</p>
        <div className="grid grid-cols-3 gap-3">
          {SKINFOLD_SITES.map(({ key, label }) => (
            <NumberInput
              key={key}
              label={label}
              value={folds[key]}
              onChange={(v) => setFolds((f) => ({ ...f, [key]: v }))}
              unit="mm"
              placeholder="0"
              min={0}
              step={0.5}
            />
          ))}
          <NumberInput label={t('body.density')} value={bodyDensity} onChange={setBodyDensity} placeholder="1.06" min={0} step={0.01} />
        </div>

        <label className="block">
          <span className="text-sm font-medium text-slate-700 dark:text-slate-300 mb-1 block">{t('body.note')}</span>
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={t('body.notePh')}
            className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-orange-500"
          />
        </label>

        <div className="flex gap-3 pt-2">
          <button type="button" onClick={onClose} className="flex-1 px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors">
            {t('common.cancel')}
          </button>
          <button type="submit" className="flex-1 px-4 py-2 rounded-lg bg-orange-500 hover:bg-orange-600 text-white text-sm font-medium transition-colors">
            {initial ? t('common.save') : t('body.log')}
          </button>
        </div>
      </form>
    </Modal>
  );
}
