import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { categoryHistory, financeFacts, financeInsights, frequentSmall, monthForecast, planChecks, type AdvisorInput } from './advisorSelectors';
import type { MonthlyEntry } from '../types';

const R = (reais: number) => Math.round(reais * 100);
const TODAY = { year: 2026, month: 9, day: 10 };
let seq = 0;
const entry = (month: number, over: Partial<MonthlyEntry>): MonthlyEntry => ({ id: `e${seq++}`, year: 2026, month, categoryId: 'food', name: 'item', plannedAmount: 0, isPaid: true, ...over });
const oneOff = (month: number, day: number, reais: number, over: Partial<MonthlyEntry> = {}) =>
  entry(month, { isQuickExpense: true, plannedAmount: R(reais), actualAmount: R(reais), paidDate: `2026-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`, ...over });
const input = (entries: MonthlyEntry[], over: Partial<AdvisorInput> = {}): AdvisorInput => ({
  entries,
  monthConfigs: [6, 7, 8, 9].map((month) => ({ year: 2026, month, plannedSalary: R(5000) })),
  categories: [{ id: 'food', name: 'Mercado', color: '#000' }, { id: 'pet', name: 'Pets', color: '#000' }],
  savings: [],
  caixinhaNet: 0,
  today: TODAY,
  ...over,
});
const ids = (i: AdvisorInput) => financeInsights(i).map((x) => x.id);

beforeEach(() => vi.useFakeTimers({ now: new Date(2026, 8, 10, 22, 0) }));
afterEach(() => vi.useRealTimers());

describe('monthForecast', () => {
  it('takes off what is usually spent after this day, by the median of past months', () => {
    const f = monthForecast(input([
      oneOff(6, 5, 900), oneOff(6, 20, 100),
      oneOff(7, 11, 300),
      oneOff(8, 28, 2000), // one expensive month must not set the expectation
      oneOff(9, 2, 500),
    ]))!;
    expect(f).toEqual({ resto: R(4500), stillToCome: R(300), expected: R(4200), low: R(2500), high: R(4400), basedOn: 3 });
  });

  it('says nothing without a salary or with a single past month', () => {
    expect(monthForecast(input([oneOff(8, 20, 100)]))).toBeNull();
    expect(monthForecast(input([oneOff(8, 20, 100), oneOff(7, 20, 100)], { monthConfigs: [] }))).toBeNull();
  });

  it('ignores card charges and wallet spends, which never leave the account', () => {
    const f = monthForecast(input([oneOff(7, 20, 100), oneOff(8, 20, 100), oneOff(7, 25, 700, { creditCardId: 'c' }), oneOff(8, 25, 700, { paidFromWallet: 'x' })]))!;
    expect(f.stillToCome).toBe(R(100));
  });
});

describe('planChecks', () => {
  const plan = (month: number, planned: number, actual = planned, over: Partial<MonthlyEntry> = {}) => entry(month, { plannedAmount: R(planned), actualAmount: R(actual), ...over });
  const check = (entries: MonthlyEntry[]) => planChecks(categoryHistory(input(entries)));

  it('suggests planning what is spent every month and never planned', () => {
    expect(check([oneOff(6, 3, 300), oneOff(7, 3, 322), oneOff(8, 3, 350)])).toMatchObject([{ id: 'food', verdict: 'missing', suggested: R(320) }]);
  });
  it('leaves a category alone once this month already plans enough', () => {
    expect(check([oneOff(6, 3, 300), oneOff(7, 3, 320), oneOff(8, 3, 350), plan(9, 330)])).toEqual([]);
  });
  it('counts one-offs on top of the plan as going over it', () => {
    expect(check([6, 7, 8].flatMap((m) => [plan(m, 500), oneOff(m, 5, 200)]))).toMatchObject([{ verdict: 'over', plan: R(500), spent: R(700), unplanned: R(200) }]);
  });
  it('calls a plan too big only when every bill of it was marked paid', () => {
    const months = [6, 7, 8, 9].map((m) => plan(m, 1000, 500));
    expect(check(months)).toMatchObject([{ verdict: 'under', suggested: R(500) }]);
    expect(check([...months, entry(8, { plannedAmount: R(300), isPaid: false })])).toEqual([]);
  });
  it('needs three finished months, and does not count a fatura as spending', () => {
    expect(check([oneOff(7, 3, 300), oneOff(8, 3, 300)])).toEqual([]);
    expect(check([6, 7, 8].map((m) => plan(m, 2000, 2000, { linkedCreditCardId: 'card' })))).toEqual([]);
  });
});

describe('financeInsights', () => {
  it('puts overdue bills first and warns when the month will not close', () => {
    const list = financeInsights(input([
      oneOff(7, 20, 400), oneOff(8, 20, 400),
      entry(9, { name: 'Luz', plannedAmount: R(4900), isPaid: false, dueDayOfMonth: 5 }),
    ]));
    expect(list.slice(0, 2).map((i) => i.id)).toEqual(['overdue', 'forecast']);
    expect(list[0].text).toContain('Luz');
    expect(list[1].kind).toBe('warning');
  });

  it('flags a category above its usual month, naming the purchase behind it', () => {
    const list = financeInsights(input([oneOff(6, 5, 200), oneOff(7, 5, 200), oneOff(8, 5, 200), oneOff(9, 5, 700, { name: 'Festa' })]));
    expect(list.find((i) => i.id === 'spike-food')?.text).toContain('Festa');
  });

  it('fills in every figure of its texts', () => {
    const plans = [6, 7, 8, 9].map((m) => entry(m, { categoryId: 'pet', plannedAmount: R(1000), actualAmount: R(500) }));
    const texts = [
      ...financeInsights(input([6, 7, 8].flatMap((m) => [entry(m, { plannedAmount: R(500), actualAmount: R(500) }), oneOff(m, 5, 200), oneOff(m, 20, 100)]))),
      ...financeInsights(input(plans)),
      ...financeInsights(input([oneOff(6, 3, 300), oneOff(7, 3, 322), oneOff(8, 3, 350)])),
    ];
    expect(texts.filter((i) => i.id.startsWith('plan-')).map((i) => i.id)).toEqual(expect.arrayContaining(['plan-food', 'plan-pet']));
    for (const i of texts) expect(`${i.title} ${i.text}`).not.toMatch(/\{\w+\}/);
  });

  it('says nothing about a savings rate when nothing was ever saved', () => {
    expect(ids(input([oneOff(6, 5, 200), oneOff(7, 5, 200), oneOff(8, 5, 200)]))).not.toContain('rate');
  });

  it('is quiet with no data', () => {
    expect(ids(input([]))).toEqual([]);
  });
});

describe('frequentSmall', () => {
  it('groups by name whatever the accents, only small and paid ones', () => {
    const cafe = Array.from({ length: 6 }, (_, i) => oneOff(8, i + 1, 30, { name: i % 2 ? 'Café' : 'cafe' }));
    expect(frequentSmall(input([...cafe, oneOff(8, 9, 500, { name: 'Café' })]))).toMatchObject([{ times: 6, total: R(180) }]);
  });
});

describe('financeFacts', () => {
  it('speaks in reais and leaves cards, debts and people out', () => {
    const facts = JSON.stringify(financeFacts(input([
      oneOff(8, 5, 123, { name: 'Padaria' }),
      oneOff(9, 5, 456, { name: 'Feira', addedBy: 'person-x', creditCardId: 'card-x' }),
      oneOff(9, 6, 999, { name: 'Pix para alguém', walletTransferTo: 'person-x' }),
    ])));
    expect(facts).toContain('"amount":456');
    expect(facts).not.toMatch(/person-x|card-x|Pix para/);
  });
});
