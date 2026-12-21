// i18n-ignore-file — one-off data migrations write stored text, never shown as UI.
import { foldCaixinhaWallets } from '../utils/caixinhas';

const FLAG = 'migration:foldCaixinhaWallets:v1';

/**
 * Caixinhas were wallets with a `parentId` ("NuBank (Carro)" next to "NuBank"),
 * so every screen except Settings showed them as separate wallets. They are now
 * labelled pots inside their bank — see `Wallet.caixinhas`. This rewrites the
 * stored data once; the same fold runs on backup import for files that predate it.
 *
 * Runs after `setupNubankSubwallets`, which is what creates the sub-wallets on a
 * browser that has never seen this app.
 */
export function foldCaixinhaWalletsMigration(): void {
  if (localStorage.getItem(FLAG)) return;

  const walletsRaw = localStorage.getItem('investment-wallets');
  const transactionsRaw = localStorage.getItem('investment-transactions');
  if (!walletsRaw || !transactionsRaw) return; // nothing imported yet — try again next load

  try {
    const walletsState = JSON.parse(walletsRaw);
    const transactionsState = JSON.parse(transactionsRaw);
    const stakingRaw = localStorage.getItem('investment-staking');
    const stakingState = stakingRaw ? JSON.parse(stakingRaw) : null;

    const result = foldCaixinhaWallets({
      wallets: walletsState.state.wallets ?? [],
      transactions: transactionsState.state.transactions ?? [],
      staking: stakingState?.state?.positions ?? [],
    });

    if (result.folded > 0 || result.wallets.some((w, i) => w !== walletsState.state.wallets[i])) {
      walletsState.state.wallets = result.wallets;
      transactionsState.state.transactions = result.transactions;
      localStorage.setItem('investment-wallets', JSON.stringify(walletsState));
      localStorage.setItem('investment-transactions', JSON.stringify(transactionsState));
      if (stakingState?.state) {
        stakingState.state.positions = result.staking;
        localStorage.setItem('investment-staking', JSON.stringify(stakingState));
      }
      if (result.folded > 0) console.warn(`[Investment] Folded ${result.folded} caixinha wallet(s) into their parent wallet`);
    }
    localStorage.setItem(FLAG, '1');
  } catch (err) {
    // Leave the flag unset so a later load retries, but never block boot over it.
    console.warn('[Investment] foldCaixinhaWallets failed', err);
  }
}
