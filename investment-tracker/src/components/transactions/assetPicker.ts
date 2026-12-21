import type { AssetDef, Transaction } from '../../types';
import { CURRENCY_SYMBOLS, signedQuantity } from '../../selectors/portfolioSelectors';
import { classifyAsset, INSTRUMENT_LABELS } from '../../utils/assetCategories';
import { cryptoCategoryOf, cryptoCategoryLabel } from '../../utils/cryptoCategories';
import { t } from '../../i18n';
import { assetClassLabel } from '../../utils/labels';

export interface AssetPickerGroups {
  /** Assets this wallet already holds or has traded, plus never-used ones and shared currency assets. */
  wallet: AssetDef[];
  /** Assets so far used only in other wallets — still pickable, just listed after. */
  other: AssetDef[];
}

/**
 * The transaction form's asset list, split in two. It used to hide an asset
 * used only in another wallet altogether (to keep IBKR's US tickers out of the
 * XP form), which made it impossible to book the first ETH on Binance when ETH
 * had only ever been held in Trust. Now those go in a second group instead.
 * A fiat-only wallet (`defaultCurrency`) still never offers Crypto.
 */
export function assetPickerGroups(
  assets: AssetDef[],
  transactions: Transaction[],
  walletId: string,
  opts: { assetClass?: AssetDef['assetClass']; fiatOnlyWallet?: boolean } = {},
): AssetPickerGroups {
  const inWallet = new Set<string>();
  const elsewhere = new Set<string>();
  for (const t of transactions) (t.walletId === walletId ? inWallet : elsewhere).add(t.assetId);
  const wallet: AssetDef[] = [];
  const other: AssetDef[] = [];
  for (const a of assets) {
    if (opts.assetClass && a.assetClass !== opts.assetClass) continue;
    if (opts.fiatOnlyWallet && a.assetClass === 'Crypto') continue;
    const onlyElsewhere = elsewhere.has(a.id) && !inWallet.has(a.id) && !CURRENCY_SYMBOLS.has(a.symbol);
    (onlyElsewhere && walletId ? other : wallet).push(a);
  }
  other.sort((a, b) => a.symbol.localeCompare(b.symbol));
  return { wallet, other };
}

export interface AssetPickerSection {
  /** Optgroup label, e.g. "In XP now · FIIs (real estate funds)". */
  label: string;
  /** `held` = has a balance in this wallet now; `past` = held here once; `unused` = never booked anywhere; `other` = used only in other wallets. */
  kind: 'held' | 'past' | 'unused' | 'other';
  assets: AssetDef[];
}

// A closed position leaves a float crumb (-3.6e-12) after many buy/sell rows.
const HELD_EPSILON = 1e-8;

// FIIs first, as in the reported example ("FIIs, then stocks"); cash sweep last —
// a Deposit/Dividend picks it automatically anyway.
const CATEGORY_ORDER = ['FII', 'Stock', 'ETF', 'Fund', 'Bond', 'Other'];

/** Category heading for an asset: instrument type for Stock/UA, coin category for Crypto, "Cash" for currencies, else its class. */
export function pickerCategory(a: AssetDef): { key: string; label: string } {
  if (CURRENCY_SYMBOLS.has(a.symbol)) return { key: '~cash', label: t('tx.picker.cash') };
  if (a.assetClass === 'Crypto') return { key: cryptoCategoryOf(a), label: cryptoCategoryLabel(cryptoCategoryOf(a)) };
  if (a.assetClass === 'Stock' || a.assetClass === 'UA') {
    const { instrument } = classifyAsset(a);
    if (instrument === 'Cash') return { key: '~cash', label: t('tx.picker.cash') };
    return { key: instrument, label: INSTRUMENT_LABELS[instrument] };
  }
  return { key: a.assetClass, label: assetClassLabel(a.assetClass) };
}

function categoryRank(key: string): number {
  if (key === '~cash') return 1000;
  const i = CATEGORY_ORDER.indexOf(key);
  return i >= 0 ? i : 100; // crypto categories / classes: after the known ones, alphabetical among themselves
}

const bySymbol = (a: AssetDef, b: AssetDef) => a.symbol.localeCompare(b.symbol);

/**
 * The asset list as ordered sections: what this wallet holds **now**, split by
 * category (FIIs, Stocks, … — coin category on a crypto wallet); then what it
 * held before (a late dividend can still come from it); then never-used assets;
 * then assets used only in other wallets. Same filters as `assetPickerGroups`
 * (its `wallet` group = every section but `other`).
 */
export function assetPickerSections(
  assets: AssetDef[],
  transactions: Transaction[],
  walletId: string,
  walletName: string,
  opts: { assetClass?: AssetDef['assetClass']; fiatOnlyWallet?: boolean } = {},
): AssetPickerSection[] {
  const { wallet, other } = assetPickerGroups(assets, transactions, walletId, opts);
  const qty = new Map<string, number>();
  const usedAnywhere = new Set<string>();
  for (const t of transactions) {
    usedAnywhere.add(t.assetId);
    if (t.walletId === walletId) qty.set(t.assetId, (qty.get(t.assetId) ?? 0) + signedQuantity(t));
  }

  const held = new Map<string, { label: string; assets: AssetDef[] }>();
  const past: AssetDef[] = [];
  const unused: AssetDef[] = [];
  for (const a of wallet) {
    const q = qty.get(a.id);
    if (q !== undefined && Math.abs(q) > HELD_EPSILON) {
      const c = pickerCategory(a);
      if (!held.has(c.key)) held.set(c.key, { label: c.label, assets: [] });
      held.get(c.key)!.assets.push(a);
    } else if (q !== undefined) {
      past.push(a);
    } else {
      unused.push(a);
    }
  }

  const sections: AssetPickerSection[] = [...held.entries()]
    .sort(([a], [b]) => categoryRank(a) - categoryRank(b) || a.localeCompare(b))
    .map(([, g]) => ({ kind: 'held' as const, label: t('tx.picker.heldNow', { wallet: walletName, category: g.label }), assets: g.assets.sort(bySymbol) }));
  if (past.length) sections.push({ kind: 'past', label: t('tx.picker.heldBefore', { wallet: walletName }), assets: past.sort(bySymbol) });
  if (unused.length) {
    // Currency assets of other classes land here too; "never used" only when truly so.
    const label = unused.every((a) => !usedAnywhere.has(a.id)) ? t('tx.picker.notUsedYet') : t('tx.picker.notUsedHere');
    sections.push({ kind: 'unused', label, assets: unused.sort(bySymbol) });
  }
  if (other.length) sections.push({ kind: 'other', label: t('tx.picker.other'), assets: other });
  return sections;
}
