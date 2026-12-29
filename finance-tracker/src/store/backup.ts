import { useFinancialStore } from './financialStore';
import { useCategoryStore } from './categoryStore';
import { useTemplateStore } from './templateStore';
import { useSavingsStore, dropManualConfirmations } from './savingsStore';
import { useInstallmentStore } from './installmentStore';
import { useCreditCardStore } from './creditCardStore';
import { useDebtStore } from './debtStore';
import { useInvestmentSavingsStore } from './investmentSavingsStore';
import { useSuggestionStore } from './suggestionStore';
import { useShoppingStore } from './shoppingStore';
import { useVehicleStore } from './vehicleStore';
import { useCaixinhaStore } from './caixinhaStore';
import { useProjectStore } from './projectStore';
import { useForeignWalletStore } from './foreignWalletStore';
import { repairAluguelSubcategory } from '../migrations/fixAluguelSubcategoryParent';
import { withUniqueIds } from '../migrations/dedupeStoredIds';
import type { ExportSections, ImportData } from '../utils/exportImport';
import { markEntriesAddedBy, OWNER_ID } from '../utils/addedBy';
import { salaryUSDPerMonth } from '../utils/usdSalary';
import { getCurrentYearMonth } from '../utils/dateUtils';

/** Current contents of every persisted store, in export-file shape. */
export function snapshotStores(): ExportSections {
  const fin = useFinancialStore.getState();
  const cat = useCategoryStore.getState();
  const sav = useSavingsStore.getState();
  const inv = useInvestmentSavingsStore.getState();
  return {
    categories: cat.categories,
    subcategories: cat.subcategories,
    categoryLimits: cat.categoryLimits,
    templates: useTemplateStore.getState().templates,
    entries: fin.entries,
    monthConfigs: fin.monthConfigs,
    skippedTaxMonths: fin.skippedTaxMonths,
    savingGoals: sav.goals,
    savingsTargets: sav.targets,
    monthlySavings: sav.monthlySavings,
    installmentPlans: useInstallmentStore.getState().plans,
    creditCards: useCreditCardStore.getState().cards,
    debts: useDebtStore.getState().debts,
    investmentSavings: { months: inv.months, wallets: inv.wallets, lastSyncedAt: inv.lastSyncedAt, usdRate: inv.usdRate },
    dismissedSuggestions: useSuggestionStore.getState().dismissedSignatures,
    shoppingItems: useShoppingStore.getState().items,
    vehicles: useVehicleStore.getState().vehicles,
    vehicleExpenses: useVehicleStore.getState().expenses,
    caixinhas: useCaixinhaStore.getState().caixinhas,
    walletEarnings: fin.walletEarnings,
    projects: useProjectStore.getState().projects,
    foreignWallets: useForeignWalletStore.getState().wallets,
  };
}

/** Every persisted store; the sync client (main.tsx) subscribes to and rehydrates these. */
export const ALL_PERSISTED_STORES = [
  useFinancialStore,
  useCategoryStore,
  useTemplateStore,
  useSavingsStore,
  useInstallmentStore,
  useCreditCardStore,
  useDebtStore,
  useInvestmentSavingsStore,
  useSuggestionStore,
  useShoppingStore,
  useVehicleStore,
  useCaixinhaStore,
  useProjectStore,
  useForeignWalletStore,
];

/** Calls `cb` after any persisted store changes; returns the unsubscribe. */
export function subscribeAllStores(cb: () => void): () => void {
  const unsubs = ALL_PERSISTED_STORES.map((s) => s.subscribe(cb));
  return () => unsubs.forEach((u) => u());
}

/**
 * Writes a validated import into the stores. Sections the file doesn't carry
 * (an older export) are left untouched rather than wiped. Plain setState, not
 * the stores' own actions — e.g. installmentStore.updatePlan would re-sync
 * entries, and the file's entries are already the synced result.
 */
export function applyImport(data: ImportData): void {
  // A backup from before accounts existed: its spendings were all added by the owner.
  // One from before each month had its own dollar salary: the single one goes to its months.
  const monthConfigs = salaryUSDPerMonth(data.monthConfigs, data.salaryUSD, getCurrentYearMonth());
  useFinancialStore.getState().importData(markEntriesAddedBy(data.entries, OWNER_ID), monthConfigs, data.skippedTaxMonths);
  if (data.categories) useCategoryStore.setState({ categories: data.categories });
  if (data.subcategories) useCategoryStore.setState({ subcategories: data.subcategories });
  if (data.categoryLimits) useCategoryStore.setState({ categoryLimits: data.categoryLimits });
  if (data.templates) useTemplateStore.setState({ templates: data.templates });
  if (data.savingGoals) useSavingsStore.setState({ goals: data.savingGoals });
  if (data.savingsTargets) useSavingsStore.setState({ targets: data.savingsTargets });
  // An older backup can carry hand-ticked ✓ rows; resolve them the same way the v4 migration did.
  if (data.monthlySavings) {
    const { goals } = useSavingsStore.getState();
    useSavingsStore.setState({ monthlySavings: dropManualConfirmations(data.monthlySavings, goals) });
  }
  if (data.installmentPlans) useInstallmentStore.setState({ plans: data.installmentPlans });
  if (data.creditCards) useCreditCardStore.setState({ cards: data.creditCards });
  if (data.debts) useDebtStore.setState({ debts: data.debts });
  if (data.investmentSavings) useInvestmentSavingsStore.setState(data.investmentSavings);
  if (data.dismissedSuggestions) useSuggestionStore.setState({ dismissedSignatures: data.dismissedSuggestions });
  if (data.shoppingItems) useShoppingStore.setState({ items: data.shoppingItems });
  if (data.vehicles) useVehicleStore.setState({ vehicles: data.vehicles });
  if (data.vehicleExpenses) useVehicleStore.setState({ expenses: data.vehicleExpenses });
  if (data.walletEarnings) useFinancialStore.setState({ walletEarnings: data.walletEarnings });
  if (data.caixinhas) useCaixinhaStore.getState().importData(data.caixinhas);
  if (data.projects) useProjectStore.getState().importData(data.projects);
  if (data.foreignWallets) useForeignWalletStore.getState().importData(data.foreignWallets);

  // Same reason as below, for duplicate ids: a backup taken while the store held
  // two rows with one id would bring the duplicate straight back.
  const unique = {
    categories: withUniqueIds(useCategoryStore.getState().categories),
    subcategories: withUniqueIds(useCategoryStore.getState().subcategories),
  };
  if (unique.categories.renamed > 0) useCategoryStore.setState({ categories: unique.categories.rows });
  if (unique.subcategories.renamed > 0) useCategoryStore.setState({ subcategories: unique.subcategories.rows });

  // A backup is a snapshot of whatever state it was taken in, so restoring one
  // can bring back stray "Aluguel/Financ." rows the boot repair already removed
  // (it only runs at startup, before this). Re-run the same pure repair on what
  // was just written.
  const cat = useCategoryStore.getState();
  const fixed = repairAluguelSubcategory({
    categories: cat.categories,
    subcategories: cat.subcategories,
    entries: useFinancialStore.getState().entries,
    templates: useTemplateStore.getState().templates,
    plans: useInstallmentStore.getState().plans,
  });
  if (fixed.changed) {
    useCategoryStore.setState({ subcategories: fixed.subcategories });
    useFinancialStore.setState({ entries: fixed.entries });
    useTemplateStore.setState({ templates: fixed.templates });
    useInstallmentStore.setState({ plans: fixed.plans });
  }
}
