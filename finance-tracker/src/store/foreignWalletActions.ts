import { useFinancialStore } from './financialStore';
import { useCategoryStore } from './categoryStore';
import { useForeignWalletStore } from './foreignWalletStore';
import { walletCategoryId } from '../selectors/walletSelectors';
import type { ForeignWallet } from '../types/foreignWallet';

/** Subcategory a card's interest is filed under, inside the card's own category. */
export const interestSubcategoryId = (walletId: string) => `sub-interest-${walletId}`;

/** The card's own category (payments of old debt, interest), created once with fixed ids and kept named like the card. */
export function ensureForeignCategory(wallet: ForeignWallet): string {
  const id = walletCategoryId(wallet.id);
  const { categories, subcategories } = useCategoryStore.getState();
  const mine = categories.find((c) => c.id === id);
  if (!mine) useCategoryStore.setState({ categories: [...categories, { id, name: wallet.name, color: wallet.color, icon: '💳' }] });
  else if (mine.name !== wallet.name || mine.color !== wallet.color) {
    useCategoryStore.setState({ categories: categories.map((c) => (c.id === id ? { ...c, name: wallet.name, color: wallet.color } : c)) });
  }
  const subId = interestSubcategoryId(wallet.id);
  if (!subcategories.some((s) => s.id === subId)) {
    useCategoryStore.setState({ subcategories: [...subcategories, { id: subId, categoryId: id, name: 'Juros' }] }); // i18n-ignore
  }
  return id;
}

export function saveForeignWallet(data: Omit<ForeignWallet, 'id' | 'topUps'>, id?: string): string {
  const store = useForeignWalletStore.getState();
  const walletId = id ?? store.addWallet(data);
  if (id) store.updateWallet(id, data);
  ensureForeignCategory({ ...data, id: walletId, topUps: [] });
  return walletId;
}

export interface ForeignMove {
  kind: 'spend' | 'interest' | 'payment';
  /** Minor units of the card's currency. */
  native: number;
  /** Centavos: a spend's worth in reais, or what really left the account for a payment. */
  brl: number;
  date: string;
  name: string;
  /** Spends only. */
  categoryId?: string;
}

/**
 * Adds (or, with `entryId`, corrects) a movement of the card. A payment leaves the account, so
 * it counts in Resto; a spend and interest never do (paidFromWallet), they count by purpose.
 */
export function saveForeignMove(wallet: ForeignWallet, move: ForeignMove, entryId?: string): string {
  const own = ensureForeignCategory(wallet);
  const [year, month] = move.date.split('-').map(Number);
  const fields = {
    year, month,
    categoryId: move.kind === 'spend' ? move.categoryId ?? own : own,
    subcategoryId: move.kind === 'interest' ? interestSubcategoryId(wallet.id) : undefined,
    name: move.name,
    plannedAmount: move.brl, actualAmount: move.brl,
    currency: wallet.currency, nativePaidAmount: move.native,
    paidDate: move.date,
  };
  const fin = useFinancialStore.getState();
  if (entryId) {
    // The subcategory picked elsewhere survives unless the category changed.
    const before = fin.entries.find((e) => e.id === entryId);
    const keepSub = move.kind === 'spend' && before?.categoryId === fields.categoryId;
    fin.updateEntry(entryId, keepSub ? { ...fields, subcategoryId: before?.subcategoryId } : fields);
    return entryId;
  }
  return fin.addEntry({
    ...fields, isPaid: true, isQuickExpense: true,
    ...(move.kind === 'payment' ? { walletTransferTo: wallet.id } : { paidFromWallet: wallet.id }),
    ...(move.kind === 'interest' ? { cardInterest: true } : {}),
  });
}
