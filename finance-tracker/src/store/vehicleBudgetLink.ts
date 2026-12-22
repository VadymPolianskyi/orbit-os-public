import { useVehicleStore } from './vehicleStore';
import { useFinancialStore } from './financialStore';
import type { Category, MonthlyEntry, Subcategory, Vehicle, VehicleExpense, VehicleExpenseType } from '../types';
import { EXPENSE_TYPES } from '../utils/vehicleExpenseTypes';

/**
 * The only place the Garagem writes into the budget. A vehicle expense is its
 * own record; "Também lançar no orçamento" additionally creates an avulso
 * (quick expense) for it, so the money also shows up in Resto. The two stay
 * linked by `linkedEntryId`: editing the expense keeps the lançamento in step,
 * and deleting the lançamento only unlinks (financialStore.deleteEntry →
 * vehicleStore.clearEntryRefs). A planned expense never touches the budget.
 */

export interface BudgetTarget {
  categoryId: string;
  subcategoryId?: string;
}

/**
 * The type's default budget category, resolved by id first and then by name; null if neither exists.
 * Fuel of a vehicle connected to a budget category ("Carro") goes there, under its fuel subcategory.
 */
export function defaultBudgetTarget(
  type: VehicleExpenseType,
  categories: Category[],
  subcategories: Subcategory[],
  vehicle?: Vehicle
): BudgetTarget | null {
  const own = type === 'combustivel' ? categories.find((c) => c.id === vehicle?.budgetCategoryId) : undefined;
  if (own) {
    const sub = subcategories.find((s) => s.categoryId === own.id && /gasolin|combust/i.test(s.name));
    return { categoryId: own.id, subcategoryId: sub?.id };
  }
  const want = EXPENSE_TYPES[type].budget;
  const lower = (s: string) => s.trim().toLowerCase();
  const cat =
    categories.find((c) => c.id === want.categoryId) ??
    categories.find((c) => lower(c.name) === lower(want.categoryName));
  if (!cat) return null;
  if (!want.subcategoryId) return { categoryId: cat.id };
  const sub =
    subcategories.find((s) => s.id === want.subcategoryId && s.categoryId === cat.id) ??
    subcategories.find((s) => s.categoryId === cat.id && lower(s.name) === lower(want.subcategoryName ?? ''));
  return { categoryId: cat.id, subcategoryId: sub?.id };
}

function entryFields(expense: Omit<VehicleExpense, 'id'>, vehicle: Vehicle | undefined, target: BudgetTarget) {
  const [y, m] = expense.date.split('-').map(Number);
  return {
    year: y,
    month: m,
    categoryId: target.categoryId,
    subcategoryId: target.subcategoryId,
    // i18n-ignore: stored data (a note/name saved in the shared document), not UI text
    name: `${vehicle?.name ?? 'Veículo'} · ${expense.title}`,
    plannedAmount: expense.amount,
    actualAmount: expense.amount,
    paidDate: expense.date,
  } satisfies Partial<MonthlyEntry>;
}

export interface SaveOptions {
  /** Create (or keep) a linked avulso. Ignored for planned expenses. */
  linkToBudget: boolean;
  target?: BudgetTarget | null;
}

/**
 * Creates (`id` undefined) or updates a vehicle expense, and keeps its budget
 * avulso in step. Returns the expense id.
 */
export function saveVehicleExpense(input: Omit<VehicleExpense, 'id' | 'linkedEntryId'>, opts: SaveOptions, id?: string): string {
  const vs = useVehicleStore.getState();
  const fin = useFinancialStore.getState();
  const vehicle = vs.vehicles.find((v) => v.id === input.vehicleId);
  const existing = id ? vs.expenses.find((e) => e.id === id) : undefined;
  const expenseId = existing ? existing.id : vs.addExpense({ ...input });
  if (existing) vs.updateExpense(existing.id, input);

  let linkedEntryId = existing?.linkedEntryId;
  if (linkedEntryId && !fin.entries.some((e) => e.id === linkedEntryId)) linkedEntryId = undefined;

  const wantsLink = opts.linkToBudget && input.status === 'done' && input.amount > 0 && !!opts.target;
  if (wantsLink) {
    const fields = entryFields(input, vehicle, opts.target!);
    if (linkedEntryId) fin.updateEntry(linkedEntryId, fields);
    else linkedEntryId = fin.addEntry({ ...fields, isPaid: true, isQuickExpense: true });
  } else if (!opts.linkToBudget) {
    // Unticked: the lançamento stays in the budget (it's real money there), it
    // just stops following this expense.
    linkedEntryId = undefined;
  }
  useVehicleStore.getState().updateExpense(expenseId, { linkedEntryId });
  return expenseId;
}

/** Planned → done. Optionally links it to the budget at the same time. */
export function markVehicleExpenseDone(id: string, date: string, amount: number, opts: SaveOptions): void {
  const e = useVehicleStore.getState().expenses.find((x) => x.id === id);
  if (!e) return;
  const { id: _id, linkedEntryId: _l, ...rest } = e;
  void _id;
  void _l;
  saveVehicleExpense({ ...rest, date, amount, status: 'done' }, opts, id);
}

/** Deletes a vehicle expense; its budget avulso only when asked to. */
export function deleteVehicleExpense(id: string, alsoDeleteEntry: boolean): void {
  const e = useVehicleStore.getState().expenses.find((x) => x.id === id);
  if (!e) return;
  useVehicleStore.getState().deleteExpense(id);
  if (alsoDeleteEntry && e.linkedEntryId) useFinancialStore.getState().deleteEntry(e.linkedEntryId);
}
