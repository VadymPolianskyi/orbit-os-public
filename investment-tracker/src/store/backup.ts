import { useTransactionStore } from './transactionStore';
import { useAssetStore } from './assetStore';
import { useWalletStore } from './walletStore';
import { useIncomeStore } from './incomeStore';
import { useSnapshotStore } from './snapshotStore';
import { useStakingStore } from './stakingStore';
import { useSyncSettingsStore } from './syncSettingsStore';
import type { ExportSections, ImportData } from '../utils/exportImport';
import { foldCaixinhaWallets } from '../utils/caixinhas';

/** Current contents of every persisted user-data store, in export-file shape. */
export function snapshotStores(): ExportSections {
  const sync = useSyncSettingsStore.getState();
  return {
    transactions: useTransactionStore.getState().transactions,
    assets: useAssetStore.getState().assets,
    wallets: useWalletStore.getState().wallets,
    income: useIncomeStore.getState().records,
    snapshots: useSnapshotStore.getState().snapshots,
    staking: useStakingStore.getState().positions,
    syncSettings: { salarySyncTarget: sync.salarySyncTarget, pendingSalaryReceipts: sync.pendingSalaryReceipts },
  };
}

/**
 * Writes a validated import into the stores (replace, not merge). Sections the
 * file doesn't carry are left untouched rather than wiped. Plain setState, not
 * the stores' own import* actions — those append instead of replacing.
 */
export function applyImport(data: ImportData): void {
  // A backup written before caixinhas became part of their wallet still lists
  // them as wallets with a parentId; fold them in rather than resurrecting that.
  const folded = foldCaixinhaWallets({ wallets: data.wallets, transactions: data.transactions, staking: data.staking });
  useTransactionStore.setState({ transactions: folded.transactions });
  useAssetStore.setState({ assets: data.assets });
  useWalletStore.setState({ wallets: folded.wallets });
  if (data.income) useIncomeStore.setState({ records: data.income });
  if (data.snapshots) useSnapshotStore.setState({ snapshots: data.snapshots });
  if (data.staking) useStakingStore.setState({ positions: folded.staking });
  if (data.syncSettings) useSyncSettingsStore.setState(data.syncSettings);
}
