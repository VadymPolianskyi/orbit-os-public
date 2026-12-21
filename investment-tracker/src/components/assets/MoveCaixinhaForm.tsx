import { useMemo, useState } from 'react';
import { ArrowDown } from 'lucide-react';
import { Modal } from '../shared/Modal';
import { NumberInput } from '../shared/NumberInput';
import { useTransactionStore } from '../../store/transactionStore';
import { useAssetStore } from '../../store/assetStore';
import { nanoid } from '../../store/nanoid';
import { signedQuantity, CURRENCY_SYMBOLS } from '../../selectors/portfolioSelectors';
import { caixinhaKeyOf } from '../../utils/caixinhas';
import { formatCurrency } from '../../utils/formatters';
import { getTodayISO } from '../../utils/dateUtils';
import type { AssetClass, Transaction, Wallet } from '../../types';
import { t } from '../../i18n';
import { assetClassLabel } from '../../utils/labels';

interface Props {
  wallet: Wallet;
  assetClass: AssetClass;
  /** Every transaction of this wallet in this class. */
  walletTxns: Transaction[];
  /** Pre-picks the source (the caixinha the page is narrowed to), '' = main balance. */
  defaultFromKey?: string;
  onClose: () => void;
}

const MAIN = '';

/**
 * Moves cash between two pots of the SAME wallet — e.g. Nubank's main balance into
 * its "Car" caixinha. Booked as a Rebalance-Out/In pair, like a wallet-to-wallet
 * move: not a Deposit/Withdraw, so it never shows up as money entering or leaving
 * the portfolio, and the wallet's total doesn't change by a cent.
 */
export function MoveCaixinhaForm({ wallet, assetClass, walletTxns, defaultFromKey, onClose }: Props) {
  const { transactions, addTransaction } = useTransactionStore();
  const assets = useAssetStore((s) => s.assets);

  const pots = useMemo(
    () => [{ key: MAIN, name: t('assets.mainBalance') }, ...(wallet.caixinhas ?? []).map((c) => ({ key: c.id, name: c.name }))],
    [wallet.caixinhas]
  );

  // Cash assets this wallet holds in this class (BRL, USD…), with the balance of each pot.
  const cashAssets = useMemo(() => {
    const ids = new Set(walletTxns.map((t) => t.assetId));
    return assets.filter((a) => ids.has(a.id) && a.assetClass === assetClass && CURRENCY_SYMBOLS.has(a.symbol));
  }, [assets, walletTxns, assetClass]);

  const balance = (key: string, assetId: string) =>
    walletTxns
      .filter((t) => t.assetId === assetId && caixinhaKeyOf(t, wallet) === key)
      .reduce((s, t) => s + signedQuantity(t), 0);

  const [assetId, setAssetId] = useState(() => {
    const byBalance = [...cashAssets].sort((a, b) => Math.abs(balance(defaultFromKey ?? MAIN, b.id)) - Math.abs(balance(defaultFromKey ?? MAIN, a.id)));
    return byBalance[0]?.id ?? '';
  });
  const [fromKey, setFromKey] = useState(defaultFromKey ?? MAIN);
  const [toKey, setToKey] = useState(() => pots.find((p) => p.key !== (defaultFromKey ?? MAIN))?.key ?? '');
  const [amount, setAmount] = useState(0);
  const [date, setDate] = useState(getTodayISO());

  const asset = assets.find((a) => a.id === assetId);
  const available = assetId ? balance(fromKey, assetId) : 0;
  const potName = (key: string) => pots.find((p) => p.key === key)?.name ?? '';
  // i18n-ignore — stored in the transaction note, not shown as UI
  const noteName = (key: string) => (key === MAIN ? 'Main balance' : potName(key));
  const over = amount > available + 0.005;
  const canSubmit = !!asset && fromKey !== toKey && amount > 0;

  // Same price the asset is already valued at (its latest transaction's), so adding
  // this pair cannot move the wallet's valuation — both legs cancel at one rate.
  const rate = useMemo(() => {
    if (!asset) return 1;
    if (asset.symbol === 'USD') return 1;
    const latest = transactions.filter((t) => t.assetId === asset.id && t.rate > 0).sort((a, b) => a.date.localeCompare(b.date)).at(-1);
    return asset.currentPrice ?? latest?.rate ?? 1;
  }, [asset, transactions]);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSubmit || !asset) return;
    const linkGroupId = nanoid();
    const common = {
      date, assetClass, assetId: asset.id, walletId: wallet.id, amount, rate,
      currency: (['BRL', 'EUR', 'CHF', 'UAH'] as const).find((c) => c === asset.symbol) ?? ('USD' as const), linkGroupId,
      // The note is stored data, written in English whatever the screen language.
      // i18n-ignore
      note: `Caixinha transfer ${noteName(fromKey)} -> ${noteName(toKey)}`,
    };
    addTransaction({ ...common, transactionType: 'Rebalance-Out', caixinhaId: fromKey || undefined });
    addTransaction({ ...common, transactionType: 'Rebalance-In', caixinhaId: toKey || undefined });
    onClose();
  }

  const selectCls = 'w-full border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-xl px-3 py-2 text-sm';

  return (
    <Modal title={t('assets.moveCaixinha.title', { wallet: wallet.name })} onClose={onClose} size="sm">
      <form onSubmit={submit} className="px-6 py-5 space-y-4 overflow-y-auto">
        {cashAssets.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400">{t('assets.moveCaixinha.noCash', { wallet: wallet.name, assetClass: assetClassLabel(assetClass) })}</p>
        ) : (
          <>
            {cashAssets.length > 1 && (
              <div>
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">{t('assets.move.currency')}</label>
                <select value={assetId} onChange={(e) => setAssetId(e.target.value)} className={selectCls}>
                  {cashAssets.map((a) => <option key={a.id} value={a.id}>{a.symbol}</option>)}
                </select>
              </div>
            )}
            <div className="space-y-2">
              <div>
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">{t('assets.move.from')}</label>
                <select value={fromKey} onChange={(e) => setFromKey(e.target.value)} className={selectCls}>
                  {pots.map((p) => (
                    <option key={p.key || 'main'} value={p.key}>
                      {p.name}{asset ? ` — ${formatCurrency(balance(p.key, asset.id), asset.symbol)}` : ''}
                    </option>
                  ))}
                </select>
              </div>
              <ArrowDown size={16} className="text-slate-400 dark:text-slate-500 mx-auto" />
              <div>
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">{t('assets.move.to')}</label>
                <select value={toKey} onChange={(e) => setToKey(e.target.value)} className={selectCls}>
                  {pots.filter((p) => p.key !== fromKey).map((p) => <option key={p.key || 'main'} value={p.key}>{p.name}</option>)}
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">{t('assets.move.amount', { symbol: asset?.symbol ?? '' })}</label>
              <NumberInput value={amount} onChange={setAmount} />
              <div className="flex items-center justify-between mt-1">
                <p className="text-[11px] text-slate-400 dark:text-slate-500">
                  {asset ? t('assets.move.inPot', { amount: formatCurrency(available, asset.symbol), pot: potName(fromKey) }) : ''}
                </p>
                {available > 0 && (
                  <button type="button" onClick={() => setAmount(available)} className="text-[11px] text-emerald-600 dark:text-emerald-400 hover:underline">
                    {t('assets.move.all')}
                  </button>
                )}
              </div>
              {over && (
                <p className="text-[11px] text-amber-600 dark:text-amber-400 mt-1">
                  {t('assets.moveCaixinha.over', { pot: potName(fromKey) })}
                </p>
              )}
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">{t('assets.move.date')}</label>
              <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={selectCls} />
            </div>
            <p className="text-[11px] text-slate-400 dark:text-slate-500">
              {t('assets.moveCaixinha.note', { wallet: wallet.name })}
            </p>
          </>
        )}
        <div className="flex items-center justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 rounded-xl px-4 py-2 text-sm font-medium hover:bg-slate-50 hover:dark:bg-slate-800">
            {t('common.cancel')}
          </button>
          <button type="submit" disabled={!canSubmit} className="bg-emerald-600 text-white rounded-xl px-4 py-2 text-sm font-medium hover:bg-emerald-700 disabled:opacity-40">
            {t('assets.move.submit')}
          </button>
        </div>
      </form>
    </Modal>
  );
}
