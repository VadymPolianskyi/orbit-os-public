import type { AssetClass, AssetDef, Currency, Transaction, TransactionType, Wallet } from '../../types';
import { STABLECOINS } from '../../hooks/useCryptoPrices';

/**
 * The transaction form's currency decisions, kept pure so they can be tested:
 * which currency a wallet deals in, what a new transaction is priced in, which
 * cash asset a deposit or dividend lands in, and how the price/rate part of
 * the form behaves. `Transaction.rate` is always USD per unit; the currency is
 * only where the price came from.
 */

export const FIAT_CURRENCIES: Currency[] = ['USD', 'BRL', 'EUR', 'CHF', 'UAH'];

export function isFiat(symbol: string | undefined): symbol is Currency {
  return !!symbol && (FIAT_CURRENCIES as string[]).includes(symbol);
}

/** Types that move a wallet's cash balance rather than trade a position. */
export const CASH_FLOW_TYPES: TransactionType[] = ['Deposit', 'Withdraw', 'Interest'];

export interface WalletCurrency {
  currency: Currency;
  /** `explicit` = set in Wallets & Assets; `inferred` = read from the wallet's history. */
  source: 'explicit' | 'inferred';
}

/**
 * The currency a wallet deals in. An explicit `defaultCurrency` wins.
 * Otherwise it is the fiat cash asset (BRL, USD, ... — never USDT) the wallet's
 * rows use most, which is what reveals XP as a BRL broker and IBKR as a USD one.
 * The stored `Transaction.currency` is deliberately not used: the old form
 * defaulted it to USD, so most of XP's BRL history says "USD".
 * A wallet with any Crypto row gets none — coins are priced in themselves/USD,
 * and its USDT balance says nothing about a fiat currency.
 */
/**
 * The wallet for cash in hand — the one named "Cash". It isn't a bank or a
 * broker, so a Cash-class transaction with no wallet chosen goes here, and it
 * has no currency of its own.
 */
export function isCashInHandWallet(wallet: Pick<Wallet, 'name'> | undefined): boolean {
  return !!wallet && wallet.name.trim().toLowerCase() === 'cash';
}

export function walletCurrency(
  wallet: Wallet | undefined,
  transactions: Transaction[],
  assets: AssetDef[],
): WalletCurrency | undefined {
  if (!wallet) return undefined;
  if (wallet.defaultCurrency) return { currency: wallet.defaultCurrency, source: 'explicit' };
  // Money in hand holds whatever currencies you carry; a BRL majority in its
  // history doesn't make it a BRL wallet.
  if (isCashInHandWallet(wallet)) return undefined;
  const symbolOf = new Map(assets.map((a) => [a.id, a.symbol]));
  const counts = new Map<Currency, number>();
  for (const t of transactions) {
    if (t.walletId !== wallet.id) continue;
    if (t.assetClass === 'Crypto') return undefined;
    const symbol = symbolOf.get(t.assetId);
    if (isFiat(symbol)) counts.set(symbol, (counts.get(symbol) ?? 0) + 1);
  }
  let best: Currency | undefined;
  let bestCount = 0;
  let total = 0;
  for (const [c, n] of counts) {
    total += n;
    if (n > bestCount) { best = c; bestCount = n; }
  }
  // A clear majority only — a wallet split evenly between currencies has no default.
  return best && bestCount * 2 > total ? { currency: best, source: 'inferred' } : undefined;
}

/**
 * The cash asset for `symbol` that this wallet uses. One symbol exists once per
 * class (XP's BRL sweep is Stock-class, a bank's BRL is Cash-class), so: the
 * one of `assetClass` when given; otherwise the one this wallet has the most
 * rows in; otherwise the only candidate. Undefined when it stays ambiguous.
 */
export function walletCashAsset(
  assets: AssetDef[],
  transactions: Transaction[],
  walletId: string,
  symbol: string | undefined,
  assetClass?: AssetClass,
): AssetDef | undefined {
  if (!symbol) return undefined;
  const candidates = assets.filter((a) => a.symbol === symbol && (!assetClass || a.assetClass === assetClass));
  if (candidates.length <= 1) return candidates[0];
  const uses = new Map<string, number>();
  for (const t of transactions) if (t.walletId === walletId) uses.set(t.assetId, (uses.get(t.assetId) ?? 0) + 1);
  const ranked = candidates
    .map((a) => ({ a, n: uses.get(a.id) ?? 0 }))
    .sort((x, y) => y.n - x.n);
  if (ranked[0].n > 0 && ranked[0].n !== ranked[1].n) return ranked[0].a;
  return undefined;
}

/**
 * What a NEW transaction is priced in: a fiat cash asset in itself (a BRL
 * deposit is BRL), a stablecoin or coin in USD, anything else (AZZA3, an ETF,
 * land) in the wallet's currency, falling back to USD.
 */
export function defaultPricingCurrency(asset: AssetDef | undefined, walletCcy: Currency | undefined): Currency {
  if (!asset) return walletCcy ?? 'USD';
  if (isFiat(asset.symbol)) return asset.symbol;
  if (STABLECOINS.has(asset.symbol) || asset.assetClass === 'Crypto') return 'USD';
  return walletCcy ?? 'USD';
}

/**
 * How the price part of the form behaves:
 * - `usd-locked`: USD or a USD stablecoin priced in USD — $1, nothing to ask.
 * - `self-fx`: a fiat cash asset priced in itself (BRL in BRL) — the amount is
 *   the money; its USD rate is that day's FX rate.
 * - `price-fx`: a per-unit price in a non-USD currency, converted at the FX rate.
 * - `price-usd`: a per-unit price in USD, which is the rate itself.
 */
export type PricingMode = 'usd-locked' | 'self-fx' | 'price-fx' | 'price-usd';

export function pricingMode(asset: AssetDef | undefined, currency: Currency): PricingMode {
  if (currency === 'USD') {
    return asset && (asset.symbol === 'USD' || STABLECOINS.has(asset.symbol)) ? 'usd-locked' : 'price-usd';
  }
  return asset?.symbol === currency ? 'self-fx' : 'price-fx';
}

/**
 * Whether the "priced in" select is offered at all. A fiat cash asset priced in
 * itself and a locked USD asset have nothing to choose; a legacy row stored
 * differently (BRL "priced in USD") keeps the select so it can be corrected.
 */
export function showCurrencyPicker(asset: AssetDef | undefined, currency: Currency): boolean {
  const mode = pricingMode(asset, currency);
  return mode !== 'usd-locked' && mode !== 'self-fx';
}

/**
 * The cash a dividend lands in: the wallet currency's cash asset in the PAYER's
 * class (an XP stock pays into XP's Stock-class BRL, an IBKR one into its USD).
 */
export function dividendCashAsset(
  assets: AssetDef[],
  transactions: Transaction[],
  walletId: string,
  payer: AssetDef | undefined,
  walletCcy: Currency | undefined,
): AssetDef | undefined {
  if (!walletCcy) return undefined;
  return (
    (payer && walletCashAsset(assets, transactions, walletId, walletCcy, payer.assetClass)) ??
    walletCashAsset(assets, transactions, walletId, walletCcy)
  );
}

/** USD per unit → "units per USD" (5.49 BRL per USD), the way rates are quoted. */
export function perUsd(usdPerUnit: number): number {
  return usdPerUnit > 0 ? 1 / usdPerUnit : 0;
}

/** Rounds float noise (0.77492648400000001) off a derived USD rate. */
export function roundRate(n: number): number {
  return Math.round(n * 1e8) / 1e8;
}
