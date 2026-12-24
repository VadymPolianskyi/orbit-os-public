import { describe, it, expect, beforeAll } from 'vitest';
import { setLang } from '../i18n/lang';
import {
  avulsoByDay,
  avulsoFlow,
  findNode,
  foldSmall,
  inPeriod,
  moneyFlow,
  shade,
  waterfallSteps,
  yearsWithData,
  type FlowNode,
  type MoneyFlowInput,
} from './moneyFlowSelectors';
import type { Category, MonthConfig, MonthlyEntry, MonthlySaving, SavingGoal, Subcategory } from '../types';

const R = (reais: number) => Math.round(reais * 100);
const TODAY = { year: 2026, month: 11 };

let seq = 0;
function entry(over: Partial<MonthlyEntry> & { month: number }): MonthlyEntry {
  return { id: `e${seq++}`, year: 2026, categoryId: 'casa', name: 'item', plannedAmount: 0, isPaid: false, ...over };
}
const cfg = (month: number, plannedSalary: number, actualSalary?: number, year = 2026): MonthConfig => ({ year, month, plannedSalary, actualSalary });

const categories: Category[] = [
  { id: 'casa', name: 'Casa', color: '#111111' },
  { id: 'rest', name: 'Restaurantes', color: '#222222' },
  { id: 'cartao', name: 'Cartão', color: '#333333' },
];
const subcategories: Subcategory[] = [{ id: 'aluguel', categoryId: 'casa', name: 'Aluguel' }];
const reserva: SavingGoal = { id: 'reserva', name: 'Reserva', color: '#8b5cf6' } as SavingGoal;
const saving = (month: number, planned: number, movements: { type: 'deposit' | 'withdrawal'; amount: number }[] = []): MonthlySaving => ({
  id: `s${seq++}`, year: 2026, month, goalId: 'reserva', plannedAmount: planned, isPaid: movements.length > 0,
  movements: movements.map((m, i) => ({ id: `m${seq}-${i}`, date: `2026-${String(month).padStart(2, '0')}-10`, ...m })),
} as MonthlySaving);

function input(over: Partial<MoneyFlowInput>): MoneyFlowInput {
  return { entries: [], monthConfigs: [], monthlySavings: [], goals: [reserva], syncedMonths: {}, categories, subcategories, ...over };
}
const sum = (nodes: FlowNode[] | undefined) => (nodes ?? []).reduce((s, n) => s + n.value, 0);
const nov = { kind: 'month', year: 2026, month: 11 } as const;


// Node labels follow the person's language; these tests were written in Portuguese.
beforeAll(() => {
  void setLang('pt');
});

describe('inPeriod / yearsWithData', () => {
  it('filters month, year and all', () => {
    expect(inPeriod(2026, 11, nov)).toBe(true);
    expect(inPeriod(2026, 10, nov)).toBe(false);
    expect(inPeriod(2027, 1, { kind: 'year', year: 2027 })).toBe(true);
    expect(inPeriod(2025, 3, { kind: 'all' })).toBe(true);
  });
  it('lists years from entries and salaries, always including this year', () => {
    expect(yearsWithData([entry({ month: 1, year: 2025 })], [cfg(1, R(10), undefined, 2027)], TODAY)).toEqual([2025, 2026, 2027]);
  });
});

describe('moneyFlow (real)', () => {
  it('balances: salary = gastos + poupança + sobra', () => {
    const flow = moneyFlow(input({
      monthConfigs: [cfg(11, R(10000), R(10000))],
      entries: [entry({ month: 11, plannedAmount: R(3000), isPaid: true, subcategoryId: 'aluguel', name: 'Aluguel' })],
      monthlySavings: [saving(11, R(2000), [{ type: 'deposit', amount: R(2000) }])],
    }), nov, 'real', TODAY);
    expect(flow.totals).toMatchObject({ income: R(10000), spent: R(3000), saved: R(2000), leftover: R(5000), deficit: 0 });
    expect(sum(flow.inflows)).toBe(sum(flow.root.children));
    expect(findNode(flow.root, 'root/spending/c:casa/s:aluguel')?.label).toBe('Aluguel');
  });

  it('counts a card purchase in its category, a parcelado one by its parcela, and never the fatura', () => {
    const flow = moneyFlow(input({
      monthConfigs: [cfg(11, R(5000), R(5000))],
      entries: [
        entry({ month: 11, categoryId: 'rest', isQuickExpense: true, isPaid: true, plannedAmount: R(200), creditCardId: 'nu' }),
        entry({ month: 11, categoryId: 'cartao', linkedCreditCardId: 'nu', plannedAmount: R(1200), isPaid: true }),
        entry({ month: 11, categoryId: 'casa', isQuickExpense: true, isPaid: true, plannedAmount: R(600), creditCardId: 'nu', purchaseInstallmentPlanId: 'p1' }),
        entry({ month: 11, categoryId: 'casa', installmentPlanId: 'p1', plannedAmount: R(100), creditCardId: 'nu' }),
      ],
    }), nov, 'real', TODAY);
    expect(flow.totals.spent).toBe(R(300));
    expect(findNode(flow.root, 'root/spending/c:cartao')).toBeNull();
  });

  it('turns overspending into a "Faltou" inflow and a withdrawal into a "Resgate" inflow', () => {
    const flow = moneyFlow(input({
      monthConfigs: [cfg(11, R(1000), R(1000))],
      entries: [entry({ month: 11, plannedAmount: R(2500), isPaid: true })],
      monthlySavings: [saving(11, 0, [{ type: 'withdrawal', amount: R(500) }])],
    }), nov, 'real', TODAY);
    expect(flow.inflows.map((n) => n.kind)).toEqual(['income', 'withdrawal', 'deficit']);
    expect(flow.totals).toMatchObject({ withdrawals: R(500), deficit: R(1000), leftover: 0 });
    expect(sum(flow.inflows)).toBe(sum(flow.root.children));
  });

  it('sums a whole year and all time, across a year boundary', () => {
    const data = input({
      monthConfigs: [cfg(12, R(100), R(100), 2025), cfg(1, R(200), R(200))],
      entries: [entry({ year: 2025, month: 12, isPaid: true, plannedAmount: R(50) }), entry({ month: 1, isPaid: true, plannedAmount: R(70) })],
    });
    expect(moneyFlow(data, { kind: 'year', year: 2026 }, 'real', TODAY).totals).toMatchObject({ income: R(200), spent: R(70) });
    expect(moneyFlow(data, { kind: 'all' }, 'real', TODAY).totals).toMatchObject({ income: R(300), spent: R(120) });
  });

  it('only counts salary actually received', () => {
    const flow = moneyFlow(input({ monthConfigs: [cfg(11, R(10000))] }), nov, 'real', TODAY);
    expect(flow.totals.income).toBe(0);
    expect(flow.inflows).toEqual([]);
  });
});

describe('moneyFlow (planned)', () => {
  it('uses planned salary, planned savings and planned board entries, skipping avulsos', () => {
    const flow = moneyFlow(input({
      monthConfigs: [cfg(11, R(8000))],
      entries: [
        entry({ month: 11, plannedAmount: R(3000) }),
        entry({ month: 11, isQuickExpense: true, isPaid: true, plannedAmount: R(400) }),
        entry({ month: 11, linkedCreditCardId: 'nu', plannedAmount: R(900) }),
      ],
      monthlySavings: [saving(11, R(1000))],
    }), nov, 'planned', TODAY);
    expect(flow.totals).toMatchObject({ income: R(8000), spent: R(3000), saved: R(1000), leftover: R(4000) });
  });
});

describe('foldSmall', () => {
  it('folds two or more children under 2% into "Outras"', () => {
    const n = (id: string, value: number): FlowNode => ({ id, label: id, value, color: '#000', kind: 'category' });
    const out = foldSmall([n('a', 980), n('b', 10), n('c', 10)], 'p', '#999');
    expect(out.map((x) => x.id)).toEqual(['a', 'p/other']);
    expect(out[1].value).toBe(20);
    expect(foldSmall([n('a', 990), n('b', 10)], 'p', '#999').map((x) => x.id)).toEqual(['a', 'b']);
  });
});

describe('waterfallSteps', () => {
  it('steps down from entradas to sobra, or below zero', () => {
    const flow = moneyFlow(input({
      monthConfigs: [cfg(11, R(1000), R(1000))],
      entries: [entry({ month: 11, plannedAmount: R(300), isPaid: true })],
      monthlySavings: [saving(11, 0, [{ type: 'deposit', amount: R(200) }])],
    }), nov, 'real', TODAY);
    const steps = waterfallSteps(flow);
    expect(steps.map((s) => s.label)).toEqual(['Entradas', 'Casa', 'Poupança', 'Sobra']);
    expect(steps[3]).toMatchObject({ low: 0, high: R(500), kind: 'end' });

    const over = waterfallSteps(moneyFlow(input({
      monthConfigs: [cfg(11, R(100), R(100))],
      entries: [entry({ month: 11, plannedAmount: R(300), isPaid: true })],
    }), nov, 'real', TODAY));
    expect(over.at(-1)).toMatchObject({ kind: 'overshoot', low: R(-200), high: 0 });
  });
});

describe('avulsoFlow', () => {
  it('builds categoria → subcategoria → nome from paid avulsos only, merging names', () => {
    const tree = avulsoFlow([
      entry({ month: 11, categoryId: 'rest', isQuickExpense: true, isPaid: true, plannedAmount: R(50), name: 'iFood' }),
      entry({ month: 11, categoryId: 'rest', isQuickExpense: true, isPaid: true, plannedAmount: R(30), name: 'ifood ' }),
      entry({ month: 11, categoryId: 'rest', plannedAmount: R(999) }),
      entry({ month: 10, categoryId: 'rest', isQuickExpense: true, isPaid: true, plannedAmount: R(10), name: 'iFood' }),
    ], categories, subcategories, nov);
    expect(tree.value).toBe(R(80));
    const sub = tree.children![0].children![0];
    expect(sub.children).toHaveLength(1);
    expect(sub.children![0]).toMatchObject({ label: 'iFood', value: R(80) });
  });
});

describe('avulsoByDay', () => {
  it('buckets by paid date, falling back to day 1', () => {
    const days = avulsoByDay([
      entry({ month: 11, isQuickExpense: true, isPaid: true, plannedAmount: R(10), paidDate: '2026-11-03' }),
      entry({ month: 11, isQuickExpense: true, isPaid: true, plannedAmount: R(5) }),
    ], nov);
    expect(days.get('2026-11-03')?.total).toBe(R(10));
    expect(days.get('2026-11-01')?.total).toBe(R(5));
  });
});

describe('shade', () => {
  it('keeps the base colour first, then lightens and darkens', () => {
    expect(shade('#808080', 0)).toBe('#808080');
    expect(parseInt(shade('#808080', 1).slice(1, 3), 16)).toBeGreaterThan(128);
    expect(parseInt(shade('#808080', 2).slice(1, 3), 16)).toBeLessThan(128);
    expect(shade('not-a-colour', 1)).toBe('not-a-colour');
  });
});
