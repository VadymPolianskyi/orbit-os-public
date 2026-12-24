// Plan by category, and adding to the shopping list by name.
const { planView, setLimits } = require('../financePlan');
const fs = require('../financeSetup');
const fl = require('../financeLists');
const { createApp } = require('../server');
const { fakeBackends, connect, callTool } = require('./helpers');
const nodeFs = require('fs');
const os = require('os');
const path = require('path');

const today = { year: 2026, month: 12, day: 18, date: '2026-12-18', ym: '2026-12' };
const k = (state, version = 1) => ({ state, version });
const quick = (id, amount, p = {}) => ({ id, year: 2026, month: 12, categoryId: 'food', name: id, plannedAmount: amount, actualAmount: amount, isPaid: true, isQuickExpense: true, ...p });

function doc(entries = []) {
  return {
    'finance-categories': k({
      categories: [{ id: 'food', name: 'Alimentação' }, { id: 'fun', name: 'Lazer' }, { id: 'cat-outros', name: 'Outros' }],
      subcategories: [{ id: 'market', categoryId: 'food', name: 'Supermercado' }],
    }, 3),
    'finance-templates': k({ templates: [{ id: 't', categoryId: 'food', subcategoryId: 'market', name: 'Cesta', plannedAmount: 200000, isRecurring: true, recurringMonths: [], recurringYears: [] }] }, 2),
    'finance-entries': k({ monthConfigs: [{ year: 2027, month: 1, plannedSalary: 1000000 }], entries }, 2),
    'finance-shopping': k({ items: [{ id: 's1', name: 'Arroz', categoryId: 'food', subcategoryId: 'market', estimate: 4000, priority: 'need', createdAt: '2026-12-01', status: 'open' }] }),
  };
}
const S = (d, key) => d[key].state;
const food = (d, month) => planView(d, { month }, today).categories.find((c) => c.categoryId === 'food');

describe('plan by category', () => {
  test('5.000 at most with a 2.000 recurring bill not on next month\'s board yet leaves 3.000', () => {
    const d = doc();
    const r = setLimits(d, { month: '2027-01', limits: [{ categoryId: 'food', limitBRL: 5000, note: 'less delivery' }] }, today);
    expect(r).toMatchObject({ appliesTo: '2027-01 on, until changed', totals: { limitsBRL: 5000, usedOfLimitsBRL: 2000, leftOfLimitsBRL: 3000, ifAllUsedBRL: 5000, incomeAfterPlansBRL: 5000 } });
    expect(food(d, '2027-01')).toMatchObject({ leftBRL: 3000, plannedStillToPayBRL: 2000, status: 'ok', shoppingListBRL: 40, leftAfterShoppingBRL: 2960, plannedItems: [{ name: 'Cesta', amountBRL: 2000 }] });
    expect(food(d, '2026-12').limitBRL).toBeUndefined();
    expect(food(d, '2027-06').limitBRL).toBe(5000);
    // Reading adds nothing to the budget.
    expect(S(d, 'finance-entries').entries).toEqual([]);
  });

  test('only this month, changing, removing, and keeping the note', () => {
    const d = doc();
    setLimits(d, { month: '2026-12', limits: [{ categoryId: 'food', limitBRL: 5000, note: 'n' }, { categoryId: 'food', subcategoryId: 'market', limitBRL: 6000 }] }, today);
    expect(food(d, '2026-12').warning).toMatch(/6000/);
    setLimits(d, { month: '2027-01', onlyThisMonth: true, limits: [{ categoryId: 'food', limitBRL: 1500 }] }, today);
    expect(food(d, '2027-01')).toMatchObject({ limitBRL: 1500, onlyThisMonth: true, leftBRL: -500, status: 'over', limitNote: 'n' });
    expect(food(d, '2027-02').limitBRL).toBe(5000);
    setLimits(d, { month: '2027-03', limits: [{ categoryId: 'food', limitBRL: null }] }, today);
    expect(food(d, '2027-02').limitChanges).toEqual({ from: '2027-03', removed: true });
    expect(food(d, '2027-03').limitBRL).toBeUndefined();
  });

  test('refuses a finished month, an unknown category and a repeated one', () => {
    const set = (month, ...limits) => () => setLimits(doc(), { month, limits }, today);
    const l = { categoryId: 'food', limitBRL: 1 };
    expect(set('2026-11', l)).toThrow(/is over/);
    expect(set('2026-12', { categoryId: 'nope', limitBRL: 1 })).toThrow(/no category/);
    expect(set('2026-12', { ...l, categoryId: 'fun', subcategoryId: 'market' })).toThrow(/not in Lazer/);
    expect(set('2026-12', l, l)).toThrow(/twice/);
  });

  test('average, refunds and spending without a limit', () => {
    const d = doc([quick('o', 100000, { month: 10 }), quick('n', 200000, { month: 11 }), quick('buy', 50000), quick('back', -20000, { refundOf: 'buy' }), quick('cine', 9000, { categoryId: 'fun' })]);
    setLimits(d, { month: '2026-12', limits: [{ categoryId: 'food', limitBRL: 5000 }] }, today);
    expect(food(d, '2026-12')).toMatchObject({ averageBRL: 1500, spentBRL: 300, plannedStillToPayBRL: 2000, leftBRL: 2700 });
    expect(planView(d, { month: '2026-12' }, today).totals.withoutLimitBRL).toBe(90);
  });

  test('deleting a category takes its limits along', () => {
    const d = doc();
    setLimits(d, { month: '2026-12', limits: [{ categoryId: 'fun', limitBRL: 100 }] }, today);
    fs.deleteCategory(d, 'fun');
    expect(S(d, 'finance-categories').categoryLimits).toEqual([]);
  });
});

describe('adding to the shopping list', () => {
  test('a name is enough: filed as last time, else under Outros; an open one is not doubled', () => {
    const d = doc([quick('Detergente', 900, { subcategoryId: 'market' })]);
    const r = fl.addItems(d, { items: [{ name: 'detergente' }, { name: 'Parafuso' }, { name: 'arroz ' }, { name: 'Vinho', categoryId: 'fun', estimateBRL: 60, priority: 'want' }] }, '2026-12-18');
    expect(r.added.map((x) => [x.name, x.categoryId, x.subcategoryId, x.estimateBRL])).toEqual([['detergente', 'food', 'market', 0], ['Parafuso', 'cat-outros', undefined, 0], ['Vinho', 'fun', undefined, 60]]);
    expect(r.added[1]).toMatchObject({ categoryUnknown: true, estimateMissing: true });
    expect(r.alreadyOnTheList).toEqual([expect.objectContaining({ id: 's1' })]);
    expect(S(d, 'finance-shopping').items).toHaveLength(4);
  });

  test('something bought before comes back with what it cost', () => {
    const d = doc();
    Object.assign(S(d, 'finance-shopping').items[0], { status: 'bought', actualAmount: 5500 });
    expect(fl.addItems(d, { items: [{ name: 'Arroz' }] }, '2026-12-18').added[0]).toMatchObject({ estimateBRL: 55, estimateFromLastTime: true, subcategoryId: 'market' });
  });
});

describe('over the connector', () => {
  async function client(write = true) {
    const people = [{ id: 'vadym', name: 'Vadym P', logins: ['vadym'] }, { id: 'joyce', name: 'Joyce P', logins: ['joyce'] }];
    const backends = fakeBackends({ 'finance/shared': doc() });
    const app = createApp({ publicUrl: 'http://localhost:8751', dataDir: nodeFs.mkdtempSync(path.join(os.tmpdir(), 'orbit-mcp-')), people, backends });
    const { token } = await connect(app, { write });
    return { backends, t: (name, args) => callTool(app, token.access_token, name, args) };
  }

  test('plan, list, spend: the plan reads the list, and logging a spending says what is left', async () => {
    const { t, backends } = await client();
    const now = (await t('whoami')).json.today;
    await t('finance_set_category_plan', { limits: [{ categoryId: 'fun', limitBRL: 100 }] });
    await t('finance_add_to_shopping_list', { items: [{ name: 'Jogo', categoryId: 'fun', estimateBRL: 30 }] });
    const p = (await t('finance_category_plan')).json;
    expect(p.categories.find((c) => c.categoryId === 'fun')).toMatchObject({ limitBRL: 100, shoppingListBRL: 30, leftAfterShoppingBRL: 70 });
    expect(p.shoppingList.items.map((i) => i.name)).toEqual(expect.arrayContaining(['Jogo', 'Arroz']));
    const spent = (await t('finance_add_spending', { name: 'Cinema', amountBRL: 120, categoryId: 'fun' })).json;
    expect(spent.categoryPlan).toEqual([{ month: now.slice(0, 7), name: 'Lazer', limitBRL: 100, leftBRL: -20, overPlan: true }]);
    const planned = (await t('finance_add_planned', { name: 'X', amountBRL: 10, categoryId: 'cat-outros', month: now.slice(0, 7) })).json;
    expect(planned.categoryPlan).toBeUndefined();
    expect(backends.docs.get('finance/shared').data['finance-categories'].version).toBe(3);
  });

  test('a read-only connection reads the plan but cannot set it', async () => {
    const { t } = await client(false);
    expect((await t('finance_category_plan')).isError).toBeFalsy();
    await expect(t('finance_set_category_plan', { limits: [{ categoryId: 'fun', limitBRL: 1 }] }).then((r) => { if (r.isError) throw new Error('refused'); })).rejects.toThrow();
  });
});
