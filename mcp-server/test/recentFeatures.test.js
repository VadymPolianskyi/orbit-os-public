// What recent app features store and compute, reached from ChatGPT: estornos, resgates by source, the fuel
// tank, the garage by month, the Investments plan and the files of goals. Ports are compared with the apps'
// own source, with what needs their packages (not installed here) replaced.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createApp } = require('../server');
const { parsePeople } = require('../people');
const fw = require('../financeWrites');
const fuel = require('../fuel');
const tank = require('../fuelTank');
const lists = require('../financeLists');
const ip = require('../investmentPlan');
const gw = require('../goalsWrites');
const { fakeBackends, connect, rpc, callTool } = require('./helpers');

const LANG = vi.hoisted(() => () => ({ getLang: () => 'pt', locale: () => 'pt-BR', t: (key) => key }));
vi.mock('../../finance-tracker/src/i18n', LANG);
vi.mock('../../finance-tracker/src/i18n/lang', LANG);
vi.mock('../../finance-tracker/src/utils/dateUtils', () => ({})); // date-fns, for a sort not used here
vi.mock('../../investment-tracker/src/i18n', LANG);
vi.mock('../../investment-tracker/src/i18n/lang', LANG);
const app = (file) => import(path.join(__dirname, '../..', file));

const k = (state, version = 1) => ({ state, version });
const today = { year: 2026, month: 12, day: 18 };

describe('estornos', () => {
  const buy = (id, amount, date, extra = {}) => ({ id, name: id, categoryId: 'casa', year: +date.slice(0, 4), month: +date.slice(5, 7), plannedAmount: amount, actualAmount: amount, paidDate: date, isPaid: true, isQuickExpense: true, addedBy: 'joyce', ...extra });
  const doc = (...entries) => ({
    'finance-categories': k({ categories: [{ id: 'casa', name: 'Casa' }], subcategories: [] }),
    'finance-credit-cards': k({ cards: [{ id: 'c1', name: 'Roxo', closingDay: 5, dueDay: 12 }] }),
    'finance-entries': k({ monthConfigs: [], entries }),
  });
  const all = (d) => d['finance-entries'].state.entries;
  const refund = (d, input) => fw.refundEntry(d, input, { today });

  test('part of it, then the rest, never more; the purchase stays as it was', () => {
    const tv = buy('tv', 50000, '2026-12-02');
    const d = doc(tv);
    const r = refund(d, { entryId: 'tv', amountBRL: 200, date: '2026-12-10', comment: 'broken' });
    expect(r).toMatchObject({ refunded: { refundOf: 'tv', paidBRL: -200 }, purchase: { stillRefundableBRL: 300 }, goesTo: 'back to the account' });
    expect(all(d)[1]).toEqual({
      id: expect.any(String), name: 'tv', categoryId: 'casa', addedBy: 'joyce', year: 2026, month: 12, dueDayOfMonth: 10, paidDate: '2026-12-10',
      plannedAmount: -20000, actualAmount: -20000, isPaid: true, isQuickExpense: true, refundOf: 'tv', comment: 'broken',
    });
    expect(() => refund(d, { entryId: 'tv', amountBRL: 301 })).toThrow(/only R\$ 300/);
    expect(refund(d, { entryId: 'tv' }).refunded).toMatchObject({ paidBRL: -300, paidDate: '2026-12-18' });
    expect(() => refund(d, { entryId: 'tv' })).toThrow(/already refunded/);
    expect(all(d)[0]).toEqual(tv);
  });

  test('an estorno is corrected by its own id', () => {
    const d = doc(buy('tv', 50000, '2026-12-02'));
    const { id } = refund(d, { entryId: 'tv', amountBRL: 100, date: '2026-12-10', comment: 'x' }).refunded;
    refund(d, { entryId: id, amountBRL: 500, comment: null });
    expect(all(d)).toHaveLength(2);
    expect(all(d)[1]).toMatchObject({ plannedAmount: -50000, paidDate: '2026-12-10' });
    expect(all(d)[1]).not.toHaveProperty('comment');
    expect(() => refund(d, { entryId: id, amountBRL: 501 })).toThrow(/only R\$ 500/);
    expect(() => refund(d, { entryId: id, date: '2026-12-01' })).toThrow(/before the purchase/);
  });

  test('on a card it is credit from the fatura open that day, and the fatura follows', () => {
    const d = doc(
      { id: 'fat', name: 'Fatura Roxo', categoryId: 'casa', year: 2027, month: 1, plannedAmount: 0, isPaid: false, paysCardId: 'c1', faturaAuto: 0 },
      buy('tv', 50000, '2026-12-10', { creditCardId: 'c1' })
    );
    const { followFaturas } = require('../financeCards');
    followFaturas(d, today);
    expect(all(d)[0].plannedAmount).toBe(50000);
    expect(refund(d, { entryId: 'tv', amountBRL: 200 }).goesTo).toMatch(/2027-01/);
    expect(all(d)[0].plannedAmount).toBe(30000);
  });

  test('dollars come back in the same proportion', () => {
    const d = doc(buy('hosting', 50000, '2026-12-02', { currency: 'USD', nativePaidAmount: 10000 }));
    refund(d, { entryId: 'hosting', amountBRL: 125 });
    expect(all(d)[1]).toMatchObject({ currency: 'USD', nativePaidAmount: -2500 });
  });

  test('refuses exactly what the app refuses', async () => {
    const { canRefund } = await app('finance-tracker/src/selectors/refundSelectors.ts');
    const entries = [
      buy('ok', 100, '2026-12-02'),
      buy('fatura', 100, '2026-12-02', { paysCardId: 'c1' }),
      buy('sent', 100, '2026-12-02', { walletTransferTo: 'joyce' }),
      buy('hryvnia', 100, '2026-12-02', { paidFromWallet: 'fxw-1' }),
      buy('unpaid', 100, '2026-12-02', { isPaid: false, actualAmount: undefined, paidDate: undefined, isQuickExpense: false }),
      buy('charge today', 100, '2026-12-01', { isPaid: false, creditCardId: 'c1', paidDate: undefined, dueDayOfMonth: 18 }),
      buy('charge tomorrow', 100, '2026-12-01', { isPaid: false, creditCardId: 'c1', paidDate: undefined, dueDayOfMonth: 19 }),
      buy('sofa', 100, '2026-12-02', { creditCardId: 'c1', purchaseInstallmentPlanId: 'pl' }),
      buy('parcela', 100, '2026-12-02', { creditCardId: 'c1', installmentPlanId: 'pl' }),
    ];
    const accepted = entries.filter((e) => {
      try {
        refund(doc(...structuredClone(entries)), { entryId: e.id });
        return true;
      } catch {
        return false;
      }
    });
    expect(accepted.map((e) => e.id)).toEqual(entries.filter((e) => canRefund(e, entries, '2026-12-18')).map((e) => e.id));
    expect(accepted.map((e) => e.id)).toEqual(['ok', 'charge today', 'sofa']);
  });
});

describe('a resgate takes no more than its source holds', () => {
  const doc = () => ({
    'finance-entries': k({ monthConfigs: [], entries: [{ id: 'cond', name: 'Condomínio', categoryId: 'casa', year: 2026, month: 12, plannedAmount: 50000, isPaid: false }] }),
    'finance-caixinhas': k({ caixinhas: [{ id: 'cx', name: 'Casa', movements: [{ id: 'set', type: 'deposit', date: '2026-12-01', amount: 50000, forEntryIds: ['cond'] }, { id: 'livre', type: 'deposit', date: '2026-12-02', amount: 10000 }] }] }),
  });
  const take = (d, amountBRL, fromDepositId) => fw.resgatar(d, { caixinhaId: 'cx', amountBRL, date: '2026-12-10', fromDepositId }, { today });

  test('livre money without a source; reserved money only from its guardado', () => {
    const d = doc();
    expect(() => take(d, 101)).toThrow(/only R\$ 100 .*livre.*set \(R\$ 500/);
    expect(() => take(d, 101, 'livre')).toThrow(/only R\$ 100/);
    take(d, 200, 'set');
    expect(() => take(d, 301, 'set')).toThrow(/only R\$ 300 .*left in that guardado/);
    take(d, 100);
    expect(() => take(d, 301, 'set')).toThrow(/has only R\$ 300/);
    const [c] = fw.caixinhasView(d, today).caixinhas;
    expect(c).toMatchObject({ balanceBRL: 300, reservedBRL: 300, freeBRL: 0 });
    expect(c.movements[0]).toMatchObject({ amountBRL: 500, leftBRL: 300 });
  });

  test('raising a resgate keeps to the same limit, and what it took already counts for it', () => {
    const d = doc();
    const { id } = take(d, 200, 'set').resgatado;
    const change = (amountBRL) => fw.updateMovement(d, { caixinhaId: 'cx', movementId: id, amountBRL }, { today });
    expect(() => change(501)).toThrow(/only R\$ 500/);
    expect(d['finance-caixinhas'].state.caixinhas[0].movements.at(-1)).toMatchObject({ amount: 20000 });
    expect(change(500).balanceBRL).toBe(100);
  });
});

describe('Garagem', () => {
  const car = { id: 'car', name: 'Car', kind: 'car', purchaseDate: '2026-01-01', purchaseOdometer: 0, revisionEveryKm: 10000, revisionEveryMonths: 12, odometerLog: [{ date: '2026-12-10', km: 2300 }], tankLiters: 50 };
  const fill = (id, date, odometer, liters, fullTank, fuelKind = 'comum') => ({ id, vehicleId: 'car', type: 'combustivel', title: 'x', status: 'done', amount: (liters ?? 0) * 600, date, odometer, liters, fullTank, fuelKind });
  const cases = {
    'full tanks and partial ones': [fill('a', '2026-11-01', 1000, 40, true), fill('b', '2026-11-05', 1200, 10, false), fill('c', '2026-11-10', 1500, 40, true, 'etanol'), fill('d', '2026-11-20', 1900, 45, true)],
    'nobody said it was full': [fill('a', '2026-11-01', 1000, 40), fill('b', '2026-11-08', 1300, 20)],
    'litres missing, or more than it holds': [fill('a', '2026-11-01', 1000, 40, true), fill('b', '2026-11-05', 1400, undefined, true), fill('c', '2026-11-09', 1500, 60, true), fill('d', '2026-11-11', 1700, undefined, false)],
    'a partial one with no km': [fill('a', '2026-11-01', 1000, 40, true), fill('b', '2026-11-05', undefined, 10, false), fill('c', '2026-11-10', 1500, 40, true)],
    'nothing yet': [],
  };
  const doc = (expenses, vehicle = car) => ({ 'finance-vehicles': k({ vehicles: [vehicle], expenses }) });
  const TODAY = '2026-12-18';

  test.each(Object.entries(cases))('the tank is the app\'s: %s', async (_name, expenses) => {
    const t = await app('finance-tracker/src/selectors/fuelTank.ts');
    const v = await app('finance-tracker/src/selectors/vehicleSelectors.ts');
    const theirs = v.fuelEconomy('car', expenses);
    const theirFills = t.tankFills(50, theirs);
    const d = doc(expenses);
    const fills = fuel.fillUps(d, car);
    const economy = fuel.fuelEconomy(fills);
    const points = tank.odometerPoints([{ date: car.purchaseDate, km: 0 }, ...car.odometerLog, ...expenses.filter((e) => e.odometer).map((e) => ({ date: e.date, km: e.odometer }))]);
    expect(points).toEqual(v.odometerPoints(car, expenses));
    const ours = tank.tankFills(50, fills, economy);
    const plain = (list) => list.map(({ expense, ...x }) => ({ id: expense.id, ...x }));
    expect(plain(ours)).toEqual(plain(theirFills));
    expect(tank.tankNow(car, points, ours, economy, TODAY)).toEqual(t.tankNow(car, expenses, theirFills, theirs, TODAY));
    expect(tank.tankHabits(50, ours, economy)).toEqual(t.tankHabits(50, theirFills, theirs));
  });

  test('the sizes known without typing them are the app\'s', async () => {
    const { VEHICLE_CATALOG } = await app('finance-tracker/src/utils/vehicleCatalog.ts');
    expect(tank.CATALOG_TANKS).toEqual(Object.fromEntries(Object.entries(VEHICLE_CATALOG).filter(([, c]) => c.tankLiters).map(([id, c]) => [id, c.tankLiters])));
  });

  test('finance_fuel tells the tank now and at each fill-up; no size, no tank until it is set', () => {
    const expenses = cases['full tanks and partial ones'];
    const [v] = fuel.fuelLog(doc(expenses), {}, TODAY).vehicles;
    expect(v.tank).toMatchObject({ sizeLiters: 50, now: { liters: expect.any(Number), rangeKm: expect.any(Number) }, fullTankCostBRL: 300 });
    expect(v.fillUps.find((f) => f.id === 'a').tank).toEqual({ basis: 'measured', beforeLiters: 10, afterLiters: 50 });
    const d = doc(expenses, { ...car, tankLiters: undefined });
    expect(fuel.fuelLog(d, {}, TODAY).vehicles[0]).not.toHaveProperty('tank');
    lists.saveVehicle(d, { vehicleId: 'car', tankLiters: 45 });
    expect(fuel.fuelLog(d, {}, TODAY).vehicles[0].tank.sizeLiters).toBe(45);
  });

  test('finance_garage and finance_fuel say the same km/L, whatever a fill-up lacks', () => {
    for (const expenses of Object.values(cases).filter((x) => x.length)) {
      const d = doc(expenses);
      const [garage] = lists.garageView(d, {}, TODAY).vehicles;
      expect(garage.fuel.kmPerLiter).toBe(fuel.fuelLog(d, {}, TODAY).vehicles[0].averageKmPerL);
    }
  });

  test('costs month by month, newest first', () => {
    const d = doc([{ ...fill('a', '2026-11-01', 1000, 10, true) }, { ...fill('b', '2026-12-02', 1100, 20, true) }, { ...fill('c', '2026-12-09', 1200, 5, true) }, { ...fill('p', '2027-01-09', 0, 5), status: 'planned' }]);
    expect(Object.entries(lists.garageView(d, {}, TODAY).vehicles[0].costs.byMonthBRL)).toEqual([['2026-12', 150], ['2026-11', 60]]);
  });
});

describe('Investments plan', () => {
  const inputs = { currentValue: 10000, monthly: 499.6, annualRate: 0.1234, timeWeighted: 0.2, spread: 0.03, fullYears: 2, shortHistory: false };
  const doc = () => ({ 'investment-wallet-plan-inputs': k({ byScope: { w1: { scopeKey: 'w1', label: 'Broker', updatedAt: '2026-12-10', nativeCurrency: 'BRL', byCurrency: { USD: inputs, BRL: { ...inputs, annualRate: null, timeWeighted: null, shortHistory: true } } } } }) });
  const TODAY = '2026-12-18';

  test('projects like the app, from the wallet\'s own figures', async () => {
    const { projectGrowth, monthsToTarget } = await app('investment-tracker/src/selectors/walletPerformance.ts');
    const { USD, BRL } = ip.planView(doc(), {}, TODAY).wallets[0].byCurrency;
    expect(USD.using).toEqual({ monthly: 500, ratePct: 12.3, years: 10 });
    expect(BRL.using.ratePct).toBe(8);
    const theirs = projectGrowth({ startValue: 10000, monthly: 500, annualRate: 0.123, spread: 0.03, years: 10 });
    expect(USD.byYear).toHaveLength(10);
    for (const y of [...USD.byYear, { inYears: 10, ...USD.atTheEnd }]) {
      const p = theirs[y.inYears * 12];
      expect(y.putIn).toBeCloseTo(p.contributed, 1);
      for (const line of ['pessimistic', 'expected', 'optimistic']) expect(y[line]).toBeCloseTo(p[line], 1);
    }
    for (const target of [5000, 50000, 1e15]) expect(ip.monthsToTarget(10000, 500, 0.123, target)).toBe(monthsToTarget(10000, 500, 0.123, target));
  });

  test('typed figures go where the app keeps them; null goes back to the wallet\'s own', () => {
    const d = doc();
    const r = ip.setPlan(d, { scopeKey: 'w1', currency: 'USD', monthly: 1000, target: 23000 }, TODAY);
    expect(r).toMatchObject({ using: { monthly: 1000, ratePct: 12.3, target: 23000 }, target: { months: 12, around: '2027-12' } });
    expect(d['investment-plan-overrides']).toEqual(k({ byPlan: { 'w1|USD': { monthly: 1000, target: 23000 } } }));
    ip.setPlan(d, { scopeKey: 'w1', currency: 'USD', monthly: null, target: null }, TODAY);
    expect(d['investment-plan-overrides'].state.byPlan).toEqual({});
    expect(() => ip.setPlan(d, { scopeKey: 'w1', currency: 'EUR', years: 5 }, TODAY)).toThrow(/no plan/);
    expect(() => ip.planView(d, { scopeKey: 'nope' }, TODAY)).toThrow(/no plan/);
  });

  test('it writes the key the app syncs', () => {
    const src = fs.readFileSync(path.join(__dirname, '../../investment-tracker/src/sync/appSync.ts'), 'utf8');
    expect(src).toContain("'investment-plan-overrides'");
  });
});

describe('through the server', () => {
  let server, backends, dataDir, token;
  const goals = (person = 'vadym') => backends.docs.get(`goals/${person}`).data['goals-roadmap'].state.goals;
  const doc = () => ({ 'goals-roadmap': k({ paths: [], subGoals: [], tasks: [], timeEntries: [], goals: [{ id: 'g', title: 'Sail', attachments: [{ id: 'old', kind: 'file', name: 'old.pdf', addedAt: 'x' }] }] }, 2) });
  beforeEach(async () => {
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'orbit-mcp-'));
    backends = fakeBackends({ 'goals/vadym': doc(), 'goals/joyce': doc() });
    server = createApp({ publicUrl: 'http://localhost:8751', dataDir, people: parsePeople('vadym|Vadym P|vadym;joyce|Joyce P|joyce'), backends });
    token = (await connect(server)).token.access_token;
  });
  afterEach(() => fs.rmSync(dataDir, { recursive: true, force: true }));
  const attach = (args = {}) => callTool(server, token, 'goals_attach_files', { goalId: 'g', urls: ['https://example.com/boat.png'], ...args });

  test('files of a goal: attached, looked at, removed with their bytes', async () => {
    const [row] = (await attach()).json.attached;
    expect(goals()[0].attachments[1]).toEqual({ id: row.id, kind: 'file', name: 'boat.png', mimeType: 'image/png', size: expect.any(Number), fileId: 'f1', addedAt: expect.any(String) });
    const { result } = await rpc(server, token, 'tools/call', { name: 'goals_view_image', arguments: { goalId: 'g', attachmentId: row.id } });
    expect(result.content[1]).toMatchObject({ type: 'image', mimeType: 'image/png' });
    const removed = await callTool(server, token, 'goals_remove_link', { goalId: 'g', attachmentId: row.id });
    expect(removed.json).not.toHaveProperty('fileIds');
    expect(backends.files.size).toBe(0);
    for (const name of ['goals_view_image', 'goals_remove_link']) {
      expect((await callTool(server, token, name, { goalId: 'g', attachmentId: 'old' })).content[0].text).toMatch(/only in the browser/);
    }
  });

  test('deleting the goal takes its files; nothing is stored for a goal that is not there', async () => {
    expect((await attach({ goalId: 'nope' })).isError).toBe(true);
    expect(backends.files.size).toBe(0);
    await attach();
    await callTool(server, token, 'goals_delete_goal', { id: 'g' });
    expect(backends.files.size).toBe(0);
  });

  test('files go to the person they are for', async () => {
    const asked = [];
    const { addFile } = backends;
    backends.addFile = (person, ...rest) => (asked.push(person), addFile(person, ...rest));
    await attach({ forPerson: 'joyce' });
    expect(asked).toEqual(['joyce']);
    expect(goals('joyce')[0].attachments).toHaveLength(2);
    expect(goals('vadym')[0].attachments).toHaveLength(1);
  });

  test('an unknown type is stored without one, so the app only ever downloads it', () => {
    const d = doc();
    expect(gw.addFiles(d, { goalId: 'g' }, [{ id: 'f', name: 'page.html', mime: 'application/octet-stream', size: 3 }]).attached[0]).not.toHaveProperty('mimeType');
  });

  test('a hobby\'s payment in Finança is removed when asked, and an estorno is recorded', async () => {
    const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
    backends.docs.set('finance/shared', {
      rev: 1,
      data: {
        'finance-categories': k({ categories: [{ id: 'fun', name: 'Fun' }], subcategories: [] }),
        'finance-entries': k({ monthConfigs: [], entries: [{ id: 'tv', name: 'TV', categoryId: 'fun', year: +day.slice(0, 4), month: +day.slice(5, 7), plannedAmount: 50000, actualAmount: 50000, isPaid: true, isQuickExpense: true, paidDate: day }] }),
      },
    });
    const call = async (name, args) => (await callTool(server, token, name, args)).json;
    const { saved } = await call('goals_save_hobbies', { hobbies: [{ name: 'Gym', status: 'active', costs: [{ title: 'Fee', amountBRL: 100, every: 'month', firstOn: day, financeCategoryId: 'fun' }] }] });
    const { id, costs } = saved[0].hobby;
    expect((await call('goals_hobbies')).costsAhead.next12MonthsBRL).toBe(1200);
    expect((await callTool(server, token, 'goals_save_hobbies', { hobbies: [{ id, costs: [] }] })).content[0].text).toMatch(/leftOutPayments/);
    await call('goals_save_hobbies', { hobbies: [{ id, costs: [], leftOutPayments: 'removePayment' }] });
    expect(backends.docs.get('goals/vadym').data['goals-hobbies'].state.billRemovals).toEqual([{ id: costs[0].bill.id, stamp: expect.any(String) }]);

    expect(await call('finance_refund_entry', { entryId: 'tv', amountBRL: 50 })).toMatchObject({ refunded: { paidBRL: -50, paidDate: day }, purchase: { stillRefundableBRL: 450 } });
    expect((await call('finance_entries', { from: day.slice(0, 7), kind: 'refund' })).rows).toHaveLength(1);
  });

  test('a read-only connection gets the new reads and none of the changes', async () => {
    const ro = (await connect(server, { write: false })).token.access_token;
    const names = (await rpc(server, ro, 'tools/list')).result.tools.map((x) => x.name);
    expect(names).toEqual(expect.arrayContaining(['investment_plan', 'goals_view_image']));
    for (const n of ['investment_set_plan', 'goals_attach_files', 'finance_refund_entry']) expect(names).not.toContain(n);
  });
});
