import { useState } from 'react';
import { sortByEntryDesc, groupLinkedTransactions } from '../selectors/transactionSelectors';
import { useParams, useNavigate } from 'react-router-dom';
import { ArrowLeft, Plus, Pencil, Trash2, ArrowLeftRight, Newspaper, TrendingUp, TrendingDown, LineChart as LineChartIcon, Layers } from 'lucide-react';
import type { AssetClass, Transaction } from '../types';
import { useAssetStore } from '../store/assetStore';
import { useTransactionStore, linkedRowsNote } from '../store/transactionStore';
import { useWalletStore } from '../store/walletStore';
import { useLiveValuationStore } from '../store/liveValuationStore';
import { walletLabel } from '../utils/caixinhas';
import { lastView, viewLabel } from '../utils/navMemory';
import { EmptyState } from '../components/shared/EmptyState';
import { TransactionForm } from '../components/transactions/TransactionForm';
import { AssetForm } from '../components/settings/AssetForm';
import { AssetPriceChart } from '../components/assets/AssetPriceChart';
import { AssetPositionChart } from '../components/assets/AssetPositionChart';
import { AssetIncomeChart } from '../components/assets/AssetIncomeChart';
import { INCOME_KIND_COLOR } from '../utils/incomeKinds';
import { incomeKindLabel } from '../components/assets/assetLabels';
import { t } from '../i18n';
import { assetClassLabel, txTypeLabel } from '../utils/labels';
import { sectorLabel } from '../utils/assetCategories';
import { cryptoCategoryLabel } from '../utils/cryptoCategories';
import { AssetNewsDrawer } from '../components/assets/AssetNewsDrawer';
import { CoinIcon } from '../components/shared/CoinIcon';
import { StakingCard } from '../components/assets/StakingCard';
import { StakingForm } from '../components/assets/StakingForm';
import { MoveWalletForm } from '../components/assets/MoveWalletForm';
import { AssetDescriptionCard } from '../components/assets/AssetDescriptionCard';
import { useStakingStore } from '../store/stakingStore';
import { stakingRewardStats } from '../selectors/stakingSelectors';
import {
  assetHoldings,
  closedPositions,
  signedQuantity,
  costBasisAcquisitions,
  applyLiveFxRates,
  applyLiveMarketPrices,
  applyLandValuation,
  CURRENCY_SYMBOLS,
} from '../selectors/portfolioSelectors';
import { assetPriceTimeline } from '../selectors/assetDetailSelectors';
import {
  assetIncomeEvents,
  assetIncomeByMonth,
  assetIncomeSummary,
  positionHistory,
  tradeStats,
  formatHoldingPeriod,
} from '../selectors/assetInsights';
import { hasRichDetail, classifyAsset, INSTRUMENT_LABELS } from '../utils/assetCategories';
import { cryptoCategoryOf } from '../utils/cryptoCategories';
import { landPlotValueUSD } from '../utils/land';
import { walletColor } from '../utils/walletColors';
import { formatUSD, formatQuantity, formatPercent } from '../utils/formatters';
import { formatDateShort, getTodayISO } from '../utils/dateUtils';
import { useCryptoPrices, STABLECOINS } from '../hooks/useCryptoPrices';
import { useStockPrices } from '../hooks/useStockPrices';
import { useMetalPrices, METAL_SYMBOLS_WITH_LIVE_PRICE } from '../hooks/useMetalPrices';
import { useFxRates } from '../hooks/useFxRates';

const CLASS_ROUTES: Record<AssetClass, string> = {
  Crypto: '/crypto',
  Stock: '/stocks',
  Cash: '/cash',
  Metals: '/metals',
  Land: '/land',
  UA: '/ua',
  Debt: '/debt',
};

const TRADE_TYPES: Transaction['transactionType'][] = ['Buy', 'Sell', 'Deposit', 'Withdraw', 'Rebalance-In', 'Rebalance-Out'];
// i18n-ignore — stored transaction types
const INCOME_TYPES_SET: Transaction['transactionType'][] = ['Dividend', 'Interest', 'Staking Reward'];
type TxnFilter = 'all' | 'trades' | 'income' | 'other';
const PAGE_SIZE = 20;

const CARD = 'bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl';
const SECONDARY_BTN =
  'flex items-center gap-1.5 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 rounded-xl px-3 py-2 text-sm font-medium hover:bg-slate-50 hover:dark:bg-slate-800 transition-colors';

const signed = (v: number) => `${v >= 0 ? '+' : '−'}${formatUSD(Math.abs(v))}`;
const signedPct = (v: number) => `${v >= 0 ? '+' : '−'}${formatPercent(Math.abs(v))}`;
const tone = (v: number) => (v >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400');

function typeBadge(type: Transaction['transactionType']): string {
  if (type === 'Buy' || type === 'Deposit' || type === 'Rebalance-In') return 'bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300';
  if (type === 'Sell' || type === 'Withdraw' || type === 'Rebalance-Out' || type === 'Comission') return 'bg-red-50 text-red-700 dark:bg-red-900/30 dark:text-red-300';
  return 'bg-violet-50 text-violet-700 dark:bg-violet-900/30 dark:text-violet-300';
}

interface Tile {
  label: string;
  value: string;
  sub?: string;
  subTone?: string;
  hint?: string;
}

function StatTile({ label, value, sub, subTone, hint }: Tile) {
  return (
    <div className={`${CARD} p-3`} title={hint}>
      <p className="text-[11px] text-slate-400 dark:text-slate-500 mb-0.5">{label}</p>
      <p className="text-base font-semibold text-slate-800 dark:text-slate-100 truncate">{value}</p>
      {sub && <p className={`text-[11px] mt-0.5 truncate ${subTone ?? 'text-slate-400 dark:text-slate-500'}`}>{sub}</p>}
    </div>
  );
}

export function AssetDetailPage() {
  const { assetId } = useParams<{ assetId: string }>();
  const { assets, updateAsset } = useAssetStore();
  const { transactions, addTransaction, updateTransaction, deleteTransactionWithLinked } = useTransactionStore();
  const { wallets } = useWalletStore();
  const { positions, upsertPosition, removePosition } = useStakingStore();
  const portfolioTotal = useLiveValuationStore((s) => s.live?.totalValue ?? null);
  const [showForm, setShowForm] = useState(false);
  const [editingTransaction, setEditingTransaction] = useState<Transaction | undefined>();
  const [editingAsset, setEditingAsset] = useState(false);
  const [managingStaking, setManagingStaking] = useState(false);
  // Set when "Received reward" is used, so the transaction form opens with the
  // type already chosen instead of making the user find it in the dropdown.
  const [rewardDraft, setRewardDraft] = useState(false);
  const [movingWallet, setMovingWallet] = useState(false);
  const [showNews, setShowNews] = useState(false);
  const [chartTab, setChartTab] = useState<'price' | 'position'>('price');
  const [txnFilter, setTxnFilter] = useState<TxnFilter>('all');
  const [txnCount, setTxnCount] = useState(PAGE_SIZE);

  const navigate = useNavigate();
  const asset = assets.find((a) => a.id === assetId);
  const symbol = asset?.symbol ?? '';
  const isCurrency = CURRENCY_SYMBOLS.has(symbol);

  // Live prices for this one asset, from the same feeds (and the same
  // persisted caches) the class pages use — each hook is a no-op when handed
  // an empty list.
  const { rates: fxRates } = useFxRates();
  const cryptoSymbols = asset?.assetClass === 'Crypto' && !isCurrency ? [symbol] : [];
  const { prices: cryptoPrices, staleSymbols: staleCrypto } = useCryptoPrices(cryptoSymbols);
  const stockSymbols = asset?.assetClass === 'Stock' && !isCurrency ? [symbol] : [];
  const { prices: stockPrices, staleSymbols: staleStock } = useStockPrices(stockSymbols, fxRates);
  const metalSymbols = METAL_SYMBOLS_WITH_LIVE_PRICE.has(symbol) ? [symbol] : [];
  const { prices: metalPrices, staleSymbols: staleMetal } = useMetalPrices(metalSymbols);

  if (!asset) {
    return (
      <div className="max-w-4xl mx-auto">
        <EmptyState icon="❓" title={t('assetPage.notFound')} description={t('assetPage.notFoundHint')} />
      </div>
    );
  }

  // Back returns to the view the asset was opened from — wallet tab, filters
  // and scroll included (NavMemory). With no in-app history (a pasted link, a
  // reload into the hub), it opens the remembered view, else the class page.
  const backTarget = lastView() ?? CLASS_ROUTES[asset.assetClass];
  const backLabel = viewLabel(backTarget, (id) => wallets.find((w) => w.id === id)?.name);
  const goBack = () => {
    const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0;
    if (idx > 0) navigate(-1);
    else navigate(backTarget);
  };

  const today = getTodayISO();
  const assetTxns = transactions.filter((tx) => tx.assetId === asset.id);
  // `assetHoldings` drops closed positions, so a fully sold asset gets an
  // empty holding (avg cost kept, for the charts and realized figures).
  const rawHolding = assetHoldings(transactions, [asset])[0] ?? {
    assetId: asset.id,
    symbol: asset.symbol,
    assetClass: asset.assetClass,
    quantity: 0,
    avgBuyPrice: costBasisAcquisitions(assetTxns, asset.assetClass).avgCost,
    currentPrice: asset.currentPrice ?? 0,
    currentValue: 0,
    costBasis: 0,
    gainLoss: 0,
    gainLossPct: 0,
    hasPriceData: false,
  };
  const holding = applyLandValuation(
    applyLiveMarketPrices(applyLiveMarketPrices(applyLiveMarketPrices(applyLiveFxRates([rawHolding], fxRates), cryptoPrices), stockPrices), metalPrices),
    landPlotValueUSD(fxRates),
  )[0];
  const closedInfo = closedPositions(transactions, assets).find((p) => p.assetId === asset.id);

  const isOpen = holding.quantity > 0.00001;
  const priced = holding.hasPriceData || STABLECOINS.has(asset.symbol) || isCurrency;
  const currentPrice = priced ? holding.currentPrice : asset.currentPrice;
  const currentValue = priced ? holding.currentValue : null;
  const avgCost = holding.avgBuyPrice > 0 ? holding.avgBuyPrice : null;

  // Where the price came from, so a cached or hand-entered number never reads as live.
  const tracked = cryptoSymbols.length > 0 ? staleCrypto : stockSymbols.length > 0 ? staleStock : metalSymbols.length > 0 ? staleMetal : null;
  const priceSource: 'live' | 'cached' | 'manual' | null =
    STABLECOINS.has(asset.symbol) || isCurrency
      ? null
      : tracked && (cryptoPrices[asset.symbol] ?? stockPrices[asset.symbol] ?? metalPrices[asset.symbol]) != null
        ? tracked.has(asset.symbol)
          ? 'cached'
          : 'live'
        : asset.currentPrice
          ? 'manual'
          : null;

  const walletName = (id: string) => wallets.find((w) => w.id === id)?.name ?? '—';
  const perWallet = [...new Set(assetTxns.map((tx) => tx.walletId))]
    .map((id) => ({ id, name: walletName(id), quantity: assetTxns.filter((tx) => tx.walletId === id).reduce((s, tx) => s + signedQuantity(tx), 0) }))
    .filter((w) => Math.abs(w.quantity) > 0.00001)
    .sort((a, b) => b.quantity - a.quantity);

  // Staking is only meaningful for Crypto in this app — no other class here has
  // a stake-and-earn mechanic.
  const isCrypto = asset.assetClass === 'Crypto';
  const stakingPosition = positions.find((p) => p.assetId === asset.id);
  const rewardStats = stakingRewardStats(transactions, asset.id, stakingPosition?.stakedAmount ?? 0);

  // ── Insights ──
  const trades = tradeStats(assetTxns, asset.assetClass);
  const unrealized = isOpen && priced && holding.costBasis > 0 ? holding.gainLoss : null;
  const unrealizedPct = unrealized !== null && holding.costBasis > 0 ? unrealized / holding.costBasis : null;
  const realized = !isOpen && closedInfo ? closedInfo.realizedGainLoss : trades.realizedPnL;
  const incomeEvents = assetIncomeEvents(transactions, asset.id);
  const position = positionHistory(assetTxns, asset.assetClass);
  const income = assetIncomeSummary(incomeEvents, today, position, holding.avgBuyPrice, isOpen && priced ? holding.currentPrice : 0);
  // Zero-filled to today only while held — a sold position stopping paying isn't news.
  const incomeMonths = assetIncomeByMonth(incomeEvents, isOpen ? today : undefined);
  const totalInvested = costBasisAcquisitions(assetTxns, asset.assetClass).costBasis;
  const totalReturn = (unrealized ?? 0) + realized + income.total;
  const showReturn = totalInvested > 0 && (unrealized !== null || trades.sells > 0 || income.total !== 0);
  const vsAvg = isOpen && avgCost && currentPrice ? currentPrice / avgCost - 1 : null;
  const weight = portfolioTotal && currentValue && isOpen ? currentValue / portfolioTotal : null;
  const ttmChange = income.prevTtm > 0 ? income.ttm / income.prevTtm - 1 : null;

  const priceTimeline = assetPriceTimeline(transactions, asset.id);
  const richDetail = hasRichDetail(asset.assetClass);
  const classification = asset.assetClass === 'Stock' || asset.assetClass === 'UA' ? classifyAsset(asset) : null;
  const tagline = isCrypto
    ? cryptoCategoryLabel(cryptoCategoryOf(asset))
    : classification
      ? [INSTRUMENT_LABELS[classification.instrument], classification.sector && sectorLabel(classification.sector)].filter(Boolean).join(' · ')
      : null;

  // Transactions: the asset's own rows plus the dividends it paid (those sit
  // on the cash they landed in, so a plain assetId filter misses them).
  // Filtered from the store array so `sortByEntryDesc` sees entry order.
  const ledger = transactions.filter((tx) => tx.assetId === asset.id || (tx.transactionType === 'Dividend' && tx.sourceAssetId === asset.id));
  const filterOf = (tx: Transaction): TxnFilter => (TRADE_TYPES.includes(tx.transactionType) ? 'trades' : INCOME_TYPES_SET.includes(tx.transactionType) ? 'income' : 'other');
  const counts = { all: ledger.length, trades: 0, income: 0, other: 0 } as Record<TxnFilter, number>;
  for (const tx of ledger) counts[filterOf(tx)]++;
  const filteredLedger = txnFilter === 'all' ? ledger : ledger.filter((tx) => filterOf(tx) === txnFilter);
  const sortedTxns = groupLinkedTransactions(sortByEntryDesc(filteredLedger));
  const symbolOf = (id: string) => assets.find((a) => a.id === id)?.symbol ?? '';

  const tiles: Tile[] = [
    {
      label: t('assetPage.held'),
      value: `${formatQuantity(holding.quantity)}`,
      sub: perWallet.length > 1 ? t('assetPage.acrossWallets', { count: perWallet.length }) : perWallet[0]?.name,
    },
    {
      label: t('assets.chart.avgCost'),
      value: avgCost ? formatUSD(avgCost) : '—',
      sub: vsAvg !== null ? t('assetPage.priceVsAvg', { pct: signedPct(vsAvg) }) : undefined,
      subTone: vsAvg !== null ? tone(vsAvg) : undefined,
      hint: t('assetPage.avgCostHint'),
    },
    {
      label: t('assetPage.costBasis'),
      value: isOpen && holding.costBasis > 0 ? formatUSD(holding.costBasis) : '—',
      sub: totalInvested > 0 ? t('assetPage.investedTotal', { amount: formatUSD(totalInvested) }) : undefined,
      hint: t('assetPage.costBasisHint'),
    },
    {
      label: t('assets.pnl.realized'),
      value: trades.sells > 0 || closedInfo ? signed(realized) : '—',
      sub: trades.sells > 0 ? `${t('assetPage.sales', { count: trades.sells })} · ${formatUSD(trades.soldUSD)}` : t('assetPage.noSales'),
      subTone: undefined,
    },
  ];
  if (incomeEvents.length > 0) {
    tiles.push(
      {
        label: t('assetPage.received', { what: income.kinds.length === 1 ? incomeKindLabel(income.kinds[0]) : t('assetPage.income') }),
        value: formatUSD(income.total),
        sub: `${t('assetPage.payments', { count: income.count })} · ${t('assetPage.lastOn', { date: income.lastDate ? formatDateShort(income.lastDate) : '—' })}`,
      },
      {
        label: t('assetPage.yieldOnCost'),
        value: income.yieldOnCost !== null ? formatPercent(income.yieldOnCost, 2) : '—',
        sub: income.currentYield !== null ? t('assetPage.atTodaysPrice', { pct: formatPercent(income.currentYield, 2) }) : undefined,
        hint: t('assetPage.yieldHint'),
      },
    );
  }
  if (trades.firstDate) {
    tiles.push({
      label: t('assetPage.holdingPeriod'),
      value: formatHoldingPeriod(trades.firstDate, today),
      sub: t('assetPage.since', { date: formatDateShort(trades.firstDate) }),
    });
  }
  if (trades.lowBuy !== null && trades.highBuy !== null) {
    tiles.push({
      label: t('assetPage.buyRange'),
      value: trades.lowBuy === trades.highBuy ? formatUSD(trades.lowBuy) : `${formatUSD(trades.lowBuy)} – ${formatUSD(trades.highBuy)}`,
      sub: `${t('assetPage.buys', { count: trades.buys })} · ${formatUSD(trades.boughtUSD)}`,
      hint: t('assetPage.buyRangeHint'),
    });
  }
  const shownTiles = tiles.slice(0, 8);

  return (
    <div className="max-w-4xl mx-auto">
      <button
        onClick={goBack}
        className="inline-flex items-center gap-1.5 text-sm text-slate-500 dark:text-slate-400 hover:text-slate-700 hover:dark:text-slate-200 mb-4 transition-colors"
      >
        <ArrowLeft size={14} /> {backLabel}
      </button>

      {/* Header */}
      <div className="flex items-start justify-between gap-3 flex-wrap mb-5">
        <div className="flex items-center gap-3 min-w-0">
          <CoinIcon symbol={asset.symbol} size={40} />
          <div className="min-w-0">
            <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100">{asset.symbol}</h1>
            <p className="text-sm text-slate-400 dark:text-slate-500 mt-0.5 truncate">
              {assetClassLabel(asset.assetClass)}
              {tagline && <> · {tagline}</>}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {richDetail && (
            <button onClick={() => setShowNews(true)} className={SECONDARY_BTN} title={t('assetPage.newsTitle')}>
              <Newspaper size={14} /> {t('assetPage.news')}
            </button>
          )}
          {/* Only meaningful once the asset has actually been in a wallet. */}
          {assetTxns.length > 0 && wallets.length > 1 && (
            <button onClick={() => setMovingWallet(true)} className={SECONDARY_BTN}>
              <ArrowLeftRight size={14} /> {t('assetPage.moveWallet')}
            </button>
          )}
          <button onClick={() => setEditingAsset(true)} className={SECONDARY_BTN}>
            <Pencil size={14} /> {t('assetPage.editAsset')}
          </button>
          <button
            onClick={() => setShowForm(true)}
            disabled={wallets.length === 0}
            className="flex items-center gap-1.5 bg-emerald-600 text-white rounded-xl px-4 py-2 text-sm font-medium hover:bg-emerald-700 disabled:opacity-40 transition-colors"
          >
            <Plus size={15} /> {t('assetPage.newTransaction')}
          </button>
        </div>
      </div>

      {/* Hero: value, price, P&L — and how the total return is made up */}
      <div className={`${CARD} p-5 mb-4 grid gap-5 ${showReturn ? 'sm:grid-cols-[1fr_auto]' : ''}`}>
        <div className="min-w-0">
          <p className="text-[11px] uppercase tracking-wide font-semibold text-slate-400 dark:text-slate-500">
            {isOpen ? t('assetPage.marketValue') : t('assetPage.positionClosed')}
          </p>
          <p className="text-3xl font-bold text-slate-800 dark:text-slate-100 mt-1">
            {isOpen ? (currentValue !== null ? formatUSD(currentValue) : '—') : formatUSD(0)}
          </p>
          <div className="flex items-center gap-x-3 gap-y-1 flex-wrap mt-2 text-sm">
            <span className="text-slate-500 dark:text-slate-400">
              {currentPrice != null ? formatUSD(currentPrice) : '—'} <span className="text-slate-400 dark:text-slate-500">{t('assetPage.perUnit')}</span>
            </span>
            {priceSource && (
              <span
                className={`text-[10px] font-semibold uppercase tracking-wide rounded px-1.5 py-0.5 ${
                  priceSource === 'live'
                    ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300'
                    : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                }`}
                title={
                  priceSource === 'live'
                    ? t('assetPage.source.liveTitle')
                    : priceSource === 'cached'
                      ? t('assetPage.source.cachedTitle')
                      : t('assetPage.source.manualTitle')
                }
              >
                {t(`assetPage.source.${priceSource}`)}
              </span>
            )}
            {unrealized !== null && unrealizedPct !== null && (
              <span className={`inline-flex items-center gap-1 font-medium ${tone(unrealized)}`}>
                {unrealized >= 0 ? <TrendingUp size={14} /> : <TrendingDown size={14} />}
                {signed(unrealized)} ({signedPct(unrealizedPct)})
              </span>
            )}
            {weight !== null && (
              <span className="text-slate-400 dark:text-slate-500" title={t('assetPage.weightTitle')}>
                {t('assetPage.ofPortfolio', { pct: formatPercent(weight) })}
              </span>
            )}
          </div>
          {perWallet.length > 1 && (
            <div className="mt-4">
              <div className="flex h-2 rounded-full overflow-hidden bg-slate-100 dark:bg-slate-800">
                {perWallet.map((w) => (
                  <div
                    key={w.id}
                    style={{ width: `${(w.quantity / holding.quantity) * 100}%`, background: walletColor(w.id) }}
                    title={`${w.name}: ${formatQuantity(w.quantity)}`}
                  />
                ))}
              </div>
              <div className="flex flex-wrap gap-x-3 gap-y-1 mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                {perWallet.map((w) => (
                  <span key={w.id} className="flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full inline-block" style={{ background: walletColor(w.id) }} />
                    {w.name} {formatQuantity(w.quantity)}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
        {showReturn && (
          <div className="sm:border-l sm:pl-5 border-slate-100 dark:border-slate-800 sm:min-w-[220px]">
            <p className="text-[11px] uppercase tracking-wide font-semibold text-slate-400 dark:text-slate-500" title={t('assetPage.totalReturnTitle')}>
              {t('assetPage.totalReturn')}
            </p>
            <p className={`text-2xl font-bold mt-1 ${tone(totalReturn)}`}>
              {signed(totalReturn)}
              <span className="text-sm font-medium ml-1.5 opacity-80">{signedPct(totalReturn / totalInvested)}</span>
            </p>
            <dl className="mt-2 space-y-1 text-xs">
              {[
                [t('assetPage.priceUnrealized'), unrealized],
                [t('assets.overview.realized'), trades.sells > 0 || closedInfo ? realized : null],
                [t('assetPage.income'), income.count > 0 ? income.total : null],
              ]
                .filter((r): r is [string, number] => r[1] !== null)
                .map(([label, v]) => (
                  <div key={label} className="flex justify-between gap-4">
                    <dt className="text-slate-500 dark:text-slate-400">{label}</dt>
                    <dd className={`font-medium tabular-nums ${tone(v)}`}>{signed(v)}</dd>
                  </div>
                ))}
            </dl>
          </div>
        )}
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4">
        {shownTiles.map((tx) => (
          <StatTile key={tx.label} {...tx} />
        ))}
      </div>

      {/* Description + references (collapsed) */}
      <AssetDescriptionCard asset={asset} richDetail={richDetail} onEdit={() => setEditingAsset(true)} />

      {/* Staking */}
      {isCrypto && (
        <StakingCard
          symbol={asset.symbol}
          position={stakingPosition}
          stats={rewardStats}
          price={currentPrice}
          walletName={stakingPosition?.walletId ? walletName(stakingPosition.walletId) : undefined}
          onManage={() => setManagingStaking(true)}
          onReceiveReward={() => setRewardDraft(true)}
        />
      )}

      {/* Income trajectory — this asset's own dividends / interest / staking */}
      {incomeEvents.length > 0 && (
        <div className={`${CARD} p-4 mb-5`}>
          <div className="flex items-start justify-between gap-3 flex-wrap mb-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                {t('assetPage.overTime', { what: income.kinds.length === 1 ? incomeKindLabel(income.kinds[0]) : t('assetPage.income') })}
              </h2>
              <p className="text-xs text-slate-400 dark:text-slate-500 mt-0.5">{t('assetPage.incomeSub')}</p>
            </div>
            {income.kinds.length > 1 && (
              <div className="flex gap-3 text-[11px] text-slate-500 dark:text-slate-400">
                {income.kinds.map((k) => (
                  <span key={k} className="flex items-center gap-1">
                    <span className="w-2.5 h-2.5 rounded-sm inline-block" style={{ background: INCOME_KIND_COLOR[k] }} /> {incomeKindLabel(k)}
                  </span>
                ))}
              </div>
            )}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-3">
            {[
              { label: t('assetPage.total'), value: formatUSD(income.total) },
              {
                label: t('assetPage.last12'),
                value: formatUSD(income.ttm),
                sub: ttmChange !== null ? t('assetPage.vsYearBefore', { pct: signedPct(ttmChange) }) : undefined,
                subTone: ttmChange !== null ? tone(ttmChange) : undefined,
              },
              { label: t('assetPage.payments12'), value: String(income.ttmCount), sub: income.ttmCount > 0 ? t('assetPage.avg', { amount: formatUSD(income.ttm / income.ttmCount) }) : undefined },
              { label: t('assetPage.lastPayment'), value: formatUSD(income.lastValue), sub: income.lastDate ? formatDateShort(income.lastDate) : undefined },
            ].map((c) => (
              <div key={c.label} className="rounded-xl bg-slate-50 dark:bg-slate-800/50 px-3 py-2">
                <p className="text-[11px] text-slate-400 dark:text-slate-500">{c.label}</p>
                <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">{c.value}</p>
                {c.sub && <p className={`text-[11px] ${c.subTone ?? 'text-slate-400 dark:text-slate-500'}`}>{c.sub}</p>}
              </div>
            ))}
          </div>
          <AssetIncomeChart data={incomeMonths} kinds={income.kinds} />
        </div>
      )}

      {/* Price / position charts */}
      <div className={`${CARD} p-4 mb-5`}>
        <div className="flex items-center justify-between gap-3 mb-3 flex-wrap">
          <div className="flex gap-1 bg-slate-100 dark:bg-slate-800 rounded-lg p-0.5">
            {(
              [
                ['price', t('assetPage.tradePrices'), LineChartIcon],
                ['position', t('assetPage.position'), Layers],
              ] as const
            ).map(([key, label, Icon]) => (
              <button
                key={key}
                onClick={() => setChartTab(key)}
                className={`flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-medium transition-colors ${
                  chartTab === key
                    ? 'bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 shadow-sm'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 hover:dark:text-slate-200'
                }`}
              >
                <Icon size={13} /> {label}
              </button>
            ))}
          </div>
          <p className="text-xs text-slate-400 dark:text-slate-500">
            {chartTab === 'price' ? t('assetPage.priceChartHint') : t('assetPage.positionChartHint')}
          </p>
        </div>
        {chartTab === 'price' ? (
          <AssetPriceChart points={priceTimeline} livePrice={priced && !isCurrency ? currentPrice : undefined} avgCost={avgCost ?? undefined} />
        ) : (
          <AssetPositionChart points={position} today={today} />
        )}
      </div>

      {/* Transactions */}
      <div className={`${CARD} overflow-hidden`}>
        <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3 flex-wrap">
          <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-200">{t('assetPage.transactions')}</h2>
          <div className="flex gap-1">
            {(['all', 'trades', 'income', 'other'] as const)
              .filter((f) => f === 'all' || counts[f] > 0)
              .map((f) => (
                <button
                  key={f}
                  onClick={() => {
                    setTxnFilter(f);
                    setTxnCount(PAGE_SIZE);
                  }}
                  className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors ${
                    txnFilter === f
                      ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300'
                      : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 hover:dark:bg-slate-800'
                  }`}
                >
                  {t(`assetPage.filter.${f}`)} <span className="opacity-60">{counts[f]}</span>
                </button>
              ))}
          </div>
        </div>
        {sortedTxns.length === 0 ? (
          <p className="px-4 py-6 text-center text-sm text-slate-400 dark:text-slate-500">{t('assetPage.noTransactions')}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/50">
                  <th className="text-left px-4 py-2 text-xs text-slate-400 dark:text-slate-500 font-medium">{t('assetPage.col.date')}</th>
                  <th className="text-left px-3 py-2 text-xs text-slate-400 dark:text-slate-500 font-medium">{t('assetPage.col.type')}</th>
                  <th className="text-left px-3 py-2 text-xs text-slate-400 dark:text-slate-500 font-medium">{t('assetPage.col.wallet')}</th>
                  <th className="text-right px-3 py-2 text-xs text-slate-400 dark:text-slate-500 font-medium">{t('assetPage.col.qty')}</th>
                  <th className="text-right px-3 py-2 text-xs text-slate-400 dark:text-slate-500 font-medium">{t('assetPage.col.rate')}</th>
                  <th className="text-right px-4 py-2 text-xs text-slate-400 dark:text-slate-500 font-medium">{t('assetPage.col.value')}</th>
                </tr>
              </thead>
              <tbody>
                {sortedTxns.slice(0, txnCount).map((tx) => {
                  const paidIn = tx.assetId !== asset.id ? symbolOf(tx.assetId) : '';
                  return (
                    <tr key={tx.id} className="border-b border-slate-50 dark:border-slate-800/60 last:border-0 group" title={tx.note}>
                      <td className="px-4 py-2 text-slate-500 dark:text-slate-400 whitespace-nowrap">{formatDateShort(tx.date)}</td>
                      <td className="px-3 py-2">
                        <span className={`text-[11px] font-medium rounded-md px-1.5 py-0.5 ${typeBadge(tx.transactionType)}`}>{txTypeLabel(tx.transactionType)}</span>
                        {tx.note && <span className="ml-2 text-xs text-slate-400 dark:text-slate-500 truncate inline-block max-w-[12rem] align-middle">{tx.note}</span>}
                      </td>
                      <td className="px-3 py-2 text-slate-500 dark:text-slate-400 whitespace-nowrap">{walletLabel(tx, wallets)}</td>
                      <td className="px-3 py-2 text-right text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {formatQuantity(tx.amount)}
                        {paidIn && <span className="text-slate-400 dark:text-slate-500"> {paidIn}</span>}
                      </td>
                      <td className="px-3 py-2 text-right text-slate-500 dark:text-slate-400">{formatUSD(tx.rate)}</td>
                      <td className="px-4 py-2 text-right">
                        <div className="flex items-center justify-end gap-2">
                          <span className="font-medium text-slate-700 dark:text-slate-200">{formatUSD(tx.amount * tx.rate)}</span>
                          <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                            <button
                              onClick={() => setEditingTransaction(tx)}
                              className="p-1.5 text-slate-400 dark:text-slate-500 hover:text-slate-700 hover:dark:text-slate-200 rounded-lg hover:bg-slate-100 hover:dark:bg-slate-800"
                              title={t('common.edit')}
                            >
                              <Pencil size={13} />
                            </button>
                            <button
                              onClick={() => {
                                if (!confirm(t('assetPage.confirmDelete', { type: txTypeLabel(tx.transactionType), qty: formatQuantity(tx.amount), symbol: paidIn || asset.symbol, linked: linkedRowsNote(tx.id) }))) return;
                                deleteTransactionWithLinked(tx.id);
                              }}
                              className="p-1.5 text-slate-400 dark:text-slate-500 hover:text-red-600 hover:dark:text-red-400 rounded-lg hover:bg-slate-100 hover:dark:bg-slate-800"
                              title={t('common.delete')}
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {sortedTxns.length > txnCount && (
          <button
            onClick={() => setTxnCount((c) => c + PAGE_SIZE)}
            className="w-full py-2.5 text-xs font-medium text-slate-500 dark:text-slate-400 hover:bg-slate-50 hover:dark:bg-slate-800/60 border-t border-slate-100 dark:border-slate-800"
          >
            {t('assetPage.showMore', { count: sortedTxns.length - txnCount })}
          </button>
        )}
      </div>

      {showNews && <AssetNewsDrawer symbol={asset.symbol} assetClass={asset.assetClass} onClose={() => setShowNews(false)} />}
      {showForm && (
        <TransactionForm
          defaultAssetClass={asset.assetClass}
          defaultAssetId={asset.id}
          defaultWalletId={perWallet[0]?.id}
          onSave={(data) => addTransaction(data)}
          onClose={() => setShowForm(false)}
        />
      )}
      {editingTransaction && (
        <TransactionForm
          transaction={editingTransaction}
          defaultAssetClass={editingTransaction.assetClass}
          onSave={(data) => updateTransaction(editingTransaction.id, data)}
          onClose={() => setEditingTransaction(undefined)}
        />
      )}
      {movingWallet && (
        <MoveWalletForm
          symbol={asset.symbol}
          assetId={asset.id}
          assetClass={asset.assetClass}
          assetTxns={assetTxns}
          price={currentPrice}
          onClose={() => setMovingWallet(false)}
        />
      )}
      {managingStaking && (
        <StakingForm
          symbol={asset.symbol}
          position={stakingPosition}
          heldQuantity={holding?.quantity ?? 0}
          onSave={(data) => upsertPosition(asset.id, data)}
          onRemove={stakingPosition ? () => removePosition(asset.id) : undefined}
          onClose={() => setManagingStaking(false)}
        />
      )}
      {rewardDraft && (
        <TransactionForm
          defaultAssetClass={asset.assetClass}
          defaultAssetId={asset.id}
          defaultWalletId={stakingPosition?.walletId}
          // i18n-ignore — stored transaction type
          defaultTransactionType="Staking Reward"
          onSave={(data) => addTransaction(data)}
          onClose={() => setRewardDraft(false)}
        />
      )}
      {editingAsset && (
        <AssetForm
          asset={asset}
          onSave={(data) => updateAsset(asset.id, data)}
          onClose={() => setEditingAsset(false)}
        />
      )}
    </div>
  );
}
