import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { guardedStorage } from '../utils/guardedStorage';
import { nanoid } from './nanoid';
import { currentPersonId } from '../sync/people';
import { markEntriesAddedBy, OWNER_ID } from '../utils/addedBy';

import type { MonthlyEntry, MonthConfig, SpendingTemplate, InstallmentPlan, SalaryReceipt, WalletEarning } from '../types';
import { useTemplateStore } from './templateStore';
import { useCategoryStore } from './categoryStore';
import { useInstallmentStore } from './installmentStore';
import { useDebtStore } from './debtStore';
import { useShoppingStore } from './shoppingStore';
import { useVehicleStore } from './vehicleStore';
import { useCaixinhaStore } from './caixinhaStore';
import { normalizeName } from '../utils/normalizeName';
import { getCurrentYearMonth, getTodayISO } from '../utils/dateUtils';
import { salaryUSDPerMonth } from '../utils/usdSalary';
import { timeFor } from '../utils/entryTime';
import { TAX_TYPES, predictTaxAmount } from '../selectors/taxSelectors';
import { canRefund, refundableAmount } from '../selectors/refundSelectors';
import { templateMonthAmount } from '../selectors/recurringDebtSelectors';
import { isForeignWalletId } from '../selectors/walletSelectors';

/**
 * Id for an entry the app generates (template, parcela, tax forecast). Deterministic, so
 * two people opening the same month at once generate the SAME entry, which the sync merge
 * then keeps once instead of twice. Falls back to a random id if that one is taken.
 */
export function stableEntryId(base: string, entries: { id: string }[]): string {
  return entries.some((e) => e.id === base) ? nanoid() : base;
}


const creditOf = (e: MonthlyEntry) => (e.advanceCredits ?? []).reduce((s, c) => s + c.amount, 0);

export interface RefundInput {
  amount: number; // centavos, > 0
  date: string; // YYYY-MM-DD, the day the money came back
  comment?: string;
}

/** What an estorno shares with its purchase: edited there, it follows. */
const REFUND_FOLLOWS = ['name', 'categoryId', 'subcategoryId', 'creditCardId', 'paidFromWallet', 'addedBy'] as const;

function refundFields(purchase: MonthlyEntry | undefined, amount: number, r: RefundInput): Partial<MonthlyEntry> {
  const [year, month, day] = r.date.split('-').map(Number);
  const paid = purchase ? purchase.actualAmount ?? purchase.plannedAmount : 0;
  return {
    year, month, dueDayOfMonth: day, paidDate: r.date,
    plannedAmount: -amount,
    actualAmount: -amount,
    comment: r.comment?.trim() || undefined,
    // Paid in dollars: the dollars come back in the same proportion.
    ...(purchase?.currency && purchase.nativePaidAmount && paid > 0
      ? { currency: purchase.currency, nativePaidAmount: -Math.round((purchase.nativePaidAmount * amount) / paid) }
      : {}),
  };
}

/** Un-paid, a purchase has nothing to give back. A planned card charge exists ticked or not. */
const dropsRefunds = (e: MonthlyEntry) => !e.creditCardId || !!e.paidOnCard;

interface FinancialState {
  entries: MonthlyEntry[];
  monthConfigs: MonthConfig[];
  // year → months(1-12) whose predicted tax entry the user deleted — same shape
  // and purpose as SpendingTemplate.skippedMonths, so generateTaxEntries()
  // doesn't recreate a "Receita Federal" prediction that was deliberately removed.
  skippedTaxMonths: Record<number, number[]>;
  /** What wallet people earned on their own (types WalletEarning). */
  walletEarnings: WalletEarning[];
  addWalletEarning: (e: Omit<WalletEarning, 'id' | 'addedBy'>) => string;
  deleteWalletEarning: (id: string) => void;
  /**
   * Estorno: records money back from a purchase (selectors/refundSelectors.ts), all of it or
   * part, on the day it came back. Never more than what is left to return. Null = not refundable.
   */
  refundEntry: (id: string, r: RefundInput) => string | null;
  /** Changes an estorno's amount, date or note. */
  updateRefund: (refundId: string, r: RefundInput) => void;

  // Entry CRUD
  addEntry: (e: Omit<MonthlyEntry, 'id'>) => string;
  updateEntry: (id: string, e: Partial<MonthlyEntry>) => void;
  deleteEntry: (id: string) => void;
  /** `paidDate` (YYYY-MM-DD) defaults to today. */
  togglePaid: (id: string, actualAmount?: number, paidDate?: string) => void;

  // Records a payment toward an entry — adds `amountNow` on top of whatever was
  // already paid. `markComplete` forces isPaid even if the running total is
  // still short of plannedAmount (e.g. you're settling for less than planned);
  // otherwise it's auto-derived from the total reaching plannedAmount, so a
  // partial payment that happens to complete the bill still closes it out.
  /** `paidDate` (YYYY-MM-DD) is when the money actually left — defaults to today. */
  recordPayment: (id: string, amountNow: number, markComplete: boolean, paidDate?: string, nativeNow?: number) => void;
  // Clears any payment progress (partial or full) back to "unpaid".
  resetPayment: (id: string) => void;
  /**
   * Undoes `payEntryOnCard` (store/cardPurchase.ts): the parcelas go, the entry is an
   * account payment again and caixinha money moves back to it. Called by un-paying
   * and resetting; a no-op for any other entry.
   */
  undoCardPayment: (id: string) => void;
  /**
   * Paid adiantado: the fatura `fromId` was paid above its plan and the extra comes
   * off later faturas — lowers each target's plannedAmount and records it both ways.
   */
  recordAdvance: (fromId: string, targets: { entryId: string; amount: number }[]) => void;
  /** Gives back every discount `fromId` put on later faturas (un-paid or deleted). */
  undoAdvance: (fromId: string) => void;

  // Move an entry to a different year/month (e.g. postpone a bill to next month)
  moveEntry: (id: string, year: number, month: number) => void;

  // Bulk: re-tag every entry matching a category (or one specific subcategory,
  // when subcategoryId is given) to a different category/subcategory. Returns
  // how many entries were changed.
  reassignCategory: (
    from: { categoryId: string; subcategoryId?: string },
    to: { categoryId: string; subcategoryId?: string }
  ) => number;

  // Bulk: generate from templates
  generateFromTemplates: (year: number, month: number, templates: SpendingTemplate[]) => void;

  // Bulk: generate predicted Simples Nacional / Receita Federal entries for a
  // month, if they don't exist yet (see selectors/taxSelectors.ts)
  generateTaxEntries: (year: number, month: number) => void;

  // Template sync — push template changes to all already-generated entries, and
  // remove entries whose year/month is no longer covered by the (possibly just
  // edited) recurringMonths/recurringYears/skippedMonths.
  syncTemplateEntries: (templateId: string, template: Pick<SpendingTemplate, 'name' | 'plannedAmount' | 'monthlyAmounts' | 'categoryId' | 'subcategoryId' | 'dueDayOfMonth' | 'creditCardId' | 'linkedCreditCardId' | 'paysCardId' | 'recurringMonths' | 'recurringMonthsByYear' | 'recurringYears' | 'skippedMonths' | 'currency' | 'nativePlannedAmount' | 'paidFromWallet' | 'lessons'>) => void;

  // Credit card bill sync — recalculate a bill entry's amount from its charges
  syncCreditCardBill: (creditCardId: string, year: number, month: number) => void;

  // Installment plan sync — creates one entry per month in the plan range
  syncInstallmentEntries: (plan: InstallmentPlan) => void;
  removeInstallmentEntries: (planId: string) => void;

  // Delete cascades — detach (never delete) entries still pointing at a deleted
  // credit card / template, so historical entries survive without a dangling id.
  clearCreditCardRefs: (creditCardId: string) => void;
  clearTemplateRefs: (templateId: string) => void;

  // Month config
  setMonthConfig: (year: number, month: number, config: Partial<Omit<MonthConfig, 'year' | 'month'>>) => void;
  getMonthConfig: (year: number, month: number) => MonthConfig | undefined;

  // Salary receipts — one or more partial deposits toward a month's salary.
  // Keeps MonthConfig.actualSalary in sync as their sum so every existing
  // consumer of actualSalary keeps working unchanged.
  addSalaryReceipt: (year: number, month: number, receipt: Omit<SalaryReceipt, 'id'>) => SalaryReceipt;
  deleteSalaryReceipt: (year: number, month: number, receiptId: string) => void;

  // Selectors
  getEntriesForMonth: (year: number, month: number) => MonthlyEntry[];
  getEntriesForYear: (year: number) => MonthlyEntry[];

  // Import — skippedTaxMonths is only replaced when the file carries it
  importData: (entries: MonthlyEntry[], configs: MonthConfig[], skippedTaxMonths?: Record<number, number[]>) => void;
}

// A "Receita Federal" (TAX_TYPES) entry under Impostos — the thing generateTaxEntries() looks for.
function isTrackedTaxEntry(entry: MonthlyEntry): boolean {
  const impostos = useCategoryStore
    .getState()
    .categories.find((c) => normalizeName(c.name) === normalizeName('Impostos'));
  return (
    !!impostos &&
    !entry.refundOf &&
    entry.categoryId === impostos.id &&
    TAX_TYPES.some((t) => normalizeName(t) === normalizeName(entry.name))
  );
}

/**
 * What an un-paid planned entry goes back to: a wallet it was paid from is dropped, unless its
 * recurring payment is charged to a card in another currency (SpendingTemplate.paidFromWallet).
 */
function unpaidSource(x: MonthlyEntry): Partial<MonthlyEntry> {
  if (x.isQuickExpense) return {};
  const template = x.templateId ? useTemplateStore.getState().templates.find((t) => t.id === x.templateId) : undefined;
  return {
    paidFromWallet: template?.paidFromWallet,
    ...(isForeignWalletId(x.paidFromWallet) ? { currency: template?.currency } : {}),
  };
}

export const useFinancialStore = create<FinancialState>()(
  persist(
    (set, get) => ({
      entries: [],
      monthConfigs: [],
      skippedTaxMonths: {},
      walletEarnings: [],

      addWalletEarning: (e) => {
        const id = nanoid();
        const addedBy = currentPersonId() ?? undefined;
        set((s) => ({ walletEarnings: [...s.walletEarnings, { ...e, id, ...(addedBy ? { addedBy } : {}) }] }));
        return id;
      },
      deleteWalletEarning: (id) => set((s) => ({ walletEarnings: s.walletEarnings.filter((x) => x.id !== id) })),

      addEntry: (e) => {
        const id = nanoid();
        // Who added it (shared household data): whoever is using the app now, unless the
        // caller already says. Generated entries go through the generators, not here.
        // A form that passes `addedBy: undefined` on purpose means "comum" (nobody's).
        const addedBy = 'addedBy' in e ? e.addedBy : currentPersonId() ?? undefined;
        // Logged as it happens: keep the time, unless the caller gives one (or says it's unknown).
        const paidTime = 'paidTime' in e ? e.paidTime : e.isPaid ? timeFor(e.paidDate) : undefined;
        const created = { ...e, id, ...(addedBy ? { addedBy } : {}), ...(paidTime ? { paidTime } : {}) };
        set((s) => ({ entries: [...s.entries, created] }));
        return id;
      },
      updateEntry: (id, e) => {
        set((s) => ({
          entries: s.entries.map((x) => {
            if (x.id !== id) return x;
            // The time belongs to the old date: a new date without its own time drops it.
            const redated = 'paidDate' in e && e.paidDate !== x.paidDate && !('paidTime' in e);
            return { ...x, ...e, ...(redated ? { paidTime: timeFor(e.paidDate) } : {}) };
          }),
        }));
        const follows = REFUND_FOLLOWS.filter((k) => k in e);
        if (follows.length > 0 && get().entries.some((x) => x.refundOf === id)) {
          const shared = Object.fromEntries(follows.map((k) => [k, e[k]]));
          set((s) => ({ entries: s.entries.map((x) => (x.refundOf === id ? { ...x, ...shared } : x)) }));
        }
      },
      refundEntry: (id, r) => {
        const { entries, addEntry } = get();
        const purchase = entries.find((e) => e.id === id);
        if (!purchase || !r.date || !canRefund(purchase, entries, getTodayISO())) return null;
        const amount = Math.min(Math.round(r.amount), refundableAmount(purchase, entries));
        if (!(amount > 0)) return null;
        return addEntry({
          ...Object.fromEntries(REFUND_FOLLOWS.map((k) => [k, purchase[k]])),
          ...refundFields(purchase, amount, r),
          isPaid: true,
          isQuickExpense: true,
          refundOf: id,
        } as Omit<MonthlyEntry, 'id'>);
      },
      updateRefund: (refundId, r) => {
        const { entries, updateEntry } = get();
        const refund = entries.find((e) => e.id === refundId);
        if (!refund?.refundOf || !r.date) return;
        const purchase = entries.find((e) => e.id === refund.refundOf);
        const max = purchase ? refundableAmount(purchase, entries) - refund.plannedAmount : Infinity;
        const amount = Math.min(Math.round(r.amount), max);
        if (amount > 0) updateEntry(refundId, refundFields(purchase, amount, r));
      },
      deleteEntry: (id) => {
        const entry = get().entries.find((e) => e.id === id);
        // If this came from a recurring template, mark that exact year+month as skipped —
        // otherwise the next generateFromTemplates() call (e.g. just navigating back to this
        // month) recreates it, since it only checks "does an entry for this template already
        // exist this month", not "did the user delete one". Installment-plan entries aren't
        // affected: syncInstallmentEntries manages its own range, unrelated to this.
        if (entry?.templateId) {
          useTemplateStore.getState().addSkippedMonth(entry.templateId, entry.year, entry.month);
        }
        // Same idea for a generated tax prediction: generateTaxEntries() only checks
        // "is there a Receita Federal entry this month", so without a marker it
        // would just recreate the one the user deleted.
        const isTaxEntry = entry && (entry.isTaxPrediction || isTrackedTaxEntry(entry));
        // A parcelado card purchase owns its plan: the parcelas only exist
        // because of it, so they go with it (the confirm dialog says so).
        const purchasePlanId = entry?.purchaseInstallmentPlanId;
        if (purchasePlanId) {
          useInstallmentStore.getState().deletePlan(purchasePlanId);
          useDebtStore.getState().clearInstallmentPlanRefs(purchasePlanId);
        }
        // A shopping-list item it paid for stays bought (with its frozen amount), just unlinked.
        useShoppingStore.getState().clearEntryRefs(id);
        // A Garagem expense that created it keeps its own record, just unlinked.
        useVehicleStore.getState().clearEntryRefs(id);
        // Caixinha money that paid it goes back into the caixinha.
        useCaixinhaStore.getState().clearEntryPayments(id);
        // Paid adiantado: the later faturas get their discount back.
        get().undoAdvance(id);
        set((s) => {
          // A fatura that carried a discount is gone: the faturas that paid it ahead forget it.
          // A purchase takes its estornos with it: alone, they would be money from nowhere.
          const entries = s.entries.filter((x) => x.id !== id && x.refundOf !== id).map((x) =>
            x.advancedTo?.some((a) => a.entryId === id)
              ? { ...x, advancedTo: x.advancedTo.filter((a) => a.entryId !== id) }
              : x);
          if (!entry || !isTaxEntry) return { entries };
          const forYear = s.skippedTaxMonths[entry.year] ?? [];
          if (forYear.includes(entry.month)) return { entries };
          return {
            entries,
            skippedTaxMonths: { ...s.skippedTaxMonths, [entry.year]: [...forYear, entry.month].sort((a, b) => a - b) },
          };
        });
      },

      moveEntry: (id, year, month) => {
        set((s) => ({
          entries: s.entries.map((e) => {
            if (e.id !== id || e.refundOf || (e.year === year && e.month === month)) return e;
            // Detach from its recurring template / installment plan — moved entries
            // become standalone so the original series isn't disrupted and won't
            // later get wiped out by syncInstallmentEntries/generateFromTemplates.
            return { ...e, year, month, templateId: undefined, installmentPlanId: undefined };
          }),
        }));
      },

      reassignCategory: (from, to) => {
        const matches = (e: MonthlyEntry) =>
          e.categoryId === from.categoryId &&
          (from.subcategoryId === undefined || e.subcategoryId === from.subcategoryId);
        const count = get().entries.filter(matches).length;
        set((s) => ({
          entries: s.entries.map((e) =>
            matches(e) ? { ...e, categoryId: to.categoryId, subcategoryId: to.subcategoryId } : e
          ),
        }));
        return count;
      },

      togglePaid: (id, actualAmount, paidDate) => {
        const entry = get().entries.find((e) => e.id === id);
        // An estorno is money that came back: it is there or deleted, never "to pay".
        if (!entry || entry.refundOf) return;
        const nowPaid = !entry.isPaid;
        // Un-paying: whatever a caixinha paid toward it goes back into the caixinha,
        // and a discount it gave later faturas (paid adiantado) is taken back.
        if (!nowPaid) {
          get().undoCardPayment(id);
          useCaixinhaStore.getState().clearEntryPayments(id);
          get().undoAdvance(id);
        }
        set((s) => ({
          entries: s.entries.filter((x) => nowPaid || x.refundOf !== id || !dropsRefunds(entry)).map((x) =>
            x.id === id
              ? {
                  ...x,
                  isPaid: nowPaid,
                  paidDate: nowPaid ? (paidDate ?? getTodayISO()) : undefined,
                  paidTime: nowPaid ? timeFor(paidDate ?? getTodayISO()) : undefined,
                  actualAmount: nowPaid ? (actualAmount ?? x.plannedAmount) : undefined,
                  nativePaidAmount: nowPaid && x.currency ? x.nativePlannedAmount : undefined,
                  // A planned payment made from someone's wallet stops being one when un-paid.
                  ...(nowPaid ? {} : unpaidSource(x)),
                }
              : x
          ),
        }));
      },

      recordPayment: (id, amountNow, markComplete, paidDate, nativeNow) => {
        const entry = get().entries.find((e) => e.id === id);
        if (!entry || entry.refundOf) return;
        const cumulative = (entry.actualAmount ?? 0) + amountNow;
        // A foreign-currency bill is settled by the dollars, not by however
        // many reais they happened to cost that day.
        const foreign = !!entry.currency && nativeNow !== undefined;
        const nativeCumulative = foreign ? (entry.nativePaidAmount ?? 0) + nativeNow : undefined;
        const isPaid = markComplete || (foreign && entry.nativePlannedAmount
          ? nativeCumulative! >= entry.nativePlannedAmount
          : cumulative >= entry.plannedAmount);
        set((s) => ({
          entries: s.entries.map((x) =>
            x.id === id
              ? {
                  ...x,
                  isPaid,
                  actualAmount: cumulative,
                  paidDate: paidDate ?? getTodayISO(),
                  paidTime: timeFor(paidDate ?? getTodayISO()),
                  ...(foreign ? { nativePaidAmount: nativeCumulative } : {}),
                }
              : x
          ),
        }));
      },

      recordAdvance: (fromId, targets) => {
        const valid = targets.filter((t) => t.amount > 0 && t.entryId !== fromId);
        if (valid.length === 0) return;
        const by = new Map(valid.map((t) => [t.entryId, t.amount]));
        set((s) => ({
          entries: s.entries.map((e) => {
            if (e.id === fromId) return { ...e, advancedTo: [...(e.advancedTo ?? []), ...valid] };
            const amount = by.get(e.id);
            if (!amount) return e;
            return {
              ...e,
              plannedAmount: Math.max(0, e.plannedAmount - amount),
              advanceCredits: [...(e.advanceCredits ?? []), { fromEntryId: fromId, amount }],
            };
          }),
        }));
      },

      undoAdvance: (fromId) => {
        const from = get().entries.find((e) => e.id === fromId);
        if (!from?.advancedTo?.length) return;
        set((s) => ({
          entries: s.entries.map((e) => {
            if (e.id === fromId) return { ...e, advancedTo: undefined };
            const mine = (e.advanceCredits ?? []).filter((c) => c.fromEntryId === fromId);
            if (mine.length === 0) return e;
            const rest = e.advanceCredits!.filter((c) => c.fromEntryId !== fromId);
            return {
              ...e,
              plannedAmount: e.plannedAmount + mine.reduce((sum, c) => sum + c.amount, 0),
              advanceCredits: rest.length ? rest : undefined,
            };
          }),
        }));
      },

      undoCardPayment: (id) => {
        const entry = get().entries.find((e) => e.id === id);
        if (!entry?.paidOnCard) return;
        const planId = entry.purchaseInstallmentPlanId;
        if (planId) {
          useInstallmentStore.getState().deletePlan(planId);
          useDebtStore.getState().clearInstallmentPlanRefs(planId);
        }
        useCaixinhaStore.getState().reservationsToEntry(id);
        set((s) => ({
          entries: s.entries.map((x) =>
            x.id === id ? { ...x, creditCardId: undefined, paidOnCard: undefined, purchaseInstallmentPlanId: undefined } : x
          ),
        }));
      },

      resetPayment: (id) => {
        const before = get().entries.find((e) => e.id === id);
        if (before?.refundOf) return;
        get().undoCardPayment(id);
        useCaixinhaStore.getState().clearEntryPayments(id);
        get().undoAdvance(id);
        set((s) => ({
          entries: s.entries.filter((x) => x.refundOf !== id || !before || !dropsRefunds(before)).map((x) =>
            x.id === id ? { ...x, isPaid: false, actualAmount: undefined, paidDate: undefined, paidTime: undefined, nativePaidAmount: undefined, ...unpaidSource(x) } : x
          ),
        }));
      },

      syncInstallmentEntries: (plan) => {
        const existing = get().entries.filter((e) => e.installmentPlanId === plan.id);
        const existingKeys = new Set(existing.map((e) => `${e.year}-${e.month}`));
        const toAdd: MonthlyEntry[] = [];
        let year = plan.startYear;
        let month = plan.startMonth;
        for (let i = 0; i < plan.numberOfMonths; i++) {
          const key = `${year}-${month}`;
          if (!existingKeys.has(key)) {
            toAdd.push({
              id: stableEntryId(`inst-${plan.id}-${year}-${month}`, get().entries),
              year,
              month,
              installmentPlanId: plan.id,
              categoryId: plan.categoryId,
              subcategoryId: plan.subcategoryId,
              name: plan.name,
              plannedAmount: plan.monthlyAmount,
              isPaid: false,
              dueDayOfMonth: plan.dueDayOfMonth,
              comment: plan.comment,
              creditCardId: plan.creditCardId,
            });
          } else {
            // Update fields if plan changed
            set((s) => ({
              entries: s.entries.map((e) =>
                e.installmentPlanId === plan.id && e.year === year && e.month === month
                  ? {
                      ...e,
                      plannedAmount: plan.monthlyAmount,
                      name: plan.name,
                      dueDayOfMonth: plan.dueDayOfMonth,
                      creditCardId: plan.creditCardId ?? undefined,
                      categoryId: plan.categoryId,
                      subcategoryId: plan.subcategoryId,
                    }
                  : e
              ),
            }));
          }
          month++;
          if (month > 12) { month = 1; year++; }
        }
        // Remove entries beyond new range
        const validKeys = new Set<string>();
        let vy = plan.startYear, vm = plan.startMonth;
        for (let i = 0; i < plan.numberOfMonths; i++) {
          validKeys.add(`${vy}-${vm}`);
          vm++; if (vm > 12) { vm = 1; vy++; }
        }
        set((s) => ({
          entries: [
            ...s.entries.filter((e) => {
              if (e.installmentPlanId !== plan.id) return true;
              return validKeys.has(`${e.year}-${e.month}`);
            }),
            ...toAdd,
          ],
        }));
      },

      syncTemplateEntries: (templateId, template) => {
        // Mirrors getTemplatesForMonth's own validity check (templateStore.ts) — an
        // entry whose year/month no longer passes this is stale and gets dropped,
        // the same way syncInstallmentEntries drops entries beyond a shrunk range.
        const isValidMonth = (year: number, month: number) => {
          const months = template.recurringMonthsByYear?.[year] ?? template.recurringMonths;
          const monthsOk = !months || months.length === 0 || months.includes(month);
          const yearsOk = !template.recurringYears || template.recurringYears.length === 0 || template.recurringYears.includes(year);
          const notSkipped = !template.skippedMonths?.[year]?.includes(month);
          return monthsOk && yearsOk && notSkipped;
        };
        set((s) => ({
          entries: s.entries
            // A spend logged by hand happened, whatever months its recurring payment covers.
            .filter((e) => e.templateId !== templateId || isValidMonth(e.year, e.month) || (e.isQuickExpense && e.isPaid))
            .map((e) => {
              if (e.templateId !== templateId) return e;
              return {
                ...e,
                name: template.name,
                categoryId: template.categoryId,
                subcategoryId: template.subcategoryId,
                dueDayOfMonth: template.dueDayOfMonth,
                // A discount from a fatura paid adiantado stays off the new amount.
                plannedAmount: Math.max(0, templateMonthAmount(template, e.year, e.month) - creditOf(e)),
                // Paid on a card instead of from the account: that stays a fact.
                creditCardId: e.paidOnCard ? e.creditCardId : template.creditCardId ?? undefined,
                linkedCreditCardId: template.linkedCreditCardId ?? undefined,
                paysCardId: template.paysCardId ?? undefined,
                // Where a payment already made came from stays a fact too.
                paidFromWallet: e.isPaid || e.actualAmount ? e.paidFromWallet : template.paidFromWallet,
                // A payment already made in a currency stays a fact in it.
                currency: e.nativePaidAmount !== undefined ? e.currency : template.currency,
                nativePlannedAmount: template.currency ? template.nativePlannedAmount : undefined,
              };
            }),
        }));
      },

      removeInstallmentEntries: (planId) =>
        set((s) => ({ entries: s.entries.filter((e) => e.installmentPlanId !== planId) })),

      clearCreditCardRefs: (creditCardId) =>
        set((s) => ({
          entries: s.entries.map((e) =>
            e.creditCardId === creditCardId || e.linkedCreditCardId === creditCardId || e.paysCardId === creditCardId
              ? {
                  ...e,
                  paysCardId: e.paysCardId === creditCardId ? undefined : e.paysCardId,
                  creditCardId: e.creditCardId === creditCardId ? undefined : e.creditCardId,
                  paidOnCard: e.creditCardId === creditCardId ? undefined : e.paidOnCard,
                  linkedCreditCardId: e.linkedCreditCardId === creditCardId ? undefined : e.linkedCreditCardId,
                }
              : e
          ),
        })),

      clearTemplateRefs: (templateId) =>
        set((s) => ({
          entries: s.entries.map((e) => (e.templateId === templateId ? { ...e, templateId: undefined } : e)),
        })),

      syncCreditCardBill: (creditCardId, year, month) => {
        const all = get().entries.filter((e) => e.year === year && e.month === month);
        const charges = all.filter((e) => e.creditCardId === creditCardId && !e.linkedCreditCardId);
        const billEntry = all.find((e) => e.linkedCreditCardId === creditCardId);
        if (!billEntry) return;
        const sum = charges.reduce((s, e) => s + e.plannedAmount, 0);
        if (sum > 0 && sum !== billEntry.plannedAmount) {
          set((s) => ({
            entries: s.entries.map((e) =>
              e.id === billEntry.id ? { ...e, plannedAmount: sum } : e
            ),
          }));
        }
      },

      generateFromTemplates: (year, month, templates) => {
        const existing = get().entries.filter((e) => e.year === year && e.month === month);
        const existingTemplateIds = new Set(existing.map((e) => e.templateId).filter(Boolean));
        const toAdd = templates
          .filter((t) => !existingTemplateIds.has(t.id))
          .map((t) => ({
            id: stableEntryId(`tpl-${t.id}-${year}-${month}`, get().entries),
            year,
            month,
            templateId: t.id,
            categoryId: t.categoryId,
            subcategoryId: t.subcategoryId,
            name: t.name,
            plannedAmount: templateMonthAmount(t, year, month),
            isPaid: false,
            dueDayOfMonth: t.dueDayOfMonth,
            comment: t.comment,
            creditCardId: t.creditCardId,
            linkedCreditCardId: t.linkedCreditCardId,
            paysCardId: t.paysCardId,
            currency: t.currency,
            paidFromWallet: t.paidFromWallet,
            nativePlannedAmount: t.currency ? t.nativePlannedAmount : undefined,
          }));
        if (toAdd.length > 0) {
          set((s) => ({ entries: [...s.entries, ...toAdd] }));
        }
      },

      generateTaxEntries: (year, month) => {
        const impostosCategory = useCategoryStore
          .getState()
          .categories.find((c) => normalizeName(c.name) === normalizeName('Impostos'));
        if (!impostosCategory) return;

        const { entries, monthConfigs, skippedTaxMonths } = get();
        if (skippedTaxMonths[year]?.includes(month)) return; // prediction deleted by the user
        const existing = entries.filter(
          (e) => e.year === year && e.month === month && e.categoryId === impostosCategory.id && !e.refundOf
        );

        const toAdd: MonthlyEntry[] = [];
        const toUpdate = new Map<string, number>(); // entry id → refreshed amount

        for (const taxType of TAX_TYPES) {
          const amount = predictTaxAmount(entries, monthConfigs, impostosCategory.id, taxType, year, month);
          if (amount <= 0) continue; // no income data yet for this month — nothing to predict
          const current = existing.find((e) => normalizeName(e.name) === normalizeName(taxType));

          if (!current) {
            toAdd.push({
              id: stableEntryId(`tax-${normalizeName(taxType).replace(/[^a-z0-9]+/g, '-')}-${year}-${month}`, entries),
              year,
              month,
              categoryId: impostosCategory.id,
              name: taxType,
              plannedAmount: amount,
              isPaid: false,
              dueDayOfMonth: 20,
              isTaxPrediction: true,
              predictedAmount: amount,
            });
            continue;
          }

          // Refresh a prediction that's gone stale. Generating all 12 months of a
          // year on page open used to make every month "already generated" within
          // seconds, so a prediction kept whatever income and rate existed the
          // moment it was created — three months in a row showed the identical
          // amount while their incomes differed. Only an untouched, unpaid
          // prediction is rewritten:
          //  - paid → it's a real bill now, never a prediction again;
          //  - plannedAmount ≠ predictedAmount → the user corrected it by hand,
          //    and their number wins (the Taxes page invites exactly that edit);
          //  - predictedAmount undefined → generated before this field existed,
          //    so there's no way to tell edited from stale; refresh it once and
          //    stamp it, after which edits are detectable like any other.
          if (!current.isTaxPrediction || current.isPaid) continue;
          const untouched =
            current.predictedAmount === undefined || current.predictedAmount === current.plannedAmount;
          if (untouched && current.plannedAmount !== amount) toUpdate.set(current.id, amount);
        }

        // Converges: a second call recomputes the same amounts and finds nothing
        // to change, so the effects that call this can't loop.
        if (toAdd.length > 0 || toUpdate.size > 0) {
          set((s) => ({
            entries: [
              ...s.entries.map((e) =>
                toUpdate.has(e.id)
                  ? { ...e, plannedAmount: toUpdate.get(e.id)!, predictedAmount: toUpdate.get(e.id)! }
                  : e
              ),
              ...toAdd,
            ],
          }));
        }
      },

      setMonthConfig: (year, month, config) => {
        set((s) => {
          const existing = s.monthConfigs.find((c) => c.year === year && c.month === month);
          if (existing) {
            return {
              monthConfigs: s.monthConfigs.map((c) =>
                c.year === year && c.month === month ? { ...c, ...config } : c
              ),
            };
          }
          return {
            monthConfigs: [
              ...s.monthConfigs,
              { year, month, plannedSalary: 0, ...config },
            ],
          };
        });
      },

      getMonthConfig: (year, month) =>
        get().monthConfigs.find((c) => c.year === year && c.month === month),

      addSalaryReceipt: (year, month, receipt) => {
        const newReceipt: SalaryReceipt = { ...receipt, id: nanoid() };
        set((s) => {
          const existing = s.monthConfigs.find((c) => c.year === year && c.month === month);
          // A pre-existing actualSalary set before itemized receipts existed —
          // fold it into a synthetic first receipt so it isn't silently
          // dropped once `receipts` becomes the source of truth for the sum.
          const priorReceipts = existing?.receipts ?? [];
          const legacyReceipt: SalaryReceipt[] =
            priorReceipts.length === 0 && (existing?.actualSalary ?? 0) > 0
              ? [{ id: nanoid(), date: `${year}-${String(month).padStart(2, '0')}-01`, amountBRL: existing!.actualSalary! }]
              : [];
          const receipts = [...legacyReceipt, ...priorReceipts, newReceipt];
          const actualSalary = receipts.reduce((sum, r) => sum + r.amountBRL, 0);
          if (existing) {
            return {
              monthConfigs: s.monthConfigs.map((c) =>
                c.year === year && c.month === month ? { ...c, receipts, actualSalary } : c
              ),
            };
          }
          return {
            monthConfigs: [...s.monthConfigs, { year, month, plannedSalary: 0, receipts, actualSalary }],
          };
        });
        return newReceipt;
      },

      deleteSalaryReceipt: (year, month, receiptId) => {
        set((s) => ({
          monthConfigs: s.monthConfigs.map((c) => {
            if (c.year !== year || c.month !== month) return c;
            const receipts = (c.receipts ?? []).filter((r) => r.id !== receiptId);
            const actualSalary = receipts.length > 0 ? receipts.reduce((sum, r) => sum + r.amountBRL, 0) : undefined;
            return { ...c, receipts, actualSalary };
          }),
        }));
      },

      getEntriesForMonth: (year, month) =>
        get().entries.filter((e) => e.year === year && e.month === month),

      getEntriesForYear: (year) =>
        get().entries.filter((e) => e.year === year),

      importData: (entries, configs, skippedTaxMonths) =>
        set(skippedTaxMonths ? { entries, monthConfigs: configs, skippedTaxMonths } : { entries, monthConfigs: configs }),
    }),
    {
      name: 'finance-entries',
      storage: createJSONStorage(() => guardedStorage),
      // v2: `addedBy`. Everything tracked before accounts existed was added by the owner.
      // v3: the salary in dollars belongs to each month (it was one `salaryUSD` for all).
      version: 3,
      migrate: (persisted, version) => {
        let state = persisted as FinancialState & { salaryUSD?: number };
        if (version < 2 && Array.isArray(state?.entries)) {
          state = { ...state, entries: markEntriesAddedBy(state.entries, OWNER_ID) };
        }
        if (version < 3 && state?.salaryUSD !== undefined) {
          const { salaryUSD, ...rest } = state;
          state = { ...rest, monthConfigs: salaryUSDPerMonth(rest.monthConfigs ?? [], salaryUSD, getCurrentYearMonth()) };
        }
        return state;
      },
    }
  )
);
