import { useMemo, useState } from 'react';
import { FlaskConical, Plus, ShieldCheck, X } from 'lucide-react';
import { useCabinet } from '../../store/cabinetStore';
import { toastError } from '../../store/toastStore';
import { useT } from '../../i18n';
import { CONDITIONS } from '../../data/conditions';
import { labSignals } from '../../advice/advice';
import { input, label } from '../shared/styles';
import type { ConditionId, HealthProfile, Person } from '../../types';

const EMPTY: HealthProfile = { conditions: [], allergies: [], regular: [] };

/** One person's conditions, allergies and daily medicines. Saved on Saúde's server only. */
export function HealthProfileEditor({ person }: { person: Person }) {
  const { t, tl } = useT();
  const mutate = useCabinet((s) => s.mutate);
  const medicines = useCabinet((s) => s.data?.medicines);
  const documents = useCabinet((s) => s.data?.documents);
  const health = person.health ?? EMPTY;
  const [allergy, setAllergy] = useState('');
  const [regular, setRegular] = useState('');
  const signals = useMemo(() => labSignals(person, documents ?? []), [person, documents]);
  const cabinet = useMemo(() => (medicines ?? []).filter((m) => !m.archived && !health.regular.some((r) => r.medicineId === m.id)), [medicines, health.regular]);

  const save = (next: Partial<HealthProfile>) => mutate('PATCH', `/people/${person.id}`, { health: { ...health, ...next } }).catch(toastError);
  const toggle = (c: ConditionId) => save({ conditions: health.conditions.includes(c) ? health.conditions.filter((x) => x !== c) : [...health.conditions, c] });
  const addAllergy = () => {
    const a = allergy.trim();
    if (!a) return;
    setAllergy('');
    save({ allergies: [...health.allergies, a.toLowerCase()] });
  };
  const addRegular = (entry: HealthProfile['regular'][number]) => {
    setRegular('');
    save({ regular: [...health.regular, entry] });
  };
  const regularName = (r: HealthProfile['regular'][number]) => (r.medicineId ? medicines?.find((m) => m.id === r.medicineId)?.name : undefined) ?? r.name ?? r.inn ?? '';
  const removable = (text: string, onRemove: () => void) => (
    <span key={text} className="inline-flex items-center gap-1 rounded-full bg-slate-100 dark:bg-slate-800 pl-2.5 pr-1 py-0.5 text-xs text-slate-700 dark:text-slate-200">
      {text}
      <button onClick={onRemove} aria-label={t('adv.remove', { x: text })} className="rounded-full p-0.5 hover:bg-slate-200 hover:dark:bg-slate-700">
        <X size={12} />
      </button>
    </span>
  );

  return (
    <div className="mt-5 border-t border-slate-100 dark:border-slate-800 pt-4">
      <div className="flex items-center gap-1.5 text-sm font-semibold text-slate-800 dark:text-slate-100">
        <ShieldCheck size={15} className="text-teal-600" /> {t('adv.profile')}
      </div>
      <p className="mt-0.5 mb-3 text-xs text-slate-500 dark:text-slate-400">{t('adv.profileHint')}</p>

      <div className={label}>{t('adv.conditions')}</div>
      <div className="flex flex-wrap gap-1.5 mb-4">
        {CONDITIONS.filter((c) => person.gender !== 'male' || (c.id !== 'pregnancy' && c.id !== 'breastfeeding') || health.conditions.includes(c.id)).map((c) => {
          const on = health.conditions.includes(c.id);
          return (
            <button
              key={c.id}
              onClick={() => toggle(c.id)}
              aria-pressed={on}
              className={`rounded-full px-2.5 py-1 text-xs font-medium border transition ${
                on ? 'bg-teal-600 border-teal-600 text-white' : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-teal-300'
              }`}
            >
              {c.emoji} {tl(c.label)}
            </button>
          );
        })}
      </div>

      <label className={label} htmlFor={`${person.id}-allergy`}>
        {t('adv.allergies')}
      </label>
      <div className="flex flex-wrap gap-1.5 mb-2">{health.allergies.map((a) => removable(a, () => save({ allergies: health.allergies.filter((x) => x !== a) })))}</div>
      <div className="flex gap-2 mb-4">
        <input id={`${person.id}-allergy`} value={allergy} onChange={(e) => setAllergy(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && addAllergy()} placeholder={t('adv.allergyPh')} className={input} />
        <button onClick={addAllergy} className="inline-flex items-center gap-1 rounded-xl px-3 text-sm font-medium bg-teal-600 text-white hover:bg-teal-700" aria-label={t('adv.add')}>
          <Plus size={15} />
        </button>
      </div>

      <label className={label} htmlFor={`${person.id}-regular`}>
        {t('adv.regular')}
      </label>
      <div className="flex flex-wrap gap-1.5 mb-2">
        {health.regular.map((r, i) => removable(regularName(r), () => save({ regular: health.regular.filter((_, j) => j !== i) })))}
      </div>
      <div className="flex flex-wrap gap-2">
        <input
          id={`${person.id}-regular`}
          value={regular}
          onChange={(e) => setRegular(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && regular.trim() && addRegular({ name: regular.trim() })}
          placeholder={t('adv.regularPh')}
          className={`${input} flex-1 min-w-[160px]`}
        />
        <button onClick={() => regular.trim() && addRegular({ name: regular.trim() })} className="inline-flex items-center gap-1 rounded-xl px-3 text-sm font-medium bg-teal-600 text-white hover:bg-teal-700" aria-label={t('adv.add')}>
          <Plus size={15} />
        </button>
        {cabinet.length > 0 && (
          <select value="" onChange={(e) => e.target.value && addRegular({ medicineId: e.target.value })} className={`${input} !w-auto`} aria-label={t('adv.fromCabinet')}>
            <option value="">{t('adv.fromCabinet')}</option>
            {cabinet.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        )}
      </div>

      {signals.length > 0 && (
        <div className="mt-4 rounded-xl bg-amber-50/70 dark:bg-amber-500/10 px-3 py-2.5">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-800 dark:text-amber-200">
            <FlaskConical size={13} /> {t('adv.fromExams', { name: person.name })}
          </div>
          <ul className="mt-1 text-xs text-amber-800/90 dark:text-amber-200/90 space-y-0.5">
            {signals.map((s) => (
              <li key={s.condition}>• {tl(s.text)}</li>
            ))}
          </ul>
          <p className="mt-1 text-[11px] text-amber-700/80 dark:text-amber-300/70">{t('adv.examsHint')}</p>
        </div>
      )}
    </div>
  );
}
