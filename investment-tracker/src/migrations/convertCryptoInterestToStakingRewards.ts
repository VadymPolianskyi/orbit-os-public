// i18n-ignore-file — one-off data migrations write stored text, never shown as UI.
/**
 * Reclassifies Crypto 'Interest' transactions as 'Staking Reward'.
 *
 * Crypto rewards were originally logged with the same 'Interest' type as bond
 * coupons and FII rendimentos, because that was the only income type available.
 * They are the same shape mathematically (quantity arrives, no cost outlay), so
 * this only changes the label — holdings, cost basis and P&L are unaffected,
 * since 'Staking Reward' was added to the same INCREASES sets as 'Interest'.
 *
 * Deliberately scoped:
 *  - Crypto only. Stock and Cash 'Interest' rows are real interest/dividends
 *    and are left alone.
 *  - Stablecoins are skipped. Yield on USDT/USDC is lending or savings interest,
 *    not staking — calling it a staking reward would be wrong, and it would
 *    pollute the per-coin reward-rate stats.
 */

// Yield on these is lending/savings, not staking.
const STABLE_SYMBOLS = new Set([
  'USDT', 'USDC', 'USTC', 'USDC(BNB)', 'USDC(OP)', 'DAI', 'BUSD', 'TUSD', 'FDUSD', 'USDE',
]);

export function convertCryptoInterestToStakingRewards() {
  const FLAG = 'investment-crypto-interest-to-staking-rewards';
  if (localStorage.getItem(FLAG)) return;

  const assetRaw = localStorage.getItem('investment-assets');
  const txnRaw = localStorage.getItem('investment-transactions');
  if (!assetRaw || !txnRaw) return;

  const assetStore = JSON.parse(assetRaw);
  const txnStore = JSON.parse(txnRaw);

  const assets: { id: string; symbol: string }[] = assetStore.state.assets;
  const symbolOf = new Map(assets.map((a) => [a.id, a.symbol]));

  const transactions: { transactionType: string; assetClass: string; assetId: string }[] =
    txnStore.state.transactions;

  let converted = 0;
  const skipped: string[] = [];

  for (const t of transactions) {
    if (t.transactionType !== 'Interest' || t.assetClass !== 'Crypto') continue;
    const symbol = symbolOf.get(t.assetId) ?? '';
    if (STABLE_SYMBOLS.has(symbol)) {
      skipped.push(symbol);
      continue;
    }
    t.transactionType = 'Staking Reward';
    converted++;
  }

  if (converted > 0) {
    localStorage.setItem('investment-transactions', JSON.stringify(txnStore));
  }
  console.log(
    `[Migration] convertCryptoInterestToStakingRewards: converted ${converted} transaction(s)` +
      (skipped.length ? `, skipped ${skipped.length} stablecoin row(s) (${[...new Set(skipped)].join(', ')})` : '')
  );

  localStorage.setItem(FLAG, '1');
}
