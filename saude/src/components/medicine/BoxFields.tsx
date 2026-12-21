import { useMemo } from 'react';
import { useT } from '../../i18n';
import { useCabinet } from '../../store/cabinetStore';
import { input, label } from '../shared/styles';
import type { BoxDraft } from './boxDraft';

const DEFAULT_LOCATIONS = ['Banheiro', 'Cozinha', 'Quarto', 'Bolsa', 'Viagem', 'Carro'];

/** Expiry (month/year as printed on the box), location chips, optional quantity & opened date. */
export function BoxFields({ value, onChange, showMore }: { value: BoxDraft; onChange: (b: BoxDraft) => void; showMore: boolean }) {
  const { t, locale } = useT();
  const packages = useCabinet((s) => s.data?.packages);
  const thisYear = new Date().getFullYear();
  const years = Array.from({ length: 9 }, (_, i) => String(thisYear - 3 + i));
  const months = useMemo(() => Array.from({ length: 12 }, (_, i) => ({ v: String(i + 1).padStart(2, '0'), l: new Date(2000, i, 1).toLocaleString(locale, { month: 'short' }) })), [locale]);
  const locations = useMemo(() => {
    const used = (packages ?? []).map((p) => p.location).filter((l): l is string => Boolean(l));
    return [...new Set([...used, ...DEFAULT_LOCATIONS])].slice(0, 10);
  }, [packages]);
  const set = (patch: Partial<BoxDraft>) => onChange({ ...value, ...patch });

  return (
    <div className="space-y-4">
      <div>
        <span className={label}>{t('add.expiry')}</span>
        <div className="grid grid-cols-6 sm:grid-cols-12 gap-1.5" role="radiogroup" aria-label={t('add.month')}>
          {months.map((m) => (
            <button
              type="button"
              key={m.v}
              role="radio"
              aria-checked={value.month === m.v}
              onClick={() => set({ month: m.v })}
              className={`py-2 rounded-lg text-xs font-medium capitalize transition ${value.month === m.v ? 'bg-teal-600 text-white shadow-sm' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 hover:dark:bg-slate-700'}`}
            >
              {m.l.replace('.', '')}
            </button>
          ))}
        </div>
        <div className="mt-1.5 flex flex-wrap gap-1.5" role="radiogroup" aria-label={t('add.year')}>
          {years.map((y) => (
            <button
              type="button"
              key={y}
              role="radio"
              aria-checked={value.year === y}
              onClick={() => set({ year: y })}
              className={`px-3 py-2 rounded-lg text-xs font-semibold transition ${value.year === y ? 'bg-teal-600 text-white shadow-sm' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 hover:dark:bg-slate-700'}`}
            >
              {y}
            </button>
          ))}
        </div>
      </div>
      <div>
        <span className={label}>{t('add.location')}</span>
        <div className="flex flex-wrap gap-1.5">
          {locations.map((l) => (
            <button
              type="button"
              key={l}
              onClick={() => set({ location: value.location === l ? '' : l })}
              className={`px-3 py-1.5 rounded-full text-sm transition ${value.location === l ? 'bg-teal-600 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 hover:dark:bg-slate-700'}`}
            >
              {l}
            </button>
          ))}
          <input value={locations.includes(value.location) ? '' : value.location} onChange={(e) => set({ location: e.target.value })} placeholder="…" className={`${input} !w-28 !py-1.5 !rounded-full`} aria-label={t('add.location')} />
        </div>
      </div>
      {showMore && (
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={label} htmlFor="box-qty">
              {t('add.quantity')}
            </label>
            <input id="box-qty" type="number" min={0} inputMode="numeric" value={value.quantity} onChange={(e) => set({ quantity: e.target.value })} className={input} />
          </div>
          <div>
            <label className={label} htmlFor="box-opened">
              {t('add.opened')}
            </label>
            <input id="box-opened" type="date" value={value.openedAt} onChange={(e) => set({ openedAt: e.target.value })} className={input} />
          </div>
        </div>
      )}
    </div>
  );
}
