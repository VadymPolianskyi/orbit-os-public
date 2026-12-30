import type { CostEvery, Hobby, HobbyCost } from '../types';

// What the hobbies cost: per month, in each month ahead, each time. All pure. Months are 'YYYY-MM'.
// A cost paid by a bill in Finança takes that bill's own amounts when they are known (`BillAmounts`).

/** Finança's amounts by bill id, then by month. */
export type BillAmounts = Record<string, Record<string, number>>;

export const COST_EVERY: CostEvery[] = ['month', 'session', 'once', 'quarter', 'half', 'year'];
const STEP: Partial<Record<CostEvery, number>> = { month: 1, quarter: 3, half: 6, year: 12 };
const WEEKS_PER_MONTH = 52 / 12;

export const monthOf = (ymd: string): string => ymd.slice(0, 7);
export const dayOf = (ymd: string): number => Number(ymd.slice(8, 10));
const index = (ym: string): number => Number(ym.slice(0, 4)) * 12 + Number(ym.slice(5, 7)) - 1;
const fromIndex = (i: number): string => `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`;
export const addMonths = (ym: string, n: number): string => fromIndex(index(ym) + n);
export const monthsFrom = (ym: string, count: number): string[] => Array.from({ length: count }, (_, i) => addMonths(ym, i));

/** A hobby saved before `costs` existed has one monthly figure: read as a monthly cost. */
export function costsOf(h: Pick<Hobby, 'id' | 'costs' | 'monthlyCost' | 'createdAt'>): HobbyCost[] {
  if (h.costs) return h.costs;
  return h.monthlyCost ? [{ id: `${h.id}-monthly`, title: '', amount: h.monthlyCost, every: 'month', firstOn: `${h.createdAt.slice(0, 7)}-01` }] : [];
}

/** How many times the hobby falls in a month: its fixed days on the calendar, or its rhythm. */
export function sessionsIn(h: Hobby, ym: string): number {
  if (h.slots.length === 0) return h.rhythm.per === 'month' ? h.rhythm.times : h.rhythm.times * WEEKS_PER_MONTH;
  const [y, m] = ym.split('-').map(Number);
  const days = new Date(y, m, 0).getDate();
  let n = 0;
  for (let d = 1; d <= days; d++) n += h.slots.filter((s) => s.day === new Date(y, m - 1, d).getDay()).length;
  return n;
}

const isOver = (c: HobbyCost, ym: string): boolean => c.lastOn !== undefined && ym > monthOf(c.lastOn);

export function costIn(h: Hobby, c: HobbyCost, ym: string, bills: BillAmounts = {}): number {
  const live = c.bill && !c.bill.pending ? bills[c.bill.id] : undefined;
  if (live) return live[ym] ?? 0;
  const since = index(ym) - index(monthOf(c.firstOn));
  if (since < 0 || isOver(c, ym)) return 0;
  if (c.every === 'once') return since === 0 ? c.amount : 0;
  if (c.every === 'session') return c.amount * sessionsIn(h, ym);
  return since % STEP[c.every]! === 0 ? c.amount : 0;
}

/** A cost spread evenly: a yearly fee is a twelfth of it. One-off costs and those that ended are left out. */
export function costEachMonth(h: Hobby, c: HobbyCost, today: string): number {
  if (c.every === 'once' || isOver(c, monthOf(today))) return 0;
  if (c.every !== 'session') return c.amount / STEP[c.every]!;
  const perMonth = h.slots.length > 0 ? h.slots.length * WEEKS_PER_MONTH : sessionsIn(h, monthOf(today));
  return c.amount * perMonth;
}

export const costPerMonth = (h: Hobby, today: string): number => costsOf(h).reduce((sum, c) => sum + costEachMonth(h, c, today), 0);

/** One-off costs still ahead. */
export const oneOffAhead = (h: Hobby, today: string): number =>
  costsOf(h).reduce((sum, c) => sum + (c.every === 'once' && c.firstOn >= today ? c.amount : 0), 0);

/** What one time comes to, everything regular included. Null when nothing regular is paid. */
export function costPerSession(h: Hobby, today: string): number | null {
  const monthly = costPerMonth(h, today);
  const times = h.slots.length > 0 ? h.slots.length * WEEKS_PER_MONTH : sessionsIn(h, monthOf(today));
  return monthly > 0 && times > 0 ? monthly / times : null;
}

export interface MonthCost {
  month: string;
  total: number;
  parts: { hobby: Hobby; amount: number }[]; // biggest first
}

export function forecast(hobbies: Hobby[], from: string, count: number, bills: BillAmounts = {}): MonthCost[] {
  return monthsFrom(from, count).map((month) => {
    const parts = hobbies
      .map((hobby) => ({ hobby, amount: costsOf(hobby).reduce((sum, c) => sum + costIn(hobby, c, month, bills), 0) }))
      .filter((p) => p.amount > 0)
      .sort((a, b) => b.amount - a.amount);
    return { month, total: parts.reduce((sum, p) => sum + p.amount, 0), parts };
  });
}
