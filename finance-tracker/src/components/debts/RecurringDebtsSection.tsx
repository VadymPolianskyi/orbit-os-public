import { useState } from 'react';
import { Plus, ChevronLeft, ChevronRight, CheckCircle2, Repeat } from 'lucide-react';
import { useTemplateStore } from '../../store/templateStore';
import { useFinancialStore } from '../../store/financialStore';
import { useCategoryStore } from '../../store/categoryStore';
import { TemplateCard } from '../templates/TemplateCard';
import { TemplateForm } from '../templates/TemplateForm';
import { DeleteTemplateDialog } from '../templates/DeleteTemplateDialog';
import { debtCategoryIds, recurringDebtsSummary } from '../../selectors/recurringDebtSelectors';
import { formatBRL, formatCurrency, monthName } from '../../utils/formatters';
import { getCurrentYearMonth } from '../../utils/dateUtils';
import type { SpendingTemplate } from '../../types';
import { t } from '../../i18n';

/**
 * Recurring payments in the "Dívidas" category (Terreno, a family loan, the
 * fatura being paid down…). They used to sit under Pagamentos → Recorrentes
 * next to condomínio; here they're read as debt: what the year bills, how
 * much of it is already paid and what's left.
 */
export function RecurringDebtsSection({ className = 'mt-8' }: { className?: string }) {
  const { templates, addTemplate, updateTemplate } = useTemplateStore();
  const entries = useFinancialStore((s) => s.entries);
  const categories = useCategoryStore((s) => s.categories);
  const today = getCurrentYearMonth();
  const [year, setYear] = useState(today.year);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<SpendingTemplate | undefined>();
  const [pendingDelete, setPendingDelete] = useState<SpendingTemplate | null>(null);

  const debtCats = debtCategoryIds(categories);
  const debtTemplates = templates.filter((tpl) => debtCats.has(tpl.categoryId));
  // Outside the current year there's no "this month" to speak of; December
  // closes a past year and January opens a future one.
  const month = year === today.year ? today.month : year < today.year ? 12 : 1;
  const summary = recurringDebtsSummary(debtTemplates, entries, year, month);
  const pct = summary.yearly > 0 ? Math.min(100, Math.round((summary.paid / summary.yearly) * 100)) : 0;
  const defaultCategoryId = [...debtCats][0];

  function openNew() {
    setEditing(undefined);
    setShowForm(true);
  }

  const forms = (
    <>
      {showForm && (
        <TemplateForm
          template={editing}
          defaultCategoryId={defaultCategoryId}
          onSave={(data) => (editing ? updateTemplate(editing.id, data) : addTemplate(data))}
          onClose={() => { setShowForm(false); setEditing(undefined); }}
        />
      )}
      {pendingDelete && <DeleteTemplateDialog template={pendingDelete} onClose={() => setPendingDelete(null)} />}
    </>
  );

  if (debtTemplates.length === 0) return forms;

  return (
    <section className={className}>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
            <Repeat size={14} className="text-slate-400 dark:text-slate-500" />
            {t('bdebt.recurring')}
          </h2>
          <p className="text-xs text-slate-400 dark:text-slate-500 mt-0.5">
            {t('bdebt.recurringHint')}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={openNew}
            className="flex items-center gap-1.5 text-xs font-medium text-blue-600 dark:text-blue-400 hover:bg-blue-50 hover:dark:bg-blue-400/10 px-2.5 py-1.5 rounded-lg transition-colors"
          >
            <Plus size={13} /> {t('bdebt.newRecurring')}
          </button>
          <div className="flex items-center gap-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-2 py-1">
            <button onClick={() => setYear((y) => y - 1)} className="p-1 hover:bg-slate-100 hover:dark:bg-slate-800 rounded-lg transition-colors">
              <ChevronLeft size={16} className="text-slate-500 dark:text-slate-400" />
            </button>
            <span className="text-sm font-medium text-slate-700 dark:text-slate-200 min-w-[40px] text-center">{year}</span>
            <button onClick={() => setYear((y) => y + 1)} className="p-1 hover:bg-slate-100 hover:dark:bg-slate-800 rounded-lg transition-colors">
              <ChevronRight size={16} className="text-slate-500 dark:text-slate-400" />
            </button>
          </div>
        </div>
      </div>

      {/* Summary for the year */}
      <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-5 mb-3">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-3">
          <div>
            <div className="text-[11px] text-slate-400 dark:text-slate-500 uppercase tracking-wide">{t('bdebt.totalIn', { year })}</div>
            <div className="text-lg font-bold text-slate-800 dark:text-slate-100 tabular-nums">{formatBRL(summary.yearly)}</div>
          </div>
          <div>
            <div className="text-[11px] text-slate-400 dark:text-slate-500 uppercase tracking-wide">{t('bdebt.paid')}</div>
            <div className="text-lg font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">{formatBRL(summary.paid)}</div>
          </div>
          <div>
            <div className="text-[11px] text-slate-400 dark:text-slate-500 uppercase tracking-wide">{t('bdebt.leftYear')}</div>
            <div className="text-lg font-bold text-slate-700 dark:text-slate-200 tabular-nums">{formatBRL(summary.remaining)}</div>
          </div>
          <div>
            <div className="text-[11px] text-slate-400 dark:text-slate-500 uppercase tracking-wide">{monthName(month)}/{year}</div>
            <div className="text-lg font-bold text-slate-700 dark:text-slate-200 tabular-nums">
              {formatBRL(summary.thisMonthPaid)}
            </div>
            <div className="text-[11px] text-slate-400 dark:text-slate-500 tabular-nums">{t('bdebt.of', { amount: formatBRL(summary.thisMonthPlanned) })}</div>
          </div>
        </div>
        <div className="h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden flex">
          {summary.rows.map((r) => r.paid > 0 && summary.yearly > 0 && (
            <div
              key={r.template.id}
              className="h-full bg-red-500/80 dark:bg-red-400/80 border-r border-white dark:border-slate-900 last:border-r-0"
              style={{ width: `${Math.min(100, (r.paid / summary.yearly) * 100)}%` }}
              title={t('bdebt.paidTitle', { name: r.template.name, amount: formatBRL(r.paid) })}
            />
          ))}
        </div>
        <div className="text-[11px] text-slate-400 dark:text-slate-500 mt-1.5">
          {t('bdebt.yearPct', { pct, count: debtTemplates.length })}
        </div>
      </div>

      <div className="space-y-1.5">
        {summary.rows.map((r) => (
          <TemplateCard
            key={r.template.id}
            template={r.template}
            year={year}
            onEdit={(tpl) => { setEditing(tpl); setShowForm(true); }}
            onDelete={setPendingDelete}
            footer={r.yearly > 0 && (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 mt-1 text-xs">
                <span className="text-slate-500 dark:text-slate-400">
                  {t('bdebt.paidIn', { year })} <span className="font-medium text-emerald-600 dark:text-emerald-400">{formatBRL(r.paid)}</span>
                  {r.template.currency && r.nativePaid > 0 && (
                    <span className="text-emerald-600 dark:text-emerald-400"> ({formatCurrency(r.nativePaid, r.template.currency)})</span>
                  )}
                  {' '}{t('bdebt.left')} <span className="font-medium text-slate-600 dark:text-slate-300">{formatBRL(r.remaining)}</span>
                </span>
                {r.thisMonth && (
                  r.thisMonth.isPaid ? (
                    <span className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                      <CheckCircle2 size={11} /> {t('bdebt.monthPaid', { month: monthName(month) })}
                    </span>
                  ) : (
                    <span className="text-amber-600 dark:text-amber-400">
                      {t('bdebt.toPay', { month: monthName(month), amount: formatBRL(r.thisMonth.planned - r.thisMonth.paid) })}
                    </span>
                  )
                )}
              </div>
            )}
          />
        ))}
      </div>

      {forms}
    </section>
  );
}
