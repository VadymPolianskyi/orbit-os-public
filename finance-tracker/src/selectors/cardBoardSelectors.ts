import type { MonthlyEntry } from '../types';

export interface CardBoardGroup {
  cardId: string;
  /** The fatura entries for this card (normally one) — the payment that actually leaves the account. */
  bills: MonthlyEntry[];
  /** What was charged to the card this month: parcelas, card templates, one-off card charges. */
  charges: MonthlyEntry[];
}

export interface BoardSplit {
  /** Everything paid straight from the account — the categories of the planning board. */
  normal: MonthlyEntry[];
  /** One group per card, in first-seen order. */
  cards: CardBoardGroup[];
}

/**
 * Splits a month's Orçamento entries so card activity doesn't mix with the
 * month's own planned payments: a fatura (`linkedCreditCardId`) and the
 * charges on that card (`creditCardId`) sit together under the card.
 *
 * Expects entries already without ad-hoc ones (MonthDetail drops
 * `isQuickExpense`). A parcelado purchase is excluded anyway, matching the
 * card's itemised total in Pagamentos → Cartões: its parcelas carry it.
 */
export function splitBoardByCard(entries: MonthlyEntry[]): BoardSplit {
  const normal: MonthlyEntry[] = [];
  const byCard = new Map<string, CardBoardGroup>();
  const group = (cardId: string) => {
    let g = byCard.get(cardId);
    if (!g) {
      g = { cardId, bills: [], charges: [] };
      byCard.set(cardId, g);
    }
    return g;
  };
  for (const e of entries) {
    if (e.purchaseInstallmentPlanId) continue;
    if (e.linkedCreditCardId) group(e.linkedCreditCardId).bills.push(e);
    else if (e.creditCardId) group(e.creditCardId).charges.push(e);
    else normal.push(e);
  }
  return { normal, cards: [...byCard.values()] };
}
