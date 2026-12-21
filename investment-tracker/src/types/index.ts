// One entry per Log sheet's distinct value, seeded from Invest.xlsx's own
// "Settings" sheet — the canonical dropdown vocabulary, not invented here.
export type AssetClass = 'Crypto' | 'Stock' | 'Cash' | 'Metals' | 'Land' | 'UA' | 'Debt';

export const ASSET_CLASSES: AssetClass[] = ['Crypto', 'Stock', 'Cash', 'Metals', 'Land', 'UA', 'Debt'];

export type TransactionType =
  | 'Deposit'
  | 'Withdraw'
  | 'Buy'
  | 'Sell'
  | 'Interest'
  | 'Staking Reward' // crypto staking/validator rewards paid in the staked coin itself — like Interest (adds quantity, no cost outlay) but tracked separately so per-coin reward yield can be reported
  | 'Dividend' // like Interest (adds cash, no cost-basis effect) but tied to a paying asset via Transaction.sourceAssetId
  | 'Comission' // matches the source spreadsheet's own spelling, kept for re-import consistency
  | 'Rebalance-In'
  | 'Rebalance-Out';

export const TRANSACTION_TYPES: TransactionType[] = [
  'Deposit',
  'Withdraw',
  'Buy',
  'Sell',
  'Interest',
  'Staking Reward', // i18n-ignore (stored value)
  'Dividend',
  'Comission',
  'Rebalance-In',
  'Rebalance-Out',
];

export type Currency = 'USD' | 'BRL' | 'EUR' | 'CHF' | 'UAH';

/**
 * A caixinha ("little box") — a labelled pot of money INSIDE a wallet, e.g. Nubank's
 * "Car". It is not a wallet: transactions stay in the wallet and only carry the
 * caixinha's id, so every wallet-level figure (tabs, totals, charts) counts it as
 * the wallet's money, and the caixinha view is just that wallet split by label.
 */
export interface Caixinha {
  id: string;
  name: string;
}

export interface Wallet {
  id: string;
  name: string;
  /**
   * @deprecated Caixinhas used to be wallets pointing at their bank with this
   * field. They are `Wallet.caixinhas` now; `foldCaixinhaWallets()` converts any
   * old data (stored state, backups) on the way in. Nothing writes it any more.
   */
  parentId?: string;
  /** Caixinhas inside this wallet. Their balance is part of the wallet's own. */
  caixinhas?: Caixinha[];
  /**
   * Currency this wallet always deals in (e.g. a Brazilian brokerage → BRL) —
   * when set, the transaction form defaults "Priced in" to it and hides
   * Crypto from the asset picker, since a single-fiat brokerage never holds
   * crypto. Undefined = no fixed default, behaves as before.
   */
  defaultCurrency?: Currency;
  /** Hidden from asset-class pages' wallet tabs/cards (e.g. long-dormant zero-balance wallets) — still fully usable everywhere else (transaction forms, Settings), just decluttered from the summary views. */
  hidden?: boolean;
}

/** A link shown on the asset detail page — official site, filing, explorer, whitepaper... */
export interface AssetReference {
  label: string;
  url: string;
}

export interface AssetDef {
  id: string;
  symbol: string;
  assetClass: AssetClass;
  currentPrice?: number; // manually maintained, in `currency` below is not tracked per-asset — price entry UI states the currency at input time
  description?: string; // free-text notes shown on the asset detail page — legacy single-language field, still used by every class except Stock/Crypto (see descriptionEn/descriptionUa below)
  /**
   * Longer write-ups, in English and Ukrainian, shown on the Stock/Crypto
   * asset detail page instead of `description`. Either may be filled without
   * the other — the detail page falls back to whichever exists, and finally
   * to the legacy `description` if neither of these was ever written.
   */
  descriptionEn?: string;
  descriptionUa?: string;
  /** External links (official site, filings, docs, explorer) — Stock/Crypto only. */
  references?: AssetReference[];
  /**
   * What kind of instrument this is (Stock / FII / ETF / Bond / Fund). Optional:
   * left unset, `classifyAsset` derives it from a built-in reference table and
   * then from ticker shape — set it only to override that.
   */
  instrument?: import('../utils/assetCategories').InstrumentType;
  /** Sector for equities, or mandate for FIIs (Logistics, Malls…). Same override-only semantics as `instrument`. */
  sector?: string;
}

/**
 * A coin currently staked. This is *state*, not a transaction: the amount
 * locked and how long it takes to get back, maintained by hand because no
 * exchange/chain feed is wired up here. Rewards themselves are ordinary
 * 'Staking Reward' transactions, so quantity and P&L stay in one place.
 *
 * One row per asset. Wallet is informational only — the staked amount is not
 * subtracted from holdings anywhere, because a staked coin is still owned.
 */
export interface StakingPosition {
  id: string;
  assetId: string;
  /** Coins currently locked in staking. Not deducted from holdings. */
  stakedAmount: number;
  /** Unbonding/unlock period in days if unstaked now. 0 = liquid, no lock. */
  unlockDays: number;
  /** Where it is staked (validator, exchange, protocol) — free text. */
  platform?: string;
  /** Optional wallet this stake sits in, for display only. */
  walletId?: string;
  note?: string;
  /** ISO date the position was last edited — rewards accrue against this. */
  updatedAt: string;
}

export interface Transaction {
  id: string;
  date: string; // ISO yyyy-mm-dd
  transactionType: TransactionType;
  assetClass: AssetClass; // denormalized from the asset for fast per-class filtering
  walletId: string;
  /** The caixinha of `walletId` this money sits in. Unset = the wallet's main balance. */
  caixinhaId?: string;
  assetId: string;
  amount: number; // quantity, always >= 0 — direction comes from transactionType
  rate: number; // price per unit, ALWAYS in USD (converted at entry time if priced in a foreign currency)
  currency: Currency; // the currency the price was originally quoted in — provenance only, not used for math
  note?: string;
  /** Only set when transactionType is 'Dividend' — the stock/asset that paid it (assetId/assetClass above stay the cash asset actually received) */
  sourceAssetId?: string;
  /** Shared by a Buy/Sell and its auto-booked cash leg + commission leg (see TransactionForm's auto-settle feature) — lets the UI show them as visually connected and keep them in sync when edited. Undefined for standalone transactions. */
  linkGroupId?: string;
}

// One row per Snapshot sheet entry — a timestamped total value per asset
// class, used to plot the portfolio's value-over-time chart.
export interface Snapshot {
  id: string;
  date: string; // ISO yyyy-mm-dd
  assetClass: AssetClass;
  totalValueUSD: number;
  /**
   * True when the row was reconstructed from the transaction log plus
   * historical prices rather than measured on the day (see
   * `src/selectors/rebuildSnapshots.ts`). Optional: every imported or
   * Dashboard-recorded row leaves it unset.
   */
  estimated?: boolean;
}
