import { isForeignWalletId } from './walletSelectors';
import type { MonthlyEntry } from '../types';

/**
 * Estornos — a purchase cancelled, its money back. An estorno is a lançamento of its own:
 * a paid avulso with a NEGATIVE amount, dated the day the money came back and pointing at
 * the purchase (`refundOf`), with the same category, card and wallet. So every total that
 * sums amounts nets out by itself, in the month of the return, and the purchase stays as
 * it was. Where the credit lands on a card's faturas: caixinhaSelectors.cardRefunds.
 */
export const isRefund = (e: MonthlyEntry): boolean => !!e.refundOf;

const amountOf = (e: MonthlyEntry) => e.actualAmount ?? e.plannedAmount;

/** The day a lançamento happened: paid date, else its due day, else the 1st. */
export function refundableSince(e: MonthlyEntry): string {
  if (e.paidDate) return e.paidDate.slice(0, 10);
  const last = new Date(e.year, e.month, 0).getDate();
  return `${e.year}-${String(e.month).padStart(2, '0')}-${String(Math.min(e.dueDayOfMonth ?? 1, last)).padStart(2, '0')}`;
}

/** Purchase id → how much of it came back (centavos, > 0). */
export function refundedByEntry(entries: MonthlyEntry[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const e of entries) if (e.refundOf) out.set(e.refundOf, (out.get(e.refundOf) ?? 0) - amountOf(e));
  return out;
}

export function refundedAmount(entryId: string, entries: MonthlyEntry[]): number {
  return entries.reduce((s, e) => (e.refundOf === entryId ? s - amountOf(e) : s), 0);
}

/** What can still be estornado of a lançamento. */
export function refundableAmount(e: MonthlyEntry, entries: MonthlyEntry[]): number {
  return Math.max(0, amountOf(e) - refundedAmount(e.id, entries));
}

/**
 * Can this lançamento be estornado? Something bought or paid, not yet fully returned.
 * Not a fatura or a wallet transfer (they pay for purchases, which are what gets
 * cancelled), nor a parcela of a purchase (estornar the purchase itself).
 */
export function canRefund(e: MonthlyEntry, entries: MonthlyEntry[], todayISO: string): boolean {
  // A card in another currency keeps its own amount in that currency: correct or delete the row instead.
  if (isForeignWalletId(e.paidFromWallet)) return false;
  if (e.refundOf || e.linkedCreditCardId || e.paysCardId || e.walletTransferTo) return false;
  // A planned card charge is never ticked paid: it is real once its day has come.
  if (!e.isPaid && !(e.creditCardId && refundableSince(e) <= todayISO)) return false;
  if (e.installmentPlanId && entries.some((x) => x.purchaseInstallmentPlanId === e.installmentPlanId)) return false;
  return refundableAmount(e, entries) > 0;
}
