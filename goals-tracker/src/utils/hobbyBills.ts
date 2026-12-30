import { costsOf, dayOf, monthOf } from './hobbyCosts';
import type { CostEvery, Hobby, HobbyCost } from '../types';

// What goes to Finança for a cost paid there. Finança does the rest (finance-tracker/src/store/hobbyBills.ts,
// which has a copy of these shapes). A cost with a bill made from here (`own`) carries `pending` until
// Finança confirms the change with the same stamp, so a change made while Finança is closed isn't lost.

export interface BillOrder {
  id: string;
  name: string;
  amount: number; // BRL
  every: CostEvery;
  from: string; // YYYY-MM
  since: string; // YYYY-MM
  until?: string; // YYYY-MM
  payDay: number;
  categoryId: string;
  weekdays?: number[]; // paid each time: one per fixed day, 0 = Sunday
}

export const ownBillId = (costId: string): string => `hobby-${costId}`;

/** The bill as Finança should have it, or null when the cost isn't one of ours there. */
export function billOrder(h: Pick<Hobby, 'name' | 'slots'>, c: HobbyCost): BillOrder | null {
  if (!c.bill?.own || !c.bill.categoryId) return null;
  return {
    id: c.bill.id,
    name: c.title ? `${h.name}: ${c.title}` : h.name,
    amount: c.amount,
    every: c.every,
    from: monthOf(c.firstOn),
    since: c.bill.since ?? monthOf(c.firstOn),
    ...(c.lastOn ? { until: monthOf(c.lastOn) } : {}),
    payDay: dayOf(c.firstOn),
    categoryId: c.bill.categoryId,
    ...(c.every === 'session' ? { weekdays: h.slots.map((s) => s.day) } : {}),
  };
}

/**
 * `after`, with every bill whose order is no longer what it was in `before` marked to be sent.
 * Whatever changed it: the price, the hobby's name, or the days of lessons paid one by one.
 */
export function stampBills(before: Hobby | undefined, after: Hobby, stamp: string): Hobby {
  if (!after.costs?.some((c) => c.bill?.own)) return after;
  const old = new Map(before ? costsOf(before).map((c) => [c.id, JSON.stringify(billOrder(before, c))]) : []);
  return {
    ...after,
    costs: after.costs.map((c) => {
      const order = billOrder(after, c);
      if (!order || old.get(c.id) === JSON.stringify(order)) return c;
      return { ...c, bill: { ...c.bill!, pending: stamp, error: undefined } };
    }),
  };
}

export type BillMessage = { op: 'save'; stamp: string; order: BillOrder } | { op: 'remove'; stamp: string; id: string };

export interface BillRemoval {
  id: string; // the bill's
  stamp: string;
}

/** Everything Finança hasn't confirmed. */
export function billsToSend(hobbies: Hobby[], removals: BillRemoval[]): BillMessage[] {
  const saves = hobbies.flatMap((h) =>
    costsOf(h).flatMap((c): BillMessage[] => {
      const order = c.bill?.pending ? billOrder(h, c) : null;
      return order ? [{ op: 'save', stamp: c.bill!.pending!, order }] : [];
    })
  );
  return [...saves, ...removals.map(({ id, stamp }): BillMessage => ({ op: 'remove', id, stamp }))];
}

/** One of Finança's recurring payments, as it broadcasts them. */
export interface FinanceBill {
  id: string;
  name: string;
  categoryId: string;
  amount: number; // BRL: its usual amount, or this month's when it is counted per lesson
  payDay?: number;
  once: boolean;
  amounts: Record<string, number>; // the months ahead it bills, from this one
  paidThisMonth: boolean;
}

/**
 * Prices and pay days changed in Finança come back to the costs they pay, so the figures are right
 * on a device where Finança never loads. Returns the same hobby when nothing differs.
 */
export function adoptBills(h: Hobby, bills: Map<string, FinanceBill>): Hobby {
  let changed = false;
  const costs = h.costs?.map((c) => {
    const bill = c.bill && !c.bill.pending ? bills.get(c.bill.id) : undefined;
    if (!bill || !(bill.amount > 0)) return c;
    const next = { ...c };
    // Lessons made from here keep their price per lesson; the bill's amount is the month's.
    if (!(c.bill!.own && c.every === 'session')) next.amount = bill.amount;
    if (bill.payDay) {
      const [y, m] = c.firstOn.split('-').map(Number);
      const day = Math.min(bill.payDay, new Date(y, m, 0).getDate());
      next.firstOn = `${monthOf(c.firstOn)}-${String(day).padStart(2, '0')}`;
    }
    if (c.bill!.own && bill.categoryId !== c.bill!.categoryId) next.bill = { ...c.bill!, categoryId: bill.categoryId };
    if (JSON.stringify(next) === JSON.stringify(c)) return c;
    changed = true;
    return next;
  });
  return changed ? { ...h, costs } : h;
}

/** How often an existing bill repeats, from the year ahead: what a cost linked to it starts with. */
export function billEvery(bill: FinanceBill): CostEvery {
  if (bill.once) return 'once';
  const times = Object.values(bill.amounts).filter((a) => a > 0).length;
  return times <= 1 ? 'year' : times === 2 ? 'half' : times <= 4 ? 'quarter' : 'month';
}
