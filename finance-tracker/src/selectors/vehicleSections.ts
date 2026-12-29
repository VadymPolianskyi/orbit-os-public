import type { Vehicle, VehicleExpense, VehicleExpenseType } from '../types';
import { t } from '../i18n';

/**
 * The Garagem's areas. Every expense type belongs to exactly one, so each tab
 * shows its own history and totals instead of one mixed timeline, and the
 * areas always add up to the vehicle's total.
 */
export type SectionId = 'maintenance' | 'fuel' | 'taxes' | 'purchases' | 'daily';

export interface SectionDef {
  id: SectionId;
  /** Display texts, in the current language (read at render time). */
  readonly label: string;
  icon: string;
  color: string;
  readonly hint: string;
  types: VehicleExpenseType[];
}

export const SECTIONS: SectionDef[] = [
  { id: 'maintenance', get label() { return t('garage.section.maintenance'); }, icon: '🔧', color: '#3b82f6', get hint() { return t('garage.section.maintenance.hint'); }, types: ['revisao', 'manutencao', 'pecas'] },
  { id: 'fuel', get label() { return t('garage.section.fuel'); }, icon: '⛽', color: '#f59e0b', get hint() { return t('garage.section.fuel.hint'); }, types: ['combustivel'] },
  { id: 'taxes', get label() { return t('garage.section.taxes'); }, icon: '🏛️', color: '#ef4444', get hint() { return t('garage.section.taxes.hint'); }, types: ['ipva', 'licenciamento', 'seguro', 'multa'] },
  { id: 'purchases', get label() { return t('garage.section.purchases'); }, icon: '🛍️', color: '#d946ef', get hint() { return t('garage.section.purchases.hint'); }, types: ['pneus', 'bateria', 'acessorios'] },
  { id: 'daily', get label() { return t('garage.section.daily'); }, icon: '🅿️', color: '#06b6d4', get hint() { return t('garage.section.daily.hint'); }, types: ['estacionamento', 'pedagio', 'lavagem', 'outro'] },
];

export const SECTION_BY_ID = Object.fromEntries(SECTIONS.map((s) => [s.id, s])) as Record<SectionId, SectionDef>;

export function sectionOf(type: VehicleExpenseType): SectionId {
  return SECTIONS.find((s) => s.types.includes(type))?.id ?? 'daily';
}

export interface SectionSummary {
  section: SectionDef;
  total: number;
  thisYear: number;
  last12Months: number;
  count: number;
  byYear: { year: number; total: number }[];
  byType: { type: VehicleExpenseType; total: number; count: number }[];
  /** Done, newest first. */
  done: VehicleExpense[];
  /** Planned, soonest first. */
  planned: VehicleExpense[];
  plannedTotal: number;
  last: VehicleExpense | null;
}

/** One area of one vehicle. `expenses` are that vehicle's (own + budget feed). */
export function sectionSummary(section: SectionDef, expenses: VehicleExpense[], today: string): SectionSummary {
  const mine = expenses.filter((e) => section.types.includes(e.type));
  const done = mine.filter((e) => e.status === 'done').sort(newestFirst);
  const planned = mine.filter((e) => e.status === 'planned').sort((a, b) => a.date.localeCompare(b.date));
  const year = today.slice(0, 4);
  const [y, m, d] = today.split('-').map(Number);
  const yearAgo = `${y - 1}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

  const years = new Map<number, number>();
  const types = new Map<VehicleExpenseType, { total: number; count: number }>();
  for (const e of done) {
    const yy = Number(e.date.slice(0, 4));
    years.set(yy, (years.get(yy) ?? 0) + e.amount);
    const t = types.get(e.type) ?? { total: 0, count: 0 };
    types.set(e.type, { total: t.total + e.amount, count: t.count + 1 });
  }
  const sum = (list: VehicleExpense[]) => list.reduce((s, e) => s + e.amount, 0);

  return {
    section,
    total: sum(done),
    thisYear: sum(done.filter((e) => e.date.startsWith(year))),
    last12Months: sum(done.filter((e) => e.date > yearAgo && e.date <= today)),
    count: done.length,
    byYear: [...years.entries()].map(([yy, total]) => ({ year: yy, total })).sort((a, b) => a.year - b.year),
    byType: [...types.entries()].map(([type, v]) => ({ type, ...v })).sort((a, b) => b.total - a.total),
    done,
    planned,
    plannedTotal: sum(planned),
    last: done[0] ?? null,
  };
}

/** The year an IPVA payment is for: "IPVA 2026" in the title wins over the payment date. */
export function ipvaYearOf(e: VehicleExpense): number {
  const m = /20\d\d/.exec(e.title);
  return m ? Number(m[0]) : Number(e.date.slice(0, 4));
}

export interface TaxYearRow {
  year: number;
  ipva: number;
  ipvaPayments: number;
  licenciamento: number;
  seguro: number;
  multa: number;
  total: number;
}

/** IPVA and documents per year, newest first. IPVA goes by the year it is for. */
export function taxYears(expenses: VehicleExpense[]): TaxYearRow[] {
  const rows = new Map<number, TaxYearRow>();
  const row = (year: number) => {
    let r = rows.get(year);
    if (!r) rows.set(year, (r = { year, ipva: 0, ipvaPayments: 0, licenciamento: 0, seguro: 0, multa: 0, total: 0 }));
    return r;
  };
  for (const e of expenses) {
    if (e.status !== 'done') continue;
    if (e.type === 'ipva') {
      const r = row(ipvaYearOf(e));
      r.ipva += e.amount;
      r.ipvaPayments += 1;
      r.total += e.amount;
    } else if (e.type === 'licenciamento' || e.type === 'seguro' || e.type === 'multa') {
      const r = row(Number(e.date.slice(0, 4)));
      r[e.type] += e.amount;
      r.total += e.amount;
    }
  }
  return [...rows.values()].sort((a, b) => b.year - a.year);
}

/** The next IPVA to pay: this year's until it's paid, and next year's from September. */
export function nextIpvaYear(expenses: VehicleExpense[], today: string): number {
  const year = Number(today.slice(0, 4));
  const paidThisYear = expenses.some((e) => e.type === 'ipva' && e.status === 'done' && ipvaYearOf(e) === year);
  return paidThisYear || Number(today.slice(5, 7)) >= 9 ? year + 1 : year;
}

export type AgendaKind = 'revision' | 'planned' | 'ipva' | 'licenciamento';

export interface AgendaItem {
  id: string;
  kind: AgendaKind;
  section: SectionId;
  title: string;
  /** ISO date, or null when only the year is known. */
  date: string | null;
  year: number;
  amount: number | null;
  estimate: boolean;
  expense?: VehicleExpense;
}

/**
 * What's coming for a vehicle in use, soonest first: every planned expense,
 * plus the next IPVA and the yearly licenciamento when nothing planned covers
 * them yet. The revision comes from `nextRevision` and is added by the caller.
 */
export function agenda(vehicle: Vehicle, expenses: VehicleExpense[], today: string, ipvaEstimate: number | null): AgendaItem[] {
  if (vehicle.sold) return [];
  const items: AgendaItem[] = expenses
    .filter((e) => e.status === 'planned')
    .map((e) => ({
      id: e.id,
      kind: 'planned',
      section: sectionOf(e.type),
      title: e.title,
      date: e.date,
      year: Number(e.date.slice(0, 4)),
      amount: e.amount || null,
      estimate: false,
      expense: e,
    }));

  const ipvaYear = nextIpvaYear(expenses, today);
  const ipvaPlanned = expenses.some((e) => e.type === 'ipva' && e.status === 'planned' && ipvaYearOf(e) === ipvaYear);
  if (vehicle.ipva && !ipvaPlanned) {
    items.push({ id: `ipva-${ipvaYear}`, kind: 'ipva', section: 'taxes', title: t('garage.agenda.ipva', { year: ipvaYear }), date: `${ipvaYear}-01-10`, year: ipvaYear, amount: ipvaEstimate, estimate: true });
  }

  // Licenciamento is yearly: expected once it was paid before and not yet this year.
  const year = Number(today.slice(0, 4));
  const lic = expenses.filter((e) => e.type === 'licenciamento');
  const paidYears = new Set(lic.filter((e) => e.status === 'done').map((e) => Number(e.date.slice(0, 4))));
  if (paidYears.size && !lic.some((e) => e.status === 'planned')) {
    const licYear = paidYears.has(year) ? year + 1 : year;
    const last = lic.filter((e) => e.status === 'done').sort(newestFirst)[0];
    const date = `${licYear}${last.date.slice(4)}`;
    items.push({ id: `lic-${licYear}`, kind: 'licenciamento', section: 'taxes', title: t('garage.agenda.licenciamento', { year: licYear }), date, year: licYear, amount: last.amount || null, estimate: true });
  }

  return items.sort((a, b) => (a.date ?? `${a.year}-12-31`).localeCompare(b.date ?? `${b.year}-12-31`));
}

/** Newest first; on the same day, the higher odometer came later. */
export function newestFirst(a: VehicleExpense, b: VehicleExpense): number {
  return b.date.localeCompare(a.date) || (b.odometer ?? 0) - (a.odometer ?? 0);
}

export interface ExpenseMonth {
  ym: string; // 'YYYY-MM'
  total: number;
  /** Fuel litres logged in the month; 0 = none. */
  liters: number;
  items: VehicleExpense[];
}
export interface ExpenseYear {
  year: string;
  total: number;
  months: ExpenseMonth[];
}

/** Expenses by year and month, newest first, each with what was spent. Months with nothing are left out. */
export function expensesByMonth(expenses: VehicleExpense[]): ExpenseYear[] {
  const years: ExpenseYear[] = [];
  for (const e of [...expenses].sort(newestFirst)) {
    const year = e.date.slice(0, 4);
    const ym = e.date.slice(0, 7);
    let y = years[years.length - 1];
    if (y?.year !== year) years.push((y = { year, total: 0, months: [] }));
    let m = y.months[y.months.length - 1];
    if (m?.ym !== ym) y.months.push((m = { ym, total: 0, liters: 0, items: [] }));
    y.total += e.amount;
    m.total += e.amount;
    m.liters += e.liters ?? 0;
    m.items.push(e);
  }
  return years;
}
