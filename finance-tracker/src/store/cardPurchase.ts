import { useFinancialStore } from './financialStore';
import { useInstallmentStore } from './installmentStore';
import { useCreditCardStore } from './creditCardStore';
import { useCategoryStore } from './categoryStore';
import { useDebtStore } from './debtStore';
import { useCaixinhaStore } from './caixinhaStore';
import type { CreditCard, MonthlyEntry } from '../types';
import { faturaMonthFor } from '../selectors/caixinhaSelectors';

/**
 * "Registrar gasto" for something bought on a card in N parcelas.
 *
 * Two records, each answering a different question:
 * - the **purchase** — a quick-expense entry dated the day you bought it, for
 *   the full amount. That's what Gastos avulsos lists and analyses: when, on
 *   what, how much.
 * - an **InstallmentPlan** charged to the same card, starting the month after
 *   the purchase, so each fatura carries one parcela (Pagamentos → Cartões /
 *   Parcelamentos).
 *
 * Both are card charges, so neither touches Resto (`countableEntries`); the
 * purchase is left out of the card's itemised total (`isCardCharge`) because
 * the parcelas already cover it. The two point at each other
 * (`purchaseInstallmentPlanId` / `purchaseEntryId`): deleting the purchase
 * deletes its parcelas; deleting the plan turns the purchase back into a plain
 * card charge.
 */
export interface CardPurchaseInput {
  name: string;
  categoryId: string;
  subcategoryId?: string;
  amount: number; // centavos, the whole purchase
  date: string; // ISO yyyy-mm-dd, the day of the purchase
  /** 'HH:MM'; undefined = unknown. Left out, the store decides (now, when the date is today). */
  time?: string;
  creditCardId?: string;
  installments: number; // 1 = à vista
}

export const MAX_INSTALLMENTS = 24;

/**
 * The first parcela lands on the purchase's fatura: by the card's closing day
 * when it has one (Nubank, closes 26: a purchase on the 27th is two faturas
 * away), otherwise the month after the purchase.
 */
export function firstInstallmentMonth(dateISO: string, card?: CreditCard): { year: number; month: number } {
  if (card?.closingDay) return faturaMonthFor(card, dateISO);
  const [y, m] = dateISO.split('-').map(Number);
  return m === 12 ? { year: y + 1, month: 1 } : { year: y, month: m + 1 };
}

export function installmentAmount(total: number, installments: number): number {
  return Math.round(total / Math.max(1, installments));
}

/** Creates or updates the purchase entry and keeps its installment plan in step. Returns the entry id. */
export function saveCardPurchase(input: CardPurchaseInput, existing?: MonthlyEntry): string {
  const fin = useFinancialStore.getState();
  const inst = useInstallmentStore.getState();
  const [y, m, d] = input.date.split('-').map(Number);
  const n = Math.min(MAX_INSTALLMENTS, Math.max(1, Math.floor(input.installments)));
  const creditCardId = input.creditCardId || undefined;

  const fields = {
    name: input.name.trim(),
    categoryId: input.categoryId,
    subcategoryId: input.subcategoryId || undefined,
    plannedAmount: input.amount,
    actualAmount: input.amount,
    paidDate: input.date,
    ...('time' in input ? { paidTime: input.time } : {}),
    dueDayOfMonth: d,
    year: y,
    month: m,
    creditCardId,
  };

  let entryId: string;
  if (existing) {
    entryId = existing.id;
    fin.updateEntry(entryId, fields);
  } else {
    entryId = fin.addEntry({ ...fields, isPaid: true, isQuickExpense: true });
  }

  const planId = existing?.purchaseInstallmentPlanId;
  const plan = planId ? inst.plans.find((p) => p.id === planId) : undefined;

  if (creditCardId && n >= 2) {
    const planFields = cardPlanFields({ ...fields, creditCardId }, input.amount, n, input.date, entryId);
    if (plan) {
      inst.updatePlan(plan.id, planFields);
    } else {
      const newId = inst.addPlan(planFields);
      fin.updateEntry(entryId, { purchaseInstallmentPlanId: newId });
    }
  } else if (planId) {
    // Back to à vista (or off the card): the parcelas no longer exist.
    if (plan) {
      inst.deletePlan(plan.id); // also clears the link on the entry
      useDebtStore.getState().clearInstallmentPlanRefs(plan.id);
    } else {
      fin.updateEntry(entryId, { purchaseInstallmentPlanId: undefined });
    }
  }
  return entryId;
}

/** The InstallmentPlan that bills a card purchase: one parcela per fatura, from the purchase's fatura on. */
function cardPlanFields(
  e: { name: string; categoryId: string; subcategoryId?: string; creditCardId: string },
  amount: number,
  n: number,
  dateISO: string,
  purchaseEntryId: string,
) {
  const card = useCreditCardStore.getState().cards.find((c) => c.id === e.creditCardId);
  const category = useCategoryStore.getState().categories.find((c) => c.id === e.categoryId);
  const start = firstInstallmentMonth(dateISO, card);
  return {
    name: e.name,
    categoryId: e.categoryId,
    subcategoryId: e.subcategoryId,
    totalAmount: amount,
    monthlyAmount: installmentAmount(amount, n),
    startYear: start.year,
    startMonth: start.month,
    numberOfMonths: n,
    dueDayOfMonth: card?.dueDay,
    color: card?.color ?? category?.color ?? '#8b5cf6',
    creditCardId: e.creditCardId,
    purchaseEntryId,
  };
}

export interface CardPaymentInput {
  creditCardId: string;
  installments: number; // 1 = à vista
  amount: number; // centavos, the whole purchase (may differ from the plan: juros, desconto)
  date: string; // ISO yyyy-mm-dd, the day it was bought
}

/**
 * Pays a planned lançamento (Ração, Faxina…) on a card instead of from the account.
 *
 * The entry stays where it is on the board, now paid and charged to the card
 * (`creditCardId` + `paidOnCard`), so — like any card purchase — it leaves this
 * month's Resto: the money goes out with the faturas that carry it. In N parcelas
 * it gets an InstallmentPlan exactly like a "Registrar gasto" purchase.
 * Caixinha money reserved for it now covers those parcelas (or the à-vista fatura).
 * Undone by `financialStore.undoCardPayment` (un-pay / remove payment).
 */
export function payEntryOnCard(entryId: string, input: CardPaymentInput): void {
  const fin = useFinancialStore.getState();
  const entry = fin.entries.find((e) => e.id === entryId);
  if (!entry || !input.creditCardId || input.amount <= 0) return;
  const n = Math.min(MAX_INSTALLMENTS, Math.max(1, Math.floor(input.installments)));

  const planned = new Map(fin.entries.map((e) => [e.id, e.plannedAmount]));
  useCaixinhaStore.getState().reservationsToCardPurchase(entryId, (id) => planned.get(id) ?? 0);

  fin.updateEntry(entryId, {
    creditCardId: input.creditCardId,
    paidOnCard: true,
    isPaid: true,
    actualAmount: input.amount,
    paidDate: input.date,
  });
  if (n >= 2) {
    const planId = useInstallmentStore.getState().addPlan(
      cardPlanFields({ ...entry, creditCardId: input.creditCardId }, input.amount, n, input.date, entryId),
    );
    fin.updateEntry(entryId, { purchaseInstallmentPlanId: planId });
  }
}
