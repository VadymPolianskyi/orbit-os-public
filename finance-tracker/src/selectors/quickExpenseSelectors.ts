import type { MonthlyEntry } from '../types';
import { normalizeName } from '../utils/normalizeName';

export interface QuickExpenseGroup {
  key: string; // normalizedName::categoryId
  name: string;
  categoryId: string;
  subcategoryId?: string;
  total: number; // centavos
  count: number;
  average: number; // centavos
  lastDate?: string; // ISO
}

export interface CategoryTotal {
  categoryId: string;
  total: number; // centavos
  count: number;
}

/** Ad-hoc "Registrar gasto" entries — tracked separately from the planned/categorized board. */
export function quickExpenseEntries(entries: MonthlyEntry[]): MonthlyEntry[] {
  // Money sent to someone's wallet is a transfer, not a purchase: it is on Carteiras and the
  // Extrato and counts in Resto, while what they bought with it (paidFromWallet) is listed here.
  return entries.filter((e) => e.isQuickExpense && e.isPaid && !e.walletTransferTo);
}

/** Groups ad-hoc spending by name+category so recurring-looking things (e.g. "Mercado") aggregate together. */
export function groupQuickExpensesByName(entries: MonthlyEntry[]): QuickExpenseGroup[] {
  const groups = new Map<string, MonthlyEntry[]>();
  for (const e of quickExpenseEntries(entries)) {
    const key = `${normalizeName(e.name)}::${e.categoryId}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(e);
  }
  return Array.from(groups.entries())
    .map(([key, group]) => {
      const total = group.reduce((s, e) => s + (e.actualAmount ?? e.plannedAmount), 0);
      // An estorno lowers the total; it isn't one more purchase.
      const purchases = group.filter((e) => !e.refundOf).length;
      const dates = group.map((e) => e.paidDate).filter((d): d is string => !!d).sort();
      return {
        key,
        name: group[0].name,
        categoryId: group[0].categoryId,
        subcategoryId: group[0].subcategoryId,
        total,
        count: purchases,
        average: Math.round(total / Math.max(1, purchases)),
        lastDate: dates[dates.length - 1],
      };
    })
    .sort((a, b) => b.total - a.total);
}

/** Ad-hoc spending totals per category — "how much did I spend on X". */
export function groupQuickExpensesByCategory(entries: MonthlyEntry[]): CategoryTotal[] {
  const totals = new Map<string, CategoryTotal>();
  for (const e of quickExpenseEntries(entries)) {
    const cur = totals.get(e.categoryId) ?? { categoryId: e.categoryId, total: 0, count: 0 };
    cur.total += e.actualAmount ?? e.plannedAmount;
    if (!e.refundOf) cur.count += 1;
    totals.set(e.categoryId, cur);
  }
  return Array.from(totals.values()).sort((a, b) => b.total - a.total);
}

export interface SubcategoryTotal {
  categoryId: string;
  subcategoryId?: string; // undefined = entries with no subcategory set
  total: number; // centavos
  count: number;
}

/** Ad-hoc spending totals per category+subcategory — the drill-down under "Por categoria". */
export function groupQuickExpensesBySubcategory(entries: MonthlyEntry[]): SubcategoryTotal[] {
  const totals = new Map<string, SubcategoryTotal>();
  for (const e of quickExpenseEntries(entries)) {
    const key = `${e.categoryId}::${e.subcategoryId ?? ''}`;
    const cur = totals.get(key) ?? { categoryId: e.categoryId, subcategoryId: e.subcategoryId, total: 0, count: 0 };
    cur.total += e.actualAmount ?? e.plannedAmount;
    if (!e.refundOf) cur.count += 1;
    totals.set(key, cur);
  }
  return Array.from(totals.values()).sort((a, b) => b.total - a.total);
}

export interface DayGroup {
  date: string; // ISO yyyy-mm-dd
  entries: MonthlyEntry[];
  total: number; // centavos
}

/** Groups already-sorted (desc by paidDate) entries into per-day buckets for the Histórico list. */
export function groupQuickExpensesByDay(entries: MonthlyEntry[]): DayGroup[] {
  const map = new Map<string, MonthlyEntry[]>();
  for (const e of entries) {
    const key = e.paidDate ?? `${e.year}-${String(e.month).padStart(2, '0')}-01`;
    if (!map.has(key)) map.set(key, []);
    map.get(key)!.push(e);
  }
  return Array.from(map.entries())
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([date, dayEntries]) => ({
      date,
      entries: dayEntries,
      total: dayEntries.reduce((s, e) => s + (e.actualAmount ?? e.plannedAmount), 0),
    }));
}

export type PaymentMethod = 'cash' | 'card' | 'installments';

/**
 * How an ad-hoc purchase was paid: from the account (débito/pix/dinheiro), on a
 * card in one go, or on a card split into parcelas (store/cardPurchase.ts).
 */
export function paymentMethodOf(e: MonthlyEntry): PaymentMethod {
  if (!e.creditCardId) return 'cash';
  return e.purchaseInstallmentPlanId ? 'installments' : 'card';
}

/** paymentMethodOf, with an estorno taking its purchase's method so the two net out. */
function methodWithRefunds(entries: MonthlyEntry[]): (e: MonthlyEntry) => PaymentMethod {
  const byId = new Map(entries.map((e) => [e.id, e]));
  return (e) => paymentMethodOf((e.refundOf && byId.get(e.refundOf)) || e);
}

export interface MethodTotal {
  total: number; // centavos
  count: number;
}

export interface PaymentMethodSplit {
  cash: MethodTotal;
  card: MethodTotal;
  installments: MethodTotal;
  /** card + installments — everything that went on a card. */
  credit: MethodTotal;
  total: number;
}

/** Ad-hoc spending split by payment method. Purchases count in full on the day they were made. */
export function paymentMethodSplit(entries: MonthlyEntry[]): PaymentMethodSplit {
  const out: PaymentMethodSplit = {
    cash: { total: 0, count: 0 },
    card: { total: 0, count: 0 },
    installments: { total: 0, count: 0 },
    credit: { total: 0, count: 0 },
    total: 0,
  };
  const methodOf = methodWithRefunds(entries);
  for (const e of quickExpenseEntries(entries)) {
    const amount = e.actualAmount ?? e.plannedAmount;
    const one = e.refundOf ? 0 : 1;
    const bucket = out[methodOf(e)];
    bucket.total += amount;
    bucket.count += one;
    if (e.creditCardId) {
      out.credit.total += amount;
      out.credit.count += one;
    }
    out.total += amount;
  }
  return out;
}

export interface MonthPaymentSplit {
  month: number;
  cash: number;
  card: number;
  installments: number;
}

/** paymentMethodSplit for each month of a year — the "À vista vs. cartão" chart. */
export function paymentMethodByMonth(entries: MonthlyEntry[], year: number): MonthPaymentSplit[] {
  const rows = Array.from({ length: 12 }, (_, i) => ({ month: i + 1, cash: 0, card: 0, installments: 0 }));
  const methodOf = methodWithRefunds(entries);
  for (const e of quickExpenseEntries(entries)) {
    if (e.year !== year) continue;
    rows[e.month - 1][methodOf(e)] += e.actualAmount ?? e.plannedAmount;
  }
  return rows;
}

export interface InstallmentsDue {
  total: number; // centavos
  count: number;
  /** Parcelas of purchases logged in Gastos avulsos (the rest are plans set up in Pagamentos). */
  fromPurchases: number;
}

export interface InstallmentDue {
  entry: MonthlyEntry;
  /** What is left of the parcela after estornos. */
  amount: number;
  /** Its purchase was logged in Gastos avulsos. */
  fromPurchase: boolean;
}

/**
 * Card parcelas landing on a month's faturas — what earlier parcelado
 * purchases cost this month, as opposed to what was bought this month.
 */
export function installmentsDueEntries(
  entries: MonthlyEntry[],
  year: number,
  month: number,
  /** What estornos cancel of each parcela (caixinhaSelectors.coveredByRefunds). */
  covered: Map<string, number> = new Map(),
): InstallmentDue[] {
  const purchasePlans = new Set(entries.map((e) => e.purchaseInstallmentPlanId).filter(Boolean));
  return entries
    .filter((e) => e.year === year && e.month === month && e.installmentPlanId && e.creditCardId)
    .map((entry) => ({
      entry,
      amount: entry.plannedAmount - (covered.get(entry.id) ?? 0),
      fromPurchase: purchasePlans.has(entry.installmentPlanId),
    }))
    .filter((d) => d.amount > 0);
}

/** installmentsDueEntries, added up. */
export function installmentsDueInMonth(...args: Parameters<typeof installmentsDueEntries>): InstallmentsDue {
  const out: InstallmentsDue = { total: 0, count: 0, fromPurchases: 0 };
  for (const d of installmentsDueEntries(...args)) {
    out.total += d.amount;
    out.count += 1;
    if (d.fromPurchase) out.fromPurchases += d.amount;
  }
  return out;
}
