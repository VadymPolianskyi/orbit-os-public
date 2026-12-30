import { describe, expect, it } from 'vitest';
import { blankHobby } from '../data/hobbyPresets';
import { costIn, costPerMonth, costPerSession, costsOf, forecast, oneOffAhead, sessionsIn } from './hobbyCosts';
import { defaultStart, isDue, moveFields, stageOf, STAGES } from './hobbyPlan';
import { billEvery } from './hobbyBills';
import type { CostEvery, Hobby, HobbyCost } from '../types';

const TODAY = '2027-03-15';
const hobby = (over: Partial<Hobby> = {}): Hobby => ({ ...blankHobby('active'), id: 'h', name: 'h', createdAt: '2026-05-04T00:00:00.000Z', ...over });
const cost = (every: CostEvery, over: Partial<HobbyCost> = {}): HobbyCost => ({ id: every, title: '', amount: 120, every, firstOn: '2027-03-10', ...over });
const months = (h: Hobby, from = '2027-01', n = 15) => forecast([h], from, n).filter((m) => m.total > 0).map((m) => m.month);

describe('what a hobby costs', () => {
  it('bills each period in its own months, from the first payment to the last', () => {
    expect(months(hobby({ costs: [cost('once')] }))).toEqual(['2027-03']);
    expect(months(hobby({ costs: [cost('quarter')] }))).toEqual(['2027-03', '2027-06', '2027-09', '2027-12', '2028-03']);
    expect(months(hobby({ costs: [cost('half')] }))).toEqual(['2027-03', '2027-09', '2028-03']);
    expect(months(hobby({ costs: [cost('year')] }))).toEqual(['2027-03', '2028-03']);
    expect(months(hobby({ costs: [cost('month', { lastOn: '2027-05-01' })] }))).toEqual(['2027-03', '2027-04', '2027-05']);
  });

  it('spreads regular costs over the month and leaves out one-offs and what has ended', () => {
    const all = hobby({ costs: [cost('month'), cost('quarter'), cost('half'), cost('year'), cost('once'), cost('month', { id: 'old', lastOn: '2027-02-28' })] });
    expect(costPerMonth(all, TODAY)).toBe(120 + 40 + 20 + 10);
    expect(oneOffAhead(hobby({ costs: [cost('once', { firstOn: '2027-04-01' }), cost('once', { id: 'past' })] }), TODAY)).toBe(120);
  });

  it('counts what is paid each time on the calendar when it has fixed days', () => {
    const h = hobby({ costs: [cost('session', { amount: 50 })], slots: [{ id: 'a', day: 1, minutes: 60 }, { id: 'b', day: 3, minutes: 60 }] });
    expect(sessionsIn(h, '2027-03')).toBe(10);
    expect(sessionsIn(h, '2027-04')).toBe(8);
    expect(costIn(h, h.costs![0], '2027-04')).toBe(400);
    expect(costPerSession(h, TODAY)).toBeCloseTo(50);
    expect(costPerSession(hobby(), TODAY)).toBeNull();
  });

  it("takes Finança's own amounts for a payment there, once it has our last change", () => {
    const linked = cost('month', { bill: { id: 'b', own: true } });
    const amounts = { b: { '2027-04': 200 } };
    expect(costIn(hobby(), linked, '2027-04', amounts)).toBe(200);
    expect(costIn(hobby(), linked, '2027-05', amounts)).toBe(0);
    expect(costIn(hobby(), { ...linked, bill: { ...linked.bill!, pending: 'x' } }, '2027-05', amounts)).toBe(120);
  });

  it('reads the single monthly figure of a hobby saved before costs', () => {
    const h = hobby({ monthlyCost: 90 });
    expect(costsOf(h)).toMatchObject([{ amount: 90, every: 'month', firstOn: '2026-05-01' }]);
    expect(costPerMonth(h, TODAY)).toBe(90);
    expect(costsOf(hobby({ monthlyCost: 90, costs: [] }))).toEqual([]);
  });

  it.each([[{ a: 1 }, 'year'], [{ a: 1, b: 1 }, 'half'], [{ a: 1, b: 1, c: 1, d: 1 }, 'quarter'], [{ a: 1, b: 1, c: 1, d: 1, e: 1 }, 'month']])('guesses how often %j repeats', (amounts, every) => {
    expect(billEvery({ id: '', name: '', categoryId: '', amount: 1, once: false, paidThisMonth: false, amounts })).toBe(every);
  });
});

describe('the plan', () => {
  it('every move lands on the stage asked for, from any other', () => {
    for (const from of STAGES) {
      for (const to of STAGES) {
        const start = hobby({ status: 'try' });
        const h = { ...start, ...moveFields(start, from, '2027-04-01') };
        expect(stageOf({ ...h, ...moveFields(h, to, '2027-05-01') })).toBe(to);
      }
    }
  });

  it('a hobby never tried stays "want to try" while it waits; one done now becomes "want to return"', () => {
    expect(moveFields(hobby({ status: 'try' }), 'later').status).toBe('try');
    expect(moveFields(hobby(), 'planned', TODAY).status).toBe('return');
  });

  it('is due on its day, and offers the first of next month', () => {
    const h = hobby({ status: 'try', startsOn: TODAY });
    expect(isDue(h, '2027-03-14')).toBe(false);
    expect(isDue(h, TODAY)).toBe(true);
    expect([defaultStart('2027-03-15'), defaultStart('2027-12-31')]).toEqual(['2027-04-01', '2028-01-01']);
  });
});
