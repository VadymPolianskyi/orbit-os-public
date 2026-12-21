import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import type { MedicalDocument, Person } from '../../types';
import { useCabinet } from '../../store/cabinetStore';
import { toastError } from '../../store/toastStore';
import { useT } from '../../i18n';
import { Avatar } from '../shared/ui';
import { card } from '../shared/styles';
import { personColor } from '../shared/uiHelpers';
import { healthSnapshot } from '../../utils/health';
import { formatLabValue, type LabSeries } from '../../utils/trends';
import { formatDay } from '../../utils/dates';

const dmy = (iso?: string) => (iso ? formatDay(iso) : '—');

/** Big per-person tabs: each one's records are kept apart. */
export function PersonTabs({ people, activeId, documents }: { people: Person[]; activeId: string; documents: MedicalDocument[] }) {
  const { t } = useT();
  const mutate = useCabinet((s) => s.mutate);
  return (
    <div className="grid grid-cols-2 gap-2.5 mb-4" role="tablist" aria-label={t('feel.for')}>
      {people.map((p) => {
        const on = p.id === activeId;
        const s = healthSnapshot(p, documents);
        const c = personColor(p);
        return (
          <button
            key={p.id}
            role="tab"
            aria-selected={on}
            onClick={() => !on && mutate('PATCH', '/settings', { activePersonId: p.id }).catch(toastError)}
            className={`flex items-center gap-3 rounded-2xl px-3.5 py-3 text-left border transition ${
              on ? `${c.soft} border-transparent ring-2 ${c.ring}` : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-slate-300 hover:dark:border-slate-700'
            }`}
          >
            <Avatar person={p} size={36} />
            <span className="min-w-0">
              <span className={`block font-semibold ${on ? '' : 'text-slate-800 dark:text-slate-100'}`}>{p.name}</span>
              <span className={`block text-xs truncate ${on ? 'opacity-80' : 'text-slate-500 dark:text-slate-400'}`}>
                {t('rec.docCount', { count: s.docCount })}
                {s.lastExam ? ` · ${t('rec.lastExam', { d: dmy(s.lastExam) })}` : ''}
              </span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** The selected person's state of health: body data plus what their latest results say. */
export function HealthCard({ person, documents, onOpen }: { person: Person; documents: MedicalDocument[]; onOpen: (s: LabSeries) => void }) {
  const { t, tl, locale } = useT();
  const s = useMemo(() => healthSnapshot(person, documents), [person, documents]);
  const num = (n: number) => n.toLocaleString(locale, { maximumFractionDigits: 1 });
  const stats: [string, string][] = [
    [t('rec.age'), s.age != null ? t('rec.years', { n: s.age }) : '—'],
    [t('rec.weight'), person.weightKg ? `${num(person.weightKg)} kg` : '—'],
    [t('rec.height'), person.heightCm ? `${num(person.heightCm)} cm` : '—'],
    [t('rec.bmi'), s.bmi != null ? num(s.bmi) : '—'],
  ];
  const missingBody = !person.weightKg || !person.heightCm || !person.birthYear;
  return (
    <div className={`${card} p-4 mb-5`}>
      <div className="flex items-baseline justify-between gap-2 mb-3">
        <h2 className="font-semibold text-slate-900 dark:text-slate-50">{t('rec.healthOf', { name: person.name })}</h2>
        {missingBody && (
          <Link to="/ajustes" className="text-xs text-teal-700 dark:text-teal-300 hover:underline">
            {t('rec.fillBody')}
          </Link>
        )}
      </div>
      <div className="grid grid-cols-4 gap-2 mb-3">
        {stats.map(([k, v]) => (
          <div key={k} className="rounded-xl bg-slate-50 dark:bg-slate-800/60 px-2.5 py-2">
            <div className="text-[11px] uppercase tracking-wide text-slate-500 dark:text-slate-400">{k}</div>
            <div className="text-sm font-semibold tabular-nums text-slate-800 dark:text-slate-100">{v}</div>
          </div>
        ))}
      </div>
      {s.tracked === 0 ? (
        <p className="text-sm text-slate-500 dark:text-slate-400">{t('rec.noLabsYet', { name: person.name })}</p>
      ) : s.attention.length === 0 ? (
        <p className="text-sm text-emerald-700 dark:text-emerald-300">{t('rec.allInRange', { n: s.tracked, d: dmy(s.lastExam) })}</p>
      ) : (
        <>
          <p className="text-sm text-slate-600 dark:text-slate-300 mb-2">{t('rec.attention', { n: s.attention.length, total: s.tracked })}</p>
          <div className="flex flex-wrap gap-1.5">
            {s.attention.map((a) => {
              const last = a.points[a.points.length - 1];
              const up = last.flag === 'high';
              return (
                <button
                  key={a.analyteKey}
                  onClick={() => onOpen(a)}
                  className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium bg-red-50 dark:bg-red-500/10 text-red-700 dark:text-red-300 hover:bg-red-100 hover:dark:bg-red-500/20"
                >
                  {tl(a.label)} {formatLabValue(last.value, locale)} {up ? '↑' : '↓'}
                </button>
              );
            })}
          </div>
        </>
      )}
      <p className="mt-3 text-[11px] text-slate-400 dark:text-slate-500">{t('rec.rangeNote')}</p>
    </div>
  );
}
