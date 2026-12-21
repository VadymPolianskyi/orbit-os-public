import { useState } from 'react';
import {
  Plus, Pencil, Trash2, ChevronDown, ChevronRight,
  CalendarClock, TrendingDown, CheckCircle2, Tag, SplitSquareHorizontal,
} from 'lucide-react';
import { useDebtStore } from '../store/debtStore';
import { useFinancialStore } from '../store/financialStore';
import { useCategoryStore } from '../store/categoryStore';
import { useInstallmentStore } from '../store/installmentStore';
import { DebtForm } from '../components/debts/DebtForm';
import { RecurringDebtsSection } from '../components/debts/RecurringDebtsSection';
import { useTemplateStore } from '../store/templateStore';
import { debtCategoryIds } from '../selectors/recurringDebtSelectors';
import { EmptyState } from '../components/shared/EmptyState';
import { ConfirmDialog } from '../components/shared/ConfirmDialog';
import { FloatingActions } from '../components/shared/FloatingActions';
import { debtProgress, debtPaymentEntries, debtsSummary, PAYMENT_WINDOW_MONTHS } from '../selectors/debtSelectors';
import { formatBRL, formatCurrency, formatMonthKey, monthName } from '../utils/formatters';
import { useFxRates } from '../hooks/useFxRates';
import { getCurrentYearMonth } from '../utils/dateUtils';
import type { Debt } from '../types';
import { t } from '../i18n';

/**
 * Dívidas is a lens over the budget, not a second ledger: a debt names a total
 * and points at the lançamentos that pay it down (a category/subcategory, or
 * installment plans). Nothing is logged twice, and deleting a debt never
 * touches a payment.
 */
export function Debts() {
  const { debts, addDebt, updateDebt, deleteDebt } = useDebtStore();
  const { entries } = useFinancialStore();
  const { categories, subcategories } = useCategoryStore();
  const { plans } = useInstallmentStore();
  const templates = useTemplateStore((s) => s.templates);
  const today = getCurrentYearMonth();

  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Debt | undefined>();
  const [pendingDelete, setPendingDelete] = useState<Debt | null>(null);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  const { rates } = useFxRates();
  const summary = debtsSummary(debts, entries, today, rates);
  const hasForeign = debts.some((d) => d.currency);
  const debtCats = debtCategoryIds(categories);
  const hasRecurring = templates.some((tpl) => debtCats.has(tpl.categoryId));
  const pct = summary.totalOwed > 0 ? Math.round((summary.totalPaid / summary.totalOwed) * 100) : 0;

  function toggle(id: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function openNew() {
    setEditing(undefined);
    setShowForm(true);
  }

  function sourceLabels(debt: Debt): string[] {
    const out: string[] = [];
    if (debt.categoryId) {
      const cat = categories.find((c) => c.id === debt.categoryId);
      const sub = debt.subcategoryId ? subcategories.find((s) => s.id === debt.subcategoryId) : undefined;
      if (cat) out.push(sub ? `${cat.name} › ${sub.name}` : cat.name);
    }
    for (const id of debt.installmentPlanIds ?? []) {
      const p = plans.find((x) => x.id === id);
      if (p) out.push(p.name);
    }
    return out;
  }

  const header = (
    <div className="mb-6">
      <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100">{t('bdebt.title')}</h1>
      <p className="text-slate-500 dark:text-slate-400 text-sm mt-0.5">
        {t('bdebt.subtitle')}
      </p>
    </div>
  );

  if (debts.length === 0) {
    const createButton = (
      <button
        onClick={openNew}
        className="mt-2 flex items-center gap-2 bg-blue-600 text-white px-4 py-2 rounded-xl text-sm font-medium hover:bg-blue-700 transition-colors"
      >
        <Plus size={15} /> {t('bdebt.new')}
      </button>
    );
    return (
      <div>
        {header}
        {hasRecurring && <RecurringDebtsSection className="mb-6" />}
        {hasRecurring ? (
          <div className="bg-white dark:bg-slate-900 border border-dashed border-slate-200 dark:border-slate-700 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-slate-500 dark:text-slate-400 max-w-xl">
              {t('bdebt.intro')}
            </p>
            {createButton}
          </div>
        ) : (
          <EmptyState
            icon="🏦"
            title={t('bdebt.none')}
            description={t('bdebt.noneDesc')}
            action={createButton}
          />
        )}
        {showForm && (
          <DebtForm
            onSave={(data) => addDebt(data)}
            onClose={() => setShowForm(false)}
          />
        )}
      </div>
    );
  }

  return (
    <div>
      {header}

      {/* Headline: the one number the page exists to answer */}
      <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-5 mb-5">
        <div className="flex flex-wrap items-end justify-between gap-4 mb-3">
          <div>
            <div className="text-xs text-slate-400 dark:text-slate-500 uppercase tracking-wide">{t('bdebt.stillOwe')}</div>
            <div className="text-3xl font-bold text-slate-800 dark:text-slate-100 tabular-nums mt-0.5">
              {formatBRL(summary.totalRemaining)}
            </div>
          </div>
          <div className="flex gap-6 text-right">
            <div>
              <div className="text-[11px] text-slate-400 dark:text-slate-500">{t('bdebt.paid')}</div>
              <div className="text-sm font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                {formatBRL(summary.totalPaid)}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-400 dark:text-slate-500">{t('bdebt.total')}</div>
              <div className="text-sm font-semibold text-slate-600 dark:text-slate-300 tabular-nums">
                {formatBRL(summary.totalOwed)}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-400 dark:text-slate-500">{t('bdebt.perMonth')}</div>
              <div className="text-sm font-semibold text-slate-600 dark:text-slate-300 tabular-nums">
                {formatBRL(summary.monthlyPayment)}
              </div>
            </div>
          </div>
        </div>

        <div className="h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden flex">
          {debts.map((d) => {
            const p = debtProgress(d, entries, today, rates);
            const paidBRL = Math.round(p.paid * p.rateToBRL);
            if (paidBRL <= 0 || summary.totalOwed <= 0) return null;
            return (
              <div
                key={d.id}
                className="h-full"
                style={{ width: `${(paidBRL / summary.totalOwed) * 100}%`, backgroundColor: d.color }}
                title={t('bdebt.paidTitle', { name: d.name, amount: formatCurrency(p.paid, p.currency) })}
              />
            );
          })}
        </div>
        <div className="text-[11px] text-slate-400 dark:text-slate-500 mt-1.5">
          {t('bdebt.pctLine', { pct, n: PAYMENT_WINDOW_MONTHS })}
          {hasForeign && t('bdebt.foreign')}
        </div>
      </div>

      <div className="space-y-3">
        {debts.map((debt) => {
          const p = debtProgress(debt, entries, today, rates);
          const fmt = (x: number) => formatCurrency(x, p.currency);
          const payments = debtPaymentEntries(debt, entries).sort((a, b) =>
            b.year - a.year || b.month - a.month
          );
          const sources = sourceLabels(debt);
          const isOpen = expanded.has(debt.id);

          return (
            <div
              key={debt.id}
              className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl overflow-hidden group"
            >
              <div className="p-4">
                <div className="flex items-start justify-between gap-3 mb-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: debt.color }} />
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                        {debt.name}
                        {p.settled && (
                          <span className="flex items-center gap-1 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                            <CheckCircle2 size={12} /> {t('bdebt.settled')}
                          </span>
                        )}
                      </div>
                      {sources.length > 0 && (
                        <div className="flex flex-wrap gap-1 mt-1">
                          {sources.map((s, i) => (
                            <span
                              key={s + i}
                              className="flex items-center gap-1 text-[11px] bg-slate-50 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400 rounded-md px-1.5 py-0.5"
                            >
                              {i === 0 && debt.categoryId ? <Tag size={10} /> : <SplitSquareHorizontal size={10} />}
                              {s}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 flex-shrink-0">
                    <div className="text-right mr-1">
                      <div className="text-sm font-bold text-slate-800 dark:text-slate-100 tabular-nums">
                        {fmt(p.remaining)}
                      </div>
                      <div className="text-[11px] text-slate-400 dark:text-slate-500">
                        {t('bdebt.of', { amount: fmt(p.total) })}
                        {debt.currency && p.rateToBRL > 0 && !p.settled && (
                          <> · ≈ {formatBRL(Math.round(p.remaining * p.rateToBRL))}</>
                        )}
                      </div>
                    </div>
                    <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                      <button
                        onClick={() => { setEditing(debt); setShowForm(true); }}
                        className="p-1.5 text-slate-400 dark:text-slate-500 hover:text-blue-600 hover:dark:text-blue-400"
                      >
                        <Pencil size={13} />
                      </button>
                      <button
                        onClick={() => setPendingDelete(debt)}
                        className="p-1.5 text-slate-400 dark:text-slate-500 hover:text-red-500 hover:dark:text-red-400"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                </div>

                <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden flex">
                  <div
                    className="h-full transition-all"
                    style={{ width: `${Math.min(100, p.pct)}%`, backgroundColor: debt.color }}
                  />
                  {/* What's already scheduled but not paid: the near-certain next slice */}
                  {!p.settled && p.scheduledRemaining > 0 && (
                    <div
                      className="h-full opacity-30"
                      style={{
                        width: `${Math.min(100 - Math.min(100, p.pct), (p.scheduledRemaining / Math.max(p.total, 1)) * 100)}%`,
                        backgroundColor: debt.color,
                      }}
                    />
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-2 text-[11px] text-slate-500 dark:text-slate-400">
                  <span className="font-medium" style={{ color: debt.color }}>{t('bdebt.pctPaid', { pct: p.pct })}</span>
                  {p.monthlyPayment > 0 && (
                    <span className="flex items-center gap-1">
                      <TrendingDown size={11} />
                      {t('bdebt.monthly', { amount: fmt(p.monthlyPayment), n: PAYMENT_WINDOW_MONTHS })}
                    </span>
                  )}
                  {p.payoffMonth && (
                    <span className="flex items-center gap-1">
                      <CalendarClock size={11} />
                      {p.payoffBasis === 'schedule' ? t('bdebt.lastInstallment') : t('bdebt.atThisPace')}
                      <strong className="text-slate-600 dark:text-slate-300">{formatMonthKey(p.payoffMonth)}</strong>
                      {p.monthsToPayoff !== null && p.monthsToPayoff > 0 && (
                        <span className="text-slate-400 dark:text-slate-500">
                          {t('bdebt.months', { count: p.monthsToPayoff })}
                        </span>
                      )}
                    </span>
                  )}
                  {p.estimatedPayments > 0 && (
                    <span className="text-amber-600 dark:text-amber-400">
                      {t('bdebt.estimated', { count: p.estimatedPayments, currency: p.currency })}
                    </span>
                  )}
                  {!p.settled && !p.payoffMonth && (
                    <span className="text-amber-600 dark:text-amber-400">
                      {t('bdebt.noRecent')}
                    </span>
                  )}
                </div>

                {debt.comment && (
                  <p className="text-xs text-slate-400 dark:text-slate-500 mt-2 italic">{debt.comment}</p>
                )}
              </div>

              <button
                onClick={() => toggle(debt.id)}
                className="w-full flex items-center justify-between px-4 py-2 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 hover:bg-slate-50 hover:dark:bg-slate-800/50 transition-colors"
              >
                <span className="flex items-center gap-1">
                  {isOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                  {t('bdebt.payments')}
                </span>
                <span className="tabular-nums">
                  {t('bdebt.entries', { count: payments.length })}
                  {debt.openingPaid ? t('bdebt.before', { amount: fmt(debt.openingPaid) }) : ''}
                </span>
              </button>

              {isOpen && (
                <div className="border-t border-slate-100 dark:border-slate-800 divide-y divide-slate-50 dark:divide-slate-800/60">
                  {payments.length === 0 ? (
                    <p className="px-4 py-3 text-xs text-slate-400 dark:text-slate-500">
                      {t('bdebt.noPayments')}
                    </p>
                  ) : (
                    payments.map((e) => (
                      <div key={e.id} className="flex items-center justify-between gap-3 px-4 py-2 text-xs">
                        <span className="text-slate-400 dark:text-slate-500 w-20 flex-shrink-0 tabular-nums">
                          {monthName(e.month)}/{String(e.year).slice(2)}
                        </span>
                        <span className="text-slate-600 dark:text-slate-300 truncate flex-1">{e.name}</span>
                        {debt.currency && e.currency === debt.currency && e.nativePaidAmount !== undefined && (
                          <span className="tabular-nums text-slate-700 dark:text-slate-200 font-medium flex-shrink-0">
                            {fmt(e.nativePaidAmount)}
                          </span>
                        )}
                        <span className={`tabular-nums flex-shrink-0 ${debt.currency ? 'text-slate-400 dark:text-slate-500' : 'text-slate-700 dark:text-slate-200 font-medium'}`}>
                          {formatBRL(e.actualAmount ?? e.plannedAmount)}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <RecurringDebtsSection />

      <FloatingActions
        actions={[{ label: t('bdebt.new'), icon: <Plus size={15} />, primary: true, onClick: openNew }]}
      />

      {showForm && (
        <DebtForm
          debt={editing}
          onSave={(data) => (editing ? updateDebt(editing.id, data) : addDebt(data))}
          onClose={() => { setShowForm(false); setEditing(undefined); }}
        />
      )}

      {pendingDelete && (
        <ConfirmDialog
          title={t('bdebt.delTitle')}
          message={
            <>
              <p>{t('bdebt.del1')} <strong>{pendingDelete.name}</strong> {t('bdebt.del2')}</p>
              <p className="mt-2">
                {t('bdebt.del3')}
              </p>
            </>
          }
          onConfirm={() => { deleteDebt(pendingDelete.id); setPendingDelete(null); }}
          onCancel={() => setPendingDelete(null)}
        />
      )}
    </div>
  );
}
