// Investments (linked trades, transfers, setup), Fitness extras, habits and time.
const im = require('../investmentManage');
const fx = require('../fitnessExtras');
const gw = require('../goalsWrites');

const k = (state, version = 1) => ({ state, version });
const inv = () => ({
  'investment-wallets': k({ wallets: [{ id: 'w1', name: 'Corretora' }, { id: 'w2', name: 'Banco', caixinhas: [{ id: 'cx', name: 'Viagem' }] }] }),
  'investment-assets': k({ assets: [{ id: 'aapl', symbol: 'AAPL', assetClass: 'Stock' }, { id: 'susd', symbol: 'USD', assetClass: 'Stock' }, { id: 'usd', symbol: 'USD', assetClass: 'Cash' }, { id: 'btc', symbol: 'BTC', assetClass: 'Crypto' }, { id: 'usdt', symbol: 'USDT', assetClass: 'Crypto' }] }),
  'investment-transactions': k({ transactions: [{ id: 'dep', date: '2026-01-01', transactionType: 'Deposit', assetClass: 'Cash', assetId: 'usd', walletId: 'w2', amount: 500, rate: 1, currency: 'USD' }] }),
});
const txs = (d) => d['investment-transactions'].state.transactions;

test('a buy with its cash and commission legs: edited together, deleted together', () => {
  const d = inv();
  const r = im.addTrade(d, { date: '2026-12-01', transactionType: 'Buy', assetId: 'aapl', walletId: 'w1', amount: 2, rateUSD: 200, settleCash: true, commission: 1 });
  const [, buy, cash, fee] = txs(d);
  expect(cash).toMatchObject({ transactionType: 'Sell', assetId: 'susd', amount: 400, rate: 1, note: 'Auto: funds buy of AAPL', linkGroupId: buy.linkGroupId });
  expect(fee).toMatchObject({ transactionType: 'Comission', amount: 1 });
  im.updateTransaction(d, { transactionId: r.added.id, amount: 3, date: '2026-12-02' });
  expect([cash.amount, cash.date, fee.amount]).toEqual([600, '2026-12-02', 1]);
  expect(() => im.updateTransaction(d, { transactionId: cash.id, amount: 1 })).toThrow(/leg of trade/);
  im.remove(d, { kind: 'transaction', id: fee.id });
  expect(txs(d).map((t) => t.id)).toEqual(['dep']);
});

test('a crypto buy paid with a stablecoin', () => {
  const d = inv();
  im.addTrade(d, { date: '2026-12-01', transactionType: 'Buy', assetId: 'btc', walletId: 'w1', amount: 0.01, rateUSD: 90000, stablecoinAssetId: 'usdt' });
  expect(txs(d).at(-1)).toMatchObject({ assetId: 'usdt', transactionType: 'Sell', amount: 900, rate: 1 });
});

test('cash moves into a caixinha and between wallets; never more than there is', () => {
  const d = inv();
  im.transfer(d, { assetId: 'usd', amount: 200, fromWalletId: 'w2', toCaixinhaId: 'cx', date: '2026-12-01' });
  expect(txs(d).slice(1).map((t) => [t.transactionType, t.caixinhaId, t.note])).toEqual([['Rebalance-Out', undefined, 'Caixinha transfer Main balance -> Viagem'], ['Rebalance-In', 'cx', 'Caixinha transfer Main balance -> Viagem']]);
  expect(() => im.transfer(d, { assetId: 'usd', amount: 301, fromWalletId: 'w2', toCaixinhaId: 'cx', date: '2026-12-01' })).toThrow(/only 300/);
  im.transfer(d, { assetId: 'usd', amount: 50, fromWalletId: 'w2', toWalletId: 'w1', date: '2026-12-02' });
  expect(txs(d).at(-1)).toMatchObject({ walletId: 'w1', transactionType: 'Rebalance-In', note: 'Transfer Banco -> Corretora' });
  im.remove(d, { kind: 'caixinha', id: 'cx' });
  expect(txs(d).some((t) => t.caixinhaId)).toBe(false);
  expect(() => im.remove(d, { kind: 'wallet', id: 'w2' })).toThrow(/transactions/);
});

test('salary from Finança is income once', () => {
  const d = inv();
  const receipt = { id: 'r1', date: '2026-12-05', amountUSD: 1000 };
  expect(im.salaryIncome(d, receipt).added).toBe(true);
  expect(im.salaryIncome(d, receipt).added).toBe(false);
  expect(im.salaryIncome(d, { ...receipt, id: 'r2' }).added).toBe(true);
  im.saveIncome(d, { month: '2026-11', amountUSD: 900 });
  expect(im.salaryIncome(d, { id: 'r3', date: '2026-11-05', amountUSD: 900 })).toMatchObject({ added: false });
});

test('staking: one position per asset', () => {
  const d = inv();
  im.setStaking(d, { assetId: 'btc', stakedAmount: 1, unlockDays: 7 }, '2026-12-01');
  im.setStaking(d, { assetId: 'btc', stakedAmount: 2 }, '2026-12-02');
  expect(d['investment-staking'].state.positions).toEqual([expect.objectContaining({ assetId: 'btc', stakedAmount: 2, unlockDays: 7, updatedAt: '2026-12-02' })]);
});

test('a recipe logged by portions or grams; supplements edited', () => {
  const d = {};
  const { added } = fx.saveRecipe(d, { name: 'Mingau', ingredients: [{ name: 'Aveia', grams: 50, calories: 400, protein: 14, carbs: 66, fat: 7 }, { name: 'Leite', grams: 150, calories: 60, protein: 3, carbs: 5, fat: 3 }] });
  expect(added.onePortion).toMatchObject({ grams: 200, calories: 290 });
  expect(fx.logRecipe(d, { recipeId: added.id, meal: 'breakfast', portions: 2, date: '2026-12-18' }).added).toMatchObject({ grams: 400, calories: 580, per100g: { calories: 145 } });
  expect(fx.logRecipe(d, { recipeId: added.id, meal: 'breakfast', grams: 100, date: '2026-12-18' }).added.calories).toBe(145);
  const s = fx.saveSupplement(d, { name: 'Creatina', amount: 5, unit: 'g' }, '2026-12-18').added;
  expect(fx.saveSupplement(d, { id: s.id, amount: 3 }, '2026-12-19').updated).toMatchObject({ amount: 3, date: '2026-12-18' });
});

test('habits: created, deleted with their marks', () => {
  const d = {};
  const { added } = gw.saveHabit(d, { name: 'Ler', type: 'do' }, '2026-12-18');
  d['goals-habits'].state.logs = { '2026-12-17': { [added.id]: 'success' }, '2026-12-18': { [added.id]: 'fail', x: 'success' } };
  gw.deleteHabit(d, { id: added.id });
  expect(d['goals-habits'].state).toEqual({ habits: [], logs: { '2026-12-18': { x: 'success' } } });
});

test('a goal becomes a sub-goal with everything under it', () => {
  const d = {};
  const a = gw.createGoal(d, { title: 'Grande' }).created;
  const plan = gw.createPlan(d, { title: 'Pequeno', subGoals: [{ title: 'Parte', tasks: [{ title: 'T' }] }] }).created;
  expect(() => gw.convertGoal(d, { id: a.id, goalId: a.id })).toThrow(/itself/);
  gw.convertGoal(d, { id: plan.goalId, goalId: a.id });
  const { goals, subGoals } = d['goals-roadmap'].state;
  expect(goals.map((g) => g.title)).toEqual(['Grande']);
  expect(subGoals.find((x) => x.id === plan.goalId)).toMatchObject({ title: 'Pequeno', goalId: a.id });
  expect(subGoals.find((x) => x.title === 'Parte')).toMatchObject({ parentId: plan.goalId, goalId: a.id });
  const sub = subGoals[0].id;
  const time = gw.logTime(d, { targetId: sub, minutes: 30, date: '2026-12-18' }).added;
  expect(gw.updateTime(d, { id: time.id, minutes: 45 }).updated.minutes).toBe(45);
  gw.deleteTime(d, { id: time.id });
  expect(d['goals-roadmap'].state.timeEntries).toEqual([]);
});
