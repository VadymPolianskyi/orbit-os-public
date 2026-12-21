import type { SectionSummary } from '../../selectors/vehicleSections';
import { formatBRL } from '../../utils/formatters';
import { EXPENSE_TYPES } from '../../utils/vehicleExpenseTypes';
import { fmtDate } from './format';
import { t } from '../../i18n';

/** The numbers at the top of an area's tab, plus the split by type when there's more than one. */
export function SectionStats({ s, year }: { s: SectionSummary; year: number }) {
  const max = s.byYear.reduce((m, y) => Math.max(m, y.total), 0);
  return (
    <div className="rounded-2xl border border-slate-100 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <Stat label={t('garage.stats.total')} value={formatBRL(s.total)} hint={t('garage.stats.entries', { count: s.count })} strong />
        <Stat label={t('garage.stats.inYear', { year })} value={formatBRL(s.thisYear)} />
        <Stat label={t('garage.stats.last12')} value={formatBRL(s.last12Months)} hint={t('garage.perMonthApprox', { amount: formatBRL(Math.round(s.last12Months / 12)) })} />
        <Stat label={t('garage.stats.last')} value={s.last ? formatBRL(s.last.amount) : '—'} hint={s.last ? fmtDate(s.last.date) : t('garage.stats.nothingYet')} />
      </div>

      {(s.byYear.length > 1 || s.byType.length > 1) && (
        <div className="mt-5 grid gap-5 border-t border-slate-100 pt-4 dark:border-slate-800 md:grid-cols-2">
          {s.byYear.length > 1 && (
            <div>
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">{t('garage.stats.byYear')}</p>
              <div className="flex h-24 items-end gap-2">
                {s.byYear.map((y) => (
                  <div key={y.year} className="flex flex-1 flex-col items-center gap-1" title={formatBRL(y.total)}>
                    <span className="text-[10px] tabular-nums text-slate-500 dark:text-slate-400">{formatBRL(y.total).replace(/,\d\d$/, '')}</span>
                    <div className="w-full max-w-10 rounded-t-md" style={{ height: `${max ? Math.max(4, (y.total / max) * 56) : 4}px`, backgroundColor: s.section.color, opacity: y.year === year ? 1 : 0.45 }} />
                    <span className="text-[10px] text-slate-400 dark:text-slate-500">{y.year}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
          {s.byType.length > 1 && (
            <div>
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">{t('garage.stats.byType')}</p>
              <ul className="space-y-2">
                {s.byType.map((t) => {
                  const meta = EXPENSE_TYPES[t.type];
                  return (
                    <li key={t.type}>
                      <div className="mb-0.5 flex justify-between text-xs">
                        <span className="text-slate-700 dark:text-slate-200">{meta.icon} {meta.label} <span className="text-slate-400">· {t.count}×</span></span>
                        <span className="tabular-nums text-slate-600 dark:text-slate-300">{formatBRL(t.total)}</span>
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                        <div className="h-full rounded-full" style={{ width: `${s.total ? (t.total / s.total) * 100 : 0}%`, backgroundColor: meta.color }} />
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function Stat({ label, value, hint, strong }: { label: string; value: string; hint?: string; strong?: boolean }) {
  return (
    <div>
      <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400 dark:text-slate-500">{label}</p>
      <p className={`tabular-nums text-slate-800 dark:text-slate-100 ${strong ? 'text-2xl font-bold' : 'text-lg font-semibold'}`}>{value}</p>
      {hint && <p className="text-[11px] text-slate-400 dark:text-slate-500">{hint}</p>}
    </div>
  );
}
