import { useState, useEffect, useMemo } from 'react';
import { RefreshCw, Link2 } from 'lucide-react';
import { Modal } from '../shared/Modal';
import { NumberInput } from '../shared/NumberInput';
import { useWalletStore } from '../../store/walletStore';
import { useAssetStore } from '../../store/assetStore';
import { useTransactionStore } from '../../store/transactionStore';
import { nanoid } from '../../store/nanoid';
import { TRANSACTION_TYPES } from '../../types';
import type { Transaction, TransactionType, Currency, AssetClass } from '../../types';
import { getTodayISO, formatDateShort } from '../../utils/dateUtils';
import { fetchFxRateToUSD } from '../../utils/fxRates';
import { formatUSD, formatQuantity, formatCurrency } from '../../utils/formatters';
import { assetPickerSections } from './assetPicker';
import type { AssetPickerSection } from './assetPicker';
import { STABLECOINS } from '../../hooks/useCryptoPrices';
import {
  CASH_FLOW_TYPES, FIAT_CURRENCIES, defaultPricingCurrency, dividendCashAsset, perUsd, pricingMode, roundRate,
  isCashInHandWallet, showCurrencyPicker, walletCashAsset, walletCurrency,
} from './formCurrency';
import { t } from '../../i18n';
import { txTypeLabel, assetClassLabel } from '../../utils/labels';

interface Props {
  transaction?: Transaction;
  defaultAssetClass?: AssetClass;
  defaultAssetId?: string;
  defaultWalletId?: string;
  /** Pre-selects a caixinha of the default wallet (the page is filtered to one). */
  defaultCaixinhaId?: string;
  defaultTransactionType?: TransactionType;
  onSave: (data: Omit<Transaction, 'id'>) => void;
  onClose: () => void;
}

// Currency-denominated "assets" — see the identical set in portfolioSelectors.ts.
// Duplicated locally (small, stable list) rather than exported/shared, matching
// this codebase's existing convention (AssetClassPage's ComparisonView does the same).
const CURRENCY_SYMBOLS = new Set(['USD', 'BRL', 'EUR', 'CHF', 'UAH', 'USDT']);

const INPUT = 'w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100';
const LABEL = 'block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1';
const LINK = 'text-emerald-600 dark:text-emerald-400 hover:underline font-medium';

export function TransactionForm({ transaction, defaultAssetClass, defaultAssetId, defaultWalletId, defaultCaixinhaId, defaultTransactionType, onSave, onClose }: Props) {
  const { wallets } = useWalletStore();
  const { assets } = useAssetStore();
  const { transactions, addTransaction, updateTransaction, deleteTransaction } = useTransactionStore();

  // Auto-booked cash/commission legs are tagged with the same linkGroupId as
  // the Buy/Sell that spawned them (see handleSubmit) — find this
  // transaction's siblings so editing can keep them in sync instead of
  // leaving them stale, and so the UI can show they're connected.
  const linkedSiblings = transaction?.linkGroupId
    ? transactions.filter((t) => t.id !== transaction.id && t.linkGroupId === transaction.linkGroupId)
    : [];
  const existingCashLeg = linkedSiblings.find((t) => t.note?.startsWith('Auto: funds'));
  const existingCommissionLeg = linkedSiblings.find((t) => t.note?.startsWith('Auto: commission'));
  const existingStablecoinLeg = linkedSiblings.find((t) => t.note?.startsWith('Auto: stablecoin'));
  // The auto-created legs are themselves tagged via their note — editing one
  // of those directly shouldn't re-offer auto-settle (there's nothing further
  // to settle for a settlement leg).
  const isAutoLeg = !!transaction?.note?.startsWith('Auto:');

  // Cash is just deposits/withdrawals/interest on a balance — Buy/Sell/Dividend
  // etc. don't mean anything for it, so a Cash-scoped form (opened from the
  // /cash page, which always passes defaultAssetClass) narrows the Type
  // picker instead of showing the full stock/crypto-oriented vocabulary.
  const typeOptions = defaultAssetClass === 'Cash'
    ? (transaction && !CASH_FLOW_TYPES.includes(transaction.transactionType)
        ? [...CASH_FLOW_TYPES, transaction.transactionType]
        : CASH_FLOW_TYPES)
    : TRANSACTION_TYPES;

  const [date, setDate] = useState(transaction?.date ?? getTodayISO());
  const [transactionType, setTransactionType] = useState<TransactionType>(
    transaction?.transactionType ?? defaultTransactionType ?? (defaultAssetClass === 'Cash' ? 'Deposit' : 'Buy')
  );
  // On /cash with no wallet picked, money is cash in hand (the "Cash" wallet):
  // you choose the currency and the amount, not a bank.
  const cashInHandWallet = defaultAssetClass === 'Cash' ? wallets.find((w) => isCashInHandWallet(w)) : undefined;
  const [walletId, setWalletId] = useState(
    transaction?.walletId ?? defaultWalletId ?? cashInHandWallet?.id ?? wallets[0]?.id ?? '',
  );
  // For cash in hand the wallet picker is folded behind a link.
  const [showWalletPicker, setShowWalletPicker] = useState(false);
  const selectedWallet = wallets.find((w) => w.id === walletId);
  // Which pot of the wallet the money sits in ('' = its main balance). Only
  // meaningful for a wallet that has caixinhas; cleared whenever the wallet
  // changes, so an id from one bank never rides along onto another.
  const [caixinhaId, setCaixinhaId] = useState(transaction?.caixinhaId ?? defaultCaixinhaId ?? '');
  const walletCaixinhas = selectedWallet?.caixinhas ?? [];
  const effectiveCaixinhaId = walletCaixinhas.some((c) => c.id === caixinhaId) ? caixinhaId : '';

  // The currency each wallet deals in — set in Wallets & Assets, or read from
  // its history (XP holds BRL, IBKR USD; see walletCurrency). Drives what a new
  // transaction is priced in, which cash a deposit or dividend lands in, and
  // the wallet labels below.
  const walletCurrencies = useMemo(
    () => new Map(wallets.map((w) => [w.id, walletCurrency(w, transactions, assets)])),
    [wallets, transactions, assets],
  );
  const wCcy = walletCurrencies.get(walletId)?.currency;

  // The asset list in display order (assetPickerSections): what this wallet
  // holds now, by category (FIIs, Stocks, …), then what it held before, then
  // unused assets, then assets used only in other wallets (they used to be
  // hidden, which made a coin held only in Trust impossible to book on Binance).
  const pickerSections = assetPickerSections(assets, transactions, walletId, selectedWallet?.name ?? t('tx.thisWallet'), {
    assetClass: defaultAssetClass,
    fiatOnlyWallet: !!selectedWallet?.defaultCurrency,
  });
  // This wallet's own assets, in that order — so "the first option" is the
  // first thing it holds now, not whatever was created first.
  const filteredAssets = pickerSections.filter((s) => s.kind !== 'other').flatMap((s) => s.assets);
  // For a Dividend, the main "Asset" field is what cash was actually
  // received — narrow it to currency-like assets so you can't accidentally
  // pick the paying stock in the wrong field.
  const mainAssetOptions = transactionType === 'Dividend'
    ? filteredAssets.filter((a) => CURRENCY_SYMBOLS.has(a.symbol))
    : filteredAssets;
  // The stock/asset that PAID the dividend — any non-currency asset of this
  // wallet: held now first, then held before (a late payment), then unused.
  const dividendSourceSections = pickerSections
    .filter((s) => s.kind !== 'other')
    .map((s) => ({ ...s, assets: s.assets.filter((a) => !CURRENCY_SYMBOLS.has(a.symbol)) }))
    .filter((s) => s.assets.length > 0);

  // A currency symbol (BRL, USD, ...) exists as a SEPARATE AssetDef per asset
  // class — a Stock wallet's BRL sweep and a Cash wallet's BRL are different
  // rows sharing one symbol. Picking the wrong one is invisible (both just say
  // "BRL") and was a real bug: opening this form without a defaultAssetClass —
  // every "Edit" anywhere, and "+ New Transaction" from the Transaction Log —
  // showed every class's BRL as one undistinguishable "BRL", and the person
  // recording a Dividend from a stock had no way to tell which one they were
  // about to book it into. Label with the class whenever a symbol isn't
  // unique, so the picked row is visibly the right one instead of a guess.
  const classesBySymbol = new Map<string, Set<AssetClass>>();
  for (const a of assets) {
    if (!classesBySymbol.has(a.symbol)) classesBySymbol.set(a.symbol, new Set());
    classesBySymbol.get(a.symbol)!.add(a.assetClass);
  }
  function assetOptionLabel(a: { symbol: string; assetClass: AssetClass }): string {
    const classes = classesBySymbol.get(a.symbol);
    // A class-scoped form (from /cash, /stocks…) only lists that class: no need to say it.
    if (defaultAssetClass && a.assetClass === defaultAssetClass) return a.symbol;
    return classes && classes.size > 1 ? `${a.symbol} (${assetClassLabel(a.assetClass)})` : a.symbol;
  }
  function renderSections(sections: AssetPickerSection[]) {
    return sections.map((sec) => (
      <optgroup key={sec.label} label={sec.label}>
        {sec.assets.map((a) => (
          <option key={a.id} value={a.id}>{assetOptionLabel(a)}</option>
        ))}
      </optgroup>
    ));
  }

  // Falling back to "whichever option happens to be first" is a silent guess,
  // and the guess is wrong whenever the first-in-the-full-asset-list row isn't
  // this wallet's own class (as XP's own BRL sweep, sitting behind Cash's and
  // Debt's BRL in creation order, found out). Auto-fill only when there is
  // genuinely nothing to choose between: the class is already known
  // (`defaultAssetClass` narrowed `mainAssetOptions` to it) or there's only
  // one option at all. Otherwise leave it unset for a conscious pick.
  function unambiguousFirstOption(): string {
    if (defaultAssetClass || mainAssetOptions.length <= 1) return mainAssetOptions[0]?.id ?? '';
    return '';
  }

  /**
   * The asset a NEW transaction of `type` should start on in this wallet:
   * money moving in/out of a wallet with a known currency is that currency's
   * cash — the BRL XP actually uses, not whichever BRL comes first (see
   * walletCashAsset). Undefined = no opinion (a crypto wallet, a trade).
   */
  function walletCashFor(type: TransactionType): string | undefined {
    if (!CASH_FLOW_TYPES.includes(type)) return undefined;
    return walletCashAsset(mainAssetOptions, transactions, walletId, wCcy)?.id;
  }

  const [assetId, setAssetId] = useState(
    transaction?.assetId ?? defaultAssetId ?? walletCashFor(transactionType) ?? unambiguousFirstOption(),
  );
  const [sourceAssetId, setSourceAssetId] = useState(transaction?.sourceAssetId ?? '');
  const [amount, setAmount] = useState(transaction?.amount ?? 0);
  const [note, setNote] = useState(transaction?.note ?? '');

  const selectedAsset = assets.find((a) => a.id === assetId);
  const payerAsset = assets.find((a) => a.id === sourceAssetId);

  // What the price is quoted in. Not asked for by default: it follows the
  // asset and wallet (defaultPricingCurrency — a BRL deposit is BRL, AZZA3 in
  // XP is BRL, a coin is USD). `currencyChoice` is only set when the person
  // picks one, or when editing (the saved provenance).
  const [currencyChoice, setCurrencyChoice] = useState<Currency | null>(transaction?.currency ?? null);
  const currency: Currency = currencyChoice ?? defaultPricingCurrency(selectedAsset, wCcy);
  const mode = pricingMode(selectedAsset, currency);

  // Per-unit price in `currency`. Priced in USD it IS the rate; editing a
  // non-USD row starts blank and is back-filled from the saved rate below.
  const [priceInput, setPriceInput] = useState(transaction && transaction.currency === 'USD' ? transaction.rate : 0);

  // Manual FX rate, stored as USD per unit (like `rate`) but typed and shown
  // as "{currency} per USD" — 5.49 BRL per USD. 0 = use the looked-up rate.
  // Editing a self-priced row (a BRL deposit) starts on the rate saved with it,
  // so opening and saving never re-prices history; changing the date or the
  // currency drops it (below).
  const startsOnSavedRate = !!transaction && transaction.currency !== 'USD' && transaction.rate > 0 &&
    pricingMode(assets.find((a) => a.id === transaction.assetId), transaction.currency) === 'self-fx';
  const [fxOverride, setFxOverride] = useState(startsOnSavedRate ? transaction!.rate : 0);
  const [overrideIsSaved, setOverrideIsSaved] = useState(startsOnSavedRate);
  const [overrideOpen, setOverrideOpen] = useState(false);

  // Buying/selling a stock also moves cash the other way — offer to book that
  // side automatically instead of requiring a second manual entry. Scoped to
  // the TRADED asset's own class (selectedAsset.assetClass), not the page's
  // defaultAssetClass: this form is also opened with no defaultAssetClass at
  // all (e.g. editing from the Transaction Log), and several classes each
  // keep their own same-symbol currency asset (a "BRL" for Stock, a separate
  // "BRL" for Cash, another for Debt, ...). Scoping by defaultAssetClass alone
  // meant editing a Stock trade from the Log could silently match whichever
  // "BRL" happened to come first in the full asset list — re-tagging the
  // linked cash leg onto a different asset class entirely (this is exactly
  // the bug that made a Stock wallet's settled BRL "disappear" onto Cash).
  const cashAsset = assets.find(
    (a) => CURRENCY_SYMBOLS.has(a.symbol) && a.symbol === currency && a.assetClass === (selectedAsset?.assetClass ?? defaultAssetClass)
  );
  const showAutoSettle = !isAutoLeg && (transactionType === 'Buy' || transactionType === 'Sell') && !!cashAsset;
  const [autoSettleCash, setAutoSettleCash] = useState(!transaction || !!existingCashLeg);
  const [commissionAmount, setCommissionAmount] = useState(existingCommissionLeg?.amount ?? 0);

  // Crypto-specific counterpart to the cash auto-settle above: a crypto
  // Buy/Sell almost always trades against a stablecoin balance, not fiat
  // cash sitting in a same-class currency asset (which usually doesn't even
  // exist for Crypto) — so this settles in a stablecoin instead, and lets the
  // funding/receiving wallet be picked independently, since stablecoins are
  // often parked in a different wallet than the one making the trade.
  const stablecoinAssets = assets.filter((a) => a.assetClass === 'Crypto' && STABLECOINS.has(a.symbol) && a.symbol !== 'USD');
  const showStablecoinSettle = !isAutoLeg && selectedAsset?.assetClass === 'Crypto' && (transactionType === 'Buy' || transactionType === 'Sell') && stablecoinAssets.length > 0;
  const onlyStablecoinOption = stablecoinAssets.length === 1 ? stablecoinAssets[0] : undefined;
  const [autoSettleStablecoin, setAutoSettleStablecoin] = useState(!!existingStablecoinLeg || (!transaction && !!onlyStablecoinOption));
  const [settleAssetId, setSettleAssetId] = useState(existingStablecoinLeg?.assetId ?? onlyStablecoinOption?.id ?? '');
  const [settleWalletId, setSettleWalletId] = useState(existingStablecoinLeg?.walletId ?? transaction?.walletId ?? defaultWalletId ?? wallets[0]?.id ?? '');

  // FX lookup for (currency, date). The result is stored with the key it was
  // fetched for, so loading/error/rate are all derived from whether the
  // stored result matches the CURRENT key — no synchronous resets inside the
  // effect, and a slow response for a previous date can never land on the
  // current one.
  const fxKey = currency === 'USD' ? null : `${currency}|${date}`;
  const [fxResult, setFxResult] = useState<{ key: string; rate: number | null; error: string | null } | null>(null);
  useEffect(() => {
    if (currency === 'USD') return;
    const key = `${currency}|${date}`;
    let cancelled = false;
    fetchFxRateToUSD(currency, date)
      .then((r) => {
        if (!cancelled) setFxResult({ key, rate: r, error: null });
      })
      .catch(() => {
        if (!cancelled) setFxResult({ key, rate: null, error: t('tx.fxLookupFailed') });
      });
    return () => {
      cancelled = true;
    };
  }, [currency, date]);
  const fxCurrent = fxKey !== null && fxResult?.key === fxKey ? fxResult : null;
  const fxLookup = fxCurrent?.rate ?? null;
  const fxError = fxCurrent?.error ?? null;
  const fxLoading = fxKey !== null && fxCurrent === null;
  // The USD-per-unit FX rate in use: 1 for USD, the override when there is
  // one, else the lookup (null while loading / after a failed lookup).
  const fxUsdPerUnit = currency === 'USD' ? 1 : fxOverride > 0 ? fxOverride : fxLookup;
  const waitingForFx = currency !== 'USD' && fxOverride <= 0 && fxLoading;

  // Editing a row priced in a non-USD currency: its per-unit price isn't
  // saved (only the USD `rate`), so back-fill it from the saved rate and that
  // day's looked-up FX rate. Anything typed wins.
  const fxForBackfill = fxLookup ?? (fxOverride > 0 ? fxOverride : null);
  const backfilledPrice =
    transaction && mode === 'price-fx' && currency === transaction.currency && fxForBackfill && transaction.rate > 0
      ? roundRate(transaction.rate / fxForBackfill)
      : 0;
  // Price per unit in `currency`: 1 for the locked/self-priced cases, where
  // the amount itself is the money.
  const localPrice = mode === 'usd-locked' || mode === 'self-fx' ? 1 : priceInput > 0 ? priceInput : backfilledPrice;

  // The USD rate shown and saved. Derived, never pushed into state by an
  // effect, so what is shown and what Save writes can't disagree (and Save
  // right after typing — before any blur or effect — still has it).
  const rate = mode === 'usd-locked'
    ? 1
    : mode === 'price-usd'
      ? priceInput
      : fxUsdPerUnit !== null
        ? roundRate(localPrice * fxUsdPerUnit)
        : 0;

  // A new transaction follows the wallet/type/asset it's being entered for.
  // Done while rendering (React's "adjusting state when a prop changes"
  // pattern) rather than in an effect, so there's no extra render with stale
  // values. Never clobbers a transaction being edited — except that a changed
  // date or currency drops the rate that was saved with it.
  const [prev, setPrev] = useState({ walletId, transactionType, sourceAssetId, date, currency });
  if (
    prev.walletId !== walletId || prev.transactionType !== transactionType || prev.sourceAssetId !== sourceAssetId ||
    prev.date !== date || prev.currency !== currency
  ) {
    const walletChanged = prev.walletId !== walletId;
    const typeChanged = prev.transactionType !== transactionType;
    const payerChanged = prev.sourceAssetId !== sourceAssetId;
    if (overrideIsSaved && (prev.date !== date || prev.currency !== currency)) {
      setFxOverride(0);
      setOverrideIsSaved(false);
    }
    setPrev({ walletId, transactionType, sourceAssetId, date, currency });
    if (!transaction && (walletChanged || typeChanged || payerChanged)) {
      if (walletChanged) setCurrencyChoice(null);
      const cashId = transactionType === 'Dividend'
        ? dividendCashAsset(mainAssetOptions, transactions, walletId, payerAsset, wCcy)?.id
        : walletCashFor(transactionType);
      const current = assets.find((a) => a.id === assetId);
      const inOptions = mainAssetOptions.some((a) => a.id === assetId);
      // Deposit/Withdraw/Interest move to the wallet's cash unless a currency
      // is already picked (EUR into a multi-currency wallet stays EUR).
      if (cashId && (!inOptions || !current || !CURRENCY_SYMBOLS.has(current.symbol) || transactionType === 'Dividend')) {
        setAssetId(cashId);
      } else if (!inOptions) {
        setAssetId(unambiguousFirstOption());
      }
    }
  }

  // Dividend: the cash it lands in is chosen automatically and shown as a
  // line; the select appears only on "change" or when nothing was chosen.
  const [receivedPickerOpen, setReceivedPickerOpen] = useState(false);

  const totalNative = amount * localPrice;
  const totalUSD = amount * rate;

  // A Buy/Sell at rate 0 would book the position at zero cost (or sell it for
  // nothing), silently skewing avg cost and P&L — require a real price.
  const needsPrice = transactionType === 'Buy' || transactionType === 'Sell';
  const missingPrice = needsPrice && !(rate > 0);
  // A failed lookup opens the override on its own: it's the only way left to price it.
  const showOverride = currency !== 'USD' && (overrideOpen || fxOverride > 0 || !!fxError);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!walletId || !assetId || amount <= 0 || missingPrice || waitingForFx) return;
    if (transactionType === 'Dividend' && !sourceAssetId) return;

    // `rate` is derived (see above), so it's already the value to save —
    // including right after typing "Price in {currency}" and clicking Save.
    const effectiveRate = rate;

    // Keep (or start) a shared group id whenever any auto-settle is active, so
    // this leg and its cash/commission/stablecoin siblings stay visually
    // linked and editable together. Dropping every checkbox on an edit lets
    // the group id lapse — the siblings themselves get deleted below.
    const settlingStablecoin = showStablecoinSettle && autoSettleStablecoin && !!settleAssetId && !!settleWalletId;
    const groupId = (showAutoSettle && autoSettleCash) || settlingStablecoin ? transaction?.linkGroupId ?? nanoid() : transaction?.linkGroupId;

    onSave({
      date,
      transactionType,
      assetClass: selectedAsset?.assetClass ?? defaultAssetClass ?? 'Crypto',
      walletId,
      caixinhaId: effectiveCaixinhaId || undefined,
      assetId,
      amount,
      rate: effectiveRate,
      currency,
      note: note.trim() || undefined,
      sourceAssetId: transactionType === 'Dividend' ? sourceAssetId : undefined,
      linkGroupId: groupId,
    });

    if (showAutoSettle && autoSettleCash && cashAsset) {
      // The cash leg is booked in the trade's own currency at the same FX
      // rate the trade used (an override included), so the two agree.
      const cashRate = currency === 'USD' ? 1 : fxUsdPerUnit ?? (localPrice > 0 ? effectiveRate / localPrice : 1);
      const cashAmount = currency === 'USD' ? amount * effectiveRate : amount * (localPrice > 0 ? localPrice : effectiveRate / cashRate);
      const cashLegData = {
        date,
        transactionType: (transactionType === 'Buy' ? 'Sell' : 'Buy') as TransactionType,
        assetClass: cashAsset.assetClass,
        walletId,
        caixinhaId: effectiveCaixinhaId || undefined,
        assetId: cashAsset.id,
        amount: cashAmount,
        rate: cashRate,
        currency,
        // i18n-ignore -- stored note; TransactionForm finds its legs by this prefix
        note: `Auto: funds ${transactionType.toLowerCase()} of ${selectedAsset?.symbol ?? ''}`.trim(),
        linkGroupId: groupId,
      };
      if (existingCashLeg) updateTransaction(existingCashLeg.id, cashLegData);
      else addTransaction(cashLegData);

      if (commissionAmount > 0) {
        const commissionLegData = {
          date,
          transactionType: 'Comission' as TransactionType,
          assetClass: cashAsset.assetClass,
          walletId,
          caixinhaId: effectiveCaixinhaId || undefined,
          assetId: cashAsset.id,
          amount: commissionAmount,
          rate: cashRate,
          currency,
          // i18n-ignore -- stored note (prefix-matched)
          note: `Auto: commission for ${transactionType.toLowerCase()} of ${selectedAsset?.symbol ?? ''}`.trim(),
          linkGroupId: groupId,
        };
        if (existingCommissionLeg) updateTransaction(existingCommissionLeg.id, commissionLegData);
        else addTransaction(commissionLegData);
      } else if (existingCommissionLeg) {
        deleteTransaction(existingCommissionLeg.id);
      }
    } else {
      // Auto-settle turned off (or no longer applicable) on an edit — remove
      // whatever linked legs used to exist instead of leaving them stale.
      if (existingCashLeg) deleteTransaction(existingCashLeg.id);
      if (existingCommissionLeg) deleteTransaction(existingCommissionLeg.id);
    }

    if (settlingStablecoin) {
      // Stablecoins are ~$1/unit, so the settlement amount is just the
      // trade's own USD value — no currency/FX branching needed here, unlike
      // the fiat cash leg above (which is booked in the original currency).
      const stablecoinLegData = {
        date,
        transactionType: (transactionType === 'Buy' ? 'Sell' : 'Buy') as TransactionType,
        assetClass: 'Crypto' as AssetClass,
        walletId: settleWalletId,
        assetId: settleAssetId,
        amount: amount * effectiveRate,
        rate: 1,
        currency: 'USD' as const,
        // i18n-ignore -- stored note (prefix-matched)
        note: `Auto: stablecoin ${transactionType === 'Buy' ? 'funds' : 'proceeds'} for ${transactionType.toLowerCase()} of ${selectedAsset?.symbol ?? ''}`.trim(),
        linkGroupId: groupId,
      };
      if (existingStablecoinLeg) updateTransaction(existingStablecoinLeg.id, stablecoinLegData);
      else addTransaction(stablecoinLegData);
    } else if (existingStablecoinLeg) {
      deleteTransaction(existingStablecoinLeg.id);
    }

    onClose();
  }

  return (
    <Modal title={transaction ? t('tx.editTitle') : t('tx.newTitle')} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">{t('tx.date')}</label>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">{t('tx.type')}</label>
            <select
              value={transactionType}
              onChange={(e) => setTransactionType(e.target.value as TransactionType)}
              className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
            >
              {typeOptions.map((ty) => (
                <option key={ty} value={ty}>{txTypeLabel(ty)}</option>
              ))}
            </select>
          </div>
        </div>

        {isCashInHandWallet(selectedWallet) && !showWalletPicker && transactionType !== 'Dividend' ? (
          <div>
            <label className={LABEL}>{t('tx.currency')}</label>
            <select
              value={assetId}
              onChange={(e) => { setAssetId(e.target.value); if (!transaction) setCurrencyChoice(null); }}
              className={INPUT}
            >
              <option value="">{t('tx.select')}</option>
              {pickerSections.flatMap((sec) => sec.assets).map((a) => (
                <option key={a.id} value={a.id}>{assetOptionLabel(a)}</option>
              ))}
            </select>
            <p className="text-xs text-slate-400 dark:text-slate-500 mt-1">
              {t('tx.cashInHand')}{' '}
              <button type="button" className={LINK} onClick={() => setShowWalletPicker(true)}>
                {t('tx.bookToWallet')}
              </button>
            </p>
          </div>
        ) : (
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={LABEL}>{t('tx.wallet')}</label>
            <select
              value={walletId}
              onChange={(e) => { setWalletId(e.target.value); setCaixinhaId(''); }}
              className={INPUT}
            >
              <option value="">{t('tx.select')}</option>
              {wallets.map((w) => {
                const c = walletCurrencies.get(w.id)?.currency;
                const label = isCashInHandWallet(w) ? t('tx.walletInHand', { name: w.name }) : `${w.name}${c ? ` · ${c}` : ''}`;
                return <option key={w.id} value={w.id}>{label}</option>;
              })}
            </select>
          </div>
          {transactionType === 'Dividend' ? (
            <div>
              <label className={LABEL}>{t('tx.paidBy')}</label>
              <select value={sourceAssetId} onChange={(e) => setSourceAssetId(e.target.value)} className={INPUT}>
                <option value="">{t('tx.select')}</option>
                {renderSections(dividendSourceSections)}
              </select>
            </div>
          ) : (
            <div>
              <label className={LABEL}>{t('tx.asset')}</label>
              <select
                value={assetId}
                onChange={(e) => { setAssetId(e.target.value); if (!transaction) setCurrencyChoice(null); }}
                className={INPUT}
              >
                <option value="">{t('tx.select')}</option>
                {renderSections(pickerSections)}
              </select>
            </div>
          )}
        </div>
        )}

        {walletCaixinhas.length > 0 && (
          <div>
            <label className={LABEL}>{t('tx.caixinha')}</label>
            <select value={effectiveCaixinhaId} onChange={(e) => setCaixinhaId(e.target.value)} className={INPUT}>
              <option value="">{t('tx.mainBalance', { name: selectedWallet?.name ?? '' })}</option>
              {walletCaixinhas.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
            <p className="text-xs text-slate-400 dark:text-slate-500 mt-1">
              {t('tx.caixinhaHint', { name: selectedWallet?.name ?? '' })}
            </p>
          </div>
        )}

        {mode === 'usd-locked' || mode === 'self-fx' ? (
          <div>
            <label className={LABEL}>{t('tx.amountOf', { symbol: selectedAsset?.symbol ?? currency })}</label>
            <NumberInput value={amount} onChange={setAmount} className="w-full" placeholder="0" autoFocus />
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={LABEL}>{t('tx.quantity')}</label>
              <NumberInput value={amount} onChange={setAmount} className="w-full" placeholder="0" autoFocus />
            </div>
            <div>
              <label className={LABEL}>{t('tx.pricePerUnit')}{needsPrice ? ' *' : ''}</label>
              <div className="flex gap-1.5">
                <div className="flex-1 min-w-0">
                  <NumberInput value={localPrice} onChange={setPriceInput} className="w-full" placeholder="0.00" />
                </div>
                {showCurrencyPicker(selectedAsset, currency) && (
                  <select
                    aria-label={t('tx.pricedIn')}
                    value={currency}
                    onChange={(e) => setCurrencyChoice(e.target.value as Currency)}
                    className="w-[4.75rem] shrink-0 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  >
                    {FIAT_CURRENCIES.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                )}
              </div>
            </div>
          </div>
        )}

        {transactionType === 'Dividend' && (
          receivedPickerOpen || !assetId ? (
            <div>
              <label className={LABEL}>{t('tx.receivedAs')}</label>
              <select value={assetId} onChange={(e) => setAssetId(e.target.value)} className={INPUT}>
                <option value="">{t('tx.select')}</option>
                {mainAssetOptions.map((a) => (
                  <option key={a.id} value={a.id}>{assetOptionLabel(a)}</option>
                ))}
              </select>
            </div>
          ) : (
            <p className="text-xs text-slate-500 dark:text-slate-400 -mt-2">
              {t('tx.creditedTo', { wallet: selectedWallet?.name ?? '', asset: selectedAsset ? assetOptionLabel(selectedAsset) : '' })}{' '}
              <button type="button" onClick={() => setReceivedPickerOpen(true)} className={LINK}>{t('tx.change')}</button>
            </p>
          )
        )}

        {/* The USD side, as information: what it's worth, and the rate used. */}
        <div className="bg-slate-50 dark:bg-slate-800/50 rounded-xl p-3 space-y-2 text-xs text-slate-500 dark:text-slate-400">
          {mode === 'usd-locked' ? (
            <p>
              {t('tx.rateLocked', { symbol: selectedAsset?.symbol ?? '' })}
              {amount > 0 && <> · {t('tx.total')} <span className="font-medium text-slate-700 dark:text-slate-200">{formatUSD(amount)}</span></>}
            </p>
          ) : mode === 'price-usd' ? (
            <p>
              {amount > 0 && rate > 0
                ? <>{t('tx.total')} <span className="font-medium text-slate-700 dark:text-slate-200">{formatUSD(totalUSD)}</span></>
                : needsPrice ? t('tx.priceInUsd') : t('tx.priceInUsdWorth', { symbol: selectedAsset?.symbol ?? t('tx.unit') })}
            </p>
          ) : (
            <>
              <p className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 min-h-[1rem]">
                {amount > 0 && localPrice > 0 && (
                  <span>
                    {mode === 'price-fx' && `${t('tx.total')} `}
                    <span className="font-medium text-slate-700 dark:text-slate-200">{formatCurrency(totalNative, currency)}</span>
                    {rate > 0 && <> ≈ <span className="font-medium text-slate-700 dark:text-slate-200">{formatUSD(totalUSD)}</span></>}
                    {' ·'}
                  </span>
                )}
                {fxUsdPerUnit !== null ? (
                  <span>
                    {t('b-misc2.oneUsd', { v: perUsd(fxUsdPerUnit).toFixed(4), cur: currency })}
                    {fxOverride > 0
                      ? overrideIsSaved ? t('tx.rateSaved') : t('tx.yourRate')
                      : t('tx.onDate', { date: formatDateShort(date) })}
                  </span>
                ) : waitingForFx ? (
                  <span className="flex items-center gap-1"><RefreshCw size={11} className="animate-spin" /> {t('tx.lookingUp', { currency, date: formatDateShort(date) })}</span>
                ) : fxError ? (
                  <span className="text-amber-600 dark:text-amber-400">{fxError}</span>
                ) : null}
                {!showOverride && fxUsdPerUnit !== null && (
                  <button type="button" onClick={() => setOverrideOpen(true)} className={LINK}>{t('tx.override')}</button>
                )}
              </p>
              {showOverride && (
                <div className="flex items-center gap-2">
                  <label className="shrink-0 font-medium">{t('tx.perUsd', { currency })}</label>
                  <div className="w-32">
                    <NumberInput
                      value={fxOverride > 0 ? roundRate(perUsd(fxOverride)) : 0}
                      onChange={(v) => { setFxOverride(v > 0 ? 1 / v : 0); setOverrideIsSaved(false); setOverrideOpen(true); }}
                      className="w-full"
                      placeholder={fxLookup ? perUsd(fxLookup).toFixed(4) : '0.00'}
                    />
                  </div>
                  {fxLookup !== null && (
                    <button
                      type="button"
                      onClick={() => { setFxOverride(0); setOverrideIsSaved(false); setOverrideOpen(false); }}
                      className={LINK}
                    >
                      {t('tx.useRate', { rate: perUsd(fxLookup).toFixed(4), date: formatDateShort(date) })}
                    </button>
                  )}
                </div>
              )}
            </>
          )}
        </div>


        {linkedSiblings.length > 0 && (
          <div className="bg-slate-50 dark:bg-slate-800/50 rounded-xl p-3 space-y-1.5">
            <p className="flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
              <Link2 size={12} /> {t('tx.linked', { count: linkedSiblings.length })}
            </p>
            {linkedSiblings.map((s) => (
              <p key={s.id} className="text-xs text-slate-500 dark:text-slate-400 pl-[18px]">
                {txTypeLabel(s.transactionType)} {formatQuantity(s.amount)} {assets.find((a) => a.id === s.assetId)?.symbol ?? ''}
                {' '}({formatUSD(s.amount * s.rate)})
              </p>
            ))}
          </div>
        )}

        {showAutoSettle && (
          <div className="bg-slate-50 dark:bg-slate-800/50 rounded-xl p-3 space-y-2">
            <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={autoSettleCash}
                onChange={(e) => setAutoSettleCash(e.target.checked)}
                className="rounded"
              />
              {transactionType === 'Buy' ? t('tx.alsoSellCash', { currency }) : t('tx.alsoBuyCash', { currency })}
            </label>
            {autoSettleCash && (
              <div>
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">{t('tx.commission', { currency })}</label>
                <NumberInput value={commissionAmount} onChange={setCommissionAmount} className="w-full" placeholder="0.00" />
              </div>
            )}
          </div>
        )}

        {showStablecoinSettle && (
          <div className="bg-slate-50 dark:bg-slate-800/50 rounded-xl p-3 space-y-2">
            <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={autoSettleStablecoin}
                onChange={(e) => setAutoSettleStablecoin(e.target.checked)}
                className="rounded"
              />
              {transactionType === 'Buy' ? t('tx.alsoSpendStable') : t('tx.alsoReceiveStable')}
            </label>
            {autoSettleStablecoin && (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                    {transactionType === 'Buy' ? t('tx.spend') : t('tx.receiveAs')}
                  </label>
                  <select
                    value={settleAssetId}
                    onChange={(e) => setSettleAssetId(e.target.value)}
                    className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  >
                    <option value="">{t('tx.select')}</option>
                    {stablecoinAssets.map((a) => (
                      <option key={a.id} value={a.id}>{a.symbol}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                    {transactionType === 'Buy' ? t('tx.fromWallet') : t('tx.intoWallet')}
                  </label>
                  <select
                    value={settleWalletId}
                    onChange={(e) => setSettleWalletId(e.target.value)}
                    className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  >
                    {wallets.map((w) => (
                      <option key={w.id} value={w.id}>{w.name}</option>
                    ))}
                  </select>
                </div>
              </div>
            )}
          </div>
        )}

        <div>
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">{t('tx.note')}</label>
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={t('tx.optional')}
            className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
          />
        </div>

        {missingPrice && amount > 0 && !waitingForFx && (
          <p className="text-xs text-amber-600 dark:text-amber-400">{t('tx.needsPrice', { type: txTypeLabel(transactionType) })}</p>
        )}

        <div className="flex gap-2 pt-2">
          <button type="button" onClick={onClose} className="flex-1 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-xl py-2.5 text-sm font-medium hover:bg-slate-50 hover:dark:bg-slate-800/50 transition-colors">
            {t('common.cancel')}
          </button>
          <button
            type="submit"
            disabled={
              !walletId || !assetId || amount <= 0 || missingPrice || (transactionType === 'Dividend' && !sourceAssetId) ||
              waitingForFx
            }
            title={waitingForFx ? t('tx.lookingUpTitle', { currency }) : undefined}
            className="flex-1 bg-emerald-600 text-white rounded-xl py-2.5 text-sm font-medium hover:bg-emerald-700 disabled:opacity-50 transition-colors"
          >
            {transaction ? t('common.save') : t('tx.add')}
          </button>
        </div>
      </form>
    </Modal>
  );
}
