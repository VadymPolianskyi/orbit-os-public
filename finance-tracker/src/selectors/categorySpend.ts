import type { CreditCard, MonthlyEntry } from '../types';
import { cancelledByRefunds, itemisedFaturas } from './caixinhaSelectors';
import { walletRemainders } from './walletSelectors';

/**
 * How a lançamento relates to "what was this money for" — the question the
 * Insights → Categorias views answer, as opposed to "what left the account",
 * which is what Resto, Mensal and Anual answer (`countableEntries`).
 *
 * - `fatura`    — a card bill. It pays for purchases that are already counted
 *                 in their own categories, so here it counts as 0.
 * - `parcelado` — a card purchase split into parcelas. It counts 0 on the day it was
 *                 bought: a R$450 yearly subscription in 12x costs R$37,50 a month, not
 *                 R$450 in December.
 * - `parcela`   — one installment of that purchase, counted like any planned card charge,
 *                 in the month of the fatura that carries it.
 * - `avulso`    — logged after the fact; always real.
 * - `cartao`    — a planned charge on a card (e.g. a subscription billed to
 *                 Nubank). Nobody ticks those paid — the fatura is what gets
 *                 paid — so it counts once its month has started.
 * - `planejado` — a planned-board entry paid from the account; counts what was
 *                 actually paid (including a partial payment). The account payment of a
 *                 card's fatura is one of these: only its un-itemised part counts.
 */
export type EntryKind = 'avulso' | 'planejado' | 'cartao' | 'parcelado' | 'parcela' | 'fatura';

export interface YearMonth {
  year: number;
  month: number;
}

/**
 * Installment plans that bill a card purchase. Only the ones whose parcelas exist: a
 * purchase left without them counts itself, or the money would count nowhere.
 */
export function purchasePlanIds(entries: MonthlyEntry[]): Set<string> {
  const billed = new Set<string>();
  for (const e of entries) if (e.installmentPlanId) billed.add(e.installmentPlanId);
  const ids = new Set<string>();
  for (const e of entries) if (e.purchaseInstallmentPlanId && billed.has(e.purchaseInstallmentPlanId)) ids.add(e.purchaseInstallmentPlanId);
  return ids;
}

export function entryKind(e: MonthlyEntry, purchasePlans: Set<string>): EntryKind {
  if (e.linkedCreditCardId) return 'fatura';
  if (e.installmentPlanId && purchasePlans.has(e.installmentPlanId)) return 'parcela';
  if (e.purchaseInstallmentPlanId && purchasePlans.has(e.purchaseInstallmentPlanId)) return 'parcelado';
  if (e.isQuickExpense) return 'avulso';
  if (e.creditCardId) return 'cartao';
  return 'planejado';
}

function monthStarted(e: MonthlyEntry, today: YearMonth): boolean {
  return e.year < today.year || (e.year === today.year && e.month <= today.month);
}

export interface SpendCounter {
  kind: (e: MonthlyEntry) => EntryKind;
  /** Centavos this entry contributes to its category's spending (see EntryKind). */
  spend: (e: MonthlyEntry) => number;
  /** Centavos it was planned to take: board entries, card charges and parcelas; 0 for the rest. */
  plan: (e: MonthlyEntry) => number;
  /** Fatura payment: the part its logged charges explain. */
  itemised: (e: MonthlyEntry) => number;
}

/**
 * The by-purpose rule over a set of entries (pass them all, not one month: purchases,
 * parcelas, estornos and wallet spends point at each other across months).
 *
 * - A transfer to someone's wallet counts what their logged spends leave unexplained.
 * - A fatura payment counts what its logged charges leave unexplained: they count in their
 *   own categories.
 * - An estorno of a parcelado purchase cancels parcelas still to come, so those count less
 *   and the estorno itself counts only what is really money back.
 */
export function spendCounter(entries: MonthlyEntry[], today: YearMonth, cards: CreditCard[] = []): SpendCounter {
  const plans = purchasePlanIds(entries);
  const walletLeft = walletRemainders(entries);
  const itemisedBy = itemisedFaturas(entries, cards);
  const cancelledBy = cancelledByRefunds(entries, cards);
  const kind = (e: MonthlyEntry) => entryKind(e, plans);
  const itemised = (e: MonthlyEntry) => itemisedBy.get(e.id) ?? 0;
  const cancelled = (e: MonthlyEntry) => cancelledBy.get(e.id) ?? 0;

  const spend = (e: MonthlyEntry): number => {
    if (e.walletTransferTo) return walletLeft.get(e.id) ?? e.actualAmount ?? e.plannedAmount;
    switch (kind(e)) {
      case 'fatura':
      case 'parcelado':
        return 0;
      case 'avulso':
        return (e.actualAmount ?? e.plannedAmount) + cancelled(e);
      case 'cartao':
      case 'parcela':
        if (e.isPaid) return Math.max(0, (e.actualAmount ?? e.plannedAmount) - cancelled(e));
        return monthStarted(e, today) ? Math.max(0, e.plannedAmount - cancelled(e)) : 0;
      case 'planejado':
        // Unpaid: a partial payment already made.
        return Math.max(0, (e.isPaid ? e.actualAmount ?? e.plannedAmount : e.actualAmount ?? 0) - itemised(e));
    }
  };
  const plan = (e: MonthlyEntry): number => {
    const k = kind(e);
    if (k !== 'planejado' && k !== 'cartao' && k !== 'parcela') return 0;
    return Math.max(0, e.plannedAmount - itemised(e) - cancelled(e));
  };
  return { kind, spend, plan, itemised };
}
