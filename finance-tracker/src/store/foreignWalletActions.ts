import { useFinancialStore } from './financialStore';
import { useCategoryStore } from './categoryStore';
import { useForeignWalletStore } from './foreignWalletStore';
import { walletCategoryId } from '../selectors/walletSelectors';
import { useTemplateStore } from './templateStore';
import type { MonthlyEntry, SpendingTemplate } from '../types';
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
  /** Spends only; left out of an edit, the entry keeps the one it has. */
  subcategoryId?: string;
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
    subcategoryId: move.kind === 'interest' ? interestSubcategoryId(wallet.id) : move.kind === 'spend' ? move.subcategoryId : undefined,
    name: move.name,
    plannedAmount: move.brl, actualAmount: move.brl,
    currency: wallet.currency, nativePaidAmount: move.native,
    paidDate: move.date,
  };
  const fin = useFinancialStore.getState();
  if (entryId) {
    // The subcategory picked elsewhere survives unless the category changed.
    const before = fin.entries.find((e) => e.id === entryId);
    const keepSub = move.kind === 'spend' && !('subcategoryId' in move) && before?.categoryId === fields.categoryId;
    const next: Partial<MonthlyEntry> = keepSub ? { ...fields, subcategoryId: before?.subcategoryId } : { ...fields };
    // A planned bill paid with the card stays in the month it was planned for, with its plan.
    if (before && !before.isQuickExpense) { delete next.year; delete next.month; delete next.plannedAmount; }
    fin.updateEntry(entryId, next);
    return entryId;
  }
  return fin.addEntry({
    ...fields, isPaid: true, isQuickExpense: true,
    ...(move.kind === 'payment' ? { walletTransferTo: wallet.id } : { paidFromWallet: wallet.id }),
    ...(move.kind === 'interest' ? { cardInterest: true } : {}),
  });
}

/** Pays a planned bill with the card: it adds to the debt and leaves Resto alone. Undone by un-paying it. */
export function payWithForeignCard(entryId: string, wallet: ForeignWallet, { native, brl, date }: Pick<ForeignMove, 'native' | 'brl' | 'date'>): void {
  const fin = useFinancialStore.getState();
  fin.recordPayment(entryId, brl, true, date);
  fin.updateEntry(entryId, { paidFromWallet: wallet.id, currency: wallet.currency, nativePaidAmount: native });
}

/** A recurring payment that can be charged to the card: not a fatura, not per lesson, not in a third currency. */
export function canConnectToCard(x: SpendingTemplate, wallet: ForeignWallet): boolean {
  return x.isRecurring && x.paidFromWallet !== wallet.id && !x.paysCardId && !x.linkedCreditCardId && !x.lessons
    && (!x.currency || x.currency === wallet.currency);
}

/** From now on this recurring payment is charged to the card; months already paid stay as they were paid. */
export function connectToCard(templateId: string, wallet: ForeignWallet, native: number): void {
  useTemplateStore.getState().updateTemplate(templateId, { paidFromWallet: wallet.id, currency: wallet.currency, nativePlannedAmount: native, creditCardId: undefined });
}

/** Back to a payment in reais from the account. */
export function disconnectFromCard(templateId: string): void {
  useTemplateStore.getState().updateTemplate(templateId, { paidFromWallet: undefined, currency: undefined, nativePlannedAmount: undefined });
}

/** Turns a spend already logged on the card into a monthly payment: this one is its first month. */
export function repeatMonthly(entry: MonthlyEntry, wallet: ForeignWallet): void {
  const templateId = useTemplateStore.getState().addTemplate({
    name: entry.name,
    categoryId: entry.categoryId,
    subcategoryId: entry.subcategoryId,
    plannedAmount: entry.actualAmount ?? entry.plannedAmount,
    isRecurring: true,
    recurringMonths: [],
    recurringYears: [],
    // Opening an earlier month of the year must not create a bill there.
    ...(entry.month > 1 ? { skippedMonths: { [entry.year]: Array.from({ length: entry.month - 1 }, (_, i) => i + 1) } } : {}),
    dueDayOfMonth: Number((entry.paidDate ?? '').slice(8, 10)) || undefined,
    currency: wallet.currency,
    nativePlannedAmount: entry.nativePaidAmount,
    paidFromWallet: wallet.id,
  });
  useFinancialStore.getState().updateEntry(entry.id, { templateId });
}
