import { ChevronRight } from 'lucide-react';
import type { SectionId, SectionSummary } from '../../selectors/vehicleSections';
import { formatBRL } from '../../utils/formatters';
import { fmtDate } from './format';
import { t } from '../../i18n';

/** One card per area on the overview: what it cost in the last 12 months and since the start. */
export function SectionCards({ sections, grandTotal, onOpen }: { sections: SectionSummary[]; grandTotal: number; onOpen: (s: SectionId) => void }) {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {sections.map((s, i) => {
        const share = grandTotal ? (s.total / grandTotal) * 100 : 0;
        return (
          <button
            key={s.section.id}
            onClick={() => onOpen(s.section.id)}
            className="garage-rise group rounded-2xl border border-slate-100 bg-white p-4 text-left transition hover:-translate-y-0.5 hover:shadow-md dark:border-slate-800 dark:bg-slate-900"
            style={{ animationDelay: `${i * 0.05}s` }}
          >
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 text-sm font-semibold text-slate-800 dark:text-slate-100">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl text-base" style={{ backgroundColor: `${s.section.color}22` }}>{s.section.icon}</span>
                {s.section.label}
              </span>
              <ChevronRight size={16} className="text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-slate-500 dark:text-slate-600" />
            </div>
            <p className="mt-3 text-xl font-bold tabular-nums text-slate-800 dark:text-slate-100">{formatBRL(s.last12Months)}</p>
            <p className="text-[11px] text-slate-400 dark:text-slate-500">{t('garage.cards.last12', { total: formatBRL(s.total) })}</p>
            <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
              <div className="h-full rounded-full" style={{ width: `${share}%`, backgroundColor: s.section.color }} />
            </div>
            <p className="mt-2 truncate text-[11px] text-slate-500 dark:text-slate-400">
              {s.planned.length > 0
                ? `📌 ${t('garage.cards.planned', { count: s.planned.length })} · ${formatBRL(s.plannedTotal)}`
                : s.last
                  ? t('garage.cards.last', { title: s.last.title, date: fmtDate(s.last.date) })
                  : s.section.hint}
            </p>
          </button>
        );
      })}
    </div>
  );
}
