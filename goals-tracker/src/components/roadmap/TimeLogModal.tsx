import { useState } from 'react';
import { Modal } from '../shared/Modal';
import { useGoalStore } from '../../store/goalStore';
import { toast } from '../../store/toastStore';
import { todayKey } from '../../utils/habitStats';
import { parseDuration, formatMinutes } from '../../utils/timeStats';
import type { TimeEntry } from '../../types';
import { t } from '../../i18n';

export interface TimeLogTarget {
  kind: TimeEntry['kind'];
  targetId: string;
  title: string;
}

interface Props {
  target: TimeLogTarget;
  onClose: () => void;
}

const QUICK = [15, 30, 60, 120];
const input =
  'w-full border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500';

/** Log time spent on a sub-goal or task: which day, for how long, and an optional note. */
export function TimeLogModal({ target, onClose }: Props) {
  const addTimeEntry = useGoalStore((s) => s.addTimeEntry);
  const today = todayKey();
  const [date, setDate] = useState(today);
  const [hours, setHours] = useState('');
  const [minutes, setMinutes] = useState('');
  const [note, setNote] = useState('');

  const total = parseDuration(hours, minutes);
  const dateOk = /^\d{4}-\d{2}-\d{2}$/.test(date);

  function setQuick(m: number) {
    setHours(String(Math.floor(m / 60) || ''));
    setMinutes(String(m % 60 || ''));
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (total === null || !dateOk) return;
    addTimeEntry({ kind: target.kind, targetId: target.targetId, date, minutes: total, note: note.trim() || undefined });
    toast(t('roadmap.time.logged', { time: formatMinutes(total), title: target.title }), { tone: 'success' });
    onClose();
  }

  return (
    <Modal title={t('roadmap.logTime')} onClose={onClose} size="sm">
      <form onSubmit={submit} className="space-y-4">
        <p className="text-sm text-slate-600 dark:text-slate-300">
          {t('roadmap.time.spentOn')} <span className="font-medium text-slate-700 dark:text-slate-200">{target.title}</span>
        </p>
        <div>
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">{t('roadmap.time.day')}</label>
          <input type="date" value={date} max={today} onChange={(e) => setDate(e.target.value)} className={input} />
        </div>
        <div>
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">{t('roadmap.time.howLong')}</label>
          <div className="flex items-center gap-2">
            <input autoFocus type="number" min={0} inputMode="numeric" value={hours} onChange={(e) => setHours(e.target.value)} placeholder="0" aria-label={t('roadmap.time.hours')} className={`${input} text-center`} />
            <span className="text-sm text-slate-400">h</span>
            <input type="number" min={0} inputMode="numeric" value={minutes} onChange={(e) => setMinutes(e.target.value)} placeholder="0" aria-label={t('roadmap.time.minutes')} className={`${input} text-center`} />
            <span className="text-sm text-slate-400">min</span>
          </div>
          <div className="flex flex-wrap gap-1.5 mt-2">
            {QUICK.map((m) => (
              <button
                type="button"
                key={m}
                onClick={() => setQuick(m)}
                className="text-xs px-2.5 py-1 rounded-full border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-violet-400 hover:text-violet-500 transition-colors"
              >
                {formatMinutes(m)}
              </button>
            ))}
          </div>
        </div>
        <div>
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">{t('roadmap.time.note')}</label>
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('roadmap.time.notePh')} className={input} />
        </div>
        <div className="flex gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-xl py-2.5 text-sm font-medium hover:bg-slate-50 hover:dark:bg-slate-800/50 transition-colors"
          >
            {t('common.cancel')}
          </button>
          <button
            type="submit"
            disabled={total === null || !dateOk}
            className="flex-1 bg-violet-500 hover:bg-violet-600 text-white rounded-xl py-2.5 text-sm font-medium disabled:opacity-50 transition-colors"
          >
            {total === null ? t('roadmap.logTime') : t('roadmap.time.logX', { time: formatMinutes(total) })}
          </button>
        </div>
      </form>
    </Modal>
  );
}
