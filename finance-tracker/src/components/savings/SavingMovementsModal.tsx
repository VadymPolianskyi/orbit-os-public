import { useState } from 'react';
import { ArrowDownCircle, ArrowUpCircle, Trash2, Plus } from 'lucide-react';
import { Modal } from '../shared/Modal';
import { AmountInput } from '../shared/AmountInput';
import { ConfirmDialog } from '../shared/ConfirmDialog';
import { useSavingsStore } from '../../store/savingsStore';
import { formatBRL, formatCurrency, monthNameFull } from '../../utils/formatters';
import { getTodayISO } from '../../utils/dateUtils';
import { useFxRates } from '../../hooks/useFxRates';
import { CURRENCY_SYMBOLS, suggestedBRL, isBRLCorrection } from '../../utils/fxRates';
import { t, locale } from '../../i18n';
import type { SavingGoal, SavingMovement } from '../../types';
import type { WalletFlowTransaction, WalletMonthFlow } from '../../selectors/goalProgressSelectors';

interface Props {
  goal: SavingGoal;
  year: number;
  month: number;
  /** For a wallet connected to the Investment app: that month's synced flow,
   * shown read-only above the hand-kept log. */
  synced?: WalletMonthFlow;
  onClose: () => void;
}

function formatShortDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(locale(), { day: '2-digit', month: '2-digit', year: 'numeric' });
}

/**
 * The itemized log behind one (goal, month) — what was put aside and what was
 * taken back out, with dates. Before this existed a withdrawal had nowhere to
 * go: the only way to reflect it was to edit the saved amount down, which left
 * no trace of it ever happening.
 */
export function SavingMovementsModal({ goal, year, month, synced, onClose }: Props) {
  const { monthlySavings, addSavingMovement, deleteSavingMovement } = useSavingsStore();
  const row = monthlySavings.find((s) => s.year === year && s.month === month && s.goalId === goal.id);
  const allMovements = row?.movements ?? [];
  // Reais typed on a synced row live in the log but belong to that row, not the list here.
  const movements = allMovements.filter((m) => !m.forTxId);
  function setTxBRL(tx: WalletFlowTransaction, brl: number | null) {
    const old = allMovements.find((m) => m.forTxId === tx.id);
    if (old) deleteSavingMovement(year, month, goal.id, old.id);
    if (brl !== null && brl > 0) {
      addSavingMovement(year, month, goal.id, { type: tx.type, amount: brl, date: tx.date, forTxId: tx.id, nativeAmount: tx.nativeAmount });
    }
  }

  const currency = goal.currency ?? 'BRL';
  const isForeign = currency !== 'BRL';
  const { rates, stale: ratesStale } = useFxRates();
  const liveRate = rates[currency];

  const [type, setType] = useState<SavingMovement['type']>('deposit');
  const [amount, setAmount] = useState(0); // BRL centavos that left the account
  const [nativeAmount, setNativeAmount] = useState(0); // minor units of the wallet's currency
  // Set once the BRL figure is a real correction rather than the quote's guess.
  // From then on it's the user's number and nothing recomputes it.
  const [brlEdited, setBrlEdited] = useState(false);
  const [date, setDate] = useState(getTodayISO());
  const [comment, setComment] = useState('');
  const [pendingDelete, setPendingDelete] = useState<SavingMovement | null>(null);

  const deposits = movements.filter((m) => m.type === 'deposit').reduce((s, m) => s + m.amount, 0);
  const withdrawals = movements.filter((m) => m.type === 'withdrawal').reduce((s, m) => s + m.amount, 0);
  const net = deposits - withdrawals;
  const nativeNet = movements.reduce(
    (s, m) => s + (m.type === 'withdrawal' ? -1 : 1) * (m.nativeAmount ?? 0),
    0
  );

  const sorted = [...movements].sort((a, b) => b.date.localeCompare(a.date));

  /** Rate implied by what was actually typed — the real one for this transfer, beating any quote. */
  const impliedRate = isForeign && nativeAmount > 0 && amount > 0 ? amount / nativeAmount : null;

  // The two amounts are independent facts about one transfer, not two views of
  // the same number: USD is what landed in the wallet, BRL is what left the
  // account, and the rate between them is whatever the bank actually charged
  // (spread and fees included). So the quote only ever *suggests* the BRL side,
  // and editing BRL moves the implied rate rather than the dollars — correcting
  // what you paid used to silently rewrite how much you had bought.
  function setNativeAndConvert(next: number) {
    setNativeAmount(next);
    const suggestion = suggestedBRL(next, liveRate, { brlEdited, currentBRL: amount });
    if (suggestion !== null) setAmount(suggestion);
  }
  function setBrl(next: number) {
    setAmount(next);
    if (isForeign && isBRLCorrection(next, nativeAmount, liveRate)) setBrlEdited(true);
  }

  function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    if (amount <= 0) return;
    if (isForeign && nativeAmount <= 0) return;
    addSavingMovement(year, month, goal.id, {
      date,
      amount,
      type,
      comment: comment.trim() || undefined,
      ...(isForeign ? { nativeAmount, rate: impliedRate ?? liveRate } : {}),
    });
    setAmount(0);
    setNativeAmount(0);
    setBrlEdited(false);
    setComment('');
  }

  return (
    <>
      <Modal title={`${goal.name} · ${monthNameFull(month)} ${year}`} onClose={onClose} size="md">
        <div className="space-y-4">
          {synced && <InvestmentSection flow={synced} pinned={new Set(allMovements.map((m) => m.forTxId).filter(Boolean) as string[])} onSetBRL={setTxBRL} />}
          {synced && (
            <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400 -mb-1">{t('savings.loggedHere')}</h3>
          )}
          {/* Running totals — the answer to "so how much is actually set aside this month" */}
          <div className="grid grid-cols-3 gap-3">
            <div>
              <div className="text-[11px] text-slate-400 dark:text-slate-500 mb-0.5">{t('savings.deposits')}</div>
              <div className="text-sm font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                {formatBRL(deposits)}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-400 dark:text-slate-500 mb-0.5">{t('savings.withdrawals')}</div>
              <div className="text-sm font-semibold text-red-500 dark:text-red-400 tabular-nums">
                {withdrawals > 0 ? `−${formatBRL(withdrawals)}` : formatBRL(0)}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-400 dark:text-slate-500 mb-0.5">{t('savings.monthBalance')}</div>
              <div
                className={`text-sm font-bold tabular-nums ${
                  net < 0 ? 'text-red-500 dark:text-red-400' : 'text-slate-800 dark:text-slate-100'
                }`}
              >
                {isForeign ? formatCurrency(nativeNet, currency) : formatBRL(net)}
              </div>
              {isForeign && (
                <div className="text-[11px] text-slate-400 dark:text-slate-500 tabular-nums">
                  {liveRate > 0 ? t('savings.approxToday', { amount: formatBRL(Math.round(nativeNet * liveRate)) }) : t('savings.depositedAmount', { amount: formatBRL(net) })}
                </div>
              )}
            </div>
          </div>

          {/* Add form */}
          <form onSubmit={handleAdd} className="bg-slate-50 dark:bg-slate-800/50 rounded-xl p-3 space-y-3">
            <div className="flex rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden w-fit bg-white dark:bg-slate-900">
              {([
                { value: 'deposit', label: t('savings.deposit'), active: 'bg-emerald-600 text-white' },
                { value: 'withdrawal', label: t('savings.withdrawal'), active: 'bg-red-500 text-white' },
              ] as const).map((o) => (
                <button
                  key={o.value}
                  type="button"
                  onClick={() => setType(o.value)}
                  className={`px-3 py-1.5 text-xs font-medium transition-colors ${
                    type === o.value ? o.active : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 hover:dark:bg-slate-800/50'
                  }`}
                >
                  {o.label}
                </button>
              ))}
            </div>
            <div className={`grid ${isForeign ? 'grid-cols-3' : 'grid-cols-2'} gap-3`}>
              {isForeign && (
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                    {t('savings.amountIn', { currency })}
                  </label>
                  <AmountInput
                    value={nativeAmount}
                    onChange={setNativeAndConvert}
                    currency={currency}
                    className="w-full"
                    placeholder={`${CURRENCY_SYMBOLS[currency]} 0,00`}
                  />
                </div>
              )}
              <div>
                <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                  {isForeign ? t('savings.leftAccountBRL') : t('savings.amountRequired')}
                </label>
                <AmountInput value={amount} onChange={setBrl} className="w-full" placeholder="R$ 0,00" /> {/* i18n-ignore */}
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">{t('savings.date')}</label>
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>
            {isForeign && (
              <p className="text-[11px] text-slate-400 dark:text-slate-500">
                {impliedRate
                  ? t('savings.impliedRate', { rate: impliedRate.toFixed(4), currency }) + (brlEdited ? '' : t('savings.fixIfDifferent'))
                  : liveRate > 0
                    ? t(ratesStale ? 'savings.quoteStale' : 'savings.quote', { rate: liveRate.toFixed(4), currency })
                    : t('savings.quoteUnavailable')}
              </p>
            )}
            <input
              type="text"
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder={t('savings.reasonPlaceholder')}
              className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-900 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <button
              type="submit"
              disabled={amount <= 0 || (isForeign && nativeAmount <= 0)}
              className={`w-full rounded-xl py-2 text-sm font-medium text-white transition-colors flex items-center justify-center gap-1.5 disabled:opacity-40 ${
                type === 'deposit' ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-red-500 hover:bg-red-600'
              }`}
            >
              <Plus size={14} />
              {type === 'deposit' ? t('savings.logDeposit') : t('savings.logWithdrawal')}
            </button>
          </form>

          {/* History */}
          {sorted.length === 0 ? (
            <p className="text-sm text-slate-400 dark:text-slate-500 text-center py-4">
              {t('savings.noMovements')}
            </p>
          ) : (
            <div>
              <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">{t('savings.history')}</h3>
              {sorted.map((m) => {
                const out = m.type === 'withdrawal';
                return (
                  <div
                    key={m.id}
                    className="flex items-center gap-3 py-2 border-b border-slate-50 dark:border-slate-800/60 last:border-0 group"
                  >
                    {out ? (
                      <ArrowUpCircle size={16} className="text-red-500 dark:text-red-400 flex-shrink-0" />
                    ) : (
                      <ArrowDownCircle size={16} className="text-emerald-500 dark:text-emerald-400 flex-shrink-0" />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="text-sm text-slate-700 dark:text-slate-200">
                        {out ? t('savings.withdrawal') : t('savings.deposit')}
                        <span className="text-xs text-slate-400 dark:text-slate-500 ml-1.5">{formatShortDate(m.date)}</span>
                      </div>
                      {m.comment && (
                        <div className="text-xs text-slate-400 dark:text-slate-500 truncate">{m.comment}</div>
                      )}
                    </div>
                    <span
                      className={`text-sm font-semibold tabular-nums flex-shrink-0 text-right ${
                        out ? 'text-red-500 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400'
                      }`}
                    >
                      {out ? '−' : '+'}
                      {m.nativeAmount ? formatCurrency(m.nativeAmount, currency) : formatBRL(m.amount)}
                      {m.nativeAmount ? (
                        <span className="block text-[10px] font-normal text-slate-400 dark:text-slate-500">
                          {t('savings.atTheTime', { amount: formatBRL(m.amount) })}
                        </span>
                      ) : null}
                    </span>
                    <button
                      onClick={() => setPendingDelete(m)}
                      title={t('savings.deleteMovement')}
                      className="p-1 text-slate-300 dark:text-slate-600 hover:text-red-500 hover:dark:text-red-400 opacity-0 group-hover:opacity-100 transition-all flex-shrink-0"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </Modal>

      {pendingDelete && (
        <ConfirmDialog
          title={t('savings.deleteMovementQ')}
          message={
            <p>
              {pendingDelete.type === 'withdrawal' ? t('savings.theWithdrawal') : t('savings.theDeposit')}{' '}
              <strong>{formatBRL(pendingDelete.amount)}</strong>{' '}
              {t('savings.deleteMovementMsg', { date: formatShortDate(pendingDelete.date) })}
            </p>
          }
          onConfirm={() => {
            deleteSavingMovement(year, month, goal.id, pendingDelete.id);
            setPendingDelete(null);
          }}
          onCancel={() => setPendingDelete(null)}
        />
      )}
    </>
  );
}

/**
 * What the Investment app recorded for this wallet's connected accounts that
 * month — the transactions behind the number the grid cell shows. Read-only:
 * edit them in the Investment app, which owns them.
 */
function InvestmentSection({ flow, pinned, onSetBRL }: {
  flow: WalletMonthFlow;
  pinned: Set<string>;
  onSetBRL: (tx: WalletFlowTransaction, brl: number | null) => void;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState(0);
  const empty = flow.deposits === 0 && flow.withdrawn === 0;
  return (
    <div className="rounded-xl border border-violet-100 dark:border-violet-900/50 bg-violet-50/50 dark:bg-violet-950/20 p-3 space-y-2">
      <div className="text-xs font-semibold text-violet-700 dark:text-violet-300">{t('savings.investmentsApp')}</div>
      {empty ? (
        <p className="text-xs text-slate-400 dark:text-slate-500">{t('savings.noSyncedMovements')}</p>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <div className="text-[11px] text-slate-400 dark:text-slate-500 mb-0.5">{t('savings.deposits')}</div>
              <div className="text-sm font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">{formatBRL(flow.deposits)}</div>
            </div>
            <div>
              <div className="text-[11px] text-slate-400 dark:text-slate-500 mb-0.5">{t('savings.withdrawals')}</div>
              <div className="text-sm font-semibold text-red-500 dark:text-red-400 tabular-nums">
                {flow.withdrawn > 0 ? `−${formatBRL(flow.withdrawn)}` : formatBRL(0)}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-400 dark:text-slate-500 mb-0.5">{t('savings.result')}</div>
              <div className={`text-sm font-bold tabular-nums ${flow.net < 0 ? 'text-red-500 dark:text-red-400' : 'text-slate-800 dark:text-slate-100'}`}>
                {formatBRL(flow.net)}
              </div>
            </div>
          </div>
          {flow.transactions === null ? (
            <p className="text-[11px] text-slate-400 dark:text-slate-500">
              {t('savings.detailAfterSync')}
            </p>
          ) : (
            <div>
              {flow.transactions.map((tx) => {
                const out = tx.type === 'withdrawal';
                return (
                  <div key={tx.id} className="flex items-center gap-3 py-1.5 border-b border-violet-100/60 dark:border-violet-900/30 last:border-0">
                    {out ? (
                      <ArrowUpCircle size={15} className="text-red-500 dark:text-red-400 flex-shrink-0" />
                    ) : (
                      <ArrowDownCircle size={15} className="text-emerald-500 dark:text-emerald-400 flex-shrink-0" />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="text-sm text-slate-700 dark:text-slate-200">
                        {out ? t('savings.withdrawal') : t('savings.deposit')}
                        <span className="text-xs text-slate-400 dark:text-slate-500 ml-1.5">{formatShortDate(tx.date)}</span>
                      </div>
                      <div className="text-xs text-slate-400 dark:text-slate-500 truncate">
                        {tx.wallet}
                        {tx.currency && tx.nativeAmount !== undefined && ` · ${formatCurrency(tx.nativeAmount, tx.currency)}`}
                        {tx.note ? ` · ${tx.note}` : ''}
                      </div>
                      {tx.brlFromLog === false && editing !== tx.id && (
                        <div className="text-[11px] text-amber-600 dark:text-amber-400">
                          {t('savings.estimatedByQuote')}
                        </div>
                      )}
                      {pinned.has(tx.id) && editing !== tx.id && (
                        <div className="text-[11px] text-emerald-600 dark:text-emerald-400">{t('savings.brlTyped')}</div>
                      )}
                      {editing === tx.id ? (
                        <div className="flex flex-wrap items-center gap-1.5 mt-1">
                          <AmountInput
                            value={draft}
                            onChange={setDraft}
                            autoFocus
                            aria-label={t('savings.brlPaid')}
                            className="w-32 px-2 py-1 text-sm rounded-lg border border-slate-200 dark:border-slate-700 dark:text-slate-100 dark:bg-slate-800"
                          />
                          <button onClick={() => { onSetBRL(tx, draft); setEditing(null); }} disabled={draft <= 0} className="px-2 py-1 text-xs font-medium rounded-lg bg-emerald-600 text-white disabled:opacity-40">
                            {t('savings.brlSave')}
                          </button>
                          {pinned.has(tx.id) && (
                            <button onClick={() => { onSetBRL(tx, null); setEditing(null); }} className="px-2 py-1 text-xs rounded-lg text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30">
                              {t('savings.brlReset')}
                            </button>
                          )}
                          <button onClick={() => setEditing(null)} className="px-2 py-1 text-xs rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800">
                            {t('savings.brlCancel')}
                          </button>
                        </div>
                      ) : (tx.brlFromLog !== undefined || pinned.has(tx.id)) && (
                        <button onClick={() => { setDraft(tx.amountBRL); setEditing(tx.id); }} className="text-[11px] text-blue-600 dark:text-blue-400 hover:underline">
                          {t('savings.brlEdit')}
                        </button>
                      )}
                    </div>
                    <span className={`text-sm font-semibold tabular-nums flex-shrink-0 ${out ? 'text-red-500 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                      {out ? '−' : '+'}
                      {formatBRL(tx.amountBRL)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
}
