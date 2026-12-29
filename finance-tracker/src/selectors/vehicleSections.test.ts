import { describe, it, expect, beforeAll } from 'vitest';
import type { Vehicle, VehicleExpense } from '../types';
import { SECTIONS, agenda, expensesByMonth, nextIpvaYear, sectionOf, sectionSummary, taxYears, SECTION_BY_ID } from './vehicleSections';
import { EXPENSE_TYPE_ORDER } from '../utils/vehicleExpenseTypes';
import { setLang } from '../i18n/lang';

// Asserts the Portuguese UI text.
beforeAll(() => { void setLang('pt'); });

let n = 0;
const ex = (p: Partial<VehicleExpense>): VehicleExpense => ({
  id: `e${n++}`, vehicleId: 'v', date: '2026-03-01', type: 'outro', title: 'x', amount: 1000, status: 'done', ...p,
});
const car = { id: 'v', kind: 'car', ipva: { state: 'SC', rate: 0.02 } } as unknown as Vehicle;

describe('sections', () => {
  it('every expense type belongs to exactly one section', () => {
    for (const t of EXPENSE_TYPE_ORDER) expect(SECTIONS.filter((s) => s.types.includes(t))).toHaveLength(1);
    expect(sectionOf('bateria')).toBe('purchases');
    expect(sectionOf('estacionamento')).toBe('daily');
  });

  it('summarises one section: totals, this year, 12 months, planned apart', () => {
    const s = sectionSummary(SECTION_BY_ID.purchases, [
      ex({ type: 'bateria', date: '2026-11-02', amount: 55000 }),
      ex({ type: 'acessorios', date: '2025-06-01', amount: 20000 }),
      ex({ type: 'pneus', date: '2025-12-20', amount: 30000 }),
      ex({ type: 'pneus', date: '2027-01-10', amount: 90000, status: 'planned' }),
      ex({ type: 'combustivel', amount: 99999 }),
    ], '2026-12-05');
    expect(s.total).toBe(105000);
    expect(s.thisYear).toBe(55000);
    expect(s.last12Months).toBe(85000);
    expect(s.count).toBe(3);
    expect(s.planned.map((e) => e.amount)).toEqual([90000]);
    expect(s.last?.type).toBe('bateria');
    expect(s.byYear).toEqual([{ year: 2025, total: 50000 }, { year: 2026, total: 55000 }]);
  });
});

describe('taxes', () => {
  const list = [
    ex({ type: 'ipva', title: 'IPVA 2025 1/5', date: '2025-01-18', amount: 80542 }),
    ex({ type: 'ipva', title: 'IPVA 2025 2/5', date: '2025-02-04', amount: 80542 }),
    ex({ type: 'ipva', title: 'IPVA 2026', date: '2025-12-28', amount: 200000 }),
    ex({ type: 'licenciamento', date: '2026-04-10', amount: 16000 }),
  ];
  it('groups IPVA by the year it is for, documents by payment year', () => {
    const rows = taxYears(list);
    expect(rows.map((r) => r.year)).toEqual([2026, 2025]);
    expect(rows[0]).toMatchObject({ ipva: 200000, licenciamento: 16000, total: 216000 });
    expect(rows[1]).toMatchObject({ ipva: 161084, ipvaPayments: 2 });
  });
  it('next IPVA: this year until paid, next year from September', () => {
    expect(nextIpvaYear([], '2026-03-01')).toBe(2026);
    expect(nextIpvaYear([], '2026-09-01')).toBe(2027);
    expect(nextIpvaYear(list, '2026-03-01')).toBe(2027);
  });
  it('agenda adds the IPVA estimate and the yearly licenciamento, soonest first', () => {
    const items = agenda(car, [...list, ex({ type: 'pneus', title: 'Roda', date: '2026-12-20', status: 'planned' })], '2026-12-05', 218208);
    expect(items.map((i) => i.title)).toEqual(['Roda', 'IPVA 2027', 'Licenciamento 2027']);
    expect(items[1]).toMatchObject({ amount: 218208, estimate: true, section: 'taxes' });
    expect(items[2]).toMatchObject({ date: '2027-04-10', amount: 16000 });
  });
  it('no IPVA estimate when that IPVA is already planned, nothing once sold', () => {
    const planned = ex({ type: 'ipva', title: 'IPVA 2027', date: '2027-01-15', status: 'planned' });
    expect(agenda(car, [...list, planned], '2026-12-05', 1).filter((i) => i.kind === 'ipva')).toHaveLength(0);
    expect(agenda({ ...car, sold: true }, list, '2026-12-05', 1)).toEqual([]);
  });
});

describe('expensesByMonth', () => {
  it('groups by year and month, newest first, with totals and litres', () => {
    const years = expensesByMonth([
      ex({ date: '2025-12-30', amount: 500 }),
      ex({ date: '2026-12-05', amount: 2000, liters: 30 }),
      ex({ date: '2026-11-10', amount: 700 }),
      ex({ date: '2026-12-21', amount: 3000, liters: 41.5 }),
    ]);
    expect(years.map((y) => [y.year, y.total])).toEqual([['2026', 5700], ['2025', 500]]);
    expect(years[0].months.map((m) => [m.ym, m.total, m.liters, m.items.length])).toEqual([['2026-12', 5000, 71.5, 2], ['2026-11', 700, 0, 1]]);
    expect(expensesByMonth([])).toEqual([]);
  });

  it('on the same day, the higher odometer comes first', () => {
    const km = [70255, 70704, 71008].map((odometer) => ex({ date: '2026-12-23', odometer }));
    expect(expensesByMonth(km)[0].months[0].items.map((e) => e.odometer)).toEqual([71008, 70704, 70255]);
  });
});
