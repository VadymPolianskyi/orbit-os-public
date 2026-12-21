import { useState } from 'react';
import {
  PiggyBank, Plus, ArrowDownToLine, ArrowUpFromLine, Receipt, ChevronDown, ChevronRight, Pencil, Trash2,
  Archive, RotateCcw, ShoppingBag, Eye,
} from 'lucide-react';
import { useCreditCardStore } from '../../store/creditCardStore';
import { useFinancialStore } from '../../store/financialStore';
import type { Caixinha } from '../../types';
import { formatBRL } from '../../utils/formatters';
import { getCurrentYearMonth } from '../../utils/dateUtils';
import {
  caixinhaTotals, shortMonthLabel, takeTitle, ymIndex, type CaixinhaPlan, type Reservation,
} from '../../selectors/caixinhaSelectors';
import type { CaixinhaActions } from './useCaixinhaActions';
import { t, locale } from '../../i18n';

const MOVE_ICON = { deposit: ArrowDownToLine, withdrawal: ArrowUpFromLine, payment: Receipt };
const MOVE_LABEL = { deposit: 'caixinha.moveDeposit', withdrawal: 'caixinha.moveWithdrawal', payment: 'caixinha.movePayment' } as const;

const BTN = 'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors';
const PRIMARY = `${BTN} bg-sky-600 text-white hover:bg-sky-700`;
const SECONDARY = `${BTN} border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 hover:dark:bg-slate-800/50`;

function fmtDay(iso: string) {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(locale(), { day: '2-digit', month: '2-digit' });
}

/** "R$ 140 × 10 · jan/27–out/27", or the single fatura. */
function sliceSummary(r: Reservation): string {
  if (r.slices.length === 0) return '';
  if (r.kind === 'entries') return r.slices.map((s) => `${s.label} ${shortMonthLabel(s.year, s.month)} ${formatBRL(s.amount)}`).join(' · ');
  const first = r.slices[0];
  const last = r.slices[r.slices.length - 1];
  if (r.slices.length === 1) return t('caixinha.sliceOneFatura', { amount: formatBRL(first.amount), month: shortMonthLabel(first.year, first.month) });
  const same = r.slices.every((s) => s.amount === first.amount);
  return `${same ? `${formatBRL(first.amount)} × ${r.slices.length}` : t('caixinha.sliceInstallments', { count: r.slices.length })} · ${shortMonthLabel(first.year, first.month)}–${shortMonthLabel(last.year, last.month)}`;
}

export function CaixinhaCard({ caixinha: c, plan, actions }: { caixinha: Caixinha; plan: CaixinhaPlan; actions: CaixinhaActions }) {
  const [showLog, setShowLog] = useState(false);
  const [showRes, setShowRes] = useState(true);
  const [openTake, setOpenTake] = useState<number | null>(null);
  const card = useCreditCardStore((s) => s.cards.find((x) => x.id === c.cardId));
  const entries = useFinancialStore((s) => s.entries);
  const totals = caixinhaTotals(c);
  const closed = !!c.closedAt;
  const reserved = Math.min(totals.balance, plan.reserved.get(c.id) ?? 0);
  const free = Math.max(0, totals.balance - reserved);
  const takes = plan.takes.get(c.id) ?? [];
  const todayIdx = ymIndex(getCurrentYearMonth().year, getCurrentYearMonth().month);
  const reservations = (plan.reservations.get(c.id) ?? [])
    .map((r) => ({ r, coming: r.slices.filter((s) => ymIndex(s.year, s.month) >= todayIdx).reduce((sum, s) => sum + s.amount, 0) }))
    .sort((a, b) => b.r.movement.date.localeCompare(a.r.movement.date));
  const active = reservations.filter((x) => x.coming > 0 || x.r.orphan);
  const movements = [...c.movements].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  const pctReserved = totals.balance > 0 ? Math.round((reserved / totals.balance) * 100) : 0;

  return (
    <div className={`bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm overflow-hidden ${closed ? 'opacity-80' : ''}`}>
      <div className="h-1" style={{ backgroundColor: c.color }} />
      <div className="p-4 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <PiggyBank size={16} style={{ color: c.color }} className="flex-shrink-0" />
              <button type="button" onClick={() => actions.open(c)} className="min-w-0 text-left hover:underline decoration-dotted underline-offset-4" aria-label={t('caixinha.openAria', { name: c.name })}>
                <h3 className="font-semibold text-slate-800 dark:text-slate-100 truncate">{c.name}</h3>
              </button>
            </div>
            <p className="text-xs text-slate-400 dark:text-slate-500 mt-0.5">
              {card ? `${t('caixinha.paysCard', { card: card.name })}${card.dueDay ? t('caixinha.dueDay', { day: card.dueDay }) : ''}` : t('caixinha.paysPlanned')}
              {closed && t('caixinha.closedOn', { date: fmtDay(c.closedAt!) })}
            </p>
          </div>
          <div className="flex items-center gap-1 flex-shrink-0">
            {!closed && (
              <button onClick={() => actions.edit(c)} aria-label={t('caixinha.editAria')} className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:dark:text-slate-200 hover:bg-slate-50 hover:dark:bg-slate-800">
                <Pencil size={14} />
              </button>
            )}
            <button onClick={() => actions.remove(c)} aria-label={t('caixinha.deleteAria')} className="p-1.5 rounded-lg text-slate-400 hover:text-red-500 hover:bg-slate-50 hover:dark:bg-slate-800">
              <Trash2 size={14} />
            </button>
          </div>
        </div>

        <div className="flex items-end justify-between gap-3">
          <div>
            <div className="text-2xl font-bold tabular-nums text-slate-800 dark:text-slate-100">{formatBRL(totals.balance)}</div>
            <div className="text-xs text-slate-400 dark:text-slate-500">
              {t('caixinha.inPot')}{totals.paid > 0 ? t('caixinha.alreadyPaid', { amount: formatBRL(totals.paid) }) : ''}
            </div>
          </div>
          {c.targetAmount ? (
            <div className="text-right">
              <div className="text-sm font-semibold tabular-nums text-slate-600 dark:text-slate-300">{formatBRL(c.targetAmount)}</div>
              <div className="text-xs text-slate-400 dark:text-slate-500">{t('caixinha.goalPct', { pct: Math.min(100, Math.round((totals.balance / c.targetAmount) * 100)) })}</div>
            </div>
          ) : null}
        </div>

        {totals.balance > 0 && (
          <div>
            <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden flex" aria-label={t('caixinha.reservedAndFree')}>
              <div className="h-full" style={{ width: `${pctReserved}%`, backgroundColor: c.color }} />
            </div>
            <div className="flex justify-between text-[11px] mt-1 tabular-nums">
              <span className="text-slate-600 dark:text-slate-300">{t('caixinha.reservedAmount', { amount: formatBRL(reserved) })}</span>
              <span className="text-slate-400 dark:text-slate-500">{t('caixinha.freeAmount', { amount: formatBRL(free) })}</span>
            </div>
          </div>
        )}

        {!closed && takes.length > 0 && (
          <div>
            <p className="text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">{takes.every((tk) => tk.cardId) ? t('caixinha.takeEachFatura') : t('caixinha.takeOnPay')}</p>
            <div className="flex flex-wrap gap-1.5">
              {takes.slice(0, 8).map((tk, i) => (
                <button
                  key={`${tk.entry?.id ?? tk.cardId}-${tk.year}-${tk.month}`}
                  type="button"
                  onClick={() => setOpenTake(openTake === i ? null : i)}
                  className={`text-xs px-2 py-1 rounded-lg border tabular-nums ${i === 0
                    ? 'border-sky-300 dark:border-sky-400/40 bg-sky-50 dark:bg-sky-400/10 text-sky-800 dark:text-sky-200 font-medium'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'}`}
                >
                  {tk.cardId ? shortMonthLabel(tk.year, tk.month) : takeTitle(tk)} · {formatBRL(tk.amount)}
                </button>
              ))}
              {takes.length > 8 && <span className="text-xs text-slate-400 self-center">+{takes.length - 8}</span>}
            </div>
            {openTake !== null && takes[openTake] && (
              <ul className="mt-2 space-y-0.5 text-xs">
                {takes[openTake].slices.map((s, i) => (
                  <li key={i} className="flex justify-between gap-2 text-slate-500 dark:text-slate-400">
                    <span className="truncate">{s.title} <span className="text-slate-400">{s.label}</span></span>
                    <span className="tabular-nums">{formatBRL(s.amount)}</span>
                  </li>
                ))}
                {takes[openTake].amount > takes[openTake].slices.reduce((s, x) => s + x.amount, 0) && (
                  <li className="text-slate-400 dark:text-slate-500">{t('caixinha.reservedEarlier')}</li>
                )}
                {takes[openTake].cardId && !takes[openTake].fatura && (
                  <li className="text-slate-400 dark:text-slate-500">{t('caixinha.faturaNotInBudget')}</li>
                )}
              </ul>
            )}
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          {!closed && (
            <>
              <button onClick={() => actions.deposit(c)} className={PRIMARY}><Plus size={13} />{t('caixinha.deposit')}</button>
              {totals.balance > 0 && <button onClick={() => actions.withdraw(c)} className={SECONDARY}><ArrowUpFromLine size={13} />{t('caixinha.withdraw')}</button>}
              <button onClick={() => actions.open(c)} className={SECONDARY}><Eye size={13} />{t('caixinha.details')}</button>
              <button onClick={() => actions.requestClose(c)} className={SECONDARY}><Archive size={13} />{t('caixinha.close')}</button>
            </>
          )}
          {closed && <button onClick={() => actions.reopen(c)} className={SECONDARY}><RotateCcw size={13} />{t('caixinha.reopen')}</button>}
        </div>

        {active.length > 0 && (
          <div className="border-t border-slate-100 dark:border-slate-800 pt-2">
            <button onClick={() => setShowRes((v) => !v)} className="flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400 hover:text-slate-700 hover:dark:text-slate-200">
              {showRes ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
              {t('caixinha.reservations', { count: active.length })}
            </button>
            {showRes && (
              <ul className="mt-2 space-y-1.5">
                {active.map(({ r, coming }) => (
                  <li key={r.movement.id} className="flex items-start gap-2 text-xs">
                    <ShoppingBag size={12} className="mt-0.5 text-slate-400 flex-shrink-0" />
                    <span className="flex-1 min-w-0">
                      <span className="block truncate text-slate-700 dark:text-slate-200">{r.title}</span>
                      <span className="block text-slate-400 dark:text-slate-500">
                        {r.orphan ? t('caixinha.orphanFree', { what: r.kind === 'entries' ? t('caixinha.theEntry') : t('caixinha.thePurchase') }) : sliceSummary(r)}
                        {r.unallocated > 0 && !r.orphan ? ` · ${t('caixinha.extraFree', { amount: formatBRL(r.unallocated), what: r.kind === 'entries' ? t('caixinha.theEntry') : t('caixinha.theInstallments') })}` : ''}
                      </span>
                    </span>
                    <span className="tabular-nums text-slate-600 dark:text-slate-300 text-right">
                      {formatBRL(r.orphan ? r.movement.amount : coming)}
                      <span className="block text-[10px] text-slate-400">{r.orphan ? t('caixinha.freeLower') : t('caixinha.toUse')}</span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        <div className="border-t border-slate-100 dark:border-slate-800 pt-2">
          <button onClick={() => setShowLog((v) => !v)} className="flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400 hover:text-slate-700 hover:dark:text-slate-200">
            {showLog ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
            {t('caixinha.history', { count: c.movements.length, amount: formatBRL(totals.deposited) })}
            {totals.withdrawn > 0 ? t('caixinha.historyWithdrawn', { amount: formatBRL(totals.withdrawn) }) : ''}
          </button>
          {showLog && (
            movements.length === 0 ? (
              <p className="text-xs text-slate-400 dark:text-slate-500 mt-2">{t('caixinha.historyEmpty')}</p>
            ) : (
              <ul className="mt-2 space-y-1">
                {movements.map((m) => {
                  const Icon = MOVE_ICON[m.type];
                  const paidEntry = m.entryId ? entries.find((e) => e.id === m.entryId) : undefined;
                  const sign = m.type === 'deposit' ? '+' : '−';
                  return (
                    <li key={m.id} className="group flex items-center gap-2 text-xs">
                      <span className="text-slate-400 dark:text-slate-500 tabular-nums w-10">{fmtDay(m.date)}</span>
                      <Icon size={12} className={m.type === 'deposit' ? 'text-sky-500' : m.type === 'payment' ? 'text-emerald-500' : 'text-amber-500'} />
                      <span className="flex-1 truncate text-slate-600 dark:text-slate-300">
                        {t(MOVE_LABEL[m.type])}
                        {m.type === 'payment' && (paidEntry ? ` «${paidEntry.name}» ${shortMonthLabel(paidEntry.year, paidEntry.month)}` : ` ${t('caixinha.entryDeletedParen')}`)}
                        {m.note && m.type !== 'payment' ? <span className="text-slate-400 dark:text-slate-500"> · {m.note}</span> : null}
                        {m.faturaYm ? <span className="text-slate-400 dark:text-slate-500">{t('caixinha.forFatura', { month: shortMonthLabel(Number(m.faturaYm.slice(0, 4)), Number(m.faturaYm.slice(5, 7))) })}</span> : null}
                      </span>
                      <span className={`tabular-nums font-medium ${m.type === 'deposit' ? 'text-sky-700 dark:text-sky-300' : 'text-slate-600 dark:text-slate-300'}`}>{sign}{formatBRL(m.amount)}</span>
                      {!closed && m.type !== 'payment' && (
                        <button onClick={() => actions.editMovement(c, m)} aria-label={t('caixinha.editMovementAria')} className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-0.5 text-slate-400 hover:text-slate-700 hover:dark:text-slate-200">
                          <Pencil size={12} />
                        </button>
                      )}
                      {!closed && (
                        <button onClick={() => actions.deleteMovement(c, m)} aria-label={t('caixinha.deleteMovementAria')} className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-0.5 text-slate-400 hover:text-red-500">
                          <Trash2 size={12} />
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )
          )}
        </div>
      </div>

    </div>
  );
}
