import type { ReactNode } from 'react';
import type { Person } from '../../types';
import { personColor } from './uiHelpers';
import { useCabinet } from '../../store/cabinetStore';
import { toastError } from '../../store/toastStore';
import { useT } from '../../i18n';

export type ChipTone = 'neutral' | 'teal' | 'amber' | 'red' | 'violet';

const CHIP: Record<ChipTone, string> = {
  neutral: 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300',
  teal: 'bg-teal-50 dark:bg-teal-400/10 text-teal-700 dark:text-teal-300',
  amber: 'bg-amber-50 dark:bg-amber-400/10 text-amber-700 dark:text-amber-300',
  red: 'bg-red-50 dark:bg-red-500/10 text-red-700 dark:text-red-300',
  violet: 'bg-violet-50 dark:bg-violet-400/10 text-violet-700 dark:text-violet-300',
};

export function Chip({ tone = 'neutral', children, icon }: { tone?: ChipTone; children: ReactNode; icon?: ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium whitespace-nowrap ${CHIP[tone]}`}>
      {icon}
      {children}
    </span>
  );
}

export function SectionTitle({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className="flex items-center justify-between mt-6 mb-2.5">
      <h2 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-450">{children}</h2>
      {right}
    </div>
  );
}

export function PageHeader({ title, subtitle, right }: { title: ReactNode; subtitle?: ReactNode; right?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end gap-3 mb-5">
      <div className="flex-1 min-w-0">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{subtitle}</p>}
      </div>
      {right}
    </div>
  );
}

export function Empty({ icon, title, body, action }: { icon?: ReactNode; title: ReactNode; body?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center text-center py-14 px-6">
      {icon && <div className="mb-3 text-4xl">{icon}</div>}
      <div className="font-semibold text-slate-700 dark:text-slate-200">{title}</div>
      {body && <div className="mt-1 text-sm text-slate-500 dark:text-slate-400 max-w-sm">{body}</div>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Avatar({ person, size = 28 }: { person: Person; size?: number }) {
  const c = personColor(person);
  return (
    <span className={`inline-flex items-center justify-center rounded-full text-white font-semibold ${c.dot}`} style={{ width: size, height: size, fontSize: size * 0.42 }} aria-hidden>
      {person.name.slice(0, 1).toUpperCase()}
    </span>
  );
}

/** "Para: (● Vadym) ( Joyce )" — the selected person drives doses, ranking and records. */
export function PersonSwitcher() {
  const { t } = useT();
  const people = useCabinet((s) => s.data?.people);
  const active = useCabinet((s) => s.data?.settings.activePersonId);
  const mutate = useCabinet((s) => s.mutate);
  if (!people) return null;
  return (
    <div className="inline-flex items-center gap-1.5" role="radiogroup" aria-label={t('feel.for')}>
      <span className="text-xs text-slate-500 dark:text-slate-450 mr-0.5">{t('feel.for')}</span>
      {people.map((p) => {
        const on = p.id === active;
        return (
          <button
            key={p.id}
            role="radio"
            aria-checked={on}
            onClick={() => !on && mutate('PATCH', '/settings', { activePersonId: p.id }).catch(toastError)}
            className={`inline-flex items-center gap-1.5 rounded-full pl-1 pr-3 py-1 text-sm font-medium transition ${
              on ? `${personColor(p).soft} ring-2 ${personColor(p).ring}` : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 hover:dark:bg-slate-800'
            }`}
          >
            <Avatar person={p} size={22} />
            {p.name}
          </button>
        );
      })}
    </div>
  );
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode }) {
  return (
    <label className="flex items-center justify-between gap-4 py-2 cursor-pointer">
      <span className="text-sm text-slate-700 dark:text-slate-200">{label}</span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative w-10 h-6 rounded-full transition-colors flex-shrink-0 ${checked ? 'bg-teal-500' : 'bg-slate-300 dark:bg-slate-700'}`}
      >
        <span className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${checked ? 'translate-x-4' : ''}`} />
      </button>
    </label>
  );
}
