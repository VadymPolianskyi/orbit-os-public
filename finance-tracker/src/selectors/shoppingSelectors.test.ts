import { describe, it, expect, beforeAll } from 'vitest';
import { setLang } from '../i18n/lang';
import {
  shoppingSummary,
  needByCategory,
  planBasket,
  entryMatchCandidates,
  searchEntries,
  daysBetween,
  STRONG_MATCH,
} from './shoppingSelectors';
import type { MonthlyEntry, ShoppingItem } from '../types';

const TODAY = '2026-11-24';
let n = 0;
const item = (p: Partial<ShoppingItem>): ShoppingItem => ({
  id: `i${++n}`,
  name: 'Item',
  categoryId: 'casa',
  estimate: 10000,
  priority: 'need',
  createdAt: '2026-11-01',
  status: 'open',
  ...p,
});
const entry = (p: Partial<MonthlyEntry>): MonthlyEntry => ({
  id: `e${++n}`,
  year: 2026,
  month: 11,
  categoryId: 'casa',
  name: 'Gasto',
  plannedAmount: 10000,
  isPaid: true,
  ...p,
});


// The match reasons are written in the language the person reads; these tests were written in Portuguese.
beforeAll(() => {
  void setLang('pt');
});

describe('daysBetween', () => {
  it('counts whole days across a month boundary', () => {
    expect(daysBetween('2026-10-30', '2026-11-02')).toBe(3);
    expect(daysBetween('2026-11-02', '2026-10-30')).toBe(-3);
  });
});

describe('shoppingSummary', () => {
  it('totals open/urgent, this month’s purchases and the estimate error', () => {
    const s = shoppingSummary(
      [
        item({ estimate: 10000, priority: 'urgent' }),
        item({ estimate: 5000 }),
        item({ status: 'bought', estimate: 10000, actualAmount: 12000, boughtDate: '2026-11-10' }),
        item({ status: 'bought', estimate: 20000, actualAmount: 18000, boughtDate: '2026-10-10' }),
        item({ status: 'dropped', estimate: 99999 }),
      ],
      TODAY
    );
    expect(s.openCount).toBe(2);
    expect(s.openEstimate).toBe(15000);
    expect(s.urgentCount).toBe(1);
    expect(s.urgentEstimate).toBe(10000);
    expect(s.boughtThisMonth).toEqual({ count: 1, actual: 12000, estimate: 10000 });
    // (+20% − 10%) / 2
    expect(s.estimateError).toBeCloseTo(0.05);
    expect(s.estimateSample).toBe(2);
  });

  it('has no estimate error before anything was bought', () => {
    expect(shoppingSummary([item({})], TODAY).estimateError).toBeNull();
  });
});

describe('needByCategory', () => {
  it('weights the open estimate by priority and sorts by it', () => {
    const rows = needByCategory(
      [
        item({ categoryId: 'casa', estimate: 30000, priority: 'want' }), // 30000
        item({ categoryId: 'carro', estimate: 12000, priority: 'urgent' }), // 36000
      ],
      TODAY
    );
    expect(rows.map((r) => r.categoryId)).toEqual(['carro', 'casa']);
    expect(rows[0].byPriority.urgent).toBe(12000);
    expect(rows[1].weightedNeed).toBe(30000);
  });

  it('flags a category with pressing needs and no recent purchase while others did buy', () => {
    const rows = needByCategory(
      [
        item({ categoryId: 'casa', priority: 'need' }),
        item({ categoryId: 'casa', status: 'bought', boughtDate: '2026-11-01', actualAmount: 5000 }),
        item({ categoryId: 'pets', priority: 'urgent' }),
        item({ categoryId: 'lazer', priority: 'want' }),
        // bought long ago — outside the 90-day window
        item({ categoryId: 'pets', status: 'bought', boughtDate: '2026-06-01', actualAmount: 5000 }),
      ],
      TODAY
    );
    const by = Object.fromEntries(rows.map((r) => [r.categoryId, r]));
    expect(by.pets.neglected).toBe(true);
    expect(by.casa.neglected).toBe(false); // bought recently
    expect(by.lazer.neglected).toBe(false); // only wants
    expect(by.casa.recentBoughtAmount).toBe(5000);
  });

  it('flags nothing when nothing was bought anywhere yet', () => {
    expect(needByCategory([item({ priority: 'urgent' })], TODAY)[0].neglected).toBe(false);
  });
});

describe('planBasket', () => {
  it('never goes over the budget', () => {
    const items = [item({ estimate: 30000 }), item({ estimate: 40000 }), item({ estimate: 50000 })];
    const plan = planBasket(items, 75000, TODAY);
    expect(plan.total).toBeLessThanOrEqual(75000);
    expect(plan.leftover).toBe(75000 - plan.total);
  });

  it('spreads the budget across categories instead of draining the biggest one', () => {
    const items = [
      item({ categoryId: 'casa', estimate: 10000, createdAt: '2026-10-01' }),
      item({ categoryId: 'casa', estimate: 10000, createdAt: '2026-10-02' }),
      item({ categoryId: 'casa', estimate: 10000, createdAt: '2026-10-03' }),
      item({ categoryId: 'carro', estimate: 10000 }),
      item({ categoryId: 'pets', estimate: 10000 }),
    ];
    const plan = planBasket(items, 30000, TODAY);
    expect(new Set(plan.picks.map((p) => p.categoryId))).toEqual(new Set(['casa', 'carro', 'pets']));
  });

  it('takes urgent items first and, within a category, the oldest', () => {
    const old = item({ categoryId: 'casa', estimate: 10000, createdAt: '2026-01-01' });
    const items = [
      item({ categoryId: 'casa', estimate: 10000, createdAt: '2026-11-01' }),
      old,
      item({ categoryId: 'lazer', estimate: 10000, priority: 'want' }),
      item({ categoryId: 'carro', estimate: 10000, priority: 'urgent' }),
    ];
    const plan = planBasket(items, 20000, TODAY);
    expect(plan.picks.map((p) => p.categoryId)).toEqual(['carro', 'casa']);
    expect(plan.picks[1].id).toBe(old.id);
  });

  it('skips an item that doesn’t fit and takes a cheaper one from the same category', () => {
    const items = [item({ estimate: 90000, priority: 'urgent' }), item({ estimate: 20000, priority: 'want' })];
    const plan = planBasket(items, 30000, TODAY);
    expect(plan.picks.map((p) => p.estimate)).toEqual([20000]);
  });

  it('honours hand-excluded items and lists them with the rest', () => {
    const a = item({ estimate: 10000 });
    const b = item({ estimate: 10000 });
    const plan = planBasket([a, b], 100000, TODAY, new Set([a.id]));
    expect(plan.picks.map((p) => p.id)).toEqual([b.id]);
    expect(plan.rest.map((p) => p.id)).toEqual([a.id]);
  });

  it('returns nothing when nothing fits', () => {
    expect(planBasket([item({ estimate: 10000 })], 5000, TODAY).picks).toEqual([]);
  });
});

describe('entryMatchCandidates', () => {
  const target = { name: 'Aspirador de pó', categoryId: 'casa', subcategoryId: 'utens' };

  it('ranks the same-name, same-amount avulso of that week first and marks it strong', () => {
    const right = entry({ name: 'Aspirador Electrolux', subcategoryId: 'utens', plannedAmount: 41990, actualAmount: 41990, paidDate: '2026-11-20', isQuickExpense: true });
    const wrongName = entry({ name: 'Mercado', plannedAmount: 41990, paidDate: '2026-11-20', isQuickExpense: true, categoryId: 'mercado' });
    const sameCatOther = entry({ name: 'Luz', plannedAmount: 15000, paidDate: '2026-11-10' });
    const res = entryMatchCandidates(target, [wrongName, sameCatOther, right], 41990, '2026-11-20');
    expect(res[0].entry.id).toBe(right.id);
    expect(res[0].score).toBeGreaterThanOrEqual(STRONG_MATCH);
    expect(res[0].reasons).toContain('valor igual');
  });

  it('never offers a card fatura or a parcela', () => {
    const fatura = entry({ name: 'Aspirador', linkedCreditCardId: 'cc', plannedAmount: 41990, paidDate: '2026-11-20' });
    const purchase = entry({ name: 'Sofá', purchaseInstallmentPlanId: 'p1', isQuickExpense: true, creditCardId: 'cc', paidDate: '2026-11-01', categoryId: 'x' });
    const parcela = entry({ name: 'Aspirador', installmentPlanId: 'p1', creditCardId: 'cc', plannedAmount: 41990 });
    const res = entryMatchCandidates(target, [fatura, purchase, parcela], 41990, '2026-11-20');
    expect(res.map((r) => r.entry.id)).not.toContain(fatura.id);
    expect(res.map((r) => r.entry.id)).not.toContain(parcela.id);
  });

  it('ignores lançamentos far outside the purchase date', () => {
    const old = entry({ name: 'Aspirador', plannedAmount: 41990, paidDate: '2026-08-01', isQuickExpense: true });
    expect(entryMatchCandidates(target, [old], 41990, '2026-11-20')).toEqual([]);
  });

  it('needs more than a nearby date to qualify', () => {
    const unrelated = entry({ name: 'Uber', categoryId: 'transporte', plannedAmount: 2500, paidDate: '2026-11-20', isQuickExpense: true });
    expect(entryMatchCandidates(target, [unrelated], 41990, '2026-11-20')).toEqual([]);
  });

  it('uses the due day of an unpaid planned entry as its date', () => {
    const planned = entry({ name: 'Aspirador', isPaid: false, dueDayOfMonth: 22, plannedAmount: 41990 });
    const [m] = entryMatchCandidates(target, [planned], 41990, '2026-11-20');
    expect(m.date).toBe('2026-11-22');
  });
});

describe('searchEntries', () => {
  it('matches every word, accent-insensitive, newest first', () => {
    const a = entry({ name: 'Ração Golden', paidDate: '2026-10-01' });
    const b = entry({ name: 'racao premier golden', paidDate: '2026-11-01' });
    const c = entry({ name: 'Mercado', paidDate: '2026-11-02' });
    expect(searchEntries([a, b, c], 'racao golden').map((m) => m.entry.id)).toEqual([b.id, a.id]);
  });
});

describe('entryMatchCandidates — recurring bills', () => {
  const target = { name: 'Aspirador de pó', categoryId: 'casa' };

  it('never offers a recurring bill or a tax guia, even in the same category', () => {
    const rent = entry({ name: 'Aluguel', templateId: 't1', plannedAmount: 500000, paidDate: '2026-11-05' });
    const tax = entry({ name: 'Receita Federal', isTaxPrediction: true, plannedAmount: 45000, paidDate: '2026-11-20' });
    const oneOff = entry({ name: 'Comprar aspirador', plannedAmount: 45000, isPaid: false, dueDayOfMonth: 25 });
    const ids = entryMatchCandidates(target, [rent, tax, oneOff], 45000, '2026-11-20').map((m) => m.entry.id);
    expect(ids).toEqual([oneOff.id]);
  });

  it('treats a hand-typed planned bill repeated every month as recurring, but not a repeated avulso', () => {
    const bills = [9, 10, 11].map((m) => entry({ name: 'Energia', month: m, plannedAmount: 45000, paidDate: `2026-${m}-15` }));
    const mercados = [9, 10, 11].map((m) => entry({ name: 'Leroy', month: m, plannedAmount: 45000, isQuickExpense: true, paidDate: `2026-${m}-18` }));
    const ids = entryMatchCandidates(target, [...bills, ...mercados], 45000, '2026-11-20').map((m) => m.entry.id);
    expect(ids).not.toContain(bills[2].id);
    expect(ids).toContain(mercados[2].id);
  });

  it('only calls a bigger amount "várias compras" when it is plausibly one trip', () => {
    const trip = entry({ name: 'Leroy Merlin', plannedAmount: 90000, paidDate: '2026-11-20', isQuickExpense: true });
    const huge = entry({ name: 'Reforma', plannedAmount: 900000, paidDate: '2026-11-20', isQuickExpense: true });
    const res = entryMatchCandidates(target, [trip, huge], 45000, '2026-11-20');
    expect(res.find((m) => m.entry.id === trip.id)?.reasons).toContain('valor maior · várias compras?');
    expect(res.find((m) => m.entry.id === huge.id)?.reasons ?? []).not.toContain('valor maior · várias compras?');
  });
});
