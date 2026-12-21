import { CalendarClock } from 'lucide-react';
import type { AgendaItem, SectionId } from '../../selectors/vehicleSections';
import { SECTION_BY_ID } from '../../selectors/vehicleSections';
import type { NextRevision } from '../../selectors/vehicleSelectors';
import { formatBRL } from '../../utils/formatters';
import { fmtDate, fmtKm, fmtSpan } from './format';
import { t } from '../../i18n';

const REV_TONE = {
  ok: 'text-emerald-600 dark:text-emerald-400',
  soon: 'text-amber-600 dark:text-amber-400',
  overdue: 'text-rose-600 dark:text-rose-400',
};

/** Everything coming up for the vehicle, in one short list; each row opens its area. */
export function AgendaCard({ rev, items, today, onOpen }: { rev: NextRevision | null; items: AgendaItem[]; today: string; onOpen: (s: SectionId) => void }) {
  const revPast = !!rev && rev.status !== 'overdue' && rev.dueBy < today;
  const total = items.reduce((s, i) => s + (i.amount ?? 0), 0);
  return (
    <div className="rounded-2xl border border-slate-100 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
      <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-800 dark:text-slate-100">
        <CalendarClock size={15} /> {t('garage.agenda.title')}
      </h3>
      <p className="mb-3 text-xs text-slate-400 dark:text-slate-500">
        {items.length ? t('garage.agenda.expected', { amount: formatBRL(total) }) : t('garage.agenda.nothing')}
      </p>
      <ul className="divide-y divide-slate-100 dark:divide-slate-800">
        {rev && (
          <Row icon="🔧" onClick={() => onOpen('maintenance')} title={t('garage.agenda.revisionAt', { km: fmtKm(rev.dueKm) })}
            sub={<span className={revPast ? REV_TONE.soon : REV_TONE[rev.status]}>
              {rev.status === 'overdue' ? t('garage.agenda.overdue') : revPast ? t('garage.agenda.probablyDue') : t('garage.agenda.left', { km: fmtKm(Math.max(0, rev.kmLeft)), span: fmtSpan(Math.max(0, rev.daysLeft)) })}
            </span>}
            right={revPast ? t('garage.agenda.probable') : fmtDate(rev.dueBy, { month: 'short', year: 'numeric' })}
          />
        )}
        {items.map((i) => {
          const s = SECTION_BY_ID[i.section];
          return (
            <Row key={i.id} icon={s.icon} onClick={() => onOpen(i.section)} title={i.title}
              sub={<>{s.label}{i.estimate && ` · ${t('garage.agenda.estimate')}`}{i.expense?.source === 'budget' && ` · ${t('garage.agenda.inBudget')}`}</>}
              right={<>
                <span className="block font-semibold text-slate-700 dark:text-slate-200">{i.amount ? `${i.estimate ? '~' : ''}${formatBRL(i.amount)}` : '—'}</span>
                {i.date && <span className="text-[11px] text-slate-400">{fmtDate(i.date, { month: 'short', year: 'numeric' })}</span>}
              </>}
            />
          );
        })}
      </ul>
    </div>
  );
}

function Row({ icon, title, sub, right, onClick }: { icon: string; title: string; sub: React.ReactNode; right: React.ReactNode; onClick: () => void }) {
  return (
    <li>
      <button onClick={onClick} className="flex w-full items-center gap-3 rounded-lg px-1 py-2 text-left transition hover:bg-slate-50 hover:dark:bg-slate-800/50">
        <span className="text-lg">{icon}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium text-slate-800 dark:text-slate-100">{title}</span>
          <span className="block text-[11px] text-slate-400 dark:text-slate-500">{sub}</span>
        </span>
        <span className="text-right text-sm tabular-nums text-slate-500 dark:text-slate-400">{right}</span>
      </button>
    </li>
  );
}
