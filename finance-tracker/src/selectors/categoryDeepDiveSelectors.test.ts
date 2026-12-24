import { describe, it, expect, beforeEach } from 'vitest';
import { setLang } from '../i18n/lang';
import type { MonthlyEntry } from '../types';
import {
  categoryTxns,
  monthSeries,
  subcategoryBreakdown,
  nameBreakdown,
  categoryInsights,
  linearSlope,
  windowMonths,
  type InsightInput,
} from './categoryDeepDiveSelectors';

const R = (reais: number) => Math.round(reais * 100);

let seq = 0;
function entry(over: Partial<MonthlyEntry> & { year: number; month: number }): MonthlyEntry {
  return { id: `e${seq++}`, categoryId: 'food', name: 'item', plannedAmount: 0, isPaid: false, ...over };
}

const avulso = (year: number, month: number, name: string, reais: number, over: Partial<MonthlyEntry> = {}) =>
  entry({ year, month, name, plannedAmount: R(reais), isPaid: true, isQuickExpense: true, paidDate: `${year}-${String(month).padStart(2, '0')}-10`, ...over });

function build(entries: MonthlyEntry[], year: number, month: number, monthsBack: number, today = { year, month }) {
  const months = windowMonths(year, month, monthsBack);
  const txns = categoryTxns(entries, 'food', months, today);
  return { months, txns, series: monthSeries(txns, months) };
}

describe('categoryTxns', () => {
  it('crosses the year boundary and lists newest first', () => {
    const { txns, months } = build([avulso(2025, 12, 'A', 10), avulso(2026, 1, 'B', 20), avulso(2025, 10, 'out', 99)], 2026, 1, 2);
    expect(months.map((m) => `${m.year}-${m.month}`)).toEqual(['2025-12', '2026-1']);
    expect(txns.map((t) => t.entry.name)).toEqual(['B', 'A']);
  });

  it('lists a fatura and a parcelado purchase but never counts them; its parcela counts', () => {
    const entries = [
      avulso(2026, 3, 'TV', 1200, { creditCardId: 'c', purchaseInstallmentPlanId: 'p' }),
      entry({ year: 2026, month: 3, name: 'TV 1/6', plannedAmount: R(200), creditCardId: 'c', installmentPlanId: 'p' }),
      entry({ year: 2026, month: 3, name: 'Fatura', plannedAmount: R(3000), isPaid: true, linkedCreditCardId: 'c' }),
      entry({ year: 2026, month: 3, name: 'Assinatura', plannedAmount: R(50), creditCardId: 'c' }),
      entry({ year: 2026, month: 3, name: 'Plano', plannedAmount: R(400), actualAmount: R(100) }), // partial
    ];
    const { txns, series } = build(entries, 2026, 3, 1);
    const byName = Object.fromEntries(txns.map((t) => [t.entry.name, t]));
    expect(byName['TV']).toMatchObject({ kind: 'parcelado', counted: false, spend: 0 });
    expect(byName['TV 1/6']).toMatchObject({ kind: 'parcela', counted: true, spend: R(200) });
    expect(byName['Fatura'].kind).toBe('fatura');
    expect(byName['Fatura'].spend).toBe(0);
    expect(byName['Assinatura'].spend).toBe(R(50));
    expect(byName['Plano'].spend).toBe(R(100));
    expect(series[0].total).toBe(R(350));
    expect(series[0].planned).toBe(R(650)); // parcela + Assinatura + Plano, not avulsos/faturas
  });
});

describe('breakdowns', () => {
  const entries = [
    avulso(2026, 1, 'Uber', 30, { subcategoryId: 'taxi' }),
    avulso(2026, 2, 'Uber', 30, { subcategoryId: 'taxi' }),
    avulso(2026, 3, 'uber', 60, { subcategoryId: 'taxi' }),
    avulso(2026, 3, 'Gasolina', 200, { subcategoryId: 'fuel' }),
  ];
  const { txns, months } = build(entries, 2026, 3, 3);

  it('groups by subcategory with prior average and share', () => {
    const subs = subcategoryBreakdown(txns, months.length);
    expect(subs.map((s) => s.subKey)).toEqual(['fuel', 'taxi']);
    const taxi = subs[1];
    expect(taxi.points).toEqual([R(30), R(30), R(60)]);
    expect(taxi.priorAverage).toBe(R(30));
    expect(taxi.share).toBeCloseTo(120 / 320);
  });

  it('groups names case/accent-insensitively and keeps the newest spelling', () => {
    const names = nameBreakdown(txns, months.length);
    const uber = names.find((n) => n.nameKey === 'uber')!;
    expect(uber.name).toBe('uber');
    expect(uber.count).toBe(3);
    expect(uber.monthsPresent).toBe(3);
    expect(uber.current).toBe(R(60));
    expect(uber.averageTicket).toBe(R(40));
    expect(names.find((n) => n.nameKey === 'gasolina')!.firstSlot).toBe(2);
  });
});

describe('linearSlope', () => {
  it('is the least-squares slope', () => {
    expect(linearSlope([10, 20, 30, 40])).toBeCloseTo(10);
    expect(linearSlope([40, 30, 20, 10])).toBeCloseTo(-10);
    expect(linearSlope([5, 5, 5])).toBe(0);
    expect(linearSlope([7])).toBe(0);
  });
});

describe('categoryInsights', () => {
  // Written against the Portuguese sentences; one test below checks English.
  beforeEach(() => void setLang('pt'));
  function insights(entries: MonthlyEntry[], year: number, month: number, monthsBack: number, today: InsightInput['today']) {
    const { txns, months, series } = build(entries, year, month, monthsBack, today);
    return categoryInsights({
      series,
      subs: subcategoryBreakdown(txns, months.length),
      names: nameBreakdown(txns, months.length),
      subName: (k) => k || 'Sem subcategoria',
      today,
    }).map((i) => i.text);
  }
  const past = { year: 2030, month: 1, day: 1 };

  it('compares against the average of the months before, and spots recurring + new names', () => {
    const entries = [
      ...[1, 2, 3, 4, 5].map((m) => avulso(2026, m, 'Spotify', 20)),
      ...[1, 2, 3, 4].map((m) => avulso(2026, m, 'Mercado', 80)),
      avulso(2026, 5, 'Mercado', 80),
      avulso(2026, 5, 'iFood', 100),
    ];
    const texts = insights(entries, 2026, 5, 5, past);
    expect(texts[0]).toMatch(/^100% acima da média dos 4 meses anteriores/);
    expect(texts.some((t) => t.startsWith('2 gastos recorrentes: Mercado, Spotify'))).toBe(true);
    expect(texts.some((t) => t.startsWith('Novo este mês: iFood'))).toBe(true);
  });

  it('reports a trend only when it is meaningful', () => {
    const rising = [100, 140, 180, 220, 260].map((v, i) => avulso(2026, i + 1, 'X', v));
    expect(insights(rising, 2026, 5, 5, past).some((t) => t.startsWith('Tendência de alta: +R$'))).toBe(true);
    const flat = [100, 101, 99, 100, 100].map((v, i) => avulso(2026, i + 1, 'X', v));
    expect(insights(flat, 2026, 5, 5, past).some((t) => t.startsWith('Tendência'))).toBe(false);
  });

  it('projects the month only while it is in progress', () => {
    const entries = [avulso(2026, 1, 'X', 100), avulso(2026, 2, 'X', 100), avulso(2026, 3, 'X', 50)];
    const live = insights(entries, 2026, 3, 3, { year: 2026, month: 3, day: 10 });
    expect(live.some((t) => t.startsWith('No ritmo atual'))).toBe(true);
    expect(live[0]).toMatch(/mês em andamento/);
    expect(insights(entries, 2026, 3, 3, past).some((t) => t.startsWith('No ritmo atual'))).toBe(false);
  });

  it('names the subcategory that drove a notable month', () => {
    const entries = [
      avulso(2026, 1, 'a', 100, { subcategoryId: 'taxi' }),
      avulso(2026, 1, 'b', 100, { subcategoryId: 'fuel' }),
      avulso(2026, 2, 'a', 100, { subcategoryId: 'taxi' }),
      avulso(2026, 2, 'b', 100, { subcategoryId: 'fuel' }),
      avulso(2026, 3, 'a', 400, { subcategoryId: 'taxi' }),
      avulso(2026, 3, 'b', 100, { subcategoryId: 'fuel' }),
    ];
    expect(insights(entries, 2026, 3, 3, past)).toContainEqual(expect.stringMatching(/^taxi puxou a alta: R\$\s300,00 acima da sua média$/));
  });

  it('speaks English when the person picked English', () => {
    setLang('en');
    const entries = [
      ...[1, 2, 3, 4, 5].map((m) => avulso(2026, m, 'Spotify', 20)),
      ...[1, 2, 3, 4].map((m) => avulso(2026, m, 'Mercado', 80)),
      avulso(2026, 5, 'Mercado', 80),
      avulso(2026, 5, 'iFood', 100),
    ];
    const texts = insights(entries, 2026, 5, 5, past);
    expect(texts[0]).toMatch(/^100% above the average of the previous 4 months/);
    expect(texts.some((t) => t.startsWith('2 recurring expenses: Mercado, Spotify'))).toBe(true);
    expect(texts.some((t) => t.startsWith('New this month: iFood'))).toBe(true);
  });
});
