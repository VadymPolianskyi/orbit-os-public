import { useState } from 'react';
import { Plus, Pencil, Trash2, ChevronDown, ChevronRight, CheckCircle2, Circle } from 'lucide-react';
import { coveredByRefunds } from '../../selectors/caixinhaSelectors';
import { useInstallmentStore } from '../../store/installmentStore';
import { useFinancialStore } from '../../store/financialStore';
import { useCategoryStore } from '../../store/categoryStore';
import { useCreditCardStore } from '../../store/creditCardStore';
import { useDebtStore } from '../../store/debtStore';
import { InstallmentForm } from '../installments/InstallmentForm';
import { EmptyState } from '../shared/EmptyState';
import { ConfirmDialog } from '../shared/ConfirmDialog';
import { FloatingActions } from '../shared/FloatingActions';
import { PayModal } from '../budget/PayModal';
import { formatBRL, monthName } from '../../utils/formatters';
import { getCurrentYearMonth } from '../../utils/dateUtils';
import type { InstallmentPlan, MonthlyEntry } from '../../types';
import { t, type TKey } from '../../i18n';

type Group = 'due' | 'active' | 'upcoming' | 'settled';

const GROUPS: { id: Group; label: TKey; hint?: TKey; tone: string }[] = [
  { id: 'due', label: 'bpay.gDue', hint: 'bpay.gDueHint', tone: 'text-amber-600 dark:text-amber-400' },
  { id: 'active', label: 'bpay.gActive', hint: 'bpay.gActiveHint', tone: 'text-slate-600 dark:text-slate-300' },
  { id: 'upcoming', label: 'bpay.gUpcoming', tone: 'text-slate-500 dark:text-slate-400' },
  { id: 'settled', label: 'bpay.gSettled', tone: 'text-emerald-600 dark:text-emerald-400' },
];

/**
 * Installments grouped by what you'd actually do about them, rather than one
 * long flat list: what still needs paying this month first, then what's
 * running, then what hasn't started, then what's done. A dozen plans used to
 * render as a dozen identical cards with no way to tell which needed attention.
 */
export function InstallmentsTab() {
  const { plans, addPlan, updatePlan, deletePlan } = useInstallmentStore();
  const { entries, togglePaid, recordPayment, resetPayment } = useFinancialStore();
  const { getCategoryById } = useCategoryStore();
  const { cards } = useCreditCardStore();
  const clearPlanFromDebts = useDebtStore((s) => s.clearInstallmentPlanRefs);
  const { year, month } = getCurrentYearMonth();

  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<InstallmentPlan | undefined>();
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [pendingDelete, setPendingDelete] = useState<InstallmentPlan | null>(null);
  const [paying, setPaying] = useState<MonthlyEntry | null>(null);
  const [showSettled, setShowSettled] = useState(false);

  function planMonths(plan: InstallmentPlan) {
    const out: { year: number; month: number; entry: MonthlyEntry | undefined }[] = [];
    let y = plan.startYear;
    let m = plan.startMonth;
    for (let i = 0; i < plan.numberOfMonths; i++) {
      out.push({ year: y, month: m, entry: entries.find((e) => e.installmentPlanId === plan.id && e.year === y && e.month === m) });
      m++;
      if (m > 12) { m = 1; y++; }
    }
    return out;
  }

  // What an estorno of the purchase cancelled counts as settled, not as money paid.
  const covered = coveredByRefunds(entries, cards);
  const cancelled = (e?: MonthlyEntry) => !!e && !e.isPaid && (covered.get(e.id) ?? 0) >= e.plannedAmount;

  function summarise(plan: InstallmentPlan) {
    const months = planMonths(plan);
    const paidMonths = months.filter((m) => m.entry?.isPaid || cancelled(m.entry));
    const totalPaid = paidMonths.reduce((s, m) => s + (cancelled(m.entry) ? 0 : m.entry?.actualAmount ?? m.entry?.plannedAmount ?? 0), 0);
    const thisMonth = months.find((m) => m.year === year && m.month === month);
    const started = plan.startYear < year || (plan.startYear === year && plan.startMonth <= month);
    const next = months.find((m) => !m.entry?.isPaid && !cancelled(m.entry));
    const group: Group = paidMonths.length >= plan.numberOfMonths
      ? 'settled'
      : !started
        ? 'upcoming'
        : thisMonth && !thisMonth.entry?.isPaid && !cancelled(thisMonth.entry)
          ? 'due'
          : 'active';
    return { months, paidMonths, totalPaid, thisMonth, next, group };
  }

  const summaries = plans.map((p) => ({ plan: p, ...summarise(p) }));
  const totals = summaries.reduce(
    (acc, s) => ({
      total: acc.total + s.plan.totalAmount,
      paid: acc.paid + s.totalPaid,
      perMonth: acc.perMonth + (s.group === 'due' || s.group === 'active' ? s.plan.monthlyAmount : 0),
    }),
    { total: 0, paid: 0, perMonth: 0 }
  );

  function toggle(id: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  if (plans.length === 0) {
    return (
      <>
        <EmptyState
          icon="📊"
          title={t('bpay.noPlans')}
          description={t('bpay.noPlansDesc')}
          action={
            <button onClick={() => setShowForm(true)} className="mt-2 flex items-center gap-2 bg-blue-600 text-white px-4 py-2 rounded-xl text-sm font-medium hover:bg-blue-700 transition-colors">
              <Plus size={15} /> Criar parcelamento
            </button>
          }
        />
        {showForm && (
          <InstallmentForm
            plan={editing}
            onSave={(data) => (editing ? updatePlan(editing.id, data) : addPlan(data))}
            onClose={() => { setShowForm(false); setEditing(undefined); }}
          />
        )}
      </>
    );
  }

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
        {[
          { label: t('bpay.totalSplit'), value: totals.total, tone: 'text-slate-700 dark:text-slate-200' },
          { label: t('bpay.alreadyPaid'), value: totals.paid, tone: 'text-emerald-600 dark:text-emerald-400' },
          { label: t('bpay.monthlyCommit'), value: totals.perMonth, tone: 'text-blue-600 dark:text-blue-400', hint: t('bpay.runningPlans') },
        ].map((s) => (
          <div key={s.label} className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-4">
            <div className="text-xs text-slate-500 dark:text-slate-400 mb-1">{s.label}</div>
            <div className={`text-lg font-bold tabular-nums ${s.tone}`}>{formatBRL(s.value)}</div>
            {s.hint && <div className="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5">{s.hint}</div>}
          </div>
        ))}
      </div>

      {GROUPS.map((group) => {
        const rows = summaries.filter((s) => s.group === group.id);
        if (rows.length === 0) return null;
        const collapsed = group.id === 'settled' && !showSettled;

        return (
          <div key={group.id}>
            <div className="flex items-baseline gap-2 mb-2">
              <h2 className={`text-sm font-semibold ${group.tone}`}>{t(group.label)}</h2>
              <span className="text-xs text-slate-400 dark:text-slate-500">
                {rows.length}
                {group.hint && ` · ${t(group.hint)}`}
              </span>
              {group.id === 'settled' && (
                <button
                  onClick={() => setShowSettled((v) => !v)}
                  className="text-xs text-slate-400 dark:text-slate-500 hover:text-slate-600 hover:dark:text-slate-300 ml-auto"
                >
                  {collapsed ? 'mostrar' : 'ocultar'}
                </button>
              )}
            </div>

            {!collapsed && (
              <div className="space-y-2">
                {rows.map(({ plan, months, paidMonths, totalPaid, thisMonth, next }) => {
                  const cat = getCategoryById(plan.categoryId);
                  const card = cards.find((c) => c.id === plan.creditCardId);
                  const pct = Math.min(100, Math.round((paidMonths.length / plan.numberOfMonths) * 100));
                  const isOpen = expanded.has(plan.id);

                  return (
                    <div key={plan.id} className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl overflow-hidden group">
                      <div className="p-4">
                        <div className="flex items-start justify-between gap-3 mb-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: plan.color }} />
                              <span className="text-sm font-semibold text-slate-800 dark:text-slate-100 truncate">{plan.name}</span>
                            </div>
                            <div className="text-xs text-slate-400 dark:text-slate-500 mt-0.5 truncate">
                              {cat?.icon} {cat?.name}
                              {card && ` · ${card.name}`}
                              {' · '}{t('bpay.perMonth', { amount: formatBRL(plan.monthlyAmount) })}
                            </div>
                          </div>
                          <div className="flex items-start gap-2 flex-shrink-0">
                            <div className="text-right">
                              <div className="text-sm font-bold text-slate-800 dark:text-slate-100 tabular-nums">
                                {formatBRL(totalPaid)}
                              </div>
                              <div className="text-[11px] text-slate-400 dark:text-slate-500 tabular-nums">
                                {t('bpay.ofTotal', { amount: formatBRL(plan.totalAmount) })}
                              </div>
                            </div>
                            <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                              <button onClick={() => { setEditing(plan); setShowForm(true); }} className="p-1 text-slate-400 dark:text-slate-500 hover:text-blue-600 hover:dark:text-blue-400">
                                <Pencil size={12} />
                              </button>
                              <button onClick={() => setPendingDelete(plan)} className="p-1 text-slate-400 dark:text-slate-500 hover:text-red-500 hover:dark:text-red-400">
                                <Trash2 size={12} />
                              </button>
                            </div>
                          </div>
                        </div>

                        <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                          <div className="h-full rounded-full transition-all" style={{ width: `${pct}%`, backgroundColor: plan.color }} />
                        </div>
                        <div className="flex items-center justify-between gap-2 mt-1.5 text-[11px]">
                          <span className="text-slate-400 dark:text-slate-500">
                            {t('bpay.paidCount', { paid: paidMonths.length, total: plan.numberOfMonths })}
                          </span>
                          {thisMonth && !thisMonth.entry?.isPaid && thisMonth.entry && (
                            <button
                              onClick={() => setPaying(thisMonth.entry!)}
                              className="flex items-center gap-1 text-amber-600 dark:text-amber-400 font-medium hover:underline"
                            >
                              <Circle size={11} /> {t('bpay.pay', { amount: formatBRL(thisMonth.entry.plannedAmount) })}
                            </button>
                          )}
                          {!thisMonth && next && (
                            <span className="text-slate-400 dark:text-slate-500">
                              {t('bpay.nextShort', { month: `${monthName(next.month)}/${next.year}` })}
                            </span>
                          )}
                          {thisMonth?.entry?.isPaid && (
                            <span className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                              <CheckCircle2 size={11} /> {t('bpay.monthPaid', { month: monthName(month) })}
                            </span>
                          )}
                        </div>
                      </div>

                      <button
                        onClick={() => toggle(plan.id)}
                        className="w-full flex items-center gap-1 px-4 py-1.5 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-400 dark:text-slate-500 hover:bg-slate-50 hover:dark:bg-slate-800/50 transition-colors"
                      >
                        {isOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                        {isOpen ? t('bpay.hideAll') : t('bpay.showAll')}
                      </button>

                      {isOpen && (
                        <div className="border-t border-slate-100 dark:border-slate-800 px-4 py-2 flex flex-wrap gap-1">
                          {months.map((m) => {
                            const paid = m.entry?.isPaid;
                            const isNow = m.year === year && m.month === month;
                            return (
                              <button
                                key={`${m.year}-${m.month}`}
                                onClick={() => {
                                  if (!m.entry) return;
                                  if (paid) togglePaid(m.entry.id);
                                  else setPaying(m.entry);
                                }}
                                disabled={!m.entry}
                                title={m.entry ? `${monthName(m.month)}/${m.year} — ${formatBRL(m.entry.plannedAmount)}` : t('bpay.noEntry')}
                                className={`text-[10px] px-1.5 py-1 rounded border tabular-nums transition-colors ${
                                  paid
                                    ? 'bg-emerald-50 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-400'
                                    : isNow
                                      ? 'border-amber-300 dark:border-amber-500/40 text-amber-700 dark:text-amber-400'
                                      : 'border-slate-200 dark:border-slate-700 text-slate-400 dark:text-slate-500'
                                } ${m.entry ? 'hover:border-slate-400 hover:dark:border-slate-500' : 'opacity-40'}`}
                              >
                                {monthName(m.month)}/{String(m.year).slice(2)}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}

      <FloatingActions
        actions={[{ label: t('bpay.newPlan'), icon: <Plus size={15} />, primary: true, onClick: () => { setEditing(undefined); setShowForm(true); } }]}
      />

      {showForm && (
        <InstallmentForm
          plan={editing}
          onSave={(data) => (editing ? updatePlan(editing.id, data) : addPlan(data))}
          onClose={() => { setShowForm(false); setEditing(undefined); }}
        />
      )}

      {paying && (
        <PayModal
          entry={paying}
          onConfirm={(amount, complete, paidDate, native) => { recordPayment(paying.id, amount, complete, paidDate, native); setPaying(null); }}
          onReset={() => { resetPayment(paying.id); setPaying(null); }}
          onClose={() => setPaying(null)}
        />
      )}

      {pendingDelete && (
        <ConfirmDialog
          title={t('bpay.delPlanTitle')}
          message={
            <>
              <p>
                {t('bpay.delPlan1')} <strong>{pendingDelete.name}</strong> {t('bpay.and')} <strong>{t('bpay.delPlan2')}</strong>
                {t('bpay.delPlan3')}
              </p>
              <p className="mt-2">{t('bpay.cannotUndo')}</p>
            </>
          }
          onConfirm={() => {
            deletePlan(pendingDelete.id);
            clearPlanFromDebts(pendingDelete.id);
            setPendingDelete(null);
          }}
          onCancel={() => setPendingDelete(null)}
        />
      )}
    </div>
  );
}
