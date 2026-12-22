import { useState, useEffect, useRef, useMemo, useCallback, Fragment } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Plus, Wifi, WifiOff, RefreshCw, Pencil, Trash2, Link2, ChevronDown } from 'lucide-react';
import type { AssetClass, Transaction } from '../types';
import { useTransactionStore, linkedRowsNote } from '../store/transactionStore';
import { transactionCost } from '../selectors/transactionCost';
import { classTrend, lastMeasuredDate } from '../selectors/classTrend';
import type { ClassTrendPoint } from '../selectors/classTrend';
import type { CostBreakdown } from '../selectors/transactionCost';
import { useAssetStore } from '../store/assetStore';
import { useWalletStore } from '../store/walletStore';
import { useSnapshotStore } from '../store/snapshotStore';
import { EmptyState } from '../components/shared/EmptyState';
import { TransactionForm } from '../components/transactions/TransactionForm';
import { DistributionPieChart } from '../components/dashboard/DistributionPieChart';
import { CurrencyExposureCard } from '../components/assets/CurrencyExposureCard';
import { MarketContextCard } from '../components/assets/MarketContextCard';
import { walletMarket } from '../utils/macro/signals';
import { InstrumentSectorChart } from '../components/dashboard/InstrumentSectorChart';
import { CryptoCategoryChart } from '../components/dashboard/CryptoCategoryChart';
import { cryptoCategoryOf } from '../utils/cryptoCategories';
import { CryptoProfitsChart } from '../components/dashboard/CryptoProfitsChart';
import { MonthlyVolumeChart } from '../components/dashboard/MonthlyVolumeChart';
import { TrendVolumeChart } from '../components/dashboard/TrendVolumeChart';
import { assetHoldings, holdingsForClass, distributionWithinClass, distributionByInstrumentAndSector, distributionByCategoryAndAsset, valueOverTime, closedPositions, cryptoCapitalFlow, cryptoAvgCost, signedQuantity, classPnL, applyLiveFxRates, applyLiveMarketPrices, applyLandValuation, debtByCounterparty, CURRENCY_SYMBOLS, currencyExposure, type AssetHolding, type CurrencyExposure, type ClassPnL } from '../selectors/portfolioSelectors';
import { ClassOverviewCard } from '../components/assets/ClassOverviewCard';
import { WalletReturnCard } from '../components/assets/WalletReturnCard';
import { annualReturns, type PriceLookup, type YearlyReturn } from '../selectors/returnSelectors';
import { isWalletFolded } from '../selectors/walletTabs';
import { heldFirstSymbols } from '../selectors/priceFetchOrder';
import { sortByEntryDesc, groupLinkedTransactions } from '../selectors/transactionSelectors';
import { LAND_TOTAL_BRL, landPlotValueUSD } from '../utils/land';
import { interestByWallet, monthlyInterest, type WalletInterestSummary, type InterestMonthPoint } from '../selectors/interestSelectors';
import { InterestTrendChart } from '../components/dashboard/InterestTrendChart';
import { dividendTotalsByAsset, avgMonthlyDividendsByAsset } from '../selectors/portfolioSelectors';
import { useAssetPriceHistory } from '../hooks/useAssetPriceHistory';
import type { PriceKind } from '../utils/yahoo';
import { closeOn } from '../utils/priceHistory';
import { CoinIcon } from '../components/shared/CoinIcon';
import { monthlyVolume } from '../selectors/transactionSelectors';
import { formatQuantity, formatUSD, formatPercent, formatCurrency } from '../utils/formatters';
import { formatDateShort, getTodayISO } from '../utils/dateUtils';
import { classifyAsset, INSTRUMENT_ORDER, INSTRUMENT_LABELS, type InstrumentType } from '../utils/assetCategories';
import { walletColor } from '../utils/walletColors';
import { caixinhaKeyOf, walletLabel } from '../utils/caixinhas';
import { CaixinhaBreakdown, type CaixinhaRow } from '../components/assets/CaixinhaBreakdown';
import { MoveCaixinhaForm } from '../components/assets/MoveCaixinhaForm';
import { useCryptoPrices, type CryptoPriceMap } from '../hooks/useCryptoPrices';
import { useFxRates } from '../hooks/useFxRates';
import { useMetalPrices, METAL_SYMBOLS_WITH_LIVE_PRICE } from '../hooks/useMetalPrices';
import { useStockPrices } from '../hooks/useStockPrices';
import { PeriodSelector } from '../components/shared/PeriodSelector';
import { filterByPeriod, filterMonthsByPeriod, type Period } from '../utils/period';
import { t as tr, locale } from '../i18n';
import { assetClassLabel, txTypeLabel } from '../utils/labels';
import { sectorLabel } from '../utils/assetCategories';
import { cryptoCategoryLabel } from '../utils/cryptoCategories';

const STABLECOIN_SYMBOLS = new Set(['USDT', 'USDC', 'USDC(BNB)', 'USDC(OP)', 'DAI', 'BUSD', 'TUSD', 'FRAX', 'USD']);

// Anything that is effectively money — a fiat currency or a dollar-pegged
// stablecoin — reads as an amount, so it gets exactly two decimals like a bank
// balance. A stablecoin is only in CURRENCY_SYMBOLS for USDT, which is why
// USDC used to render as 1.14439278 while USDT next to it showed 821.32.
function isMoneyLike(symbol: string): boolean {
  return CURRENCY_SYMBOLS.has(symbol) || STABLECOIN_SYMBOLS.has(symbol);
}


// Classes where "yearly return %" is a meaningful question — real market
// positions with their own price appreciation/depreciation. Excludes Cash
// (1 unit is always worth 1 unit, no return to speak of), Debt (a net
// counterparty balance, not a priced position — see debtByCounterparty), and
// Land (a fixed-price purchase tracked by % paid off, not a live valuation).
const GROWTH_RETURN_CLASSES: AssetClass[] = ['Stock', 'Crypto', 'Metals', 'UA'];

// Classes whose holdings are a genuine mix of instrument kinds worth splitting
// apart (shares vs. FIIs vs. ETFs vs. bonds) and worth a sector label. Crypto
// keeps its own altcoin/stablecoin split instead; Cash and Debt are single-kind
// by definition.
const CATEGORISED_CLASSES: AssetClass[] = ['Stock', 'UA'];

// How many "Recent transactions" rows show initially, and how many more each
// "Show more" click reveals — shared by the single-wallet and comparison-view
// sections below so both paginate the same way.
const RECENT_PAGE_SIZE = 20;
// Wallet rows shown before "Show all" — a long list of wallets buries the charts.
const WALLET_ROWS = 6;

// Badge color per transaction type — grouped by direction (green = money/
// assets coming in, red = going out) rather than one color per type, since
// there are 10 types but only two directions that actually matter at a
// glance. Income types (Dividend/Interest/Staking Reward) get their own
// color instead of green: they ARE inflow, but lumping them in with Buy/
// Deposit would make "recent activity" read as more trading than it is.
function transactionTypeBadgeClasses(type: string): string {
  switch (type) {
    case 'Buy':
    case 'Deposit':
    case 'Rebalance-In':
      return 'bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400';
    case 'Sell':
    case 'Withdraw':
    case 'Rebalance-Out':
      return 'bg-red-50 text-red-700 dark:bg-red-900/30 dark:text-red-400';
    case 'Dividend':
    case 'Interest':
    case 'Staking Reward':
      return 'bg-violet-50 text-violet-700 dark:bg-violet-900/30 dark:text-violet-400';
    default:
      return 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300';
  }
}

// What a Buy/Sell actually moved, in the currency it actually moved in.
// `totalCost` is the trade itself (what the shares cost / what they sold for);
// `grossCash` is what really crossed the wallet's cash balance once the
// commission is applied — the figure a brokerage statement shows, and the one
// that has to reconcile against the linked `Auto: funds` + `Auto: commission`
// pair (they're booked as two rows, so neither one alone equals it).

interface TxRowMeta {
  t: Transaction;
  isLinked: boolean; // part of a multi-row group in this rendered list
  isGroupEnd: boolean; // last row of its group — draws the row-separator border
}

// Attaches adjacency info so a linked pair renders as one visually connected
// block (shared left accent bar, no divider between the two rows) instead of
// looking like two unrelated rows that happen to be next to each other.
function withGroupMeta(list: Transaction[]): TxRowMeta[] {
  return list.map((t, i) => {
    const sharesGroup = (other?: Transaction) => !!t.linkGroupId && other?.linkGroupId === t.linkGroupId;
    return {
      t,
      isLinked: sharesGroup(list[i - 1]) || sharesGroup(list[i + 1]),
      isGroupEnd: !sharesGroup(list[i + 1]),
    };
  });
}

// Month bands for the recent-transactions tables. Rows arrive newest first, so a
// band is needed wherever the month differs from the row above. The count comes
// from the full list rather than the rows loaded so far, so "Show more" can't
// make a half-loaded month read as a smaller one.
function monthKey(iso: string): string {
  return iso.slice(0, 7);
}

function countByMonth(list: Transaction[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const t of list) counts.set(monthKey(t.date), (counts.get(monthKey(t.date)) ?? 0) + 1);
  return counts;
}

function MonthRow({ month, count, colSpan }: { month: string; count: number; colSpan: number }) {
  const [y, m] = month.split('-').map(Number);
  const label = new Date(y, m - 1, 1).toLocaleDateString(locale(), { month: 'long', year: 'numeric' });
  return (
    <tr className="bg-slate-100/80 dark:bg-slate-800/70 border-y border-slate-200/70 dark:border-slate-700/60">
      <td colSpan={colSpan} className="px-4 py-2">
        <span className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">{label}</span>
        <span className="ml-2 text-[11px] text-slate-400 dark:text-slate-500">{tr('classPage.transactions', { count })}</span>
      </td>
    </tr>
  );
}

// "Total cost" cell for the recent-transactions tables. The trade's own cost
// sits on the first line; when a commission was paid, the gross cash movement
// goes underneath it. The two legs that make up that gross (`Auto: funds` and
// `Auto: commission`) are each listed as their own row, so this is the only
// place they're added back up into the single figure a brokerage statement
// would show.
function TotalCostCell({ cost, transaction }: { cost: CostBreakdown | null; transaction: Transaction }) {
  const cellClass = 'px-3 py-2 text-right text-slate-500 dark:text-slate-400';
  if (!cost) return <td className={cellClass}>—</td>;
  const direction = transaction.transactionType === 'Buy' ? 'out' : 'in';
  return (
    <td className={cellClass}>
      {formatCurrency(cost.totalCost, cost.currency)}
      {cost.usdTotal !== undefined && cost.commission === 0 && (
        <span className="block text-[11px] text-slate-400 dark:text-slate-500">≈ {formatUSD(cost.usdTotal)}</span>
      )}
      {cost.commission > 0 && (
        <span
          className="block text-[11px] text-slate-400 dark:text-slate-500"
          title={tr('classPage.grossTitle', { cost: formatCurrency(cost.totalCost, cost.currency), sign: direction === 'out' ? '+' : '−', commission: formatCurrency(cost.commission, cost.currency) })}
        >
          {direction === 'out' ? tr('classPage.cashOut', { amount: formatCurrency(cost.grossCash, cost.currency) }) : tr('classPage.cashIn', { amount: formatCurrency(cost.grossCash, cost.currency) })}
        </span>
      )}
    </td>
  );
}

// "Cost/unit" — plus, for a row booked at a known exchange rate (a land
// instalment), the USD price per unit and the rate itself underneath.
function CostPerUnitCell({ cost }: { cost: CostBreakdown | null }) {
  const cellClass = 'px-3 py-2 text-right text-slate-500 dark:text-slate-400 whitespace-nowrap';
  if (!cost) return <td className={cellClass}>—</td>;
  return (
    <td className={cellClass}>
      {formatCurrency(cost.costPerUnit, cost.currency)}
      {cost.fxPerUsd !== undefined && (
        <span className="block text-[11px] text-slate-400 dark:text-slate-500" title={tr('classPage.bookedAt', { rate: cost.fxPerUsd.toFixed(4), currency: cost.currency })}>
          {/* i18n-ignore — money format */}
          {formatUSD(cost.costPerUnit / cost.fxPerUsd)} · {cost.fxPerUsd.toFixed(2)} {cost.currency}/USD
        </span>
      )}
    </td>
  );
}

// Dividends this asset has paid, over the same scope the row is showing (one
// wallet, or the whole class). "—" rather than $0.00 for an asset that has
// never paid one, so a column of zeros doesn't read as "paid nothing lately".
function DividendsCell({ total }: { total: number }) {
  return (
    <td className="px-3 py-2.5 text-right whitespace-nowrap text-slate-500 dark:text-slate-400">
      {total > 0 ? formatUSD(total) : '—'}
    </td>
  );
}

/** Average dividend income per month — see `avgMonthlyDividendsByAsset` for what counts as a month. */
function AvgDividendsCell({ avg }: { avg: number }) {
  return (
    <td className="px-3 py-2.5 text-right whitespace-nowrap text-slate-500 dark:text-slate-400">
      {avg > 0 ? formatUSD(avg) : '—'}
    </td>
  );
}

/**
 * Price P&L on the first line, and — when the asset has paid anything — total
 * return underneath it.
 *
 * The two are genuinely different questions, which is why both are shown
 * rather than one replacing the other. The first line is the mark-to-market on
 * what is held right now. The second adds dividends already banked, including
 * any paid on shares since sold, so it answers "what has this position made me
 * in total" — the number that matters for a FII bought for income, where the
 * price line alone can sit flat or red for years while the position is well
 * ahead. Percentages are over the same held cost basis, so the two lines are
 * directly comparable.
 */
function PnLCell({ holding, dividends }: { holding: AssetHolding; dividends: number }) {
  const priced = holding.hasPriceData && holding.costBasis > 0;
  const signed = (v: number) => `${v >= 0 ? '+' : ''}${formatUSD(v)}`;
  const signedPct = (v: number) => `${v >= 0 ? '+' : ''}${formatPercent(v)}`;
  const tone = (v: number) =>
    v > 0 ? 'text-emerald-600 dark:text-emerald-400' : v < 0 ? 'text-red-600 dark:text-red-400' : 'text-slate-400 dark:text-slate-500';

  if (!priced) {
    return <td className="px-4 py-2.5 text-right whitespace-nowrap font-medium text-slate-400 dark:text-slate-500">—</td>;
  }

  const withDividends = holding.gainLoss + dividends;
  return (
    <td className={`px-4 py-2.5 text-right whitespace-nowrap font-medium ${tone(holding.gainLoss)}`}>
      <span title={formatPercent(holding.gainLossPct)}>
        {signed(holding.gainLoss)} <span className="text-xs opacity-70">({signedPct(holding.gainLossPct)})</span>
      </span>
      {dividends > 0 && (
        <span
          className={`block text-[11px] font-normal ${tone(withDividends)}`}
          title={tr('classPage.withDivTitle')}
        >
          {signed(withDividends)} ({signedPct(withDividends / holding.costBasis)}) {tr('classPage.withDiv')}
        </span>
      )}
    </td>
  );
}

// The transaction's own note. Truncated with the full text on hover — notes
// run from a word to a sentence, and letting the longest one set the column
// width pushes everything else off the table. Auto-settle legs carry a
// generated note ("Auto: funds buy of PRIO3"); those are shown too, dimmed, so
// a hand-written note never gets filtered out by a rule about its prefix.
function NoteCell({ note }: { note?: string }) {
  if (!note) return <td className="px-3 py-2 text-slate-300 dark:text-slate-600">—</td>;
  const isAuto = note.startsWith('Auto:');
  return (
    <td className="px-3 py-2">
      <span
        className={`block max-w-[16rem] truncate ${isAuto ? 'text-slate-400 dark:text-slate-500 italic' : 'text-slate-600 dark:text-slate-300'}`}
        title={note}
      >
        {note}
      </span>
    </td>
  );
}

/**
 * Accumulated interest for whatever scope the page is showing, with its
 * month-by-month trend. Rendered only when something has actually been
 * credited — a wallet that pays no interest gets no empty card.
 */
function InterestCard({
  summaries,
  months,
  scopeLabel,
  hasDividends,
}: {
  summaries: WalletInterestSummary[];
  months: InterestMonthPoint[];
  scopeLabel: string;
  hasDividends: boolean;
}) {
  if (summaries.length === 0) return null;
  const total = summaries.reduce((s, w) => s + w.totalUSD, 0);
  const payments = summaries.reduce((s, w) => s + w.count, 0);
  const lastDate = summaries.reduce((d, w) => (w.lastDate > d ? w.lastDate : d), '');

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-4 mb-5">
      <div className="flex items-start justify-between mb-3 gap-4 flex-wrap">
        <div>
          <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-200">{hasDividends ? tr('classPage.interestDivEarned') : tr('classPage.interestEarned')}</h2>
          <p className="text-[11px] text-slate-400 dark:text-slate-500">
            {scopeLabel} · {tr('assetPage.payments', { count: payments })}
            {lastDate && <> · {tr('assetPage.lastOn', { date: formatDateShort(lastDate) })}</>}
          </p>
        </div>
        <div className="text-right">
          <div className="text-xl font-bold text-emerald-600 dark:text-emerald-400">{formatUSD(total)}</div>
          <div className="text-[11px] text-slate-400 dark:text-slate-500">{tr('classPage.accumulated')}</div>
        </div>
      </div>

      <InterestTrendChart data={months} wallets={summaries.map((w) => ({ id: w.walletId, name: w.wallet }))} />

      {/* The per-wallet split only says something the stacked bars don't once
          more than one wallet pays. */}
      {summaries.length > 1 && (
        <div className="mt-3 border-t border-slate-50 dark:border-slate-800/60 pt-3 space-y-1.5">
          {summaries.map((w) => (
            <div key={w.walletId} className="flex items-center gap-2 text-xs">
              <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: walletColor(w.walletId) }} />
              <span className="text-slate-600 dark:text-slate-300">{w.wallet}</span>
              <span className="flex-1 border-b border-dotted border-slate-200 dark:border-slate-700" />
              <span className="text-slate-400 dark:text-slate-500">
                {tr('assetPage.payments', { count: w.count })}
              </span>
              <span className="font-semibold text-slate-700 dark:text-slate-200 tabular-nums">{formatUSD(w.totalUSD)}</span>
              <span className="text-slate-400 dark:text-slate-500 tabular-nums w-12 text-right">
                {total > 0 ? formatPercent(w.totalUSD / total) : ''}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

const ICONS: Record<AssetClass, string> = {
  Crypto: '₿',
  Stock: '📊',
  Cash: '💵',
  Metals: '🪙',
  Land: '🏞️',
  UA: '🏛️',
  Debt: '🤝',
};

function applyLivePrices(holdings: AssetHolding[], prices: CryptoPriceMap): AssetHolding[] {
  return holdings.map((h) => {
    const live = prices[h.symbol];
    if (live !== null && live !== undefined) {
      const liveValue = h.quantity * live;
      const gl = h.costBasis > 0 ? liveValue - h.costBasis : 0;
      const glPct = h.costBasis > 0 ? gl / h.costBasis : 0;
      return { ...h, currentPrice: live, currentValue: liveValue, gainLoss: gl, gainLossPct: glPct, hasPriceData: true };
    }
    return h;
  });
}

function timeAgo(date: Date): string {
  const s = Math.floor((Date.now() - date.getTime()) / 1000);
  if (s < 60) return tr('classPage.secondsAgo', { n: s });
  return tr('classPage.minutesAgo', { n: Math.floor(s / 60) });
}

export function AssetClassPage({ assetClass }: { assetClass: AssetClass }) {
  const { transactions, addTransaction, updateTransaction, deleteTransactionWithLinked } = useTransactionStore();
  const { assets } = useAssetStore();
  const { wallets, addCaixinha } = useWalletStore();
  const { snapshots } = useSnapshotStore();
  const [showForm, setShowForm] = useState(false);
  const [editingTransaction, setEditingTransaction] = useState<Transaction | undefined>();
  // The selected wallet tab and caixinha live in the URL (`?wallet=<id>&pot=<key>`),
  // not in component state: opening an asset and coming Back must land on the
  // same view, and state dies with the page. `replace` keeps tab clicks out of
  // history, so Back from an asset goes to the view it was opened from.
  const [searchParams, setSearchParams] = useSearchParams();
  const walletParam = searchParams.get('wallet');
  const selectedWalletId = walletParam && wallets.some((w) => w.id === walletParam) ? walletParam : null;
  const setSelectedWalletId = (id: string | null) =>
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (id) next.set('wallet', id);
        else next.delete('wallet');
        next.delete('pot');
        return next;
      },
      { replace: true },
    );
  // Which caixinha of the selected wallet the page is narrowed to ('' = its main
  // balance). Tied to the wallet it was picked in — changing wallet clears `pot`.
  const potParam = searchParams.get('pot');
  const caixinhaPick = selectedWalletId && potParam !== null ? { walletId: selectedWalletId, key: potParam } : null;
  const setCaixinhaPick = (pick: { walletId: string; key: string } | null) =>
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (pick) next.set('pot', pick.key);
        else next.delete('pot');
        return next;
      },
      { replace: true },
    );
  const [movingCaixinha, setMovingCaixinha] = useState(false);
  const [recentCount, setRecentCount] = useState(RECENT_PAGE_SIZE);
  const [showLandPayment, setShowLandPayment] = useState(false);
  const [landPaymentDate, setLandPaymentDate] = useState(() => new Date().toLocaleDateString('en-CA'));
  const [brlRate, setBrlRate] = useState<number | null>(null);
  const [rateLoading, setRateLoading] = useState(false);
  const [rateError, setRateError] = useState(false);

  // Memoized so the manual useMemo()s below that depend on them get stable
  // inputs (the React Compiler refuses to preserve a memo whose deps are
  // fresh arrays every render).
  const classAssets = useMemo(() => assets.filter((a) => a.assetClass === assetClass), [assets, assetClass]);
  const allClassTransactions = useMemo(() => transactions.filter((t) => t.assetClass === assetClass), [transactions, assetClass]);

  // Symbols this class can price, ordered so the ones actually held are
  // requested first — see heldFirstSymbols. Memoized (and derived only from
  // transactions, never from a live price) because it feeds the price hooks'
  // own fetch key: an order that shifted as prices arrived would re-fetch on
  // every response, forever.
  const pricingSymbols = useMemo(
    () => heldFirstSymbols(classAssets, allClassTransactions),
    [classAssets, allClassTransactions]
  );

  // Live prices — only active for Crypto; other classes get an empty map
  const cryptoSymbols = assetClass === 'Crypto' ? pricingSymbols : [];
  const {
    prices: livePrices,
    staleSymbols: staleCryptoSymbols,
    loading: pricesLoading,
    lastUpdated,
    error: pricesError,
    refresh: refreshCryptoPrices,
  } = useCryptoPrices(cryptoSymbols);
  // Live FX — every class can hold a currency-denominated "asset" (e.g. a BRL
  // cash sweep inside a Stock wallet), so this runs regardless of assetClass.
  const { rates: fxRates } = useFxRates();
  // The Land plot's whole-plot USD price today; null until FX loads, which
  // `applyLandValuation` treats as "leave it unpriced" rather than guessing.
  const plotValueUSD = landPlotValueUSD(fxRates);
  // Live metal spot prices (currently just Gold) — no-op unless this class
  // actually holds a symbol with a known price feed.
  const { prices: metalPrices, staleSymbols: staleMetalSymbols, refresh: refreshMetalPrices } = useMetalPrices(pricingSymbols);
  // Live stock/FII quotes via Yahoo Finance (see useStockPrices) — covers both US and B3 tickers.
  // Currency symbols excluded — see the matching note in applyLiveMarketPrices.
  const stockSymbols = assetClass === 'Stock' ? pricingSymbols.filter((s) => !CURRENCY_SYMBOLS.has(s)) : [];
  const {
    prices: stockPrices,
    staleSymbols: staleStockSymbols,
    loading: stockPricesLoading,
    lastUpdated: stockPricesLastUpdated,
    refresh: refreshStockPrices,
  } = useStockPrices(stockSymbols, fxRates);
  const metalSymbols = pricingSymbols.filter((s) => METAL_SYMBOLS_WITH_LIVE_PRICE.has(s));
  // Union of every symbol this page can show a live/stale freshness tag for —
  // a plain manually-priced holding (no live source at all, e.g. Land/UA)
  // never gets a tag, live or stale, so it doesn't read as "trying and
  // failing" when it was simply never meant to be live-tracked.
  const liveTrackedSymbols = new Set([...cryptoSymbols, ...stockSymbols, ...metalSymbols]);
  // Intersected with what this page actually tracks, not a raw union of the
  // three hooks' stale sets. Each hook now seeds its stale set from the
  // persisted price cache (every symbol restored from disk is a real price
  // that nothing has reconfirmed this session), so on /stocks the crypto hook
  // hands back ~60 stale crypto symbols it will never refresh — it was given
  // an empty symbol list. Unioned blindly, that turned "8 prices couldn't
  // refresh" into "72", counting a different asset class's cache against this
  // page. A symbol this page doesn't track cannot be stale on it.
  const staleTrackedSymbols = new Set(
    [...staleCryptoSymbols, ...staleStockSymbols, ...staleMetalSymbols].filter((s) => liveTrackedSymbols.has(s))
  );
  const refreshLivePrices = () => {
    if (cryptoSymbols.length > 0) refreshCryptoPrices();
    if (stockSymbols.length > 0) refreshStockPrices();
    if (metalSymbols.length > 0) refreshMetalPrices();
  };
  const livePricesRefreshing = pricesLoading || stockPricesLoading;

  // Capital flow (Deposit = new external money in, Withdraw = money out)
  const capitalFlow = assetClass === 'Crypto' ? cryptoCapitalFlow(transactions) : null;

  const walletName = useCallback((id: string) => wallets.find((w) => w.id === id)?.name ?? '—', [wallets]);
  const assetSymbol = (t: Transaction) => assets.find((a) => a.id === t.assetId)?.symbol ?? '—';

  // What was paid, in the currency actually paid where that is known exactly
  // (a trade's cash leg, a land instalment in reais), else in USD — see
  // transactionCost. Gold, land and other non-trade rows used to show "—".
  function costBreakdown(t: Transaction): CostBreakdown | null {
    const linked = t.linkGroupId ? transactions.filter((s) => s.linkGroupId === t.linkGroupId && s.id !== t.id) : [];
    return transactionCost(t, linked, assets.find((a) => a.id === t.assetId)?.symbol);
  }

  // Debt's per-wallet value isn't a cost-basis holding at all (see the /debt
  // per-broker card fix) — it's a net native-currency balance times that
  // wallet's own latest rate, exactly what `debtByCounterparty` computes.
  const debtTotalsByWallet = assetClass === 'Debt'
    ? new Map(debtByCounterparty(allClassTransactions, wallets).map((d) => [d.walletId, d.outstandingUSD]))
    : null;

  // Same live-priced holdings pipeline the per-broker cards below use —
  // hoisted here (once per wallet) so wallets can be RANKED by balance
  // before rendering, largest first, instead of always alphabetical.
  // A coin with no live feed (XCH, OM…) is valued at its average cost — and an average taken over ONE wallet's
  // trades differs from the whole class's. Each wallet then priced it differently, so the wallets summed to a
  // different total than the whole class ("Total Crypto" vs "Current value" a dollar apart). Wallet values use
  // the whole-class price for such coins, so they add up to the class total.
  let classFallbackPrices: Map<string, number> | null = null;
  function classFallbackPrice(symbol: string): number | undefined {
    if (!classFallbackPrices) {
      classFallbackPrices = new Map(
        holdingsForClass(assetHoldings(allClassTransactions, assets), assetClass).map((h) => {
          const avgCost = cryptoAvgCost(allClassTransactions, h.assetId);
          const priced = avgCost > 0 ? { ...h, avgBuyPrice: avgCost, costBasis: h.quantity * avgCost } : h;
          return [h.symbol, applyLivePrices([priced], livePrices)[0].currentPrice] as [string, number];
        })
      );
    }
    return classFallbackPrices.get(symbol);
  }
  function walletValue(id: string): number {
    if (debtTotalsByWallet) return debtTotalsByWallet.get(id) ?? 0;
    return valueOfTransactions(allClassTransactions.filter((t) => t.walletId === id));
  }
  // The value of any slice of this class's transactions — a wallet, or one
  // caixinha of it — priced exactly the way wallet tabs are, so a wallet's
  // caixinhas always add up to its tab.
  function valueOfTransactions(wTxns: Transaction[]): number {
    const rawWHoldings = holdingsForClass(assetHoldings(wTxns, assets), assetClass);
    const wHoldings = assetClass === 'Crypto'
      ? applyLivePrices(
          rawWHoldings.map((h) => {
            const avgCost = cryptoAvgCost(wTxns, h.assetId);
            const own = avgCost > 0 ? { ...h, avgBuyPrice: avgCost, costBasis: h.quantity * avgCost } : h;
            const live = livePrices[h.symbol];
            if (live !== null && live !== undefined) return own;
            const shared = classFallbackPrice(h.symbol);
            return shared === undefined ? own : { ...own, currentPrice: shared, currentValue: own.quantity * shared };
          }),
          livePrices
        )
      : applyLandValuation(applyLiveMarketPrices(applyLiveMarketPrices(applyLiveFxRates(rawWHoldings, fxRates), metalPrices), stockPrices), plotValueUSD);
    return wHoldings.reduce((s, h) => s + h.currentValue, 0);
  }

  // Instrument type / sector for a held asset. Both fall back to the shared
  // reference table + ticker-shape rules in `classifyAsset` when the asset
  // carries no explicit override (set in Wallets & Assets).
  const showCategories = CATEGORISED_CLASSES.includes(assetClass);
  function instrumentOf(assetId: string): InstrumentType | null {
    const asset = assets.find((a) => a.id === assetId);
    return asset ? classifyAsset(asset).instrument : null;
  }
  function sectorOf(assetId: string): string | undefined {
    const asset = assets.find((a) => a.id === assetId);
    return asset ? classifyAsset(asset).sector : undefined;
  }
  // Crypto's own grouping: what a coin is for (Layer 2, DeFi…), from the reference table or the asset's override.
  function categoryOf(assetId: string): string {
    const asset = assets.find((a) => a.id === assetId);
    return asset ? cryptoCategoryOf(asset) : 'Other';
  }

  // The currency a wallet actually operates in, when it's not USD — a Brazilian
  // brokerage or a BRL bank account holds real reais, and every figure this app
  // shows for it is a converted one. Inferred from the currency assets the
  // wallet still holds a balance in, since `Wallet.defaultCurrency` is optional
  // (and unset on this data) and `Transaction.currency` is provenance-only and
  // routinely recorded as USD even for BRL-denominated trades.
  //
  // Requires exactly one foreign currency AND no USD balance beside it: a
  // genuinely multi-currency wallet (say EUR + USD) has no single "original"
  // amount, and converting its whole total into one of them would be a lie.
  function walletNativeCurrency(id: string): string | null {
    const netBySymbol = new Map<string, number>();
    for (const t of allClassTransactions) {
      if (t.walletId !== id) continue;
      const symbol = assets.find((a) => a.id === t.assetId)?.symbol;
      if (!symbol || !CURRENCY_SYMBOLS.has(symbol)) continue;
      netBySymbol.set(symbol, (netBySymbol.get(symbol) ?? 0) + signedQuantity(t));
    }
    const held = [...netBySymbol.entries()].filter(([, qty]) => Math.abs(qty) > 0.01).map(([symbol]) => symbol);
    const foreign = held.filter((s) => s !== 'USD' && s !== 'USDT');
    if (foreign.length !== 1 || held.length !== foreign.length) return null;
    return fxRates[foreign[0]] ? foreign[0] : null;
  }

  // USD figure converted back to the wallet's own currency. Exact for a cash
  // holding (its USD value is literally quantity × today's rate, so dividing
  // undoes it); for securities it's today's rate applied to the position value,
  // which is what a BRL brokerage statement would show.
  function nativeAmount(usdValue: number, currency: string | null): string | null {
    if (!currency) return null;
    const rate = fxRates[currency];
    if (!rate) return null;
    return formatCurrency(usdValue / rate, currency);
  }

  const [showHiddenWallets, setShowHiddenWallets] = useState(false);
  // Explicitly-hidden AND emptied-out wallets both fold behind the "Show N
  // hidden wallets" toggle — see isWalletFolded for the rules.
  const allWalletTabs = [...new Set(allClassTransactions.map((t) => t.walletId))]
    .map((id) => {
      const value = walletValue(id);
      return {
        id,
        name: walletName(id),
        value,
        hidden: isWalletFolded({
          value,
          explicitlyHidden: !!wallets.find((w) => w.id === id)?.hidden,
          isSelected: id === selectedWalletId,
        }),
        nativeCurrency: walletNativeCurrency(id),
      };
    });
  const hiddenWalletCount = allWalletTabs.filter((w) => w.hidden).length;
  const walletTabs = (showHiddenWallets ? allWalletTabs : allWalletTabs.filter((w) => !w.hidden))
    .sort((a, b) => b.value - a.value);

  const walletSummaryMap = useMemo(() => {
    const walletIds = [...new Set(allClassTransactions.map((t) => t.walletId))];
    const map = new Map<string, { openPositions: number; topSymbols: string[]; lastBuySymbol?: string; lastBuyDate?: string }>();
    for (const walletId of walletIds) {
      const wTxns = allClassTransactions.filter((t) => t.walletId === walletId);
      const rawWHoldings = holdingsForClass(assetHoldings(wTxns, assets), assetClass);
      const wHoldings = assetClass === 'Crypto'
        ? applyLivePrices(
            rawWHoldings.map((h) => {
              const avgCost = cryptoAvgCost(wTxns, h.assetId);
              return avgCost > 0 ? { ...h, avgBuyPrice: avgCost, costBasis: h.quantity * avgCost } : h;
            }),
            livePrices
          )
        : applyLandValuation(applyLiveMarketPrices(applyLiveMarketPrices(applyLiveFxRates(rawWHoldings, fxRates), metalPrices), stockPrices), landPlotValueUSD(fxRates));
      const wDist = distributionWithinClass(wHoldings, 4);
      const lastBuy = sortByEntryDesc(wTxns).find((t) => {
        if (t.transactionType !== 'Buy') return false;
        const sym = assets.find((a) => a.id === t.assetId)?.symbol;
        return sym && !CURRENCY_SYMBOLS.has(sym);
      });
      const lastBuySymbol = lastBuy ? assets.find((a) => a.id === lastBuy.assetId)?.symbol : undefined;
      map.set(walletId, {
        openPositions: wHoldings.length,
        topSymbols: wDist.map((d) => d.symbol),
        lastBuySymbol,
        lastBuyDate: lastBuy?.date,
      });
    }
    return map;
  }, [allClassTransactions, assets, assetClass, livePrices, fxRates, metalPrices, stockPrices]);

  const isComparisonView = selectedWalletId === null && walletTabs.length > 1;

  // The selected wallet's caixinhas, if any. Debt is excluded: it's tracked per
  // counterparty (wallet), not as a balance that splits into pots.
  const selectedWallet = selectedWalletId ? wallets.find((w) => w.id === selectedWalletId) : undefined;
  const hasCaixinhas = !!selectedWallet && assetClass !== 'Debt' && (selectedWallet.caixinhas?.length ?? 0) > 0;
  const selectedCaixinhaKey = hasCaixinhas && caixinhaPick?.walletId === selectedWalletId ? caixinhaPick.key : null;
  const selectedCaixinhaName = selectedCaixinhaKey === null
    ? null
    : selectedCaixinhaKey === '' ? tr('assets.mainBalance') : selectedWallet?.caixinhas?.find((c) => c.id === selectedCaixinhaKey)?.name ?? null;

  const walletTransactions = selectedWalletId
    ? allClassTransactions.filter((t) => t.walletId === selectedWalletId)
    : allClassTransactions;
  // Inlined rather than calling `caixinhaKeyOf` here: React Compiler treats a
  // function call over each transaction as a possible mutation of it, and then
  // refuses to keep the `useMemo`s that depend on `scopedTransactions`.
  const caixinhaIds = new Set((selectedWallet?.caixinhas ?? []).map((c) => c.id));
  const scopedTransactions = selectedWalletId && selectedCaixinhaKey !== null
    ? allClassTransactions.filter((t) => t.walletId === selectedWalletId && (t.caixinhaId && caixinhaIds.has(t.caixinhaId) ? t.caixinhaId : '') === selectedCaixinhaKey)
    : selectedWalletId
      ? allClassTransactions.filter((t) => t.walletId === selectedWalletId)
      : allClassTransactions;

  // The wallet split by caixinha. Priced through the same pipeline as the wallet
  // tabs, so the rows add up to the wallet's own total.
  const caixinhaRows: CaixinhaRow[] = hasCaixinhas && selectedWallet
    ? [{ key: '', name: tr('assets.mainBalance') }, ...(selectedWallet.caixinhas ?? []).map((c) => ({ key: c.id, name: c.name }))]
        .map((pot) => {
          const potTxns = walletTransactions.filter((t) => caixinhaKeyOf(t, selectedWallet) === pot.key);
          const valueUSD = valueOfTransactions(potTxns);
          return { ...pot, valueUSD, native: nativeAmount(valueUSD, walletNativeCurrency(selectedWallet.id)), txnCount: potTxns.length };
        })
        // "Main balance" is only worth a row once it has something in it.
        .filter((r) => r.key !== '' || r.txnCount > 0)
    : [];
  const caixinhaTotalUSD = caixinhaRows.reduce((s, r) => s + r.valueUSD, 0);

  // Dividends per paying asset, over the same scope the holdings table shows
  // (one wallet, or the whole class). A Dividend row's own `assetClass` is that
  // of the CASH it landed in — a Stock wallet's BRL sweep is a Stock-class
  // asset — so these rows are already inside `scopedTransactions` and need no
  // separate lookup.
  const dividendsByAssetId = useMemo(() => dividendTotalsByAsset(scopedTransactions), [scopedTransactions]);

  // Interest credited in this scope. Both the summary and the monthly trend
  // come off `scopedTransactions`, so selecting a wallet narrows the card to
  // that wallet without a separate code path.
  const interestSummaries = useMemo(() => interestByWallet(scopedTransactions, walletName, true), [scopedTransactions, walletName]);
  const hasDividendRows = useMemo(() => scopedTransactions.some((t) => t.transactionType === 'Dividend'), [scopedTransactions]);
  const interestMonths = useMemo(() => monthlyInterest(scopedTransactions, getTodayISO(), true), [scopedTransactions]);
  const dividendsFor = useCallback((assetId: string) => dividendsByAssetId.get(assetId) ?? 0, [dividendsByAssetId]);
  const avgDividendsByAssetId = useMemo(
    () => avgMonthlyDividendsByAsset(scopedTransactions, getTodayISO()),
    [scopedTransactions],
  );
  const avgDividendsFor = useCallback((assetId: string) => avgDividendsByAssetId.get(assetId) ?? 0, [avgDividendsByAssetId]);

  const rawHoldings = holdingsForClass(assetHoldings(scopedTransactions, assets), assetClass);

  // For Crypto: override avgBuyPrice to include Deposits (fiat→crypto purchases)
  // and replace currentPrice/value/gainLoss with live CoinGecko prices.
  const holdings = assetClass === 'Crypto'
    ? applyLivePrices(
        rawHoldings.map((h) => {
          const avgCost = cryptoAvgCost(scopedTransactions, h.assetId);
          if (avgCost > 0) {
            const heldCost = h.quantity * avgCost;
            return { ...h, avgBuyPrice: avgCost, costBasis: heldCost };
          }
          return h;
        }),
        livePrices
      )
    : applyLandValuation(applyLiveMarketPrices(applyLiveMarketPrices(applyLiveFxRates(rawHoldings, fxRates), metalPrices), stockPrices), plotValueUSD);

  // All-wallet live value with avg cost (Deposit+Buy) and live prices applied
  const allCryptoHoldings = assetClass === 'Crypto'
    ? applyLivePrices(
        holdingsForClass(assetHoldings(allClassTransactions, assets), assetClass).map((h) => {
          const avgCost = cryptoAvgCost(allClassTransactions, h.assetId);
          return avgCost > 0 ? { ...h, avgBuyPrice: avgCost, costBasis: h.quantity * avgCost } : h;
        }),
        livePrices
      )
    : [];
  // Freshness is judged only over the rows in the table above. The price hooks
  // are also asked for closed-position tickers (nothing held, so no row), and
  // when one of those fails the banner used to say "6 prices couldn't refresh"
  // above a table where every visible price was fine.
  const shownStaleSymbols = new Set(
    holdings.map((h) => h.symbol).filter((sym) => staleTrackedSymbols.has(sym))
  );
  const pricesUpdatedAt = [lastUpdated, stockPricesLastUpdated]
    .filter((d): d is Date => !!d)
    .sort((a, b) => b.getTime() - a.getTime())[0] ?? null;
  const liveCryptoTotal = allCryptoHoldings.reduce((s, h) => s + h.currentValue, 0);

  // Same figures, across every wallet at once — the "All" tab otherwise has no
  // holdings table outside Crypto, which is exactly where a combined
  // by-category view of both brokers belongs. Kept to the categorised classes
  // so Cash/Land/Debt comparison views are untouched (Debt's per-asset table is
  // misleading by design — see debtByCounterparty).
  const allCategorisedHoldings = showCategories
    ? applyLiveMarketPrices(
        applyLiveMarketPrices(
          applyLandValuation(applyLiveFxRates(holdingsForClass(assetHoldings(allClassTransactions, assets), assetClass), fxRates), plotValueUSD),
          metalPrices,
        ),
        stockPrices,
      )
    : [];

  // Cash across every wallet, split by the currency it sits in — the "By
  // currency" card on the All tab. Same pricing as the wallet tabs (live FX).
  const cashCurrencyExposure = assetClass === 'Cash'
    ? currencyExposure(applyLiveFxRates(holdingsForClass(assetHoldings(allClassTransactions, assets), assetClass), fxRates))
    : [];

  // `Comission` rows are listed like every other type. They used to be hidden
  // here as duplicates of the Buy/Sell row's own "Commission" column, but a
  // commission leg is a real DECREASE of the cash asset (see signedQuantity) —
  // hiding it made the linked `Auto: funds` row look like the only cash
  // movement, so a R$307,16 buy with a R$5,58 fee read as if only R$307,16
  // left the wallet when R$312,74 actually did. Both legs are shown now, and
  // the trade row carries the reconciled gross (see `costBreakdown`).
  const recentTransactionsAll = groupLinkedTransactions(sortByEntryDesc(scopedTransactions));
  const classTransactions = recentTransactionsAll.slice(0, recentCount);
  const monthCounts = countByMonth(recentTransactionsAll);
  // Which wallets actually hold each asset. Holdings are computed per asset, so
  // this is the only place the wallet split is available for the table. Ordered
  // by size so the first name shown is the one holding most of it.
  const walletsByAsset = useMemo(() => {
    const byAsset = new Map<string, { name: string; quantity: number }[]>();
    for (const t of scopedTransactions) {
      const list = byAsset.get(t.assetId) ?? [];
      const name = walletName(t.walletId);
      const found = list.find((w) => w.name === name);
      if (found) found.quantity += signedQuantity(t);
      else list.push({ name, quantity: signedQuantity(t) });
      byAsset.set(t.assetId, list);
    }
    for (const [id, list] of byAsset) {
      byAsset.set(id, list.filter((w) => Math.abs(w.quantity) > 0.00001).sort((a, b) => b.quantity - a.quantity));
    }
    return byAsset;
  }, [scopedTransactions, walletName]);

  const totalValue = holdings.reduce((s, h) => s + h.currentValue, 0);
  // A broker tab gets the macro context of the market it trades (XP → Brazil,
  // IBKR → US), judged from what the wallet holds.
  const brokerMarket = assetClass === 'Stock' && selectedWalletId ? walletMarket(holdings) : null;
  const distribution = distributionWithinClass(holdings);
  const sectorDistribution = showCategories ? distributionByInstrumentAndSector(holdings, instrumentOf, sectorOf) : null;
  const cryptoDistribution = assetClass === 'Crypto' ? distributionByCategoryAndAsset(holdings, categoryOf) : null;

  // Snapshot data is import-only (see snapshotStore.ts) and, in practice, stops
  // wherever the last export/migration left it — weeks or months before today.
  // Rather than let the line just stop there looking current, append one more
  // point for "today" using the same live-reconstruction pipeline as the
  // balance stat card above (whole class, every wallet — Snapshot has no
  // walletId, so the recorded series was never scoped to one broker either).
  // Every recorded day, read against the transaction log: a class not recorded
  // while nothing was held is 0, while something was held is a gap (see classTrend).
  const recordedTrend = classTrend(snapshots, assetClass, allClassTransactions);
  const liveClassTotal = assetClass === 'Crypto'
    ? liveCryptoTotal
    : applyLiveMarketPrices(
        applyLiveMarketPrices(
          applyLandValuation(applyLiveFxRates(holdingsForClass(assetHoldings(allClassTransactions, assets), assetClass), fxRates), plotValueUSD),
          metalPrices,
        ),
        stockPrices,
      ).reduce((s, h) => s + h.currentValue, 0);
  const today = getTodayISO();
  const lastRecordedDate = lastMeasuredDate(recordedTrend);
  const trendIsStale = lastRecordedDate !== null && lastRecordedDate < today;
  const trend: ClassTrendPoint[] = trendIsStale
    ? [...recordedTrend.filter((p) => p.date < today), { date: today, total: liveClassTotal }]
    : recordedTrend;
  const [trendPeriod, setTrendPeriod] = useState<Period>('all');
  // Plain expression, not useMemo: `trend` is rebuilt every render (it
  // carries a live point for today), so a manual memo on it could never hit —
  // and the filter is a single cheap pass.
  const filteredTrend = filterByPeriod(trend, trendPeriod);
  const volume = monthlyVolume(scopedTransactions);
  const closed = closedPositions(scopedTransactions, classAssets);
  const basePnl = classPnL(assetClass, holdings, scopedTransactions, assets);
  // Crypto, whole class: the banner's "Overall P&L" (value now − money put in net of money taken out) is the one
  // number to trust — it needs only deposits, withdrawals and today's value. The per-trade figure it used to be
  // shown beside differed by thousands (every swap is valued at both ends and stablecoins sit outside it), so the
  // total here is the banner's, and "realized" is what remains once the unrealized part is taken out.
  const capitalPnl = assetClass === 'Crypto' && !selectedWalletId && capitalFlow ? liveCryptoTotal - capitalFlow.netCapital : null;
  const pnl = capitalPnl === null
    ? basePnl
    : { ...basePnl, totalGainLoss: capitalPnl, realizedGainLoss: capitalPnl - basePnl.unrealizedGainLoss };
  const showPnL = assetClass !== 'Cash' && assetClass !== 'Debt';

  // One methodology for both scopes: quantities from the transaction log,
  // priced at each period boundary from market history. Snapshots are NOT used
  // here — they're a separately-recorded series, and mixing their valuations
  // with transaction-log flows lets the two disagree, with the whole difference
  // landing in "profit" (see annualReturns). Keeping one basis also makes "All"
  // the sum of its brokers instead of a differently-derived number.
  const isReturnClass = GROWTH_RETURN_CLASSES.includes(assetClass);

  // Where each class's period-boundary valuations come from. This is a
  // data-quality judgement, not a formula choice, so it's stated per class:
  //
  // 'recorded' — the `Snapshot` series, i.e. the totals actually recorded day
  //   by day. Used for Crypto because coin tickers are ambiguous and no free
  //   feed gives verified multi-year history: Yahoo's STRK-USD is a *different*
  //   token from Starknet, priced $7.73 in Dec 2024 against Starknet's ~$0.50,
  //   which alone inflated one year's valuation to $106k against a recorded
  //   $44.8k. The recorded series matches the live total today and its yearly
  //   profits sum to within 4% of the independently-computed Total P&L.
  //
  // 'holdings' — quantities from the transaction log, priced per asset. Used
  //   where symbols resolve unambiguously (Stock, UA), and for Metals, where
  //   there's no market feed at all and the last recorded trade *is* the mark
  //   (its snapshot series lags the recorded disposal by two days and disagrees
  //   on the amount, so reconstruction is the sounder of the two there).
  const valuationSource: 'recorded' | 'holdings' = assetClass === 'Crypto' ? 'recorded' : 'holdings';
  // Per-wallet has no recorded series (snapshots are per class, never per
  // wallet), so a class on 'recorded' can only be shown whole.
  const returnsUnavailableForWallet = valuationSource === 'recorded' && !!selectedWalletId;
  // Only ask for history where the symbol really is a ticker in a namespace we
  // can name. Crypto goes to the `SYMBOL-USD` crypto namespace; Stock and UA
  // are equities. Metals is deliberately excluded — "Gold" here means grams of
  // bullion, and Yahoo's GOLD is Barrick Gold Corp at ~$27 a share, which
  // valued 10g of gold at $274 instead of $1,330. With no bullion history feed
  // available, falling back to the last recorded rate is the honest option and
  // shows up in the estimated-share disclosure.
  // Crypto is absent on purpose: its history comes from the recorded snapshot
  // series instead (see valuationSource), because `SYMBOL-USD` cannot be
  // trusted to identify the right coin.
  const priceKind: PriceKind | null = assetClass === 'Stock' || assetClass === 'UA' ? 'equity' : null;
  const historyRequests = useMemo(
    () =>
      isReturnClass && priceKind
        ? [...new Set(classAssets.filter((a) => !CURRENCY_SYMBOLS.has(a.symbol)).map((a) => a.symbol))]
            .map((symbol) => ({ symbol, kind: priceKind }))
        : [],
    [isReturnClass, priceKind, classAssets]
  );
  const { history: priceHistory, loading: priceHistoryLoading } = useAssetPriceHistory(historyRequests);

  // FX at a past date, resolved from the app's own data first: a currency
  // asset's `Transaction.rate` IS that currency's USD rate on its date, and
  // those are dense here (hundreds of BRL rows). The public FX feed only
  // publishes dated releases back to mid-2024, so this in-data series is what
  // makes earlier periods valuable at all; today's live rate is the last resort.
  const fxSeries = useMemo(() => {
    const series = new Map<string, [string, number][]>();
    for (const t of transactions) {
      const symbol = assets.find((a) => a.id === t.assetId)?.symbol;
      if (!symbol || !CURRENCY_SYMBOLS.has(symbol) || symbol === 'USD' || symbol === 'USDT') continue;
      if (!(t.rate > 0)) continue;
      if (!series.has(symbol)) series.set(symbol, []);
      series.get(symbol)!.push([t.date, t.rate]);
    }
    for (const points of series.values()) points.sort((a, b) => a[0].localeCompare(b[0]));
    return series;
  }, [transactions, assets]);

  // Last line of defence against a symbol that resolved to the wrong listing:
  // compare the series' own latest close against the live price this app
  // already trusts for that symbol. An order-of-magnitude disagreement means
  // the ticker isn't what we asked for, so the whole series is discarded rather
  // than used to compute a confident, wrong return.
  const livePriceFor = (symbol: string): number | undefined =>
    livePrices[symbol] ?? stockPrices[symbol] ?? metalPrices[symbol] ?? undefined;
  const seriesLooksWrong = (symbol: string, series: { points: [string, number][] }): boolean => {
    const live = livePriceFor(symbol);
    if (!live || live <= 0 || series.points.length === 0) return false;
    const latest = series.points[series.points.length - 1][1];
    if (latest <= 0) return true;
    const ratio = latest > live ? latest / live : live / latest;
    return ratio > 5;
  };

  const priceLookup: PriceLookup = {
    priceAt: (symbol, date) => {
      const series = priceHistory[symbol];
      if (!series) return undefined;
      if (seriesLooksWrong(symbol, series)) return undefined;
      const close = closeOn(series, date);
      if (close === undefined) return undefined;
      if (series.currency === 'USD') return close;
      return close * priceLookup.fxAt(series.currency, date);
    },
    fxAt: (currency, date) => {
      if (currency === 'USD' || currency === 'USDT') return 1;
      const points = fxSeries.get(currency);
      if (points?.length) {
        let rate = points[0][1]; // before the first recorded rate, use the earliest known
        for (const [pointDate, value] of points) {
          if (pointDate <= date) rate = value;
          else break;
        }
        return rate;
      }
      return fxRates[currency] ?? 1;
    },
  };

  // `scopedTransactions` is the whole class on the "All" tab and one broker's
  // when a wallet tab is picked, so the same call serves both.
  const recorded = useMemo(() => {
    if (valuationSource !== 'recorded') return undefined;
    const points = valueOverTime(snapshots, assetClass);
    if (points.length === 0) return undefined;
    return {
      firstDate: points[0].date,
      lastDate: points[points.length - 1].date,
      valueAt: (date: string): number | undefined => {
        if (date < points[0].date) return undefined;
        let value: number | undefined;
        for (const p of points) {
          if (p.date <= date) value = p.total;
          else break;
        }
        return value;
      },
    };
  }, [valuationSource, snapshots, assetClass]);

  const returns = isReturnClass && !returnsUnavailableForWallet
    ? annualReturns(scopedTransactions, assets, priceLookup, getTodayISO(), recorded)
    : [];
  // Worst-case share priced from the transaction log rather than a real
  // listing — disclosed so a reconstructed number is never mistaken for a
  // fully market-priced one.
  const maxEstimatedShare = returns.reduce((m, r) => Math.max(m, r.estimatedShare ?? 0), 0);

  const fractionOwned = assetClass === 'Land'
    ? allClassTransactions.reduce((s, t) => s + signedQuantity(t), 0)
    : 0;

  // One-time self-heal for historically-imported Land payments: they were
  // stored as an already-rounded fraction-of-total (e.g. "0.00526" instead of
  // the exact 500/95000 = 0.0052631578...), and summing 14+ of those rounding
  // errors before rescaling by LAND_TOTAL_BRL is exactly what produced a
  // "paid so far" total like R$26.512,60 instead of the real, round
  // 20000 + 13×500 = R$26.500 the user actually paid. Payments added via
  // `saveLandPayment` below already store the fraction at full float
  // precision, so this only ever needs to touch old imported rows.
  const landFixApplied = useRef(false);
  useEffect(() => {
    if (assetClass !== 'Land' || landFixApplied.current) return;
    landFixApplied.current = true;
    const KNOWN_PAYMENTS_BRL = [20_000, 500];
    for (const t of allClassTransactions) {
      if (t.transactionType !== 'Deposit') continue;
      for (const brl of KNOWN_PAYMENTS_BRL) {
        const exact = brl / LAND_TOTAL_BRL;
        if (Math.abs(t.amount - exact) < exact * 0.02 && t.amount !== exact) {
          updateTransaction(t.id, { amount: exact });
          break;
        }
      }
    }
    // One-shot data repair (guarded by landFixApplied): reading the current
    // transactions is intended, re-running when they change is not — the
    // repair itself updates them.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assetClass]);

  const hasAnyHistory = allClassTransactions.length > 0 || trend.length > 0;

  async function openLandPayment() {
    setLandPaymentDate(new Date().toLocaleDateString('en-CA'));
    setShowLandPayment(true);
    setRateLoading(true);
    setRateError(false);
    setBrlRate(null);
    try {
      const res = await fetch('https://open.er-api.com/v6/latest/USD', {
        signal: AbortSignal.timeout(8_000),
      });
      const data = await res.json();
      const rate = data?.rates?.BRL;
      if (typeof rate === 'number' && rate > 0) {
        setBrlRate(rate);
      } else {
        setRateError(true);
      }
    } catch {
      setRateError(true);
    } finally {
      setRateLoading(false);
    }
  }

  function saveLandPayment() {
    if (!brlRate) return;
    const latestLandTxn = sortByEntryDesc(allClassTransactions)[0];
    if (!latestLandTxn) return;
    addTransaction({
      date: landPaymentDate,
      transactionType: 'Deposit',
      assetClass: 'Land',
      assetId: latestLandTxn.assetId,
      walletId: latestLandTxn.walletId,
      amount: 500 / LAND_TOTAL_BRL,
      rate: LAND_TOTAL_BRL / brlRate,
      currency: 'BRL',
    });
    setShowLandPayment(false);
  }

  return (
    <div>
      <div className="flex items-center justify-between flex-wrap gap-3 mb-5">
        <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100">{assetClassLabel(assetClass)}</h1>
        <button
          onClick={() => setShowForm(true)}
          disabled={wallets.length === 0 || classAssets.length === 0}
          title={classAssets.length === 0 ? tr('classPage.addAssetFirst', { cls: assetClassLabel(assetClass) }) : undefined}
          className="flex items-center gap-1.5 bg-emerald-600 text-white rounded-xl px-4 py-2 text-sm font-medium hover:bg-emerald-700 disabled:opacity-40 transition-colors"
        >
          <Plus size={15} /> {tr('assetPage.newTransaction')}
        </button>
      </div>

      {/* Crypto capital flow + live price banner */}
      {assetClass === 'Crypto' && capitalFlow && (
        <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-4 mb-5">
          <div className="flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-6">
            <div>
              <div className="text-xs text-slate-400 dark:text-slate-500 mb-0.5">{tr('classPage.netCapital')}</div>
              <div className="text-xl font-bold text-slate-800 dark:text-slate-100">{formatUSD(capitalFlow.netCapital)}</div>
              <div className="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5">
                {tr('dash.inOut', { inflow: formatUSD(capitalFlow.deposited), outflow: formatUSD(capitalFlow.withdrawn) })}
              </div>
            </div>
            <div className="hidden sm:block w-px h-10 bg-slate-100 dark:bg-slate-800" />
            <div>
              <div className="text-xs text-slate-400 dark:text-slate-500 mb-0.5">{tr('classPage.currentValue')}</div>
              <div className="text-xl font-bold text-slate-800 dark:text-slate-100">{formatUSD(liveCryptoTotal)}</div>
            </div>
            <div className="hidden sm:block w-px h-10 bg-slate-100 dark:bg-slate-800" />
            {(() => {
              const pnl = liveCryptoTotal - capitalFlow.netCapital;
              const pnlPct = capitalFlow.netCapital > 0 ? pnl / capitalFlow.netCapital : 0;
              return (
                <div>
                  <div className="text-xs text-slate-400 dark:text-slate-500 mb-0.5">{tr('classPage.overallPnl')}</div>
                  <div className={`text-xl font-bold ${pnl >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}`}>
                    {pnl >= 0 ? '+' : ''}{formatUSD(pnl)}
                    <span className="text-sm font-normal ml-1.5 opacity-70">({pnl >= 0 ? '+' : ''}{formatPercent(pnlPct)})</span>
                  </div>
                </div>
              );
            })()}
          </div>
        </div>
      )}

      {/* Land purchase progress bar */}
      {assetClass === 'Land' && allClassTransactions.length > 0 && (
        <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-4 mb-5">
          <div className="flex items-start justify-between mb-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-200">{tr('classPage.purchaseProgress')}</h2>
              <p className="text-xs text-slate-400 dark:text-slate-500 mt-0.5">
                {tr('classPage.landTotal', { total: `R$${LAND_TOTAL_BRL.toLocaleString('pt-BR')}`, monthly: 'R$500' })}
              </p>
            </div>
            <div className="flex flex-col items-end gap-2">
              <div className="text-right">
                <span className="text-2xl font-bold text-slate-800 dark:text-slate-100">
                  {(fractionOwned * 100).toFixed(2)}%
                </span>
                <p className="text-xs text-slate-400 dark:text-slate-500">{tr('classPage.paid')}</p>
              </div>
              <button
                onClick={openLandPayment}
                className="flex items-center gap-1 bg-emerald-600 text-white rounded-lg px-2.5 py-1 text-xs font-medium hover:bg-emerald-700 transition-colors"
              >
                <Plus size={11} /> {tr('classPage.payment')}
              </button>
            </div>
          </div>
          <div className="w-full bg-slate-100 dark:bg-slate-800 rounded-full h-3 mb-3 overflow-hidden">
            <div
              className="bg-emerald-500 h-3 rounded-full transition-all"
              style={{ width: `${Math.min(fractionOwned * 100, 100)}%` }}
            />
          </div>
          <div className="flex justify-between text-xs">
            <div>
              <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                {/* i18n-ignore — money format */}
                R${(fractionOwned * LAND_TOTAL_BRL).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </span>
              <span className="text-slate-400 dark:text-slate-500 ml-1">{tr('classPage.paid')}</span>
            </div>
            <div className="text-right">
              <span className="text-slate-400 dark:text-slate-500 mr-1">{tr('classPage.remaining')}</span>
              <span className="font-semibold text-slate-700 dark:text-slate-300">
                {/* i18n-ignore — money format */}
                R${((1 - fractionOwned) * LAND_TOTAL_BRL).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </span>
            </div>
          </div>
        </div>
      )}

      {(walletTabs.length > 1 || hiddenWalletCount > 0) && (
        <div className="flex items-center gap-2 mb-4 flex-wrap">
          {/* One visible tab is still worth rendering when the rest are folded
              away — otherwise selecting a hidden/emptied wallet and collapsing
              the list leaves its own tab (and the "All" button back out of it)
              with nowhere to show. */}
          {(walletTabs.length > 1 || (walletTabs.length === 1 && hiddenWalletCount > 0)) && (
            <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800/60 rounded-xl p-1 w-fit max-w-full overflow-x-auto [&>button]:shrink-0 [&>button]:whitespace-nowrap">
              <button
                onClick={() => setSelectedWalletId(null)}
                className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                  selectedWalletId === null
                    ? 'bg-white dark:bg-slate-700 text-emerald-700 dark:text-emerald-400 shadow-sm'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 hover:dark:text-slate-200'
                }`}
              >
                {tr('classPage.all')}
              </button>
              {walletTabs.map((w) => {
                const summary = walletSummaryMap.get(w.id);
                return (
                  <div key={w.id} className="relative group/wt">
                    <button
                      onClick={() => setSelectedWalletId(w.id)}
                      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                        selectedWalletId === w.id
                          ? 'bg-white dark:bg-slate-700 text-emerald-700 dark:text-emerald-400 shadow-sm'
                          : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 hover:dark:text-slate-200'
                      }`}
                    >
                      <span
                        className="w-4 h-4 rounded-full flex items-center justify-center text-[9px] font-bold text-white shrink-0"
                        style={{ backgroundColor: walletColor(w.id) }}
                      >
                        {w.name[0].toUpperCase()}
                      </span>
                      {w.name}
                    </button>
                    {summary && (
                      <div className="absolute top-full left-0 mt-1.5 z-50 min-w-[190px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-lg p-3 invisible group-hover/wt:visible opacity-0 group-hover/wt:opacity-100 transition-opacity pointer-events-none whitespace-nowrap">
                        <div className="font-semibold text-slate-800 dark:text-slate-100 text-sm mb-1.5">{formatUSD(w.value)}</div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">{tr('classPage.openPositions', { count: summary.openPositions })}</div>
                        {summary.topSymbols.length > 0 && (
                          <div className="text-xs text-slate-400 dark:text-slate-500 mt-0.5">{tr('classPage.top', { symbols: summary.topSymbols.join(', ') })}</div>
                        )}
                        {summary.lastBuySymbol && summary.lastBuyDate && (
                          <div className="text-xs text-slate-400 dark:text-slate-500 mt-0.5">
                            {tr('classPage.lastBuy')} <span className="font-medium text-slate-600 dark:text-slate-300">{summary.lastBuySymbol}</span> {tr('classPage.onDate', { date: formatDateShort(summary.lastBuyDate) })}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
          {hiddenWalletCount > 0 && (
            <button
              onClick={() => setShowHiddenWallets((s) => !s)}
              className="text-xs text-slate-400 dark:text-slate-500 hover:text-slate-600 hover:dark:text-slate-300 underline decoration-dotted underline-offset-2"
            >
              {showHiddenWallets ? tr('classPage.hideHidden', { count: hiddenWalletCount }) : tr('classPage.showHidden', { count: hiddenWalletCount })}
            </button>
          )}
        </div>
      )}

      {hasAnyHistory && !isComparisonView && (
        <ClassOverviewCard
          balanceLabel={selectedWalletId ? tr('classPage.balanceOf', { name: `${walletName(selectedWalletId)}${selectedCaixinhaName ? ` · ${selectedCaixinhaName}` : ''}` }) : tr('classPage.totalOf', { cls: assetClassLabel(assetClass) })}
          balanceUSD={assetClass !== 'Crypto' && assetClass !== 'Land' && assetClass !== 'Debt' ? totalValue : undefined}
          balanceNative={selectedWalletId ? nativeAmount(totalValue, walletNativeCurrency(selectedWalletId)) : null}
          pnl={showPnL ? pnl : undefined}
          returns={isReturnClass && !returnsUnavailableForWallet ? returns : undefined}
          returnsLoading={isReturnClass && !returnsUnavailableForWallet && priceHistoryLoading && returns.length === 0}
          returnsTitle={`${tr('assets.overview.yearlyReturn')}${selectedWalletId ? ` — ${walletName(selectedWalletId)}` : ''}`}
          returnsNote={
            <>
              {selectedWalletId ? tr('classPage.walletOnly', { name: walletName(selectedWalletId) }) : tr('classPage.wholeClassBrokers', { cls: assetClassLabel(assetClass) })}
              {valuationSource === 'recorded'
                ? tr('classPage.fromRecorded')
                : tr('classPage.fromTransactions')}
              {tr('classPage.yearMeasured')}
              {valuationSource === 'holdings' && priceHistoryLoading && tr('classPage.stillLoading')}
              {valuationSource === 'holdings' && maxEstimatedShare > 0.005 && tr('classPage.unlisted', { pct: formatPercent(maxEstimatedShare, 0) })}.
            </>
          }
        />
      )}

      {/* One wallet's own return: annual (XIRR), holdings (TWR), value vs. money put in, and a plan.
          Not for Crypto, which has no per-wallet valuation history (see returnsUnavailableForWallet). */}
      {hasAnyHistory && !isComparisonView && selectedWalletId && isReturnClass && !returnsUnavailableForWallet && scopedTransactions.length > 0 && (
        <WalletReturnCard
          scopeKey={`${selectedWalletId}${selectedCaixinhaKey !== null ? `:${selectedCaixinhaKey}` : ''}`}
          label={`${walletName(selectedWalletId)}${selectedCaixinhaName ? ` · ${selectedCaixinhaName}` : ''}`}
          transactions={scopedTransactions}
          assets={assets}
          prices={priceLookup}
          today={getTodayISO()}
          nativeCurrency={walletNativeCurrency(selectedWalletId)}
          liveValueUSD={totalValue}
          liveFx={fxRates}
          loading={priceHistoryLoading}
        />
      )}

      {hasAnyHistory && !isComparisonView && brokerMarket && <MarketContextCard market={brokerMarket} />}

      {hasAnyHistory && !isComparisonView && hasCaixinhas && selectedWallet && (
        <CaixinhaBreakdown
          walletName={selectedWallet.name}
          rows={caixinhaRows}
          totalUSD={caixinhaTotalUSD}
          totalNative={nativeAmount(caixinhaTotalUSD, walletNativeCurrency(selectedWallet.id))}
          selectedKey={selectedCaixinhaKey}
          onSelect={(key) => setCaixinhaPick(key === null ? null : { walletId: selectedWallet.id, key })}
          onAdd={(name) => (addCaixinha(selectedWallet.id, name) ? null : tr('classPage.caixinhaExists', { wallet: selectedWallet.name, name: name.trim() }))}
          onMove={() => setMovingCaixinha(true)}
        />
      )}

      {!hasAnyHistory ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl">
          <EmptyState
            icon={ICONS[assetClass]}
            title={tr('classPage.noHoldings', { cls: assetClassLabel(assetClass) })}
            description={tr('classPage.noHoldingsHint')}
          />
        </div>
      ) : isComparisonView ? (
        <ComparisonView
          walletTabs={walletTabs}
          showCategories={showCategories}
          instrumentOf={instrumentOf}
          sectorOf={sectorOf}
          categoryOf={categoryOf}
          classTotal={assetClass === 'Crypto' ? liveCryptoTotal : undefined}
          allClassTransactions={allClassTransactions}
          assetClass={assetClass}
          trend={trend}
          trendIsStale={trendIsStale}
          lastRecordedDate={lastRecordedDate}
          volume={monthlyVolume(allClassTransactions)}
          closed={closed}
          assetSymbol={assetSymbol}
          walletName={walletName}
          costBreakdown={costBreakdown}
          onSelectWallet={setSelectedWalletId}
          dividendsFor={dividendsFor}
          avgDividendsFor={avgDividendsFor}
          interestSummaries={interestSummaries}
          interestMonths={interestMonths}
          hasDividendRows={hasDividendRows}
          allHoldings={showCategories ? allCategorisedHoldings : allCryptoHoldings}
          currencyExposure={cashCurrencyExposure}
          returns={returns}
          pnl={showPnL ? pnl : undefined}
          priceHistoryLoading={priceHistoryLoading}
          maxEstimatedShare={maxEstimatedShare}
          valuationSource={valuationSource}
        />
      ) : (
        <>
          {/* Trend is always whole-class history (from Snapshot totals), never
              per-wallet — showing it under a specific wallet tab would look
              like that wallet's own trend when it isn't, so it's "All"-only. */}
          <div className={`grid ${selectedWalletId ? 'md:grid-cols-2' : 'md:grid-cols-3'} gap-5 mb-5`}>
            <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-4">
              <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-200 mb-2">{tr('classPage.distribution')}</h2>
              <DistributionPieChart data={distribution} />
            </div>
            {!selectedWalletId ? (
              <div className="min-w-0 md:col-span-2 bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-4">
                <div className="flex items-center justify-between mb-2">
                  <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-200">{tr('classPage.valueFlow')}</h2>
                  <PeriodSelector value={trendPeriod} onChange={setTrendPeriod} />
                </div>
                <TrendVolumeChart trend={filteredTrend} volume={filterMonthsByPeriod(volume, trendPeriod)} />
                {trendIsStale && (
                  <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-1">
                    {tr('dashPage.stale', { date: formatDateShort(lastRecordedDate!) })}
                  </p>
                )}
              </div>
            ) : (
              <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-4">
                <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-200 mb-2">{tr('classPage.monthlyVolume')}</h2>
                <MonthlyVolumeChart data={volume} />
              </div>
            )}
          </div>

          <InterestCard
            summaries={interestSummaries}
            months={interestMonths}
            hasDividends={hasDividendRows}
            scopeLabel={selectedWalletId ? walletName(selectedWalletId) : tr('classPage.wholeClass', { cls: assetClassLabel(assetClass) })}
          />

          {cryptoDistribution && cryptoDistribution.categories.length > 0 && (
            <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-4 mb-5">
              <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-200 mb-2">{tr('classPage.byCategory')}</h2>
              <CryptoCategoryChart data={cryptoDistribution} />
            </div>
          )}

          {/* By sector — only for classes that are a genuine mix of sectors/
              mandates (see CATEGORISED_CLASSES); everything else already has
              a single-sector or no-sector holding list. */}
          {showCategories && sectorDistribution && sectorDistribution.sectors.length > 0 && (
            <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-4 mb-5">
              <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-200 mb-2">{tr('classPage.byTypeSector')}</h2>
              <InstrumentSectorChart data={sectorDistribution} />
            </div>
          )}

          {holdings.length > 0 && (
            <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl overflow-clip mb-5">
              {liveTrackedSymbols.size > 0 && (
                <div className="flex items-center justify-between px-4 py-2 border-b border-slate-100 dark:border-slate-800 text-[11px]">
                  <span className="flex items-center gap-1.5 text-slate-400 dark:text-slate-500">
                    {livePricesRefreshing ? (
                      <><RefreshCw size={11} className="animate-spin" /><span>{tr('classPage.updatingPrices')}</span></>
                    ) : shownStaleSymbols.size > 0 ? (
                      <span
                        className="flex items-center gap-1.5"
                        title={tr('classPage.staleTitle', { symbols: [...shownStaleSymbols].join(', ') })}
                      >
                        <WifiOff size={11} className="text-amber-400" />
                        <span className="text-amber-500 dark:text-amber-400">
                          {tr('classPage.staleCount', { n: shownStaleSymbols.size, of: holdings.filter((h) => liveTrackedSymbols.has(h.symbol)).length })}
                        </span>
                      </span>
                    ) : assetClass === 'Crypto' && pricesError === 'rate-limited' ? (
                      <><WifiOff size={11} className="text-amber-400" /><span className="text-amber-500 dark:text-amber-400">{tr('classPage.rateLimited')}</span></>
                    ) : pricesUpdatedAt ? (
                      <><Wifi size={11} className="text-emerald-500" /><span>{tr('classPage.liveAgo', { ago: timeAgo(pricesUpdatedAt) })}</span></>
                    ) : (
                      <><RefreshCw size={11} className="animate-spin" /><span>{tr('classPage.loadingPrices')}</span></>
                    )}
                  </span>
                  <button
                    onClick={refreshLivePrices}
                    disabled={livePricesRefreshing}
                    className="flex items-center gap-1 text-slate-500 dark:text-slate-400 hover:text-emerald-600 hover:dark:text-emerald-400 disabled:opacity-50 transition-colors"
                  >
                    <RefreshCw size={11} className={livePricesRefreshing ? 'animate-spin' : ''} />
                    {livePricesRefreshing ? tr('classPage.refreshing') : tr('classPage.refreshPrices')}
                  </button>
                </div>
              )}
              <div className="max-xl:overflow-x-auto">
              <table className="w-full text-sm border-separate border-spacing-0 [&_tbody_td]:border-b [&_tbody_td]:border-slate-100 dark:[&_tbody_td]:border-slate-800/60">
                <thead>
                  <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/50">
                    <th className="text-left px-4 py-2.5 text-xs text-slate-400 dark:text-slate-500 font-medium sticky top-0 z-10 bg-slate-50 dark:bg-slate-800 border-b border-slate-100 dark:border-slate-700">{tr('classPage.col.asset')}</th>
                    {showCategories && <th className="text-left px-3 py-2.5 text-xs text-slate-400 dark:text-slate-500 font-medium sticky top-0 z-10 bg-slate-50 dark:bg-slate-800 border-b border-slate-100 dark:border-slate-700">{tr('classPage.col.sector')}</th>}
                    {/* Sector and Wallet are mutually exclusive: categorised classes
                        (Stock/UA) group by instrument, everything else is better
                        told apart by where it is held. Keeping only one also leaves
                        the grouped-subtotal colSpans below untouched.
                        Wallet is also only shown in the "All" view — once a specific
                        wallet tab is selected, every row is that wallet by definition,
                        so repeating its name on every line is pure noise. */}
                    {!showCategories && !selectedWalletId && <th className="text-left px-3 py-2.5 text-xs text-slate-400 dark:text-slate-500 font-medium sticky top-0 z-10 bg-slate-50 dark:bg-slate-800 border-b border-slate-100 dark:border-slate-700">{tr('classPage.col.wallet')}</th>}
                    <th className="text-right px-3 py-2.5 text-xs text-slate-400 dark:text-slate-500 font-medium sticky top-0 z-10 bg-slate-50 dark:bg-slate-800 border-b border-slate-100 dark:border-slate-700">{tr('classPage.col.quantity')}</th>
                    <th className="text-right px-3 py-2.5 text-xs text-slate-400 dark:text-slate-500 font-medium sticky top-0 z-10 bg-slate-50 dark:bg-slate-800 border-b border-slate-100 dark:border-slate-700">{tr('classPage.col.avgBuy')}</th>
                    <th className="text-right px-3 py-2.5 text-xs text-slate-400 dark:text-slate-500 font-medium sticky top-0 z-10 bg-slate-50 dark:bg-slate-800 border-b border-slate-100 dark:border-slate-700">
                      {assetClass === 'Crypto' ? tr('classPage.col.livePrice') : tr('classPage.col.currentPrice')}
                    </th>
                    <th className="text-right px-3 py-2.5 text-xs text-slate-400 dark:text-slate-500 font-medium sticky top-0 z-10 bg-slate-50 dark:bg-slate-800 border-b border-slate-100 dark:border-slate-700">{tr('classPage.col.invested')}</th>
                    <th className="text-right px-3 py-2.5 text-xs text-slate-400 dark:text-slate-500 font-medium sticky top-0 z-10 bg-slate-50 dark:bg-slate-800 border-b border-slate-100 dark:border-slate-700">{tr('classPage.col.value')}</th>
                    <th className="text-right px-3 py-2.5 text-xs text-slate-400 dark:text-slate-500 font-medium sticky top-0 z-10 bg-slate-50 dark:bg-slate-800 border-b border-slate-100 dark:border-slate-700">{tr('classPage.col.alloc')}</th>
                    <th className="text-right px-3 py-2.5 text-xs text-slate-400 dark:text-slate-500 font-medium sticky top-0 z-10 bg-slate-50 dark:bg-slate-800 border-b border-slate-100 dark:border-slate-700">{tr('classPage.col.dividends')}</th>
<th className="text-right px-3 py-2.5 text-xs text-slate-400 dark:text-slate-500 font-medium sticky top-0 z-10 bg-slate-50 dark:bg-slate-800 border-b border-slate-100 dark:border-slate-700">{tr('classPage.col.avgDiv')}</th>
                    <th className="text-right px-4 py-2.5 text-xs text-slate-400 dark:text-slate-500 font-medium sticky top-0 z-10 bg-slate-50 dark:bg-slate-800 border-b border-slate-100 dark:border-slate-700">{tr('classPage.col.pnl')}</th>
                  </tr>
                </thead>
                <tbody>
                  {(() => {
                    const sorted = [...holdings].sort((a, b) => b.currentValue - a.currentValue);
                    const altcoins = assetClass === 'Crypto' ? sorted.filter(h => !STABLECOIN_SYMBOLS.has(h.symbol)) : sorted;
                    const stables = assetClass === 'Crypto' ? sorted.filter(h => STABLECOIN_SYMBOLS.has(h.symbol)) : [];

                    const renderRow = (h: AssetHolding) => (
                      <tr key={h.assetId} className="border-b border-slate-50 dark:border-slate-800/60">
                        <td className="px-4 py-2.5 font-medium">
                          <Link to={`/asset/${h.assetId}`} className="flex items-center gap-2 text-slate-700 dark:text-slate-200 hover:text-emerald-600 hover:dark:text-emerald-400 transition-colors">
                            <CoinIcon symbol={h.symbol} />
                            <span>
                              {h.symbol}
                              {assetClass === 'Crypto' && (
                                <span className="block text-[10px] font-normal text-slate-400 dark:text-slate-500">{cryptoCategoryLabel(categoryOf(h.assetId))}</span>
                              )}
                            </span>
                          </Link>
                        </td>
                        {showCategories && (
                          <td className="px-3 py-2.5 text-slate-500 dark:text-slate-400">{(() => { const s = sectorOf(h.assetId); return s ? sectorLabel(s) : '—'; })()}</td>
                        )}
                        {!showCategories && !selectedWalletId && (() => {
                          const held = walletsByAsset.get(h.assetId) ?? [];
                          return (
                            <td className="px-3 py-2.5 text-slate-500 dark:text-slate-400 whitespace-nowrap">
                              {held.length === 0 ? '—' : (
                                <span title={held.map((w) => `${w.name}: ${formatQuantity(w.quantity)}`).join('\n')}>
                                  {held[0].name}
                                  {held.length > 1 && (
                                    <span className="ml-1 text-[10px] text-slate-400 dark:text-slate-500">+{held.length - 1}</span>
                                  )}
                                </span>
                              )}
                            </td>
                          );
                        })()}
                        <td className="px-3 py-2.5 text-right text-slate-600 dark:text-slate-300">{formatQuantity(h.quantity, isMoneyLike(h.symbol) ? 2 : undefined)}</td>
                        <td className="px-3 py-2.5 text-right text-slate-500 dark:text-slate-400">{h.avgBuyPrice > 0 ? formatUSD(h.avgBuyPrice) : '—'}</td>
                        <td className="px-3 py-2.5 text-right text-slate-500 dark:text-slate-400">
                          {h.hasPriceData ? (
                            <span className="inline-flex items-center gap-1.5 justify-end">
                              {formatUSD(h.currentPrice)}
                              {shownStaleSymbols.has(h.symbol) && (
                                <span title={tr('classPage.lastKnownTitle')} className="w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0" />
                              )}
                            </span>
                          ) : '—'}
                        </td>
                        <td className="px-3 py-2.5 text-right text-slate-500 dark:text-slate-400">{h.costBasis > 0 ? formatUSD(h.costBasis) : '—'}</td>
                        <td className="px-3 py-2.5 text-right font-bold text-slate-900 dark:text-white">{formatUSD(h.currentValue)}</td>
                        <td className="px-3 py-2.5 text-right text-slate-500 dark:text-slate-400">{totalValue > 0 ? formatPercent(h.currentValue / totalValue) : '—'}</td>
                        <DividendsCell total={dividendsFor(h.assetId)} />
                        <AvgDividendsCell avg={avgDividendsFor(h.assetId)} />
                        <PnLCell holding={h} dividends={dividendsFor(h.assetId)} />
                      </tr>
                    );

                    // Stocks/FIIs/ETFs/bonds sitting in one flat list hides the
                    // shape of the portfolio — group them so "what's a FII and
                    // what's a share" is answerable at a glance, with each
                    // group's own subtotal and share of the wallet.
                    if (showCategories) {
                      // Columns the group label swallows, i.e. everything left of
                      // Value: Asset, [Sector], [Wallet], Quantity, Avg buy price,
                      // Current price. Derived rather than hard-coded — it was a
                      // literal 4, one short of the row's real width, which put the
                      // subtotal under "Current price" and its share under "Value".
                      // Adding the Dividends column later shifted nothing; the row
                      // had simply always been a column behind.
                      const labelSpan =
                        1 + (showCategories ? 1 : 0) + (!showCategories && !selectedWalletId ? 1 : 0) + 3;
                      const groups = INSTRUMENT_ORDER
                        .map((type) => ({ type, rows: sorted.filter((h) => instrumentOf(h.assetId) === type) }))
                        .filter((g) => g.rows.length > 0);
                      if (groups.length < 2) return <>{sorted.map(renderRow)}</>;
                      return (
                        <>
                          {groups.map((g) => {
                            const subtotal = g.rows.reduce((s, h) => s + h.currentValue, 0);
                            return (
                              <Fragment key={g.type}>
                                <tr className="bg-slate-50/70 dark:bg-slate-800/40">
                                  <td colSpan={labelSpan} className="px-4 py-1.5 text-[10px] font-semibold text-slate-400 dark:text-slate-500 uppercase tracking-wider">
                                    {INSTRUMENT_LABELS[g.type]} · {g.rows.length}
                                  </td>
                                  <td className="px-3 py-1.5 text-right text-[11px] text-slate-400 dark:text-slate-500">{(() => { const inv = g.rows.reduce((a, h) => a + h.costBasis, 0); return inv > 0 ? formatUSD(inv) : ''; })()}</td>
                                  <td className="px-3 py-1.5 text-right text-[11px] font-semibold text-slate-500 dark:text-slate-400">{formatUSD(subtotal)}</td>
                                  <td className="px-3 py-1.5 text-right text-[11px] text-slate-400 dark:text-slate-500">{totalValue > 0 ? formatPercent(subtotal / totalValue) : ''}</td>
                                  <td className="px-3 py-1.5 text-right text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                                    {(() => {
                                      const divs = g.rows.reduce((acc, h) => acc + dividendsFor(h.assetId), 0);
                                      return divs > 0 ? formatUSD(divs) : '';
                                    })()}
                                  </td>
                                  <td className="px-3 py-1.5 text-right text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                                    {(() => {
                                      const avg = g.rows.reduce((acc, h) => acc + avgDividendsFor(h.assetId), 0);
                                      return avg > 0 ? formatUSD(avg) : '';
                                    })()}
                                  </td>
                                  <td className="px-4 py-1.5" />
                                </tr>
                                {g.rows.map(renderRow)}
                              </Fragment>
                            );
                          })}
                        </>
                      );
                    }

                    return (
                      <>
                        {altcoins.map(renderRow)}
                        {stables.length > 0 && (
                          <>
                            {altcoins.length > 0 && (
                              <tr className="bg-slate-50/70 dark:bg-slate-800/40">
                                {/* Asset, Quantity, Avg buy price, Live price, Invested, Value, Alloc,
                                    Dividends, Avg div / mo, P&L — plus Wallet, but only in the "All" view
                                    (see the header above). */}
                                <td colSpan={selectedWalletId ? 10 : 11} className="px-4 py-1.5 text-[10px] font-semibold text-slate-400 dark:text-slate-500 uppercase tracking-wider">
                                  {tr('classPage.stablecoins')}
                                </td>
                              </tr>
                            )}
                            {stables.map(renderRow)}
                          </>
                        )}
                      </>
                    );
                  })()}
                </tbody>
              </table>
              </div>
              {assetClass === 'Crypto'
                ? holdings.some((h) => !h.hasPriceData) && (
                    <p className="px-4 py-2 text-[11px] text-slate-400 dark:text-slate-500 border-t border-slate-50 dark:border-slate-800/60">
                      {tr('classPage.noLivePrice')}
                    </p>
                  )
                : holdings.some((h) => !h.hasPriceData && h.costBasis > 0) && (
                    <p className="px-4 py-2 text-[11px] text-slate-400 dark:text-slate-500 border-t border-slate-50 dark:border-slate-800/60">
                      {tr('classPage.noPricePnl')}
                    </p>
                  )}
            </div>
          )}

          {assetClass === 'Crypto' && holdings.filter((h) => h.costBasis > 0).length > 0 && (
            <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-4 mt-5">
              <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-200 mb-3">{tr('classPage.pnlPerCoin')}</h2>
              <CryptoProfitsChart holdings={holdings.filter((h) => !STABLECOIN_SYMBOLS.has(h.symbol))} />
            </div>
          )}

          <ClosedPositionsTable closed={closed} />

          <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800">
              <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-200">{tr('classPage.recent')}</h2>
            </div>
            <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/50">
                  <th className="text-left px-4 py-2 text-xs text-slate-400 dark:text-slate-500 font-medium">{tr('classPage.col.date')}</th>
                  <th className="text-left px-3 py-2 text-xs text-slate-400 dark:text-slate-500 font-medium">{tr('classPage.col.type')}</th>
                  <th className="text-left px-3 py-2 text-xs text-slate-400 dark:text-slate-500 font-medium">{tr('classPage.col.broker')}</th>
                  <th className="text-left px-3 py-2 text-xs text-slate-400 dark:text-slate-500 font-medium">{tr('classPage.col.asset')}</th>
                  <th className="text-right px-3 py-2 text-xs text-slate-400 dark:text-slate-500 font-medium">{tr('classPage.col.qty')}</th>
                  <th className="text-right px-3 py-2 text-xs text-slate-400 dark:text-slate-500 font-medium">{tr('classPage.col.costUnit')}</th>
                  <th className="text-right px-3 py-2 text-xs text-slate-400 dark:text-slate-500 font-medium">{tr('classPage.col.totalCost')}</th>
                  <th className="text-right px-3 py-2 text-xs text-slate-400 dark:text-slate-500 font-medium">{tr('classPage.col.commission')}</th>
                  <th className="text-left px-3 py-2 text-xs text-slate-400 dark:text-slate-500 font-medium">{tr('classPage.col.note')}</th>
                  <th className="px-4 py-2" />
                </tr>
              </thead>
              <tbody>
                {withGroupMeta(classTransactions).map(({ t, isLinked, isGroupEnd }, i, rows) => {
                  const cost = costBreakdown(t);
                  const month = monthKey(t.date);
                  const startsMonth = i === 0 || monthKey(rows[i - 1].t.date) !== month;
                  return (
                  <Fragment key={t.id}>
                  {startsMonth && <MonthRow month={month} count={monthCounts.get(month) ?? 0} colSpan={10} />}
                  <tr
                    className={`${isGroupEnd ? 'border-b border-slate-50 dark:border-slate-800/60' : 'border-b-0'} last:border-0 group ${isLinked ? 'border-l-2 border-l-emerald-300 dark:border-l-emerald-600/70' : 'border-l-2 border-l-transparent'}`}
                  >
                    <td className="px-4 py-2 text-slate-500 dark:text-slate-400">{formatDateShort(t.date)}</td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      {t.note?.startsWith('Auto:') && (
                        <span title={tr('classPage.autoLeg')}>
                          <Link2 size={11} className="inline-block mr-1 mb-0.5 text-emerald-500/70 dark:text-emerald-400/70" />
                        </span>
                      )}
                      <span className={`text-xs font-medium px-1.5 py-0.5 rounded-full ${transactionTypeBadgeClasses(t.transactionType)}`}>
                        {txTypeLabel(t.transactionType)}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-slate-500 dark:text-slate-400">{walletLabel(t, wallets)}</td>
                    <td className="px-3 py-2 font-medium">
                      <Link to={`/asset/${t.assetId}`} className="text-slate-700 dark:text-slate-200 hover:text-emerald-600 hover:dark:text-emerald-400 transition-colors">
                        {assetSymbol(t)}
                      </Link>
                    </td>
                    <td className="px-3 py-2 text-right text-slate-600 dark:text-slate-300">{formatQuantity(t.amount)}</td>
                    <CostPerUnitCell cost={cost} />
                    <TotalCostCell cost={cost} transaction={t} />
                    <td className="px-3 py-2 text-right text-slate-500 dark:text-slate-400">{cost && cost.commission > 0 ? formatCurrency(cost.commission, cost.currency) : '—'}</td>
                    <NoteCell note={t.note} />
                    <td className="px-4 py-2 text-right">
                      <div className="flex items-center justify-end gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                        <button
                          onClick={() => setEditingTransaction(t)}
                          className="p-1.5 text-slate-400 dark:text-slate-500 hover:text-slate-700 hover:dark:text-slate-200 rounded-lg hover:bg-slate-100 hover:dark:bg-slate-800"
                          title={tr('common.edit')}
                        >
                          <Pencil size={13} />
                        </button>
                        <button
                          onClick={() => {
                            if (!confirm(tr('assetPage.confirmDelete', { type: txTypeLabel(t.transactionType), qty: formatQuantity(t.amount), symbol: assetSymbol(t), linked: linkedRowsNote(t.id) }))) return;
                            deleteTransactionWithLinked(t.id);
                          }}
                          className="p-1.5 text-slate-400 dark:text-slate-500 hover:text-red-600 hover:dark:text-red-400 rounded-lg hover:bg-slate-100 hover:dark:bg-slate-800"
                          title={tr('common.delete')}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </td>
                  </tr>
                  </Fragment>
                  );
                })}
              </tbody>
            </table>
            </div>
            {recentCount < recentTransactionsAll.length && (
              <button
                onClick={() => setRecentCount((c) => c + RECENT_PAGE_SIZE)}
                className="w-full py-2.5 text-xs font-medium text-slate-500 dark:text-slate-400 hover:bg-slate-50 hover:dark:bg-slate-800/50 border-t border-slate-100 dark:border-slate-800 transition-colors"
              >
                {tr('classPage.showMore', { count: recentTransactionsAll.length - recentCount })}
              </button>
            )}
          </div>
        </>
      )}

      {showForm && (
        <TransactionForm
          defaultAssetClass={assetClass}
          defaultWalletId={selectedWalletId ?? undefined}
          defaultCaixinhaId={selectedCaixinhaKey || undefined}
          onSave={(data) => addTransaction(data)}
          onClose={() => setShowForm(false)}
        />
      )}
      {movingCaixinha && selectedWallet && (
        <MoveCaixinhaForm
          wallet={selectedWallet}
          assetClass={assetClass}
          walletTxns={allClassTransactions.filter((t) => t.walletId === selectedWallet.id)}
          defaultFromKey={selectedCaixinhaKey ?? undefined}
          onClose={() => setMovingCaixinha(false)}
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

      {/* Land payment modal */}
      {assetClass === 'Land' && showLandPayment && (
        <div
          className="fixed inset-0 bg-black/40 flex items-center justify-center p-4 z-50"
          onClick={() => setShowLandPayment(false)}
        >
          <div
            className="bg-white dark:bg-slate-900 rounded-2xl p-6 w-80 max-w-full max-h-[90vh] overflow-y-auto shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-base font-semibold text-slate-800 dark:text-slate-100 mb-4">
              {tr('classPage.addLandPayment')}
            </h2>

            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
              {tr('classPage.col.date')}
            </label>
            <input
              type="date"
              value={landPaymentDate}
              onChange={(e) => setLandPaymentDate(e.target.value)}
              className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-800 dark:text-slate-100 bg-white dark:bg-slate-800 mb-4 outline-none focus:ring-2 focus:ring-emerald-500/40"
            />

            <div className="bg-slate-50 dark:bg-slate-800 rounded-xl p-4 mb-5">
              {rateLoading ? (
                <div className="flex items-center gap-2 text-sm text-slate-400 dark:text-slate-500">
                  <RefreshCw size={13} className="animate-spin" />
                  {tr('classPage.fetchingRate')}
                </div>
              ) : rateError ? (
                <div className="text-sm text-red-500 dark:text-red-400">
                  {tr('classPage.rateFailed')}
                </div>
              ) : brlRate ? (
                <>
                  <div className="text-2xl font-bold text-slate-800 dark:text-slate-100 mb-1">
                    {formatUSD(500 / brlRate)}
                  </div>
                  <div className="text-xs text-slate-400 dark:text-slate-500">
                    500 BRL · 1 USD = {brlRate.toFixed(4)} BRL {/* i18n-ignore */}
                  </div>
                  <div className="text-xs text-slate-400 dark:text-slate-500 mt-0.5">
                    {tr('classPage.ofLand', { pct: `+${(500 / LAND_TOTAL_BRL * 100).toFixed(4)}%` })}
                  </div>
                </>
              ) : null}
            </div>

            <div className="flex gap-2 justify-end">
              <button
                onClick={() => setShowLandPayment(false)}
                className="px-3 py-1.5 text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-colors"
              >
                {tr('common.cancel')}
              </button>
              <button
                onClick={saveLandPayment}
                disabled={!brlRate || rateLoading}
                className="px-4 py-1.5 text-sm font-medium bg-emerald-600 text-white rounded-xl hover:bg-emerald-700 disabled:opacity-40 transition-colors"
              >
                {tr('classPage.addPayment')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Broker comparison view ──────────────────────────────────────────────────

interface ComparisonViewProps {
  walletTabs: { id: string; name: string; value: number; hidden?: boolean; nativeCurrency?: string | null }[];
  /** Switches the page to one wallet's tab — the wallet-distribution slices link through this. */
  onSelectWallet: (walletId: string) => void;
  /** Dividends received per paying asset, USD, across every wallet in the class. */
  dividendsFor: (assetId: string) => number;
  /** Average dividends per month per paying asset, USD — same scope as `dividendsFor`. */
  avgDividendsFor: (assetId: string) => number;
  interestSummaries: WalletInterestSummary[];
  interestMonths: InterestMonthPoint[];
  hasDividendRows: boolean;
  showCategories: boolean;
  instrumentOf: (assetId: string) => InstrumentType | null;
  sectorOf: (assetId: string) => string | undefined;
  categoryOf: (assetId: string) => string;
  /** Whole-class total when it is computed once elsewhere (Crypto), so this card and the banner above can never differ by a cent. */
  classTotal?: number;
  allClassTransactions: Transaction[];
  assetClass: AssetClass;
  trend: ClassTrendPoint[];
  trendIsStale: boolean;
  lastRecordedDate: string | null;
  volume: ReturnType<typeof import('../selectors/transactionSelectors').monthlyVolume>;
  closed: ReturnType<typeof closedPositions>;
  assetSymbol: (t: Transaction) => string;
  walletName: (id: string) => string;
  costBreakdown: (t: Transaction) => CostBreakdown | null;
  allHoldings: AssetHolding[];
  /** Cash only: the whole class split by currency (empty elsewhere). */
  currencyExposure: CurrencyExposure[];
  returns: YearlyReturn[];
  pnl?: ClassPnL;
  priceHistoryLoading: boolean;
  maxEstimatedShare: number;
  valuationSource: 'recorded' | 'holdings';
}

function ComparisonView({
  walletTabs,
  onSelectWallet,
  dividendsFor,
  avgDividendsFor,
  interestSummaries,
  interestMonths,
  hasDividendRows,
  showCategories,
  instrumentOf,
  sectorOf,
  categoryOf,
  classTotal,
  allClassTransactions,
  assetClass,
  trend,
  trendIsStale,
  lastRecordedDate,
  volume,
  closed,
  assetSymbol,
  walletName,
  costBreakdown,
  allHoldings,
  currencyExposure: currencySplit,
  returns,
  pnl,
  priceHistoryLoading,
  maxEstimatedShare,
  valuationSource,
}: ComparisonViewProps) {
  const { updateTransaction, deleteTransactionWithLinked } = useTransactionStore();
  const wallets = useWalletStore((s) => s.wallets);
  const [editingTransaction, setEditingTransaction] = useState<Transaction | undefined>();
  const [trendPeriod, setTrendPeriod] = useState<Period>('all');
  const [recentCount, setRecentCount] = useState(RECENT_PAGE_SIZE);
  // Plain expression, not useMemo: `trend` is rebuilt every render (it
  // carries a live point for today), so a manual memo on it could never hit —
  // and the filter is a single cheap pass.
  const filteredTrend = filterByPeriod(trend, trendPeriod);
  const sectorDistribution = showCategories ? distributionByInstrumentAndSector(allHoldings, instrumentOf, sectorOf) : null;
  const isCrypto = assetClass === 'Crypto';
  const cryptoDistribution = isCrypto ? distributionByCategoryAndAsset(allHoldings, categoryOf) : null;
  const [showAllWallets, setShowAllWallets] = useState(false);

  // Which wallets hold each asset (largest first) — the chips under a coin's name.
  const walletsByAsset = useMemo(() => {
    const byAsset = new Map<string, { id: string; name: string; quantity: number }[]>();
    for (const t of allClassTransactions) {
      const qty = signedQuantity(t);
      if (qty === 0) continue;
      const list = byAsset.get(t.assetId) ?? [];
      const existing = list.find((w) => w.id === t.walletId);
      if (existing) existing.quantity += qty;
      else list.push({ id: t.walletId, name: walletName(t.walletId), quantity: qty });
      byAsset.set(t.assetId, list);
    }
    for (const [id, list] of byAsset) {
      byAsset.set(id, list.filter((w) => Math.abs(w.quantity) > 0.00001).sort((a, b) => b.quantity - a.quantity));
    }
    return byAsset;
  }, [allClassTransactions, walletName]);

  // Every type, NOT just Buy/Sell. A class like Cash rarely has Buy/Sell at
  // all, so filtering to only those made this section show whatever old
  // currency-exchange trade happened to be last, even when there's much more
  // recent Deposit/Withdraw activity to show. `Comission` used to be excluded
  // too — see the single-wallet view's own copy of this list for why it no
  // longer is.
  const recentTransactionsAll = groupLinkedTransactions(sortByEntryDesc(allClassTransactions));
  const recentTrades = recentTransactionsAll.slice(0, recentCount);
  const monthCounts = countByMonth(recentTransactionsAll);

  // Summary: total across every visible wallet + a by-wallet breakdown, so
  // there's an at-a-glance answer to "how much do I have and where" before
  // scanning the individual cards below.
  const grandTotal = walletTabs.reduce((s, w) => s + w.value, 0);
  // `id` rides along so each slice can take its wallet's own colour (the same
  // one the tab pills and Log badges use) and link back to that wallet's tab.
  const walletDistribution = walletTabs
    .filter((w) => Math.abs(w.value) > 0.01)
    .map((w) => ({ id: w.id, symbol: w.name, value: w.value }))
    .sort((a, b) => b.value - a.value);

  // Top 10 coins by value, the long tail folded into one "Other" slice (labelled with how many it holds).
  const assetAllocation = distributionWithinClass(allHoldings, 10);

  const walletCard = walletDistribution.length > 0 ? (
    <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-4 mb-5">
            <div className="flex items-baseline justify-between mb-3">
              <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-200">{tr('classPage.byWallet')}</h2>
              <span className="text-[11px] text-slate-400 dark:text-slate-500">{tr('classPage.walletsClick', { count: walletDistribution.length })}</span>
            </div>
            {/* One stacked bar for the whole split, then the detail rows underneath. */}
            <div className="flex h-2 rounded-full overflow-hidden bg-slate-100 dark:bg-slate-800 mb-3 gap-px">
              {walletDistribution.map((w) => (
                <button
                  key={w.id}
                  onClick={() => onSelectWallet(w.id)}
                  title={`${w.symbol} · ${formatPercent(w.value / grandTotal)}`}
                  className="h-full hover:brightness-125 transition"
                  style={{ width: `${(w.value / grandTotal) * 100}%`, backgroundColor: walletColor(w.id) }}
                />
              ))}
            </div>
            <ul className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2">
              {(showAllWallets ? walletDistribution : walletDistribution.slice(0, WALLET_ROWS)).map((w) => (
                <li key={w.id}>
                  <button
                    onClick={() => onSelectWallet(w.id)}
                    className="w-full flex items-center gap-3 rounded-xl px-3 py-2 text-left bg-slate-50 dark:bg-slate-800/40 hover:bg-slate-100 hover:dark:bg-slate-800 transition-colors"
                  >
                    <span className="w-2.5 h-8 rounded-full shrink-0" style={{ backgroundColor: walletColor(w.id) }} />
                    <span className="flex-1 min-w-0">
                      <span className="block text-sm font-semibold text-slate-700 dark:text-slate-200 truncate">{w.symbol}</span>
                      <span className="block text-[11px] text-slate-400 dark:text-slate-500 tabular-nums">{tr('dash.ofParent', { pct: formatPercent(w.value / grandTotal), parent: assetClassLabel(assetClass) })}</span>
                    </span>
                    <span className="text-sm font-bold text-slate-800 dark:text-slate-100 tabular-nums">{formatUSD(w.value)}</span>
                  </button>
                </li>
              ))}
            </ul>
            {walletDistribution.length > WALLET_ROWS && (
              <button
                onClick={() => setShowAllWallets((v) => !v)}
                className="mt-2 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-emerald-600 hover:dark:text-emerald-400 transition-colors"
              >
                {showAllWallets ? tr('classPage.showFewer') : tr('classPage.showAllWallets', { count: walletDistribution.length })}
              </button>
            )}
          </div>
  ) : null;

  return (
    <>
      <ClassOverviewCard
        balanceLabel={tr('classPage.totalOf', { cls: assetClassLabel(assetClass) })}
        balanceUSD={classTotal ?? grandTotal}
        pnl={pnl}
        returns={returns}
        returnsLoading={priceHistoryLoading && returns.length === 0}
        returnsNote={
          <>
            {tr('classPage.wholeClassBrokers', { cls: assetClassLabel(assetClass) })}
            {valuationSource === 'recorded'
              ? tr('classPage.fromRecorded')
              : tr('classPage.fromTransactions')}
            {tr('classPage.yearMeasured')}
            {valuationSource === 'holdings' && priceHistoryLoading && tr('classPage.stillLoading')}
            {valuationSource === 'holdings' && maxEstimatedShare > 0.005 && tr('classPage.unlisted', { pct: formatPercent(maxEstimatedShare, 0) })}.
          </>
        }
      />

      {!isCrypto && walletCard}

      <CurrencyExposureCard data={currencySplit} />

      {/* Charts */}
      <div className={`grid ${isCrypto ? 'md:grid-cols-3' : ''} gap-5 mb-5`}>
        {isCrypto && (
          <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-4">
            <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-200 mb-2">{tr('classPage.allocation')}</h2>
            <DistributionPieChart data={assetAllocation} />
          </div>
        )}
        <div className={`${isCrypto ? 'md:col-span-2' : ''} min-w-0 bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-4`}>
          <div className="flex items-center justify-between mb-2">
            <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-200">{tr('classPage.valueFlow')}</h2>
            <PeriodSelector value={trendPeriod} onChange={setTrendPeriod} />
          </div>
          <TrendVolumeChart trend={filteredTrend} volume={filterMonthsByPeriod(volume, trendPeriod)} />
          {trendIsStale && (
            <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-1">
              {tr('dashPage.stale', { date: formatDateShort(lastRecordedDate!) })}
            </p>
          )}
        </div>
      </div>

      <InterestCard summaries={interestSummaries} months={interestMonths} scopeLabel={tr('classPage.allWallets', { cls: assetClassLabel(assetClass) })} hasDividends={hasDividendRows} />

      {cryptoDistribution && cryptoDistribution.categories.length > 0 && (
        <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-4 mb-5">
          <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-200 mb-2">{tr('classPage.byCategory')}</h2>
          <CryptoCategoryChart data={cryptoDistribution} />
        </div>
      )}

      {/* By sector — across every wallet holding this class, same
          CATEGORISED_CLASSES gate as the single-wallet view. */}
      {showCategories && sectorDistribution && sectorDistribution.sectors.length > 0 && (
        <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-4 mb-5">
          <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-200 mb-2">{tr('classPage.byTypeSector')}</h2>
          <InstrumentSectorChart data={sectorDistribution} />
        </div>
      )}

      {assetClass === 'Crypto' && allHoldings.filter((h) => h.costBasis > 0 && !STABLECOIN_SYMBOLS.has(h.symbol)).length > 0 && (
        <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-4 mb-5">
          <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-200 mb-3">{tr('classPage.pnlPerCoin')}</h2>
          <CryptoProfitsChart holdings={allHoldings.filter((h) => !STABLECOIN_SYMBOLS.has(h.symbol))} />
        </div>
      )}

      {isCrypto && allHoldings.length > 0 && (() => {
        const sorted = [...allHoldings].sort((a, b) => b.currentValue - a.currentValue);
        const totalValue = sorted.reduce((s, h) => s + h.currentValue, 0);
        const coins = sorted.filter((h) => !STABLECOIN_SYMBOLS.has(h.symbol));
        const stables = sorted.filter((h) => STABLECOIN_SYMBOLS.has(h.symbol));
        const th = 'text-right px-3 py-2.5 text-xs text-slate-400 dark:text-slate-500 font-medium';
        const renderRow = (h: AssetHolding) => {
          const heldIn = walletsByAsset.get(h.assetId) ?? [];
          return (
            <tr key={h.assetId} className="border-b border-slate-50 dark:border-slate-800/60 last:border-0">
              <td className="px-4 py-2 font-medium">
                <Link to={`/asset/${h.assetId}`} className="flex items-center gap-2 text-slate-700 dark:text-slate-200 hover:text-emerald-600 hover:dark:text-emerald-400 transition-colors">
                  <CoinIcon symbol={h.symbol} size={16} />
                  <div>
                    <div>{h.symbol}</div>
                    <div className="text-[10px] font-normal text-slate-400 dark:text-slate-500">{cryptoCategoryLabel(categoryOf(h.assetId))}</div>
                    {heldIn.length > 0 && (
                      <div className="flex items-center gap-1.5 mt-0.5">
                        {heldIn.slice(0, 3).map((w) => (
                          <span key={w.id} className="flex items-center gap-0.5 text-[10px] text-slate-400 dark:text-slate-500">
                            <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: walletColor(w.id) }} />
                            {w.name}
                          </span>
                        ))}
                        {heldIn.length > 3 && <span className="text-[10px] text-slate-400 dark:text-slate-500">+{heldIn.length - 3}</span>}
                      </div>
                    )}
                  </div>
                </Link>
              </td>
              <td className="px-3 py-2 text-right text-slate-600 dark:text-slate-300">{formatQuantity(h.quantity, isMoneyLike(h.symbol) ? 2 : undefined)}</td>
              <td className="px-3 py-2 text-right text-slate-500 dark:text-slate-400">{h.avgBuyPrice > 0 ? formatUSD(h.avgBuyPrice) : '—'}</td>
              <td className="px-3 py-2 text-right text-slate-500 dark:text-slate-400">{h.hasPriceData ? formatUSD(h.currentPrice) : '—'}</td>
              <td className="px-3 py-2 text-right text-slate-500 dark:text-slate-400">{h.costBasis > 0 ? formatUSD(h.costBasis) : '—'}</td>
              <td className="px-3 py-2 text-right font-bold text-slate-900 dark:text-white">{formatUSD(h.currentValue)}</td>
              <td className="px-3 py-2 text-right text-slate-500 dark:text-slate-400">{totalValue > 0 ? formatPercent(h.currentValue / totalValue) : '—'}</td>
              <DividendsCell total={dividendsFor(h.assetId)} />
              <AvgDividendsCell avg={avgDividendsFor(h.assetId)} />
              <PnLCell holding={h} dividends={dividendsFor(h.assetId)} />
            </tr>
          );
        };
        return (
          <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl overflow-clip mb-5">
            <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-baseline justify-between">
              <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-200">{tr('classPage.positions')}</h2>
              <span className="text-[11px] text-slate-400 dark:text-slate-500">{tr('classPage.largestFirst', { count: sorted.length })}</span>
            </div>
            <div className="max-xl:overflow-x-auto">
              <table className="w-full text-sm border-separate border-spacing-0 [&_tbody_td]:border-b [&_tbody_td]:border-slate-100 dark:[&_tbody_td]:border-slate-800/60">
                <thead>
                  <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/50">
                    <th className="text-left px-4 py-2.5 text-xs text-slate-400 dark:text-slate-500 font-medium sticky top-0 z-10 bg-slate-50 dark:bg-slate-800 border-b border-slate-100 dark:border-slate-700">{tr('classPage.col.asset')}</th>
                    <th className={th + ' sticky top-0 z-10 bg-slate-50 dark:bg-slate-800 border-b border-slate-100 dark:border-slate-700'}>{tr('classPage.col.quantity')}</th>
                    <th className={th + ' sticky top-0 z-10 bg-slate-50 dark:bg-slate-800 border-b border-slate-100 dark:border-slate-700'}>{tr('classPage.col.avgBuy')}</th>
                    <th className={th + ' sticky top-0 z-10 bg-slate-50 dark:bg-slate-800 border-b border-slate-100 dark:border-slate-700'}>{tr('classPage.col.livePrice')}</th>
                    <th className={th + ' sticky top-0 z-10 bg-slate-50 dark:bg-slate-800 border-b border-slate-100 dark:border-slate-700'}>{tr('classPage.col.invested')}</th>
                    <th className={th + ' sticky top-0 z-10 bg-slate-50 dark:bg-slate-800 border-b border-slate-100 dark:border-slate-700'}>{tr('classPage.col.value')}</th>
                    <th className={th + ' sticky top-0 z-10 bg-slate-50 dark:bg-slate-800 border-b border-slate-100 dark:border-slate-700'}>{tr('classPage.col.alloc')}</th>
                    <th className={th + ' sticky top-0 z-10 bg-slate-50 dark:bg-slate-800 border-b border-slate-100 dark:border-slate-700'}>{tr('classPage.col.dividends')}</th>
<th className={th + ' sticky top-0 z-10 bg-slate-50 dark:bg-slate-800 border-b border-slate-100 dark:border-slate-700'}>{tr('classPage.col.avgDiv')}</th>
                    <th className="text-right px-4 py-2.5 text-xs text-slate-400 dark:text-slate-500 font-medium sticky top-0 z-10 bg-slate-50 dark:bg-slate-800 border-b border-slate-100 dark:border-slate-700">{tr('classPage.col.pnl')}</th>
                  </tr>
                </thead>
                <tbody>
                  {coins.map(renderRow)}
                  {stables.length > 0 && (
                    <>
                      {coins.length > 0 && (
                        <tr className="bg-slate-50/70 dark:bg-slate-800/40">
                          <td colSpan={10} className="px-4 py-1.5 text-[10px] font-semibold text-slate-400 dark:text-slate-500 uppercase tracking-wider">{tr('classPage.stablecoins')}</td>
                        </tr>
                      )}
                      {stables.map(renderRow)}
                    </>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        );
      })()}

      {isCrypto && walletCard}

      {/* Recent transactions across all brokers */}
      {recentTrades.length > 0 && (
        <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl overflow-hidden mb-5">
          <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800">
            <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-200">{tr('classPage.recent')}</h2>
          </div>
          <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/50">
                <th className="text-left px-4 py-2 text-xs text-slate-400 dark:text-slate-500 font-medium">{tr('classPage.col.date')}</th>
                <th className="text-left px-3 py-2 text-xs text-slate-400 dark:text-slate-500 font-medium">{tr('classPage.col.type')}</th>
                <th className="text-left px-3 py-2 text-xs text-slate-400 dark:text-slate-500 font-medium">{tr('classPage.col.broker')}</th>
                <th className="text-left px-3 py-2 text-xs text-slate-400 dark:text-slate-500 font-medium">{tr('classPage.col.asset')}</th>
                <th className="text-right px-3 py-2 text-xs text-slate-400 dark:text-slate-500 font-medium">{tr('classPage.col.qty')}</th>
                <th className="text-right px-3 py-2 text-xs text-slate-400 dark:text-slate-500 font-medium">{tr('classPage.col.costUnit')}</th>
                <th className="text-right px-3 py-2 text-xs text-slate-400 dark:text-slate-500 font-medium">{tr('classPage.col.totalCost')}</th>
                <th className="text-right px-3 py-2 text-xs text-slate-400 dark:text-slate-500 font-medium">{tr('classPage.col.commission')}</th>
                <th className="text-right px-3 py-2 text-xs text-slate-400 dark:text-slate-500 font-medium">{tr('classPage.col.value')}</th>
                <th className="text-left px-3 py-2 text-xs text-slate-400 dark:text-slate-500 font-medium">{tr('classPage.col.note')}</th>
                <th className="px-4 py-2" />
              </tr>
            </thead>
            <tbody>
              {withGroupMeta(recentTrades).map(({ t, isLinked, isGroupEnd }, i, rows) => {
                const cost = costBreakdown(t);
                  const month = monthKey(t.date);
                  const startsMonth = i === 0 || monthKey(rows[i - 1].t.date) !== month;
                return (
                <Fragment key={t.id}>
                  {startsMonth && <MonthRow month={month} count={monthCounts.get(month) ?? 0} colSpan={11} />}
                  <tr
                  className={`${isGroupEnd ? 'border-b border-slate-50 dark:border-slate-800/60' : 'border-b-0'} last:border-0 group ${isLinked ? 'border-l-2 border-l-emerald-300 dark:border-l-emerald-600/70' : 'border-l-2 border-l-transparent'}`}
                >
                  <td className="px-4 py-2 text-slate-500 dark:text-slate-400">{formatDateShort(t.date)}</td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    {t.note?.startsWith('Auto:') && (
                      <span title={tr('classPage.autoLeg')}>
                        <Link2 size={11} className="inline-block mr-1 mb-0.5 text-emerald-500/70 dark:text-emerald-400/70" />
                      </span>
                    )}
                    <span className={`text-xs font-medium px-1.5 py-0.5 rounded-full ${transactionTypeBadgeClasses(t.transactionType)}`}>
                      {txTypeLabel(t.transactionType)}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-slate-500 dark:text-slate-400">{walletLabel(t, wallets)}</td>
                  <td className="px-3 py-2 font-medium">
                    <Link to={`/asset/${t.assetId}`} className="text-slate-700 dark:text-slate-200 hover:text-emerald-600 hover:dark:text-emerald-400 transition-colors">
                      {assetSymbol(t)}
                    </Link>
                  </td>
                  <td className="px-3 py-2 text-right text-slate-600 dark:text-slate-300">{formatQuantity(t.amount)}</td>
                  <CostPerUnitCell cost={cost} />
                  <TotalCostCell cost={cost} transaction={t} />
                  <td className="px-3 py-2 text-right text-slate-500 dark:text-slate-400">{cost && cost.commission > 0 ? formatCurrency(cost.commission, cost.currency) : '—'}</td>
                  <td className="px-3 py-2 text-right text-slate-600 dark:text-slate-300">{formatUSD(t.amount * t.rate)}</td>
                  <NoteCell note={t.note} />
                  <td className="px-4 py-2 text-right">
                    <div className="flex items-center justify-end gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                      <button
                        onClick={() => setEditingTransaction(t)}
                        className="p-1.5 text-slate-400 dark:text-slate-500 hover:text-slate-700 hover:dark:text-slate-200 rounded-lg hover:bg-slate-100 hover:dark:bg-slate-800"
                        title={tr('common.edit')}
                      >
                        <Pencil size={13} />
                      </button>
                      <button
                        onClick={() => {
                          if (!confirm(tr('assetPage.confirmDelete', { type: txTypeLabel(t.transactionType), qty: formatQuantity(t.amount), symbol: assetSymbol(t), linked: linkedRowsNote(t.id) }))) return;
                          deleteTransactionWithLinked(t.id);
                        }}
                        className="p-1.5 text-slate-400 dark:text-slate-500 hover:text-red-600 hover:dark:text-red-400 rounded-lg hover:bg-slate-100 hover:dark:bg-slate-800"
                        title={tr('common.delete')}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </td>
                </tr>
                  </Fragment>
                );
              })}
            </tbody>
          </table>
          </div>
          {recentCount < recentTransactionsAll.length && (
            <button
              onClick={() => setRecentCount((c) => c + RECENT_PAGE_SIZE)}
              className="w-full py-2.5 text-xs font-medium text-slate-500 dark:text-slate-400 hover:bg-slate-50 hover:dark:bg-slate-800/50 border-t border-slate-100 dark:border-slate-800 transition-colors"
            >
              {tr('classPage.showMore', { count: recentTransactionsAll.length - recentCount })}
            </button>
          )}
        </div>
      )}

      <ClosedPositionsTable closed={closed} />

      {editingTransaction && (
        <TransactionForm
          transaction={editingTransaction}
          defaultAssetClass={editingTransaction.assetClass}
          onSave={(data) => updateTransaction(editingTransaction.id, data)}
          onClose={() => setEditingTransaction(undefined)}
        />
      )}
    </>
  );
}

// ── Closed positions table ──────────────────────────────────────────────────

// Collapsed by default: it's history, not something needed on every visit, and
// open it sat between the holdings and "Recent transactions". The choice is
// remembered (one setting for every class page).
const CLOSED_OPEN_KEY = 'investment-closed-positions-open';

function ClosedPositionsTable({ closed }: { closed: ReturnType<typeof closedPositions> }) {
  const [open, setOpen] = useState(() => {
    try { return localStorage.getItem(CLOSED_OPEN_KEY) === '1'; } catch { return false; }
  });
  if (closed.length === 0) return null;
  const toggle = () => {
    setOpen((o) => {
      try { localStorage.setItem(CLOSED_OPEN_KEY, o ? '0' : '1'); } catch { /* storage unavailable */ }
      return !o;
    });
  };
  const realized = closed.reduce((sum, p) => sum + (p.costBasis > 0 ? p.realizedGainLoss : 0), 0);
  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl overflow-hidden mb-5">
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        className={`w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-slate-50/60 hover:dark:bg-slate-800/40 transition-colors ${open ? 'border-b border-slate-100 dark:border-slate-800' : ''}`}
      >
        <ChevronDown size={15} className={`shrink-0 text-slate-400 transition-transform ${open ? '' : '-rotate-90'}`} />
        <div className="flex-1 min-w-0">
          <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-200">
            {tr('classPage.closedPositions')} <span className="font-normal text-slate-400 dark:text-slate-500">· {closed.length}</span>
          </h2>
          {open && (
            <p className="text-xs text-slate-400 dark:text-slate-500 mt-0.5">{tr('classPage.closedHint')}</p>
          )}
        </div>
        <span className={`text-xs font-medium ${realized > 0 ? 'text-emerald-600 dark:text-emerald-400' : realized < 0 ? 'text-red-600 dark:text-red-400' : 'text-slate-400 dark:text-slate-500'}`}>
          {realized >= 0 ? '+' : ''}{formatUSD(realized)} {tr('classPage.realizedSuffix')}
        </span>
      </button>
      {open && (
      <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/50">
            <th className="text-left px-4 py-2.5 text-xs text-slate-400 dark:text-slate-500 font-medium">{tr('classPage.col.asset')}</th>
            <th className="text-right px-3 py-2.5 text-xs text-slate-400 dark:text-slate-500 font-medium">{tr('classPage.col.bought')}</th>
            <th className="text-right px-3 py-2.5 text-xs text-slate-400 dark:text-slate-500 font-medium">{tr('classPage.col.sold')}</th>
            <th className="text-right px-3 py-2.5 text-xs text-slate-400 dark:text-slate-500 font-medium">{tr('assetPage.costBasis')}</th>
            <th className="text-right px-3 py-2.5 text-xs text-slate-400 dark:text-slate-500 font-medium">{tr('classPage.col.proceeds')}</th>
            <th className="text-right px-4 py-2.5 text-xs text-slate-400 dark:text-slate-500 font-medium">{tr('assets.overview.realized')}</th>
          </tr>
        </thead>
        <tbody>
          {closed.map((p) => (
            <tr key={p.assetId} className="border-b border-slate-50 dark:border-slate-800/60 last:border-0">
              <td className="px-4 py-2.5 font-medium">
                <Link to={`/asset/${p.assetId}`} className="text-slate-700 dark:text-slate-200 hover:text-emerald-600 hover:dark:text-emerald-400 transition-colors">
                  {p.symbol}
                </Link>
              </td>
              <td className="px-3 py-2.5 text-right text-slate-600 dark:text-slate-300">{formatQuantity(p.totalBought)}</td>
              <td className="px-3 py-2.5 text-right text-slate-600 dark:text-slate-300">{formatQuantity(p.totalSold)}</td>
              <td className="px-3 py-2.5 text-right text-slate-500 dark:text-slate-400">{p.costBasis > 0 ? formatUSD(p.costBasis) : '—'}</td>
              <td className="px-3 py-2.5 text-right text-slate-500 dark:text-slate-400">{p.proceeds > 0 ? formatUSD(p.proceeds) : '—'}</td>
              <td className={`px-4 py-2.5 text-right font-medium ${p.realizedGainLoss > 0 ? 'text-emerald-600 dark:text-emerald-400' : p.realizedGainLoss < 0 ? 'text-red-600 dark:text-red-400' : 'text-slate-400 dark:text-slate-500'}`}>
                {p.costBasis > 0 ? `${p.realizedGainLoss >= 0 ? '+' : ''}${formatUSD(p.realizedGainLoss)}` : '—'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
      )}
    </div>
  );
}
