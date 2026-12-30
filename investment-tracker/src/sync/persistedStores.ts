// Every persisted store whose data the household shares (see appSync.ts). Kept apart from
// appSync.ts so main.tsx can load the stores only after the sync boot.
import { useTransactionStore } from '../store/transactionStore'
import { useAssetStore } from '../store/assetStore'
import { useWalletStore } from '../store/walletStore'
import { useIncomeStore } from '../store/incomeStore'
import { useSnapshotStore } from '../store/snapshotStore'
import { useStakingStore } from '../store/stakingStore'
import { useSyncSettingsStore } from '../store/syncSettingsStore'
import { useClassColorStore } from '../store/classColorStore'
import { useDashboardConfigStore } from '../store/dashboardConfigStore'
import { usePlanOverridesStore } from '../store/planOverridesStore'
import { useWalletPlanStore } from '../store/walletPlanStore'

export const ALL_PERSISTED_STORES = [
  useTransactionStore,
  useAssetStore,
  useWalletStore,
  useIncomeStore,
  useSnapshotStore,
  useStakingStore,
  useSyncSettingsStore,
  useClassColorStore,
  useDashboardConfigStore,
  useWalletPlanStore,
  usePlanOverridesStore,
]
