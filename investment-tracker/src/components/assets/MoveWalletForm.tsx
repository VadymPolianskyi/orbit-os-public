import { useMemo, useState } from 'react';
import { ArrowRight, AlertTriangle } from 'lucide-react';
import { Modal } from '../shared/Modal';
import { NumberInput } from '../shared/NumberInput';
import { useWalletStore } from '../../store/walletStore';
import { useTransactionStore } from '../../store/transactionStore';
import { nanoid } from '../../store/nanoid';
import { signedQuantity } from '../../selectors/portfolioSelectors';
import { formatQuantity } from '../../utils/formatters';
import { getTodayISO } from '../../utils/dateUtils';
import type { AssetClass, Transaction } from '../../types';
import { t } from '../../i18n';

type Mode = 'transfer' | 'reassign';

interface Props {
  symbol: string;
  assetId: string;
  assetClass: AssetClass;
  /** This asset's transactions — used for per-wallet balances and for reassigning. */
  assetTxns: Transaction[];
  /** Live/current price — fallback only, when the FROM wallet has no cost-basis history to transfer at. */
  price?: number;
  onClose: () => void;
}

export function MoveWalletForm({ symbol, assetId, assetClass, assetTxns, price, onClose }: Props) {
  const wallets = useWalletStore((s) => s.wallets);
  const { addTransaction, updateTransaction } = useTransactionStore();

  // Every wallet this asset has ever touched, with its current balance. Zero
  // balances are kept: a mis-recorded wallet that nets to zero is exactly the
  // case "reassign" exists to fix.
  const walletBalances = useMemo(() => {
    const byWallet = new Map<string, number>();
    for (const t of assetTxns) {
      byWallet.set(t.walletId, (byWallet.get(t.walletId) ?? 0) + signedQuantity(t));
    }
    return [...byWallet.entries()]
      .map(([id, quantity]) => ({
        id,
        quantity,
        name: wallets.find((w) => w.id === id)?.name ?? t('assets.moveWallet.unknownWallet'),
        count: assetTxns.filter((t) => t.walletId === id).length,
      }))
      .sort((a, b) => b.quantity - a.quantity);
  }, [assetTxns, wallets]);

  const [mode, setMode] = useState<Mode>('transfer');
  const [fromId, setFromId] = useState(walletBalances[0]?.id ?? '');
  const [toId, setToId] = useState('');
  const from = walletBalances.find((w) => w.id === fromId);
  const [amount, setAmount] = useState(from?.quantity ?? 0);
  const [date, setDate] = useState(getTodayISO());

  // Valued at what THIS wallet actually paid for it (its own avg cost basis:
  // Buy + Rebalance-In, same rule assetHoldings() uses), not today's live
  // price — otherwise every move would invent a paper gain/loss and, once
  // Rebalance-In counts toward cost basis downstream, silently reset the
  // average buy price to whatever the market happens to be that day. Falls
  // back to the live price only if this wallet has no acquisition history at
  // all to compute a cost from (shouldn't normally happen for a "From" wallet).
  const fromAcquisitions = useMemo(
    () => assetTxns.filter((t) => t.walletId === fromId && (t.transactionType === 'Buy' || t.transactionType === 'Rebalance-In')),
    [assetTxns, fromId]
  );
  const fromBoughtQty = fromAcquisitions.reduce((s, t) => s + t.amount, 0);
  const fromCostBasis = fromAcquisitions.reduce((s, t) => s + t.amount * t.rate, 0);
  const rate = fromBoughtQty > 0 ? fromCostBasis / fromBoughtQty : (price ?? 0);

  const toName = wallets.find((w) => w.id === toId)?.name ?? '';
  const overBalance = mode === 'transfer' && from != null && amount > from.quantity + 0.00001;
  const canSubmit = !!fromId && !!toId && fromId !== toId && (mode === 'reassign' || amount > 0);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSubmit || !from) return;

    if (mode === 'reassign') {
      const affected = assetTxns.filter((t) => t.walletId === fromId);
      if (!confirm(
        `${t('assets.moveWallet.confirmReassign', { count: affected.length, symbol, from: from.name, to: toName })}\n\n` +
        t('assets.moveWallet.confirmReassignNote', { symbol, to: toName })
      )) return;
      // A caixinha belongs to the old wallet — in the new one these start on the main balance.
      for (const t of affected) updateTransaction(t.id, { walletId: toId, caixinhaId: undefined });
      onClose();
      return;
    }

    // A move between your own wallets is not a disposal and not new capital, so
    // it is booked as a Rebalance pair rather than Sell/Buy or Withdraw/Deposit:
    //   - not a Sell -> no fake realised P&L
    //   - not Deposit/Withdraw -> "net capital invested" in/out stays honest
    // Both legs share a date, amount and rate (the FROM wallet's own avg cost,
    // not today's live price — see `rate` above), so the destination wallet's
    // cost basis reflects what was actually paid, not the transfer-day market
    // price.
    const linkGroupId = nanoid();
    // Stored in the transactions, so English whatever the screen language.
    // i18n-ignore
    const note = `Transfer ${from.name} -> ${toName}`;
    const common = { date, assetClass, assetId, amount, rate, currency: 'USD' as const, note, linkGroupId };

    addTransaction({ ...common, transactionType: 'Rebalance-Out', walletId: fromId });
    addTransaction({ ...common, transactionType: 'Rebalance-In', walletId: toId });
    onClose();
  }

  return (
    <Modal title={t('assets.moveWallet.title', { symbol })} onClose={onClose} size="sm">
      <form onSubmit={submit} className="px-6 py-5 space-y-4 overflow-y-auto">
        {/* Mode */}
        <div className="space-y-2">
          <ModeOption
            checked={mode === 'transfer'}
            onSelect={() => setMode('transfer')}
            title={t('assets.moveWallet.transferTitle')}
            description={t('assets.moveWallet.transferDesc')}
          />
          <ModeOption
            checked={mode === 'reassign'}
            onSelect={() => setMode('reassign')}
            title={t('assets.moveWallet.reassignTitle')}
            description={t('assets.moveWallet.reassignDesc')}
          />
        </div>

        {/* From / To */}
        <div className="flex items-end gap-2">
          <div className="flex-1">
            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">{t('assets.move.from')}</label>
            <select
              value={fromId}
              onChange={(e) => {
                setFromId(e.target.value);
                setAmount(walletBalances.find((w) => w.id === e.target.value)?.quantity ?? 0);
              }}
              className="w-full border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-xl px-3 py-2 text-sm"
            >
              {walletBalances.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name} — {formatQuantity(w.quantity)}
                </option>
              ))}
            </select>
          </div>
          <ArrowRight size={16} className="text-slate-400 dark:text-slate-500 mb-2.5 shrink-0" />
          <div className="flex-1">
            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">{t('assets.move.to')}</label>
            <select
              value={toId}
              onChange={(e) => setToId(e.target.value)}
              className="w-full border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-xl px-3 py-2 text-sm"
            >
              <option value="">{t('assets.moveWallet.pick')}</option>
              {wallets.filter((w) => w.id !== fromId).map((w) => (
                <option key={w.id} value={w.id}>{w.name}</option>
              ))}
            </select>
          </div>
        </div>

        {mode === 'transfer' ? (
          <>
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                {t('assets.move.amount', { symbol })}
              </label>
              <NumberInput value={amount} onChange={setAmount} />
              <div className="flex items-center justify-between mt-1">
                <p className="text-[11px] text-slate-400 dark:text-slate-500">
                  {from ? t('assets.move.inPot', { amount: formatQuantity(from.quantity), pot: from.name }) : ''}
                </p>
                {from && (
                  <button
                    type="button"
                    onClick={() => setAmount(from.quantity)}
                    className="text-[11px] text-emerald-600 dark:text-emerald-400 hover:underline"
                  >
                    {t('assets.move.all')}
                  </button>
                )}
              </div>
              {overBalance && (
                <p className="text-[11px] text-amber-600 dark:text-amber-400 mt-1">
                  {t('assets.moveWallet.over', { wallet: from?.name ?? '' })}
                </p>
              )}
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">{t('assets.move.date')}</label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-xl px-3 py-2 text-sm"
              />
            </div>
            <p className="text-[11px] text-slate-400 dark:text-slate-500">
              {t('assets.moveWallet.books', {
                price: rate > 0 ? `$${rate.toLocaleString(undefined, { maximumFractionDigits: 8 })}` : '$0',
                wallet: from?.name ?? t('assets.moveWallet.thisWallet'),
              })}
            </p>
          </>
        ) : (
          <div className="flex gap-2 text-[11px] text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 rounded-xl p-3">
            <AlertTriangle size={14} className="shrink-0 mt-0.5" />
            <p>
              {t('assets.moveWallet.reassignWarning', {
                what: from ? t('assets.moveWallet.allTx', { count: from.count, symbol, wallet: from.name }) : t('assets.moveWallet.everyTx'),
                to: toName || t('assets.moveWallet.targetWallet'),
              })}
            </p>
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 rounded-xl px-4 py-2 text-sm font-medium hover:bg-slate-50 hover:dark:bg-slate-800"
          >
            {t('common.cancel')}
          </button>
          <button
            type="submit"
            disabled={!canSubmit}
            className="bg-emerald-600 text-white rounded-xl px-4 py-2 text-sm font-medium hover:bg-emerald-700 disabled:opacity-40"
          >
            {mode === 'transfer' ? t('assets.moveWallet.submitTransfer') : t('assets.moveWallet.submitReassign')}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function ModeOption({ checked, onSelect, title, description }: {
  checked: boolean; onSelect: () => void; title: string; description: string;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      className={`w-full text-left rounded-xl border p-3 transition-colors ${
        checked
          ? 'border-emerald-500 bg-emerald-50/60 dark:bg-emerald-950/20'
          : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 hover:dark:bg-slate-800/60'
      }`}
    >
      <div className="flex items-center gap-2">
        <span className={`w-3.5 h-3.5 rounded-full border-2 shrink-0 ${
          checked ? 'border-emerald-500 bg-emerald-500' : 'border-slate-300 dark:border-slate-600'
        }`} />
        <span className="text-sm font-medium text-slate-700 dark:text-slate-200">{title}</span>
      </div>
      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 ml-5.5">{description}</p>
    </button>
  );
}
