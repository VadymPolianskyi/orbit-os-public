import { useState } from 'react';
import { Modal } from '../shared/Modal';
import { DatePicker } from '../shared/DatePicker';
import { NumberInput } from '../shared/NumberInput';
import { useSupplementStore } from '../../store/supplementStore';
import { today } from '../../utils/dates';
import type { SupplementEntry, SupplementUnit } from '../../types';
import { t } from '../../i18n';

interface Props {
  initial?: SupplementEntry;
  defaultDate?: string;
  onClose: () => void;
}

const UNITS: SupplementUnit[] = ['g', 'mg', 'ml', 'scoop'];

// i18n-ignore (quick picks become stored names)
const COMMON_SUPPLEMENTS = ['Creatine', 'Whey Protein', 'Casein Protein', 'Pre-workout', 'BCAA', 'Multivitamin', 'Omega-3', 'Magnesium', 'Vitamin D'];

export function SupplementForm({ initial, defaultDate, onClose }: Props) {
  const { addEntry, updateEntry } = useSupplementStore();
  const [date, setDate] = useState(initial?.date ?? defaultDate ?? today());
  const [name, setName] = useState(initial?.name ?? '');
  const [amount, setAmount] = useState(String(initial?.amount ?? ''));
  const [unit, setUnit] = useState<SupplementUnit>(initial?.unit ?? 'g');
  const [note, setNote] = useState(initial?.note ?? '');

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const data = {
      date,
      name: name.trim(),
      amount: Number(amount),
      unit,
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
    <Modal title={initial ? t('pages.s.edit') : t('pages.s.log')} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <DatePicker label={t('pages.s.date')} value={date} onChange={setDate} required />

        <label className="block">
          <span className="text-sm font-medium text-slate-700 dark:text-slate-300 mb-1 block">{t('pages.s.name')}</span>
          <input
            type="text"
            list="common-supplements"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            placeholder={t('pages.s.namePh')}
            className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-orange-500"
          />
          <datalist id="common-supplements">
            {COMMON_SUPPLEMENTS.map((s) => <option key={s} value={s} />)}
          </datalist>
        </label>

        <div className="grid grid-cols-2 gap-3">
          <NumberInput label={t('pages.s.amount')} value={amount} onChange={setAmount} placeholder="5" min={0} step={0.1} required />
          <label className="block">
            <span className="text-sm font-medium text-slate-700 dark:text-slate-300 mb-1 block">{t('pages.s.unit')}</span>
            <select
              value={unit}
              onChange={(e) => setUnit(e.target.value as SupplementUnit)}
              className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-orange-500"
            >
              {UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
            </select>
          </label>
        </div>

        <label className="block">
          <span className="text-sm font-medium text-slate-700 dark:text-slate-300 mb-1 block">{t('pages.s.note')}</span>
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={t('pages.s.notePh')}
            className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-orange-500"
          />
        </label>

        <div className="flex gap-3 pt-2">
          <button type="button" onClick={onClose} className="flex-1 px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors">
            {t('common.cancel')}
          </button>
          <button type="submit" className="flex-1 px-4 py-2 rounded-lg bg-orange-500 hover:bg-orange-600 text-white text-sm font-medium transition-colors">
            {initial ? t('common.save') : t('pages.s.logBtn')}
          </button>
        </div>
      </form>
    </Modal>
  );
}
