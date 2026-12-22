import type { MonthlyEntry } from '../types';

/**
 * How a lançamento relates to "what was this money for" — the question the
 * Insights → Categorias views answer, as opposed to "what left the account",
 * which is what Resto, Mensal and Anual answer (`countableEntries`).
 *
 * - `fatura`    — a card bill. It pays for purchases that are already counted
 *                 in their own categories, so here it counts as 0.
 * - `parcela`   — one installment of a parcelado card purchase. The purchase
 *                 itself (an avulso, full amount, on the day it was bought)
 *                 already counts, so its parcelas count as 0.
 * - `avulso`    — logged after the fact; always real.
 * - `cartao`    — a planned charge on a card (e.g. a subscription billed to
 *                 Nubank). Nobody ticks those paid — the fatura is what gets
 *                 paid — so it counts once its month has started.
 * - `planejado` — a planned-board entry paid from the account; counts what was
 *                 actually paid (including a partial payment). The account payment of a
 *                 card's fatura is one of these: only its un-itemised part counts.
 */
export type EntryKind = 'avulso' | 'planejado' | 'cartao' | 'parcela' | 'fatura';

export interface YearMonth {
  year: number;
  month: number;
}

/** Installment plans that bill a "Registrar gasto" card purchase already counted in full. */
export function purchasePlanIds(entries: MonthlyEntry[]): Set<string> {
  const ids = new Set<string>();
  for (const e of entries) if (e.purchaseInstallmentPlanId) ids.add(e.purchaseInstallmentPlanId);
  return ids;
}

export function entryKind(e: MonthlyEntry, purchasePlans: Set<string>): EntryKind {
  if (e.linkedCreditCardId) return 'fatura';
  if (e.installmentPlanId && purchasePlans.has(e.installmentPlanId)) return 'parcela';
  if (e.isQuickExpense) return 'avulso';
  if (e.creditCardId) return 'cartao';
  return 'planejado';
}

function monthStarted(e: MonthlyEntry, today: YearMonth): boolean {
  return e.year < today.year || (e.year === today.year && e.month <= today.month);
}

/**
 * Centavos this entry contributes to its category's spending (see EntryKind).
 * `walletLeft` (walletSelectors.walletRemainders) is what each transfer to someone's
 * wallet still counts once their logged spends are taken out; without it a transfer
 * counts in full. `itemised` (caixinhaSelectors.itemisedFaturas) is the part of each fatura
 * payment its logged charges explain: they count in their own categories, so only the rest
 * counts here; without it the same purchases count twice.
 */
export function categorySpend(e: MonthlyEntry, purchasePlans: Set<string>, today: YearMonth, walletLeft?: Map<string, number>, itemised?: Map<string, number>): number {
  if (e.walletTransferTo) return walletLeft?.get(e.id) ?? e.actualAmount ?? e.plannedAmount;
  switch (entryKind(e, purchasePlans)) {
    case 'fatura':
    case 'parcela':
      return 0;
    case 'avulso':
      return e.actualAmount ?? e.plannedAmount;
    case 'cartao':
      if (e.isPaid) return e.actualAmount ?? e.plannedAmount;
      return monthStarted(e, today) ? e.plannedAmount : 0;
    case 'planejado':
      // Unpaid: a partial payment already made.
      return Math.max(0, (e.isPaid ? e.actualAmount ?? e.plannedAmount : e.actualAmount ?? 0) - (itemised?.get(e.id) ?? 0));
  }
}
