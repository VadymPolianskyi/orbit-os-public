/**
 * Which wallets `AssetClassPage`'s tab bar folds behind "Show N hidden
 * wallets". Pure so it can be tested without rendering the page — same reason
 * `salaryReceiptQueue.ts` is split out of its listener.
 */

// The same threshold `assetHoldings` uses to drop fully-closed positions:
// after dozens of buy/sell rows a closed balance is a float crumb like 1e-8,
// not a clean 0, so an exact `=== 0` test would leave emptied wallets visible.
export const EMPTY_WALLET_THRESHOLD = 0.01;

export interface WalletFoldInput {
  /** The wallet's value in this asset class, USD. */
  value: number;
  /** `Wallet.hidden` — the user's explicit choice in Wallets & Assets. */
  explicitlyHidden: boolean;
  /** Whether this wallet is the one currently being viewed. */
  isSelected: boolean;
}

/**
 * A wallet is folded away when it's explicitly hidden, or when it holds
 * nothing in this class any more — an emptied-out account is history, not
 * somewhere you'd go looking, and a row of $0.00 tabs buries the wallets that
 * do hold something.
 *
 * The selected wallet is never folded away: it's reachable through the very
 * toggle that would hide it, and it shouldn't vanish out from under the view
 * it's driving (which is also how an empty wallet's own transaction history
 * stays reachable).
 */
export function isWalletFolded({ value, explicitlyHidden, isSelected }: WalletFoldInput): boolean {
  if (isSelected) return false;
  return explicitlyHidden || Math.abs(value) < EMPTY_WALLET_THRESHOLD;
}
