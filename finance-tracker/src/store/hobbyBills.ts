import type { LessonSchedule, MonthlyEntry, SpendingTemplate } from '../types';
import { useCategoryStore } from './categoryStore';
import { useFinancialStore } from './financialStore';
import { useTemplateStore } from './templateStore';
import { isOneTimeTemplate, templateMonthAmount } from '../selectors/recurringDebtSelectors';
import { getCurrentYearMonth } from '../utils/dateUtils';

// Hobbies (goals-tracker) ↔ recurring payments. A hobby's cost can be paid by a payment that is already
// here, or make one of its own. Either way the payment lives here and works like any other: Goals sends
// changes to the ones it made, and shows whatever this app says. See root CLAUDE.md § Hobbies ↔ Finance.

/** As goals-tracker/src/utils/hobbyBills.ts sends it. Amounts in BRL, months 'YYYY-MM'. */
export interface BillOrder {
  id: string;
  name: string;
  amount: number;
  every: 'once' | 'session' | 'month' | 'quarter' | 'half' | 'year';
  from: string;
  since: string;
  until?: string;
  payDay: number;
  categoryId: string;
  weekdays?: number[];
}

export type BillError = 'invalid' | 'category' | 'days' | 'period';

const STEP = { once: 1, session: 1, month: 1, quarter: 3, half: 6, year: 12 } as const;
const ALL_MONTHS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

const index = (ym: string) => Number(ym.slice(0, 4)) * 12 + Number(ym.slice(5, 7)) - 1;
const partsOf = (i: number) => ({ year: Math.floor(i / 12), month: (i % 12) + 1 });
const keyOf = (year: number, month: number) => `${year}-${String(month).padStart(2, '0')}`;
const entryIndex = (e: Pick<MonthlyEntry, 'year' | 'month'>) => e.year * 12 + e.month - 1;

const isYm = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(v);

/** The order, checked: it changes the household's money, and comes from another app. */
export function readOrder(v: unknown): BillOrder | null {
  const o = v as BillOrder | null;
  const ok =
    !!o && typeof o === 'object' &&
    typeof o.id === 'string' && /^hobby-.+/.test(o.id) &&
    typeof o.name === 'string' && o.name.trim() !== '' &&
    typeof o.amount === 'number' && Number.isFinite(o.amount) && o.amount > 0 &&
    typeof o.every === 'string' && Object.hasOwn(STEP, o.every) &&
    isYm(o.from) && isYm(o.since) && (o.until === undefined || isYm(o.until)) &&
    Number.isInteger(o.payDay) && o.payDay >= 1 && o.payDay <= 31 &&
    typeof o.categoryId === 'string' &&
    (o.weekdays === undefined || (Array.isArray(o.weekdays) && o.weekdays.every((d) => Number.isInteger(d) && d >= 0 && d <= 6)));
  return ok ? o : null;
}

type Schedule = Pick<SpendingTemplate, 'recurringMonths' | 'recurringMonthsByYear' | 'recurringYears' | 'skippedMonths' | 'oneTime'>;

/**
 * The months the order bills, as a template says it; null when that is none. `keep` are months whose
 * entry has to survive whatever the order says (paid ones): syncTemplateEntries drops the rest.
 */
export function orderSchedule(o: BillOrder, keep: { year: number; month: number }[], skipped: SpendingTemplate['skippedMonths'] = {}): Schedule | null {
  const step = STEP[o.every];
  let first = index(o.from);
  while (first < index(o.since)) first += step;
  // A one-off is never moved to a later month than it was asked for.
  if (o.every === 'once' && first !== index(o.from)) return null;
  const last = o.every === 'once' ? first : o.until ? index(o.until) : null;
  if (last !== null && last < first) return keep.length > 0 ? onlyMonths(keep) : null;

  const start = partsOf(first);
  const pattern = ALL_MONTHS.filter((m) => (m - start.month + 12) % step === 0);
  const byYear: Record<number, number[]> = { [start.year]: pattern.filter((m) => m >= start.month) };
  let years: number[] = [];
  if (last !== null) {
    const end = partsOf(last);
    byYear[end.year] = (byYear[end.year] ?? pattern).filter((m) => m <= end.month);
    years = Array.from({ length: end.year - start.year + 1 }, (_, i) => start.year + i).filter((y) => (byYear[y] ?? pattern).length > 0);
  }
  // Months skipped here by hand stay skipped; whole years before the start are ours.
  const skip = Object.fromEntries(Object.entries(skipped).filter(([, months]) => months.length < 12)) as Record<number, number[]>;
  // With no end the template covers every year, so those before the start have to be skipped:
  // back to the year before it was made, the furthest anyone looks for it.
  if (last === null) for (let y = Number(o.since.slice(0, 4)) - 1; y < start.year; y++) skip[y] = ALL_MONTHS;

  for (const { year, month } of keep) {
    const covered = (byYear[year] ?? pattern).includes(month) && (years.length === 0 || years.includes(year)) && !(year < start.year);
    if (!covered) {
      const own = year < start.year || (years.length > 0 && !years.includes(year)) ? (byYear[year] ?? []) : (byYear[year] ?? pattern);
      byYear[year] = [...new Set([...own, month])].sort((a, b) => a - b);
      if (years.length > 0 && !years.includes(year)) years = [...years, year].sort((a, b) => a - b);
    }
    if (skip[year]) skip[year] = skip[year].length === 12 ? [] : skip[year].filter((m) => m !== month);
  }
  for (const y of Object.keys(skip)) if (skip[Number(y)].length === 0) delete skip[Number(y)];
  for (const y of Object.keys(byYear)) if (byYear[Number(y)].length === 0) delete byYear[Number(y)];

  return {
    recurringMonths: step === 1 ? [] : pattern,
    recurringMonthsByYear: byYear,
    recurringYears: years,
    skippedMonths: Object.keys(skip).length > 0 ? skip : undefined,
    oneTime: o.every === 'once',
  };
}

function onlyMonths(keep: { year: number; month: number }[]): Schedule {
  const byYear: Record<number, number[]> = {};
  for (const { year, month } of keep) byYear[year] = [...new Set([...(byYear[year] ?? []), month])].sort((a, b) => a - b);
  return { recurringMonths: [], recurringMonthsByYear: byYear, recurringYears: Object.keys(byYear).map(Number), skippedMonths: undefined, oneTime: undefined };
}

const isTouched = (e: MonthlyEntry) => e.isPaid || !!e.actualAmount;

/** The lessons of an order paid each time: a new price counts from this month, earlier ones keep theirs. */
function lessonsOf(o: BillOrder, old: LessonSchedule | undefined, person: { id: string; name: string }, thisMonth: string): LessonSchedule {
  const rate = Math.round(o.amount * 100);
  const rates = [...(old?.rates ?? [])].sort((a, b) => a.from.localeCompare(b.from));
  const current = [...rates].reverse().find((r) => r.from <= thisMonth) ?? rates[0];
  return {
    ...old,
    rates: !current ? [{ from: '2000-01', rate }] : current.rate === rate ? rates : [...rates.filter((r) => r.from < thisMonth), { from: thisMonth, rate }],
    people: [{ personId: old?.people[0]?.personId ?? person.id, name: old?.people[0]?.name ?? person.name, weekdays: [...o.weekdays!].sort() }],
  };
}

/**
 * Makes or updates the hobby's payment. Doing it twice changes nothing, so an order sent again
 * (two devices, an answer that got lost) is safe. Months already past or paid keep their amounts.
 */
export function saveHobbyBill(value: unknown, person: { id: string; name: string }): BillError | null {
  const o = readOrder(value);
  if (!o) return 'invalid';
  if (!useCategoryStore.getState().categories.some((c) => c.id === o.categoryId)) return 'category';
  if (o.every === 'session' && !o.weekdays?.length) return 'days';

  const old = useTemplateStore.getState().templates.find((x) => x.id === o.id);
  const now = getCurrentYearMonth();
  const nowIndex = entryIndex(now);
  const entries = useFinancialStore.getState().entries.filter((e) => e.templateId === o.id);
  const settled = entries.filter((e) => isTouched(e) || entryIndex(e) < nowIndex);
  const schedule = orderSchedule(o, settled, old?.skippedMonths);
  if (!schedule) return 'period';

  const plannedAmount = Math.round(o.amount * 100);
  // What each settled month was billed is history; months ahead follow the new price.
  let monthlyAmounts = old?.monthlyAmounts;
  if (old && old.plannedAmount !== plannedAmount) {
    monthlyAmounts = {};
    for (const e of settled) (monthlyAmounts[e.year] ??= {})[e.month] = templateMonthAmount(old, e.year, e.month);
  }

  const template: SpendingTemplate = {
    ...old,
    id: o.id,
    name: o.name.trim(),
    categoryId: o.categoryId,
    subcategoryId: old?.categoryId === o.categoryId ? old.subcategoryId : undefined,
    plannedAmount,
    monthlyAmounts,
    isRecurring: true,
    dueDayOfMonth: o.payDay,
    lessons: o.every === 'session' ? lessonsOf(o, old?.lessons, person, keyOf(now.year, now.month)) : undefined,
    ...schedule,
  };

  if (old) useTemplateStore.getState().updateTemplate(o.id, template);
  else useTemplateStore.setState((s) => ({ templates: [...s.templates, template] }));
  // This month's bill at once; the ones ahead come as their month is opened, like any other.
  const due = useTemplateStore.getState().getTemplatesForMonth(now.year, now.month).filter((x) => x.id === o.id);
  useFinancialStore.getState().generateFromTemplates(now.year, now.month, due);
  return null;
}

/** Removes a payment made by a hobby, with its bills still to pay from this month on. Paid and past ones stay as they are. */
export function removeHobbyBill(id: unknown): BillError | null {
  if (typeof id !== 'string' || !/^hobby-.+/.test(id)) return 'invalid';
  const nowIndex = entryIndex(getCurrentYearMonth());
  if (!useTemplateStore.getState().templates.some((x) => x.id === id)) return null; // gone already
  useFinancialStore.setState((s) => ({ entries: s.entries.filter((e) => e.templateId !== id || isTouched(e) || entryIndex(e) < nowIndex) }));
  useTemplateStore.getState().deleteTemplate(id);
  return null;
}

const MONTHS_AHEAD = 13;

/** What Goals needs to know of the recurring payments: names, days, and the reais of the months ahead. */
export function billsForGoals(templates: SpendingTemplate[], entries: MonthlyEntry[], categories: { id: string; name: string }[]) {
  const now = getCurrentYearMonth();
  const months = Array.from({ length: MONTHS_AHEAD }, (_, i) => partsOf(entryIndex(now) + i));
  const covers = (x: SpendingTemplate, year: number, month: number) => {
    const list = x.recurringMonthsByYear?.[year] ?? x.recurringMonths;
    return (list.length === 0 || list.includes(month)) && (!x.recurringYears?.length || x.recurringYears.includes(year)) && !x.skippedMonths?.[year]?.includes(month);
  };
  return {
    categories: categories.map(({ id, name }) => ({ id, name })),
    bills: templates
      // A card's fatura pays for other things, so it can't be what a hobby costs.
      .filter((x) => x.isRecurring && !x.linkedCreditCardId && !x.paysCardId)
      // Old or imported ones may lack the lists; this runs on every load, so it must not fail on one.
      .map((x) => ({ ...x, recurringMonths: x.recurringMonths ?? [], recurringYears: x.recurringYears ?? [] }))
      .map((x) => {
        const amounts: Record<string, number> = {};
        for (const { year, month } of months) if (covers(x, year, month)) amounts[keyOf(year, month)] = templateMonthAmount(x, year, month) / 100;
        const mine = entries.filter((e) => e.templateId === x.id && e.year === now.year && e.month === now.month);
        return {
          id: x.id,
          name: x.name,
          categoryId: x.categoryId,
          amount: x.lessons?.people.length ? templateMonthAmount(x, now.year, now.month) / 100 : x.plannedAmount / 100,
          payDay: x.dueDayOfMonth,
          once: isOneTimeTemplate(x),
          amounts,
          paidThisMonth: mine.length > 0 && mine.every((e) => e.isPaid),
        };
      }),
  };
}
