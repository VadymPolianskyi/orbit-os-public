import { Minus, Plus, X } from 'lucide-react';
import type { Measure } from '../../types';
import { t } from '../../i18n';

interface Props {
  value: Measure | undefined;
  onChange: (m: Measure | undefined) => void;
}

const UNITS = ['%', 'pages', 'steps', 'lessons'];
const num = 'w-16 text-sm text-center border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg py-1 focus:outline-none focus:ring-2 focus:ring-violet-500';
const stepper =
  'p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-300 hover:bg-slate-50 hover:dark:bg-slate-800 disabled:opacity-40 transition-colors';

/**
 * A hand-kept progress counter — "150 of 300 pages", "4 of 17 steps", "50 of 100 %" — for things that
 * can't be broken into tasks. It has no bar of its own: the node's one progress bar already shows it.
 * Controlled: every change is reported straight away, so it works both inside a form
 * and bound directly to the store.
 */
export function MeasureEditor({ value, onChange }: Props) {
  if (!value) {
    return (
      <button
        type="button"
        onClick={() => onChange({ done: 0, total: 10, unit: 'steps' })}
        className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-dashed border-slate-300 dark:border-slate-600 text-slate-600 dark:text-slate-300 hover:border-violet-400 hover:text-violet-500 transition-colors"
      >
        <Plus size={13} /> {t('roadmap.measure.add')}
      </button>
    );
  }

  const step = value.unit === '%' ? 5 : 1;
  const set = (patch: Partial<Measure>) => onChange({ ...value, ...patch });
  const clamp = (n: number) => Math.max(0, Math.min(value.total, n));

  return (
    <div>
      <div className="flex flex-wrap items-center gap-1.5">
        <button type="button" onClick={() => set({ done: clamp(value.done - step) })} disabled={value.done <= 0} title={`−${step}`} className={stepper}>
          <Minus size={13} />
        </button>
        <input
          type="number"
          min={0}
          value={value.done}
          onChange={(e) => set({ done: clamp(Number(e.target.value) || 0) })}
          aria-label={t('roadmap.measure.done')}
          className={num}
        />
        <span className="text-sm text-slate-500 dark:text-slate-450">{t('roadmap.measure.of')}</span>
        <input
          type="number"
          min={1}
          value={value.total}
          onChange={(e) => {
            const total = Math.max(1, Number(e.target.value) || 1);
            set({ total, done: Math.min(value.done, total) });
          }}
          aria-label={t('roadmap.measure.total')}
          className={num}
        />
        <input
          value={value.unit ?? ''}
          onChange={(e) => set({ unit: e.target.value || undefined })}
          placeholder="unit"
          aria-label={t('roadmap.measure.unit')}
          className="w-20 text-sm border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg px-2 py-1 focus:outline-none focus:ring-2 focus:ring-violet-500"
        />
        <button type="button" onClick={() => set({ done: clamp(value.done + step) })} disabled={value.done >= value.total} title={`+${step}`} className={stepper}>
          <Plus size={13} />
        </button>
        <button type="button" onClick={() => onChange(undefined)} title={t('roadmap.measure.remove')} className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-50 hover:dark:bg-rose-400/10 transition-colors">
          <X size={14} />
        </button>
      </div>
      <div className="flex flex-wrap gap-1 mt-1.5">
        {UNITS.map((u) => (
          <button
            type="button"
            key={u}
            onClick={() => set({ unit: u })}
            className={`text-[11px] px-2 py-0.5 rounded-full transition-colors ${
              value.unit === u ? 'bg-violet-100 dark:bg-violet-400/20 text-violet-600 dark:text-violet-300' : 'text-slate-500 dark:text-slate-450 hover:text-violet-500'
            }`}
          >
            {u}
          </button>
        ))}
      </div>
    </div>
  );
}
