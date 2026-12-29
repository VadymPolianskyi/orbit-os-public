import { useMemo, useState } from 'react';
import { Link2, Pencil, Trash2 } from 'lucide-react';
import type { VehicleExpense, VehicleExpenseType } from '../../types';
import { formatBRL } from '../../utils/formatters';
import { EXPENSE_TYPES, EXPENSE_TYPE_ORDER } from '../../utils/vehicleExpenseTypes';
import { FUEL_KINDS } from '../../utils/fuelKinds';
import { expensesByMonth } from '../../selectors/vehicleSections';
import { fmtLiters } from './tankFormat';
import { fmtDate, fmtKm } from './format';
import { t } from '../../i18n';

interface Props {
  expenses: VehicleExpense[]; // done only
  onEdit: (e: VehicleExpense) => void;
  onDelete: (e: VehicleExpense) => void;
  title?: string;
  emptyText?: string;
}

/** Every done cost, newest first, by year and month, each month with what it cost. */
export function ExpenseTimeline({ expenses, onEdit, onDelete, title, emptyText }: Props) {
  title ??= t('garage.timeline.title');
  emptyText ??= t('garage.timeline.empty');
  const [filter, setFilter] = useState<VehicleExpenseType | null>(null);
  const present = EXPENSE_TYPE_ORDER.filter((ty) => expenses.some((e) => e.type === ty));
  const shown = filter ? expenses.filter((e) => e.type === filter) : expenses;

  const years = useMemo(() => expensesByMonth(shown), [shown]);
  const max = Math.max(0, ...years.flatMap((y) => y.months.map((m) => m.total)));

  return (
    <div className="rounded-2xl border border-slate-100 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100">{title}</h3>
        <div className="flex flex-wrap gap-1.5">
          {present.length > 1 && (
            <Chip active={filter === null} onClick={() => setFilter(null)}>
              {t('garage.all')}
            </Chip>
          )}
          {present.length > 1 && present.map((ty) => (
            <Chip key={ty} active={filter === ty} onClick={() => setFilter(filter === ty ? null : ty)}>
              {EXPENSE_TYPES[ty].icon} {EXPENSE_TYPES[ty].label}
            </Chip>
          ))}
        </div>
      </div>

      {years.length === 0 && <p className="py-8 text-center text-sm text-slate-400 dark:text-slate-500">{emptyText}</p>}

      <div className="space-y-6">
        {years.map((y) => (
          <section key={y.year}>
            <div className="mb-3 flex items-baseline justify-between">
              <h4 className="text-xs font-bold uppercase tracking-widest text-slate-400 dark:text-slate-500">{y.year}</h4>
              <span className="text-xs font-semibold tabular-nums text-slate-500 dark:text-slate-400">{formatBRL(y.total)}</span>
            </div>
            <div className="space-y-5">
            {y.months.map((m) => (
            <section key={m.ym}>
            <div className="mb-1 rounded-xl bg-slate-50 px-3 py-2 dark:bg-slate-800/50">
              <div className="flex items-baseline justify-between gap-3">
                <h5 className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                  <span className="inline-block first-letter:uppercase">{fmtDate(`${m.ym}-01`, { month: 'long' })}</span>
                  <span className="text-[11px] font-normal text-slate-500 dark:text-slate-400">
                    {' '}· {t('garage.stats.entries', { count: m.items.length })}
                    {m.liters > 0 ? ` · ${fmtLiters(m.liters)}` : ''}
                  </span>
                </h5>
                <span className="shrink-0 text-sm font-bold tabular-nums text-slate-800 dark:text-slate-100">{m.total ? formatBRL(m.total) : t('garage.noAmount')}</span>
              </div>
              {/* This month against the most expensive one listed. */}
              <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700" aria-hidden>
                <div className="h-full rounded-full bg-blue-500" style={{ width: `${max ? (m.total / max) * 100 : 0}%` }} />
              </div>
            </div>
            <ol className="relative ml-4 border-l-2 border-slate-100 dark:border-slate-800">
              {m.items.map((e) => {
                const meta = EXPENSE_TYPES[e.type];
                return (
                  <li key={e.id} className="group relative -ml-[17px] flex items-center gap-3 py-1.5 pl-0">
                    <span
                      className="relative z-10 flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full text-sm ring-4 ring-white dark:ring-slate-900"
                      style={{ backgroundColor: `${meta.color}26` }}
                    >
                      {meta.icon}
                    </span>
                    <div className="min-w-0 flex-1 rounded-xl px-3 py-2 transition group-hover:bg-slate-50 group-hover:dark:bg-slate-800/50">
                      <div className="flex items-center gap-2">
                        <p className="truncate text-sm font-medium text-slate-800 dark:text-slate-100">{e.title}</p>
                        {e.linkedEntryId && (
                          <span title={e.source === 'budget' ? t('garage.timeline.fromBudgetHint') : t('garage.timeline.alsoBudget')} className="inline-flex items-center gap-0.5 rounded-full bg-blue-50 px-1.5 py-0.5 text-[10px] font-medium text-blue-600 dark:bg-blue-400/10 dark:text-blue-400">
                            <Link2 size={10} /> {e.source === 'budget' ? t('garage.timeline.fromBudget') : t('garage.timeline.budget')}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-400 dark:text-slate-500">
                        {fmtDate(e.date)}
                        {e.odometer ? ` · ${fmtKm(e.odometer)}` : ''}
                        {/* i18n-ignore */}
                        {e.liters ? ` · ${e.liters.toLocaleString('pt-BR')} L${e.fullTank ? ` (${t('garage.fuel.full')})` : ''}` : ''}
                        {e.fuelKind && FUEL_KINDS[e.fuelKind].label !== e.title ? ` · ${FUEL_KINDS[e.fuelKind].label}` : ''}
                        {e.note ? ` · ${e.note}` : ''}
                      </p>
                    </div>
                    <span className={`text-sm font-semibold tabular-nums ${e.amount ? 'text-slate-700 dark:text-slate-200' : 'text-slate-300 dark:text-slate-600'}`}>
                      {e.amount ? formatBRL(e.amount) : t('garage.noAmount')}
                    </span>
                    <div className="flex opacity-0 transition group-hover:opacity-100 focus-within:opacity-100">
                      <button onClick={() => onEdit(e)} title={t('common.edit')} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 hover:dark:bg-slate-800 hover:dark:text-slate-200">
                        <Pencil size={13} />
                      </button>
                      <button onClick={() => onDelete(e)} title={e.source === 'budget' ? t('garage.removeFromGarage') : t('common.delete')} className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 hover:dark:bg-rose-400/10">
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ol>
            </section>
            ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition ${
        active
          ? 'bg-slate-800 text-white dark:bg-slate-100 dark:text-slate-900'
          : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 hover:dark:bg-slate-700'
      }`}
    >
      {children}
    </button>
  );
}
