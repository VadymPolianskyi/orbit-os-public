import { useFinancialStore } from './financialStore';
import { useCategoryStore } from './categoryStore';
import { useTemplateStore } from './templateStore';
import { useSavingsStore } from './savingsStore';
import { useInstallmentStore } from './installmentStore';
import { useCreditCardStore } from './creditCardStore';
import { useDebtStore } from './debtStore';
import { useInvestmentSavingsStore } from './investmentSavingsStore';
import { useSuggestionStore } from './suggestionStore';
import { useShoppingStore } from './shoppingStore';
import { useCaixinhaStore } from './caixinhaStore';
import { useVehicleStore } from './vehicleStore';
import { useProjectStore } from './projectStore';
import { useForeignWalletStore } from './foreignWalletStore';
import { countItems, dismissAlert, rescueKeyFor } from '../utils/guardedStorage';
import { t, type TKey } from '../i18n';

// The restore half of utils/guardedStorage.ts: by storage key, which store a
// rescue copy belongs to and what to call it in the UI.

interface Persisted {
  persist: { rehydrate: () => Promise<void> | void };
}

const GUARDED: Record<string, { label: TKey; store: Persisted }> = {
  'finance-entries': { label: 'bbackup.guard.entries', store: useFinancialStore },
  'finance-categories': { label: 'bbackup.guard.categories', store: useCategoryStore },
  'finance-templates': { label: 'bbackup.guard.templates', store: useTemplateStore },
  'finance-savings': { label: 'bbackup.guard.savings', store: useSavingsStore },
  'finance-installments': { label: 'bbackup.guard.installments', store: useInstallmentStore },
  'finance-credit-cards': { label: 'bbackup.guard.cards', store: useCreditCardStore },
  'finance-debts': { label: 'bbackup.guard.debts', store: useDebtStore },
  'finance-investment-savings': { label: 'bbackup.guard.investmentSavings', store: useInvestmentSavingsStore },
  'finance-suggestions': { label: 'bbackup.guard.suggestions', store: useSuggestionStore },
  'finance-shopping': { label: 'bbackup.guard.shopping', store: useShoppingStore },
  'finance-vehicles': { label: 'bbackup.guard.vehicles', store: useVehicleStore },
  'finance-caixinhas': { label: 'bbackup.guard.caixinhas', store: useCaixinhaStore },
  'finance-projects': { label: 'bbackup.guard.projects', store: useProjectStore },
  'finance-foreign-wallets': { label: 'bbackup.guard.foreignWallets', store: useForeignWalletStore },
};

export function guardLabel(name: string): string {
  const label = GUARDED[name]?.label;
  return label ? t(label) : name;
}

/** Row count of the rescue copy kept for a store, 0 when there is none. */
export function rescueSize(name: string): number {
  return countItems(localStorage.getItem(rescueKeyFor(name)));
}

/**
 * Puts the rescue copy back as the store's saved value and rehydrates the live
 * store from it. Returns false when there was nothing to restore.
 */
export async function restoreFromRescue(name: string): Promise<boolean> {
  const entry = GUARDED[name];
  const raw = localStorage.getItem(rescueKeyFor(name));
  if (!entry || !raw) return false;
  localStorage.setItem(name, raw);
  await entry.store.persist.rehydrate();
  dismissAlert(name);
  return true;
}
