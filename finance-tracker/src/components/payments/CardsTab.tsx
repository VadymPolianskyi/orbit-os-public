import { useState } from 'react';
import { Plus, Pencil, Trash2, ChevronDown, ChevronRight, SplitSquareHorizontal, AlertCircle, FastForward, CheckCircle2, Undo2 } from 'lucide-react';
import { advanceTargets, nextMonthOf, shortMonthLabel } from '../../selectors/caixinhaSelectors';
import { faturaSummary, limitUsage, planProgress, type FaturaSummary, type LimitUsage, type PlanProgress } from '../../selectors/cardBillSelectors';
import { useCreditCardStore } from '../../store/creditCardStore';
import { useFinancialStore } from '../../store/financialStore';
import { useInstallmentStore } from '../../store/installmentStore';
import { CreditCardForm } from '../credit-cards/CreditCardForm';
import { EmptyState } from '../shared/EmptyState';
import { ConfirmDialog } from '../shared/ConfirmDialog';
import { FloatingActions } from '../shared/FloatingActions';
import { formatBRL, monthName } from '../../utils/formatters';
import { getCurrentYearMonth, getTodayISO, monthsInYear } from '../../utils/dateUtils';
import type { CreditCard } from '../../types';
import { t } from '../../i18n';

interface Props {
  year: number;
}

const fmtDay = (iso?: string) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '');

/**
 * Pagamentos → Cartões. Per card: this month's fatura and the next one — what's
 * itemised in each, what isn't, and what was paid adiantado — then the card's
 * parcelamentos with how far each has gone, then the year. Read-only except for
 * marking an overpaid fatura as adiantado.
 */
export function CardsTab({ year }: Props) {
  const { cards, addCard, updateCard, deleteCard } = useCreditCardStore();
  const entries = useFinancialStore((s) => s.entries);
  const recordAdvance = useFinancialStore((s) => s.recordAdvance);
  const { plans } = useInstallmentStore();
  const today = getCurrentYearMonth();
  const next = nextMonthOf(today.year, today.month);

  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<CreditCard | undefined>();
  const [pendingDelete, setPendingDelete] = useState<CreditCard | null>(null);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [showDone, setShowDone] = useState<Set<string>>(new Set());
  const flip = (set: Set<string>, id: string) => {
    const n = new Set(set);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    return n;
  };

  function markAdvance(card: CreditCard, s: FaturaSummary) {
    if (!s.bill) return;
    const { targets } = advanceTargets(s.bill, card.id, s.overPlan, entries, cards);
    recordAdvance(s.bill.id, targets.map((x) => ({ entryId: x.entry.id, amount: x.amount })));
  }

  if (cards.length === 0) {
    return (
      <>
        <EmptyState
          icon="💳"
          title={t('bpay.noCards')}
          description={t('bpay.noCardsDesc')}
          action={
            <button
              onClick={() => setShowForm(true)}
              className="mt-2 flex items-center gap-2 bg-blue-600 text-white px-4 py-2 rounded-xl text-sm font-medium hover:bg-blue-700 transition-colors"
            >
              <Plus size={15} /> Adicionar cartão
            </button>
          }
        />
        {showForm && (
          <CreditCardForm
            card={editing}
            onSave={(data) => (editing ? updateCard(editing.id, data) : addCard(data))}
            onClose={() => { setShowForm(false); setEditing(undefined); }}
          />
        )}
      </>
    );
  }

  return (
    <div className="space-y-4">
      {cards.map((card) => {
        const now = faturaSummary(card.id, today.year, today.month, entries, cards);
        const upcoming = faturaSummary(card.id, next.year, next.month, entries, cards);
        const months = monthsInYear().map((m) => faturaSummary(card.id, year, m, entries, cards));
        const withActivity = months.filter((m) => m.billed > 0 || m.tracked !== 0);
        const yearBilled = withActivity.reduce((s, m) => s + m.billed, 0);
        const yearUnlogged = withActivity.reduce((s, m) => s + m.unlogged, 0);
        const progress = planProgress(card.id, plans, entries, cards);
        const running = progress.filter((p) => !p.done);
        const done = progress.filter((p) => p.done);
        const stillOwed = running.reduce((s, p) => s + p.remaining, 0);
        const isOpen = expanded.has(card.id);
        const limit = limitUsage(card, entries, cards, getTodayISO());
        const overTargets = now.overPlan > 0 && now.bill ? advanceTargets(now.bill, card.id, now.overPlan, entries, cards).targets : [];

        return (
          <div key={card.id} className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl overflow-hidden group">
            <div className="flex items-start justify-between gap-3 p-4">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-9 h-6 rounded-md flex-shrink-0" style={{ backgroundColor: card.color }} />
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-slate-800 dark:text-slate-100 truncate">
                    {card.name}
                    {card.lastFour && <span className="text-slate-400 dark:text-slate-500 font-normal"> ···{card.lastFour}</span>}
                  </div>
                  <div className="text-xs text-slate-400 dark:text-slate-500">
                    {card.dueDay ? t('bpay.dueDay', { day: card.dueDay }) : t('bpay.noDueDay')}
                    {card.closingDay ? t('bpay.closesDay', { day: card.closingDay }) : ''}
                  </div>
                </div>
              </div>
              <div className="flex gap-1 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity flex-shrink-0">
                <button onClick={() => { setEditing(card); setShowForm(true); }} aria-label={t('bpay.editCard')} className="p-1.5 text-slate-400 dark:text-slate-500 hover:text-blue-600 hover:dark:text-blue-400">
                  <Pencil size={13} />
                </button>
                <button onClick={() => setPendingDelete(card)} aria-label={t('bpay.deleteCard')} className="p-1.5 text-slate-400 dark:text-slate-500 hover:text-red-500 hover:dark:text-red-400">
                  <Trash2 size={13} />
                </button>
              </div>
            </div>

            {limit && <LimitBar u={limit} color={card.color} />}

            <div className="px-4 pb-4 grid grid-cols-1 lg:grid-cols-2 gap-3">
              <FaturaPanel s={now} color={card.color} title={t('bpay.billOf', { month: shortMonthLabel(now.year, now.month) })}
                onMarkAdvance={overTargets.length > 0 ? () => markAdvance(card, now) : undefined}
                advanceHint={overTargets.map((x) => t('bpay.advanceHintPart', { amount: formatBRL(x.amount), month: shortMonthLabel(x.entry.year, x.entry.month) })).join(' + ')} />
              <FaturaPanel s={upcoming} color={card.color} title={t('bpay.next', { month: shortMonthLabel(upcoming.year, upcoming.month) })} muted />
            </div>

            {progress.length > 0 && (
              <div className="px-4 pb-4">
                <div className="flex items-baseline justify-between gap-2 mb-2">
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                    <SplitSquareHorizontal size={12} /> {t('bpay.installments')}
                    <span className="font-normal text-slate-400 dark:text-slate-500">{t('bpay.running', { count: running.length })}</span>
                  </span>
                  {stillOwed > 0 && <span className="text-xs tabular-nums text-slate-500 dark:text-slate-400">{t('bpay.stillOwed', { amount: formatBRL(stillOwed) })}</span>}
                </div>
                {running.length > 0 ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-x-4 gap-y-2.5">
                    {running.map((p) => <PlanRow key={p.plan.id} p={p} color={card.color} />)}
                  </div>
                ) : (
                  <p className="text-xs text-slate-400 dark:text-slate-500">{t('bpay.noRunning')}</p>
                )}
                {done.length > 0 && (
                  <>
                    <button onClick={() => setShowDone((s) => flip(s, card.id))} className="mt-2.5 flex items-center gap-1 text-[11px] text-slate-400 dark:text-slate-500 hover:text-slate-600 hover:dark:text-slate-300">
                      {showDone.has(card.id) ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                      {t('bpay.done', { count: done.length })}
                    </button>
                    {showDone.has(card.id) && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {done.map((p) => (
                          <span key={p.plan.id} className="text-[11px] rounded-lg px-2 py-0.5 bg-slate-50 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400">
                            {p.plan.name} <span className="text-emerald-600 dark:text-emerald-400">{p.total}/{p.total}</span>
                          </span>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            <button
              onClick={() => setExpanded((s) => flip(s, card.id))}
              className="w-full flex items-center justify-between px-4 py-2 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 hover:bg-slate-50 hover:dark:bg-slate-800/50 transition-colors"
            >
              <span className="flex items-center gap-1">
                {isOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                {t('bpay.yearOf', { year })}
              </span>
              <span className="tabular-nums">
                {t('bpay.billed', { amount: formatBRL(yearBilled) })}
                {yearUnlogged > 0 && <span className="text-amber-600 dark:text-amber-400">{t('bpay.unlogged', { amount: formatBRL(yearUnlogged) })}</span>}
              </span>
            </button>

            {isOpen && (
              <div className="border-t border-slate-100 dark:border-slate-800 divide-y divide-slate-50 dark:divide-slate-800/60">
                {withActivity.length === 0 ? (
                  <p className="px-4 py-3 text-xs text-slate-400 dark:text-slate-500">{t('bpay.noBills', { year })}</p>
                ) : (
                  withActivity.map((m) => (
                    <div key={m.month} className="px-4 py-2.5">
                      <div className="flex items-center justify-between gap-3 mb-1.5">
                        <span className="text-xs font-medium text-slate-600 dark:text-slate-300 w-10">{monthName(m.month)}</span>
                        <span className="text-xs tabular-nums text-slate-500 dark:text-slate-400 flex-1 text-right">
                          {t('bpay.trackedOf', { tracked: formatBRL(m.tracked), covers: m.billed > 0 ? formatBRL(m.covers) : '—' })}
                          {m.unlogged > 0 && <span className="text-amber-600 dark:text-amber-400">{t('bpay.unlogged', { amount: formatBRL(m.unlogged) })}</span>}
                          {m.advancedOut > 0 && <span className="text-violet-600 dark:text-violet-300">{t('bpay.advanced', { amount: formatBRL(m.advancedOut) })}</span>}
                          {m.creditIn > 0 && <span className="text-violet-600 dark:text-violet-300">{t('bpay.creditIn', { amount: formatBRL(m.creditIn) })}</span>}
                        </span>
                      </div>
                      <BillBar s={m} color={card.color} />
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        );
      })}

      <FloatingActions
        actions={[{ label: t('bpay.newCard'), icon: <Plus size={15} />, primary: true, onClick: () => { setEditing(undefined); setShowForm(true); } }]}
      />

      {showForm && (
        <CreditCardForm
          card={editing}
          onSave={(data) => (editing ? updateCard(editing.id, data) : addCard(data))}
          onClose={() => { setShowForm(false); setEditing(undefined); }}
        />
      )}

      {pendingDelete && (
        <ConfirmDialog
          title={t('bpay.delCardTitle')}
          message={
            <>
              <p>{t('bpay.delCard1')} <strong>{pendingDelete.name}</strong> {t('bpay.delCard2')}</p>
              <p className="mt-2">
                {t('bpay.delCard3')} <strong>{t('bpay.not')}</strong> {t('bpay.delCard4')}
              </p>
            </>
          }
          onConfirm={() => { deleteCard(pendingDelete.id); setPendingDelete(null); }}
          onCancel={() => setPendingDelete(null)}
        />
      )}
    </div>
  );
}

/** One fatura: amount, paid or not, and what it's made of. */
function FaturaPanel({ s, color, title, muted, onMarkAdvance, advanceHint }: {
  s: FaturaSummary;
  color: string;
  title: string;
  muted?: boolean;
  onMarkAdvance?: () => void;
  advanceHint?: string;
}) {
  const paid = !!s.bill?.isPaid;
  return (
    <div className={`rounded-xl p-3 ${muted ? 'border border-slate-100 dark:border-slate-800' : 'bg-slate-50 dark:bg-slate-800/50'}`}>
      <div className="flex items-start justify-between gap-2 mb-2">
        <div className="min-w-0">
          <div className="text-xs text-slate-500 dark:text-slate-400">{title}</div>
          {s.bill ? (
            paid ? (
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 size={11} />{t('bpay.paidOn', { when: s.bill.paidDate ? t('bpay.onDate', { date: fmtDay(s.bill.paidDate) }) : '' })}
              </span>
            ) : (
              <span className="text-[11px] text-slate-400 dark:text-slate-500">
                {(s.bill.actualAmount ?? 0) > 0 ? t('bpay.partialPaid', { amount: formatBRL(s.bill.actualAmount!) }) : t('bpay.toPay')}
                {s.bill.dueDayOfMonth ? t('bpay.dayN', { day: s.bill.dueDayOfMonth }) : ''}
              </span>
            )
          ) : (
            <span className="text-[11px] text-slate-400 dark:text-slate-500">{t('bpay.billNotLogged')}</span>
          )}
        </div>
        <span className="text-base font-bold text-slate-800 dark:text-slate-100 tabular-nums">{s.billed > 0 ? formatBRL(s.billed) : '—'}</span>
      </div>
      <BillBar s={s} color={color} />
      <div className="flex flex-col gap-1 mt-2 text-[11px]">
        <span className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
          <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: color }} />
          {t('bpay.itemised', { amount: formatBRL(s.tracked), count: s.charges.length })}
        </span>
        {s.refunded > 0 && (
          <span className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400">
            <Undo2 size={11} className="flex-shrink-0" />{t('refund.credited', { amount: formatBRL(s.refunded) })}
          </span>
        )}
        {s.unlogged > 0 && (
          <span className="flex items-center gap-1.5 text-amber-600 dark:text-amber-400">
            <AlertCircle size={11} className="flex-shrink-0" />{t('bpay.notLogged', { amount: formatBRL(s.unlogged) })}
          </span>
        )}
        {s.advancedTo.map((a, i) => (
          <span key={i} className="flex items-center gap-1.5 text-violet-600 dark:text-violet-300">
            <FastForward size={11} className="flex-shrink-0" />
            {t('bpay.paidAhead', { amount: formatBRL(a.amount) })}{a.entry ? t('bpay.toBill', { month: shortMonthLabel(a.entry.year, a.entry.month) }) : ''}
          </span>
        ))}
        {s.creditFrom.map((c, i) => (
          <span key={i} className="flex items-center gap-1.5 text-violet-600 dark:text-violet-300">
            <FastForward size={11} className="flex-shrink-0" />
            {t('bpay.alreadyAhead', { amount: formatBRL(c.amount) })}{c.entry ? t('bpay.inBill', { month: shortMonthLabel(c.entry.year, c.entry.month) }) : ''}
          </span>
        ))}
        {s.tracked > s.covers && s.covers > 0 && (
          <span className="text-slate-400 dark:text-slate-500">{t('bpay.itemisedOver', { amount: formatBRL(s.tracked - s.covers) })}</span>
        )}
        {onMarkAdvance && (
          <button onClick={onMarkAdvance} className="self-start mt-0.5 text-violet-600 dark:text-violet-300 hover:underline" title={advanceHint}>
            {t('bpay.overPaid', { amount: formatBRL(s.overPlan) })}
          </button>
        )}
      </div>
    </div>
  );
}

function PlanRow({ p, color }: { p: PlanProgress; color: string }) {
  const pct = p.total > 0 ? Math.round((p.paid / p.total) * 100) : 0;
  return (
    <div className="min-w-0" title={`${t('bpay.perMonth', { amount: formatBRL(p.plan.monthlyAmount) })}${t('bpay.left', { amount: formatBRL(p.remaining) })}`}>
      <div className="flex items-baseline justify-between gap-2 text-xs">
        <span className="truncate text-slate-700 dark:text-slate-200">{p.plan.name}</span>
        <span className="tabular-nums text-slate-500 dark:text-slate-400 flex-shrink-0">{p.paid}/{p.total}</span>
      </div>
      <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden mt-1">
        <div className="h-full rounded-full" style={{ width: `${pct}%`, backgroundColor: color }} />
      </div>
      <div className="text-[10px] text-slate-400 dark:text-slate-500 mt-0.5 tabular-nums">
        {t('bpay.perMonth', { amount: formatBRL(p.next?.plannedAmount ?? p.plan.monthlyAmount) })}
        {p.next ? t('bpay.nextMonth', { month: shortMonthLabel(p.next.year, p.next.month) }) : ''}
        {t('bpay.left', { amount: formatBRL(p.remaining) })}
      </div>
    </div>
  );
}

/**
 * The fatura's charges: itemised (card colour) vs not (amber), plus what was paid
 * adiantado for a later fatura (violet), all on one scale.
 */
function BillBar({ s, color }: { s: FaturaSummary; color: string }) {
  const scale = Math.max(s.tracked, s.covers, 1) + s.advancedOut;
  const seg = (v: number) => `${(Math.max(0, v) / scale) * 100}%`;
  return (
    <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden flex">
      <div className="h-full" style={{ width: seg(Math.min(s.tracked, Math.max(s.covers, s.tracked))), backgroundColor: color }} />
      {s.unlogged > 0 && <div className="h-full bg-amber-400/70 dark:bg-amber-500/60" style={{ width: seg(s.unlogged) }} />}
      {s.advancedOut > 0 && <div className="h-full bg-violet-400/70 dark:bg-violet-400/50" style={{ width: seg(s.advancedOut) }} />}
    </div>
  );
}

/** Limite: used by what's lançado on unpaid faturas (parcelas to come included) vs available. */
function LimitBar({ u, color }: { u: LimitUsage; color: string }) {
  const over = u.available < 0;
  const pct = Math.max(0, Math.min(100, Math.round(u.share * 100)));
  const tone = over ? 'bg-red-500' : u.share >= 0.8 ? 'bg-amber-500' : '';
  return (
    <div className="px-4 pb-4" aria-label={t('bpay.limitAria')}>
      <div className="flex items-baseline justify-between gap-2 text-xs mb-1">
        <span className="font-medium text-slate-600 dark:text-slate-300">
          {t('bpay.limit', { amount: formatBRL(u.limit) })}
          <span className="font-normal text-slate-400 dark:text-slate-500">{t('bpay.used', { amount: formatBRL(u.used), pct: Math.round(u.share * 100) })}</span>
        </span>
        <span className={`tabular-nums font-semibold ${over ? 'text-red-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
          {over ? t('bpay.overLimit', { amount: formatBRL(-u.available) }) : t('bpay.available', { amount: formatBRL(u.available) })}
        </span>
      </div>
      <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
        <div className={`h-full ${tone}`} style={{ width: `${pct}%`, ...(tone ? {} : { backgroundColor: color }) }} />
      </div>
      <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-1">
        {t('bpay.limitHint', { month: shortMonthLabel(u.from.year, u.from.month) })}
      </p>
    </div>
  );
}
