import { CalendarPlus, Check } from 'lucide-react';
import type { VehicleExpense } from '../../types';
import { formatBRL } from '../../utils/formatters';
import { EXPENSE_TYPES } from '../../utils/vehicleExpenseTypes';
import { fmtDate } from './format';
import { t } from '../../i18n';

interface Props {
  items: VehicleExpense[];
  onDone: (e: VehicleExpense) => void;
  onEdit: (e: VehicleExpense) => void;
  onAdd: () => void;
  title?: string;
  emptyText?: string;
}

/** What's coming: purchases and services planned but not done yet. Never counted in totals. */
export function PlannedList({ items, onDone, onEdit, onAdd, title, emptyText }: Props) {
  const total = items.reduce((s, e) => s + e.amount, 0);
  return (
    <div className="rounded-2xl border border-slate-100 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
      <div className="mb-3 flex items-center justify-between">
        <div>
          <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-800 dark:text-slate-100">
            <CalendarPlus size={15} /> {title ?? t('budgetA.md.planned')}
          </h3>
          <p className="text-xs text-slate-400 dark:text-slate-500">
            {items.length ? `${t('garage.planned.items', { count: items.length })} · ${t('garage.planned.expected', { amount: formatBRL(total) })}` : t('insights.page.kNothingPlanned')}
          </p>
        </div>
        <button onClick={onAdd} className="rounded-lg px-2.5 py-1 text-xs font-semibold text-blue-600 transition hover:bg-blue-50 dark:text-blue-400 hover:dark:bg-blue-400/10">
          {t('garage.planned.add')}
        </button>
      </div>
      {items.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-200 p-4 text-center text-xs text-slate-400 dark:border-slate-700 dark:text-slate-500">
          {emptyText ?? t('garage.planned.empty')}
        </p>
      ) : (
        <ul className="space-y-2">
          {items.map((e) => {
            const meta = EXPENSE_TYPES[e.type];
            return (
              <li key={e.id} className="group flex items-center gap-3 rounded-xl border border-dashed border-slate-200 p-2.5 dark:border-slate-700">
                <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl text-lg" style={{ backgroundColor: `${meta.color}22` }}>
                  {meta.icon}
                </span>
                <button onClick={() => onEdit(e)} title={t('common.edit')} className="min-w-0 flex-1 text-left">
                  <p className="truncate text-sm font-medium text-slate-800 dark:text-slate-100">{e.title}</p>
                  <p className="truncate text-[11px] text-slate-400 dark:text-slate-500">
                    {e.amount ? formatBRL(e.amount) : t('garage.planned.noEstimate')} · {fmtDate(e.date, { month: 'short', year: 'numeric' })}
                  </p>
                </button>
                {e.source === 'budget' ? (
                  <span className="flex-shrink-0 rounded-lg bg-blue-50 px-2 py-1 text-[10px] font-semibold text-blue-600 dark:bg-blue-400/10 dark:text-blue-400">{t('garage.planned.inBudget')}</span>
                ) : (
                <button
                  onClick={() => onDone(e)}
                  title={t('garage.planned.markDone')}
                  className="inline-flex flex-shrink-0 items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-700"
                >
                  <Check size={13} /> {t('garage.planned.done')}
                </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
