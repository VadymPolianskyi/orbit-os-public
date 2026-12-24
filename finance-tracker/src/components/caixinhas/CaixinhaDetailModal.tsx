import { ArrowDownToLine, ArrowUpFromLine, Check, Pencil, Plus, Receipt, Trash2 } from 'lucide-react';
import { Modal } from '../shared/Modal';
import { useFinancialStore } from '../../store/financialStore';
import { useCreditCardStore } from '../../store/creditCardStore';
import type { Caixinha } from '../../types';
import { formatBRL } from '../../utils/formatters';
import {
  caixinhaTotals, withdrawnFrom, reservationOf, reservationContext, reservationSchedule, shortMonthLabel, takeTitle,
  type CaixinhaPlan, type ScheduledSlice,
} from '../../selectors/caixinhaSelectors';
import type { CaixinhaActions } from './useCaixinhaActions';
import { t, locale, type TKey } from '../../i18n';

const fmtDay = (iso: string) => {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(locale(), { day: '2-digit', month: '2-digit', year: '2-digit' });
};

const STATUS: Record<ScheduledSlice['status'], { label: TKey; cls: string }> = {
  paid: { label: 'caixinha.statusPaid', cls: 'text-emerald-600 dark:text-emerald-400' },
  account: { label: 'caixinha.statusAccount', cls: 'text-slate-400 dark:text-slate-500' },
  next: { label: 'caixinha.statusNext', cls: 'text-sky-700 dark:text-sky-300 font-medium' },
  pending: { label: 'caixinha.statusPending', cls: 'text-slate-500 dark:text-slate-400' },
};

interface Props {
  caixinha: Caixinha;
  plan: CaixinhaPlan;
  actions: Pick<CaixinhaActions, 'deposit' | 'withdraw' | 'editMovement' | 'deleteMovement'>;
  onClose: () => void;
}

/** One caixinha in full: what's in it, each guardado and what it's for, and how it gets paid out piece by piece. */
export function CaixinhaDetailModal({ caixinha: c, plan, actions, onClose }: Props) {
  const entries = useFinancialStore((s) => s.entries);
  const cards = useCreditCardStore((s) => s.cards);
  const card = cards.find((x) => x.id === c.cardId);
  const totals = caixinhaTotals(c);
  const reserved = Math.min(totals.balance, plan.reserved.get(c.id) ?? 0);
  const free = Math.max(0, totals.balance - reserved);
  const pct = totals.balance > 0 ? Math.round((reserved / totals.balance) * 100) : 0;
  const takes = plan.takes.get(c.id) ?? [];
  const closed = !!c.closedAt;
  const ctx = reservationContext(entries, cards);
  const byId = new Map(entries.map((e) => [e.id, e]));

  const deposits = c.movements
    .filter((m) => m.type === 'deposit')
    .sort((a, b) => b.date.localeCompare(a.date))
    .map((m) => {
      const r = reservationOf(m, c, ctx);
      return { m, r, schedule: r ? reservationSchedule(r, c, entries, cards) : [] };
    });
  const sourceTitle = (id?: string) => {
    const d = id ? deposits.find((x) => x.m.id === id) : undefined;
    return d ? ` · ${t('caixinha.fromShort', { title: d.r?.title ?? t('caixinha.freeNoTarget') })}` : '';
  };
  const outflows = c.movements.filter((m) => m.type !== 'deposit').sort((a, b) => b.date.localeCompare(a.date));

  return (
    <Modal title={c.name} onClose={onClose} size="lg">
      <div className="space-y-5">
        {/* Saldo */}
        <div>
          <div className="flex items-end justify-between gap-3">
            <div>
              <div className="text-3xl font-bold tabular-nums text-slate-800 dark:text-slate-100">{formatBRL(totals.balance)}</div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {t('caixinha.available')}{card ? t('caixinha.paysCardBills', { card: card.name }) : t('caixinha.noFixedCard')}
              </div>
            </div>
            <div className="text-right text-xs tabular-nums text-slate-500 dark:text-slate-400 space-y-0.5">
              <div>{t('caixinha.deposited', { amount: formatBRL(totals.deposited) })}</div>
              {totals.paid > 0 && <div>{t('caixinha.paidSoFar', { amount: formatBRL(totals.paid) })}</div>}
              {totals.withdrawn > 0 && <div>{t('caixinha.withdrawn', { amount: formatBRL(totals.withdrawn) })}</div>}
            </div>
          </div>
          {totals.balance > 0 && (
            <div className="mt-3">
              <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div className="h-full" style={{ width: `${pct}%`, backgroundColor: c.color }} />
              </div>
              <div className="flex justify-between text-[11px] mt-1 tabular-nums">
                <span className="text-slate-600 dark:text-slate-300">{t('caixinha.reservedAmount', { amount: formatBRL(reserved) })}</span>
                <span className="text-slate-400 dark:text-slate-500">{t('caixinha.freeAmount', { amount: formatBRL(free) })}</span>
              </div>
            </div>
          )}
        </div>

        {!closed && (
          <div className="flex flex-wrap gap-2">
            <button onClick={() => actions.deposit(c)} className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium bg-sky-600 text-white hover:bg-sky-700">
              <Plus size={13} />{t('caixinha.deposit')}
            </button>
            {totals.balance > 0 && (
              <button onClick={() => actions.withdraw(c)} className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 hover:dark:bg-slate-800/50">
                <ArrowUpFromLine size={13} />{t('caixinha.withdraw')}
              </button>
            )}
          </div>
        )}

        {/* Próximas retiradas */}
        {takes.length > 0 && (
          <section>
            <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200">{t('caixinha.goingOut')}</h3>
            <p className="text-xs text-slate-400 dark:text-slate-500 mb-2">
              {t('caixinha.goingOutHint')}
            </p>
            <ul className="divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-100 dark:border-slate-800">
              {takes.map((tk, i) => (
                <li key={`${tk.entry?.id ?? tk.cardId}-${tk.year}-${tk.month}`} className="flex items-center gap-3 px-3 py-2 text-sm">
                  <span className={`flex-1 min-w-0 truncate ${i === 0 ? 'font-medium text-sky-800 dark:text-sky-200' : 'text-slate-700 dark:text-slate-200'}`}>
                    {takeTitle(tk)}
                    {tk.slices.length > 0 && (
                      <span className="block text-xs font-normal text-slate-400 dark:text-slate-500 truncate">
                        {tk.slices.map((s) => `${s.title} ${s.label}`).join(' · ')}
                      </span>
                    )}
                  </span>
                  <span className="tabular-nums text-slate-700 dark:text-slate-200">{formatBRL(tk.amount)}</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* Each guardado */}
        <section>
          <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200 mb-2">{t('caixinha.depositsTitle', { count: deposits.length })}</h3>
          {deposits.length === 0 && (
            <p className="text-sm text-slate-400 dark:text-slate-500">{t('caixinha.nothingDeposited')}</p>
          )}
          <div className="space-y-3">
            {deposits.map(({ m, r, schedule }) => {
              const used = schedule.filter((s) => s.status === 'paid' || s.status === 'account').reduce((sum, s) => sum + s.amount, 0);
              const out = withdrawnFrom(c, m.id);
              const left = Math.max(0, m.amount - out);
              const usedPct = left > 0 ? Math.min(100, Math.round((used / left) * 100)) : 0;
              const title = r ? r.title : t('caixinha.freeNoTarget');
              return (
                <article key={m.id} className="rounded-xl border border-slate-100 dark:border-slate-800 p-3" aria-label={t('caixinha.depositAria', { title })}>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-sm font-medium text-slate-800 dark:text-slate-100">
                        <ArrowDownToLine size={13} className="text-sky-500 shrink-0" />
                        <span className="truncate">{title}</span>
                      </div>
                      <div className="text-xs text-slate-400 dark:text-slate-500 mt-0.5">
                        {t('caixinha.depositedOn', { date: fmtDay(m.date) })}
                        {m.note && m.note !== title ? ` · ${m.note}` : ''}
                        {out > 0 ? ` · ${t('caixinha.withdrawnFromIt', { amount: formatBRL(out), total: formatBRL(m.amount) })}` : ''}
                        {r?.orphan ? ` · ${t('caixinha.orphanFree', { what: r.kind === 'entries' ? t('caixinha.theEntry') : t('caixinha.thePurchase') })}` : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <span data-testid="deposit-left" className="text-sm font-semibold tabular-nums text-sky-700 dark:text-sky-300 mr-1">{formatBRL(left)}</span>
                      {!closed && <RowButtons onEdit={() => actions.editMovement(c, m)} onDelete={() => actions.deleteMovement(c, m)} what={t('caixinha.whatDeposit')} />}
                    </div>
                  </div>

                  {schedule.length > 0 && (
                    <>
                      <div className="h-1.5 mt-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div className="h-full bg-emerald-500" style={{ width: `${usedPct}%` }} />
                      </div>
                      <ol className="mt-2 space-y-1">
                        {schedule.map((s) => (
                          <li key={`${s.year}-${s.month}-${s.label}`} className="flex items-center gap-2 text-xs">
                            <span className="w-4 shrink-0 text-emerald-500">{s.status === 'paid' && <Check size={12} />}</span>
                            <span className="w-14 shrink-0 tabular-nums text-slate-500 dark:text-slate-400">{shortMonthLabel(s.year, s.month)}</span>
                            <span className="flex-1 min-w-0 truncate text-slate-600 dark:text-slate-300">
                              {r?.kind === 'entries' ? s.label : s.label === t('caixinha.sliceAvista') || s.label === t('caixinha.sliceFatura') ? t('caixinha.faturaOfLower', { month: shortMonthLabel(s.year, s.month) }) : t('caixinha.installmentN', { n: s.label })}
                              {s.status === 'paid' && s.paidDate && <span className="text-slate-400 dark:text-slate-500">{t('caixinha.onDate', { date: fmtDay(s.paidDate) })}</span>}
                              {s.status !== 'paid' && !s.target && r?.cardId && <span className="text-slate-400 dark:text-slate-500">{t('caixinha.faturaNotLogged')}</span>}
                            </span>
                            <span className={`shrink-0 ${STATUS[s.status].cls}`}>{t(STATUS[s.status].label)}</span>
                            <span className="w-24 shrink-0 text-right tabular-nums text-slate-700 dark:text-slate-200">{formatBRL(s.amount)}</span>
                          </li>
                        ))}
                      </ol>
                      {r && r.unallocated > 0 && !r.orphan && (
                        <p className="mt-1 text-xs text-slate-400 dark:text-slate-500">
                          {t('caixinha.extraStaysFree', { amount: formatBRL(r.unallocated), what: r.kind === 'entries' ? t('caixinha.theEntry') : t('caixinha.theInstallments') })}
                        </p>
                      )}
                      {schedule.some((s) => s.status === 'account') && (
                        <p className="mt-1 text-xs text-slate-400 dark:text-slate-500">
                          {t('caixinha.accountCarries')}
                        </p>
                      )}
                    </>
                  )}
                </article>
              );
            })}
          </div>
        </section>

        {/* Saídas */}
        {outflows.length > 0 && (
          <section>
            <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200 mb-2">{t('caixinha.outflows', { count: outflows.length })}</h3>
            <ul className="space-y-1">
              {outflows.map((m) => {
                const paid = m.entryId ? byId.get(m.entryId) : undefined;
                return (
                  <li key={m.id} className="flex items-center gap-2 text-xs py-0.5">
                    <span className="w-16 tabular-nums text-slate-400 dark:text-slate-500">{fmtDay(m.date)}</span>
                    {m.type === 'payment' ? <Receipt size={12} className="text-emerald-500" /> : <ArrowUpFromLine size={12} className="text-amber-500" />}
                    <span className="flex-1 truncate text-slate-600 dark:text-slate-300">
                      {m.type === 'payment'
                        ? t('caixinha.paidEntry', { what: paid ? `«${paid.name}» ${shortMonthLabel(paid.year, paid.month)}` : t('caixinha.entryDeletedParen') })
                        : `${t('caixinha.withdrawnNote')}${m.note ? ` · ${m.note}` : ''}${sourceTitle(m.fromDepositId)}`}
                    </span>
                    <span className="tabular-nums text-slate-600 dark:text-slate-300">−{formatBRL(m.amount)}</span>
                    {!closed && (
                      <RowButtons
                        onEdit={m.type === 'withdrawal' ? () => actions.editMovement(c, m) : undefined}
                        onDelete={() => actions.deleteMovement(c, m)}
                        what={m.type === 'withdrawal' ? t('caixinha.whatWithdrawal') : t('caixinha.whatPayment')}
                      />
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        )}
      </div>
    </Modal>
  );
}

function RowButtons({ onEdit, onDelete, what }: { onEdit?: () => void; onDelete: () => void; what: string }) {
  const cls = 'p-1 rounded text-slate-400 hover:bg-slate-100 hover:dark:bg-slate-800';
  return (
    <span className="flex items-center">
      {onEdit && (
        <button type="button" onClick={onEdit} aria-label={t('caixinha.editWhat', { what })} className={`${cls} hover:text-slate-700 hover:dark:text-slate-200`}>
          <Pencil size={12} />
        </button>
      )}
      <button type="button" onClick={onDelete} aria-label={t('caixinha.deleteWhat', { what })} className={`${cls} hover:text-red-500`}>
        <Trash2 size={12} />
      </button>
    </span>
  );
}
