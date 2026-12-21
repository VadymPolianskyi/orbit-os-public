// i18n-ignore-file — one-off data migrations write stored text, never shown as UI.
/**
 * Clears `Wallet.defaultCurrency` on any wallet that actually holds Crypto
 * transactions. That field means "single-fiat brokerage — never holds
 * crypto" (see its doc comment in types/index.ts): when set, TransactionForm
 * hides every Crypto asset from the picker for that wallet (`filteredAssets`
 * in TransactionForm.tsx). A wallet that genuinely holds crypto (e.g. one
 * that got a stray `defaultCurrency: 'USD'` from manual setup) contradicts
 * that assumption — its own transaction history proves it isn't fiat-only —
 * so New Transaction silently offered an empty asset list for it.
 */
const FLAG = 'investment-fix-crypto-wallet-default-currency';

interface Wallet {
  id: string;
  name: string;
  defaultCurrency?: string;
}

interface Txn {
  walletId: string;
  assetClass: string;
}

export function fixCryptoWalletDefaultCurrency(): void {
  if (localStorage.getItem(FLAG)) return;

  const walletRaw = localStorage.getItem('investment-wallets');
  const txnRaw = localStorage.getItem('investment-transactions');
  if (!walletRaw || !txnRaw) return;

  const walletStore = JSON.parse(walletRaw);
  const txnStore = JSON.parse(txnRaw);
  const wallets: Wallet[] = walletStore.state.wallets;
  const transactions: Txn[] = txnStore.state.transactions;

  const cryptoWalletIds = new Set(transactions.filter((t) => t.assetClass === 'Crypto').map((t) => t.walletId));

  let fixedCount = 0;
  for (const w of wallets) {
    if (w.defaultCurrency && cryptoWalletIds.has(w.id)) {
      delete w.defaultCurrency;
      fixedCount++;
    }
  }

  if (fixedCount > 0) {
    walletStore.state.wallets = wallets;
    localStorage.setItem('investment-wallets', JSON.stringify(walletStore));
  }
  localStorage.setItem(FLAG, '1');
  console.log(`[Migration] fixCryptoWalletDefaultCurrency: cleared ${fixedCount} wallet(s)`);
}
