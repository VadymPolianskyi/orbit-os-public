import { useFinancialStore } from './financialStore';
import { useCategoryStore } from './categoryStore';
import { walletCategoryId } from '../selectors/walletSelectors';
import { personName } from '../sync/people';
import type { MonthlyEntry } from '../types';

function ymOf(date: string): { year: number; month: number } {
  const [y, m] = date.split('-').map(Number);
  return { year: y, month: m };
}

/** The category transfers to `person` are filed under ("👛 Carteira Joyce"), created once with a fixed id. */
export function ensureWalletCategory(person: string): string {
  const id = walletCategoryId(person);
  const store = useCategoryStore.getState();
  if (!store.categories.some((c) => c.id === id)) {
    useCategoryStore.setState({
      categories: [...store.categories, { id, name: `Carteira ${personName(person).split(' ')[0]}`, color: '#db2777', icon: '👛' }], // i18n-ignore
    });
  }
  return id;
}

/** Money sent from the account to `person`'s wallet: a paid avulso that counts in Resto. */
export function addWalletTransfer(person: string, amount: number, date: string, note: string): string {
  const categoryId = ensureWalletCategory(person);
  const { year, month } = ymOf(date);
  return useFinancialStore.getState().addEntry({
    year, month, categoryId,
    name: note.trim() || `→ ${personName(person).split(' ')[0]}`, // i18n-ignore
    plannedAmount: amount, actualAmount: amount, isPaid: true, paidDate: date,
    isQuickExpense: true, walletTransferTo: person,
  });
}

/** What a return stores: the amount (positive in) goes in negative, in the month of its date. */
function returnFields(person: string, amount: number, date: string, note: string) {
  return {
    ...ymOf(date),
    name: note.trim() || `← ${personName(person).split(' ')[0]}`, // i18n-ignore
    plannedAmount: -amount, actualAmount: -amount, paidDate: date,
  };
}

/** Money `person` sent back to the account: a negative transfer, so it returns to that month's Resto. */
export function addWalletReturn(person: string, amount: number, date: string, note: string): string {
  return useFinancialStore.getState().addEntry({
    ...returnFields(person, amount, date, note),
    categoryId: ensureWalletCategory(person),
    isPaid: true, isQuickExpense: true, walletTransferTo: person,
  });
}

export function updateWalletReturn(entry: MonthlyEntry, amount: number, date: string, note: string): void {
  useFinancialStore.getState().updateEntry(entry.id, returnFields(entry.walletTransferTo!, amount, date, note));
}
