// The one-off data migrations of this browser's own data (each self-guarded by a flag).
// They run only when sync is off: with sync on, the server's document is already migrated,
// and a fresh browser (Joyce's, a new laptop) would otherwise re-import every history
// batch on top of it. Must run before any store module is imported (see main.tsx).
import { foldCaixinhaWalletsMigration } from './migrations/foldCaixinhaWallets'
import { convertCryptoInterestToStakingRewards } from './migrations/convertCryptoInterestToStakingRewards'
import { fixCryptoWalletDefaultCurrency } from './migrations/fixCryptoWalletDefaultCurrency'
import { fillCuratedAssetProfiles } from './migrations/fillCuratedAssetProfiles'
import { fixStablecoinZeroRates } from './migrations/fixStablecoinZeroRates'

export function runLegacyMigrations(): void {
  // Turns every caixinha-wallet into a caixinha of its bank.
  foldCaixinhaWalletsMigration()
  // Relabels Crypto 'Interest' rows as 'Staking Reward'.
  convertCryptoInterestToStakingRewards()
  // A wallet with Crypto transactions can't be a single-fiat brokerage: clear its defaultCurrency.
  fixCryptoWalletDefaultCurrency()
  // Curated profiles for known assets; asset ids are final by now.
  fillCuratedAssetProfiles()
  // A USD stablecoin row saved without a rate is booked at $0.00; it is always $1.
  fixStablecoinZeroRates()
}
