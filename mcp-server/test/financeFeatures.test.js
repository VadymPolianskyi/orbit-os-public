// Carteiras, cards and parcelas, salary, setup, savings, shopping list and Garagem.
const fw = require('../financeWrites');
const fin = require('../financeMonth');
const fs = require('../financeSetup');
const fl = require('../financeLists');

const today = { year: 2026, month: 12, day: 18, date: '2026-12-18', ym: '2026-12' };
const people = [{ id: 'vadym', name: 'Vadym P' }, { id: 'joyce', name: 'Joyce P' }];
const ctx = { today, people };
const k = (state, version = 1) => ({ state, version });

function doc() {
  return {
    'finance-categories': k({
      categories: [{ id: 'casa', name: 'Casa', color: '#111111' }, { id: 'eletro', name: 'Eletrônicos', color: '#222222' }, { id: 'cat-transporte', name: 'Transporte', color: '#333333' }, { id: 'cat-combustivel', name: 'Combustível', color: '#444444' }, { id: 'imp', name: 'Impostos', color: '#555555' }],
      subcategories: [{ id: 'sub-manutencao-carro', categoryId: 'cat-transporte', name: 'Manutenção do carro' }, { id: 'luz', categoryId: 'casa', name: 'Luz' }],
    }, 3),
    'finance-credit-cards': k({ cards: [{ id: 'nu', name: 'Nubank', color: '#8b5cf6', closingDay: 20, dueDay: 27 }] }),
    'finance-entries': k({
      monthConfigs: [{ year: 2026, month: 12, plannedSalary: 1000000 }],
      entries: [
        { id: 'fat12', year: 2026, month: 12, categoryId: 'casa', name: 'Fatura Nubank', plannedAmount: 50000, isPaid: false, dueDayOfMonth: 27 },
        { id: 'fat01', year: 2027, month: 1, categoryId: 'casa', name: 'Fatura Nubank', plannedAmount: 40000, isPaid: false, dueDayOfMonth: 27 },
        { id: 'luz12', year: 2026, month: 12, categoryId: 'casa', subcategoryId: 'luz', name: 'Luz', plannedAmount: 20000, isPaid: false, dueDayOfMonth: 10 },
        { id: 'das', year: 2026, month: 12, categoryId: 'imp', name: 'Receita Federal', plannedAmount: 60000, isPaid: false, isTaxPrediction: true },
      ],
    }, 2),
    'finance-caixinhas': k({ caixinhas: [{ id: 'cx', name: 'Casa', color: '#000000', createdAt: '2026-12-01', movements: [{ id: 'd1', type: 'deposit', date: '2026-12-01', amount: 30000, forEntryIds: ['luz12', 'fat12'] }] }] }, 2),
  };
}
const S = (d, key) => d[key].state;
const entry = (d, id) => S(d, 'finance-entries').entries.find((e) => e.id === id);
const entries = (d, f) => S(d, 'finance-entries').entries.filter(f);

describe('how a spending is paid', () => {
  test('a card purchase in parcelas gets its plan, one entry per fatura, and raises the faturas', () => {
    const d = doc();
    const r = fw.addSpending(d, { name: 'Notebook', amountBRL: 3000, categoryId: 'eletro', date: '2026-12-10', creditCardId: 'nu', installments: 3 }, 'vadym', ctx);
    expect(r.firstFatura).toBe('2026-12');
    const buy = entry(d, r.added.id);
    expect(buy).toMatchObject({ creditCardId: 'nu', actualAmount: 300000, isPaid: true, isQuickExpense: true, dueDayOfMonth: 10 });
    const [plan] = S(d, 'finance-installments').plans;
    expect(plan).toMatchObject({ purchaseEntryId: buy.id, numberOfMonths: 3, monthlyAmount: 100000, totalAmount: 300000, startYear: 2026, startMonth: 12, creditCardId: 'nu' });
    expect(entries(d, (e) => e.installmentPlanId === plan.id).map((e) => [e.year, e.month, e.plannedAmount])).toEqual([[2026, 12, 100000], [2027, 1, 100000], [2027, 2, 100000]]);
    expect(entry(d, 'fat12').plannedAmount).toBe(100000);
    // February had no fatura yet: it gets one.
    expect(entries(d, (e) => e.paysCardId === 'nu')).toEqual([expect.objectContaining({ year: 2027, month: 2, plannedAmount: 100000 })]);
    // The purchase is not in Resto; editing it moves its parcelas, deleting it takes them away.
    fw.updateEntry(d, { entryId: buy.id, amountBRL: 1200, installments: 2 }, ctx);
    expect(entries(d, (e) => e.installmentPlanId === plan.id).map((e) => e.plannedAmount)).toEqual([60000, 60000]);
    fw.deleteEntry(d, { entryId: buy.id }, ctx);
    expect(S(d, 'finance-installments').plans).toEqual([]);
    expect(entries(d, (e) => e.installmentPlanId)).toEqual([]);
  });

  test('a purchase after the closing day falls in the next fatura', () => {
    const r = fw.addSpending(doc(), { name: 'X', amountBRL: 10, categoryId: 'casa', date: '2026-12-21', paidWith: 'card', creditCardId: 'nu' }, 'vadym', ctx);
    expect(r.firstFatura).toBe('2027-01');
  });

  test('a spending moves between account, wallet and card; contradictions are refused', () => {
    const d = doc();
    const { added } = fw.addSpending(d, { name: 'Café', amountBRL: 10, categoryId: 'casa', date: '2026-12-10', paidWith: 'wallet', walletPerson: 'joyce' }, 'joyce', ctx);
    expect(entry(d, added.id)).toMatchObject({ paidFromWallet: 'joyce', addedBy: 'joyce' });
    fw.updateEntry(d, { entryId: added.id, creditCardId: 'nu' }, ctx);
    expect(entry(d, added.id)).toMatchObject({ creditCardId: 'nu' });
    expect(entry(d, added.id).paidFromWallet).toBeUndefined();
    fw.updateEntry(d, { entryId: added.id, paidWith: 'account' }, ctx);
    expect(entry(d, added.id).creditCardId).toBeUndefined();
    const add = (x) => () => fw.addSpending(doc(), { name: 'X', amountBRL: 1, categoryId: 'casa', date: '2026-12-10', ...x }, 'vadym', ctx);
    expect(add({ paidWith: 'card' })).toThrow(/which card/);
    expect(add({ paidWith: 'wallet', creditCardId: 'nu' })).toThrow(/go with/);
    expect(add({ paidWith: 'wallet', walletPerson: 'someone' })).toThrow(/no wallet/);
    expect(add({ paidWith: 'wallet' })).toThrow(/whose wallet/);
    expect(add({ paidWith: 'card', creditCardId: 'zz' })).toThrow(/no credit card/);
  });
});

describe('paying a planned bill', () => {
  test('on a card: the bill closes, its reserved money follows, and undoing puts all back', () => {
    const d = doc();
    fw.payEntry(d, { entryId: 'luz12', date: '2026-12-15', creditCardId: 'nu', installments: 2 }, ctx);
    expect(entry(d, 'luz12')).toMatchObject({ isPaid: true, paidOnCard: true, creditCardId: 'nu', actualAmount: 20000 });
    expect(S(d, 'finance-installments').plans[0].monthlyAmount).toBe(10000);
    const moves = S(d, 'finance-caixinhas').caixinhas[0].movements;
    expect(moves).toEqual([expect.objectContaining({ amount: 10000, forEntryIds: ['fat12'] }), expect.objectContaining({ amount: 20000, purchaseEntryId: 'luz12' })]);
    fw.unpayEntry(d, { entryId: 'luz12' }, ctx);
    for (const f of ['paidOnCard', 'creditCardId', 'actualAmount', 'purchaseInstallmentPlanId']) expect(entry(d, 'luz12')[f]).toBeUndefined();
    expect(S(d, 'finance-installments').plans).toEqual([]);
    expect(S(d, 'finance-caixinhas').caixinhas[0].movements[1].forEntryIds).toEqual(['luz12']);
    expect(() => fw.payEntry(d, { entryId: 'fat12', date: '2026-12-15', creditCardId: 'nu' }, ctx)).toThrow(/fatura/);
  });

  test('from a wallet, and undone', () => {
    const d = doc();
    fw.payEntry(d, { entryId: 'luz12', date: '2026-12-15', paidWith: 'wallet', walletPerson: 'joyce' }, ctx);
    expect(entry(d, 'luz12')).toMatchObject({ isPaid: true, paidFromWallet: 'joyce' });
    fw.unpayEntry(d, { entryId: 'luz12' }, ctx);
    expect(entry(d, 'luz12').paidFromWallet).toBeUndefined();
  });

  test('a fatura paid above its amount comes off the next one, and undoing returns it', () => {
    const d = doc();
    const r = fw.payEntry(d, { entryId: 'fat12', amountBRL: 650, date: '2026-12-18', extraToNextFaturas: true }, ctx);
    expect(r.advanced.tookOff).toEqual([{ entryId: 'fat01', month: '2027-01', amountBRL: 150 }]);
    expect(entry(d, 'fat01')).toMatchObject({ plannedAmount: 25000, advanceCredits: [{ fromEntryId: 'fat12', amount: 15000 }] });
    fw.unpayEntry(d, { entryId: 'fat12' }, ctx);
    expect(entry(d, 'fat01').plannedAmount).toBe(40000);
    expect(entry(d, 'fat01').advanceCredits).toBeUndefined();
  });

  test('deleting a tax forecast skips its month', () => {
    const d = doc();
    expect(fw.deleteEntry(d, { entryId: 'das' }, ctx).taxMonthSkipped).toBe(true);
    expect(S(d, 'finance-entries').skippedTaxMonths).toEqual({ 2026: [12] });
  });
});

describe('wallet and month', () => {
  test('sent + earned − spent, and only the transfer counts in Resto', () => {
    const d = doc();
    const before = fin.monthSummary(d, { month: '2026-12' }, today).restoBRL;
    fin.sendToWallet(d, { person: 'joyce', amountBRL: 1000, date: '2026-12-05' }, 'vadym', people);
    fin.addEarning(d, { person: 'joyce', amountBRL: 200, date: '2026-12-06', from: 'Aula' }, 'joyce', people);
    fw.addSpending(d, { name: 'Mercado', amountBRL: 300, categoryId: 'casa', date: '2026-12-07', walletPerson: 'joyce' }, 'joyce', ctx);
    const w = fin.walletView(d, { person: 'joyce' }, today, people);
    expect(w).toMatchObject({ person: 'joyce', balanceBRL: 900, month: { sentBRL: 1000, earnedBRL: 200, spentBRL: 300, notDetailedBRL: 700, byCategoryBRL: { Casa: 300 } } });
    expect(w.month.transfers[0]).toMatchObject({ name: '→ Joyce', category: 'Carteira Joyce' });
    expect(fin.monthSummary(d, { month: '2026-12' }, today).restoBRL).toBe(before - 1000);
  });

  test('money sent back returns to Resto, leaves the wallet, and is never spending', () => {
    const d = doc();
    const before = fin.monthSummary(d, { month: '2026-12' }, today).restoBRL;
    fin.sendToWallet(d, { person: 'joyce', amountBRL: 1000, date: '2026-12-05' }, 'vadym', people);
    const r = fin.returnFromWallet(d, { person: 'joyce', amountBRL: 400, date: '2026-12-08' }, 'vadym', people);
    expect(r).toMatchObject({ returned: { from: 'joyce', amountBRL: 400 }, balanceBRL: 600 });
    expect(r.warning).toBeUndefined();
    expect(entry(d, r.returned.id)).toMatchObject({ walletTransferTo: 'joyce', name: '← Joyce', plannedAmount: -40000, actualAmount: -40000, isPaid: true, isQuickExpense: true, categoryId: 'cat-wallet-joyce' });
    const w = fin.walletView(d, { person: 'joyce' }, today, people);
    expect(w).toMatchObject({ balanceBRL: 600, allTime: { sentBRL: 1000, returnedBRL: 400 }, month: { sentBRL: 1000, returnedBRL: 400, notDetailedBRL: 600 } });
    expect(w.month.transfers).toHaveLength(1);
    expect(w.month.returns[0]).toMatchObject({ amountBRL: 400, date: '2026-12-08' });
    expect(fin.monthSummary(d, { month: '2026-12' }, today).restoBRL).toBe(before - 600);
    const left = require('../financeRules').walletRemainders(S(d, 'finance-entries').entries);
    expect([...left.values()].sort((a, b) => a - b)).toEqual([0, 60000]);
    // Corrected with a positive amount, it stays money coming back; deleting it undoes it.
    const up = fw.updateEntry(d, { entryId: r.returned.id, amountBRL: 500 }, ctx);
    expect(up.after).toMatchObject({ returnedFromWallet: 'joyce', paidBRL: -500 });
    expect(up.after.sentToWallet).toBeUndefined();
    expect(fin.walletView(d, { person: 'joyce' }, today, people).balanceBRL).toBe(500);
    fw.deleteEntry(d, { entryId: r.returned.id }, ctx);
    expect(fin.walletView(d, { person: 'joyce' }, today, people).balanceBRL).toBe(1000);
    expect(fin.returnFromWallet(d, { person: 'joyce', amountBRL: 1500, date: '2026-12-09' }, 'vadym', people)).toMatchObject({ balanceBRL: -500, warning: expect.any(String) });
  });

  test('Vadym has a wallet of his own, apart from Joyce\'s, that can be planned before any transfer', () => {
    const d = doc();
    const plan = require('../financePlan');
    const set = plan.setLimits(d, { month: '2026-12', limits: [{ categoryId: 'cat-wallet-vadym', limitBRL: 800 }] }, today, people);
    expect(set.categories[0]).toMatchObject({ categoryId: 'cat-wallet-vadym', limitBRL: 800 });
    fin.sendToWallet(d, { person: 'vadym', amountBRL: 500, date: '2026-12-05' }, 'vadym', people);
    fw.addSpending(d, { name: 'Livro', amountBRL: 80, categoryId: 'casa', date: '2026-12-07', walletPerson: 'vadym' }, 'vadym', ctx);
    expect(fin.walletView(d, { person: 'vadym' }, today, people)).toMatchObject({ balanceBRL: 420, month: { sentBRL: 500, spentBRL: 80 } });
    expect(fin.walletView(d, { person: 'joyce' }, today, people).balanceBRL).toBe(0);
    expect(S(d, 'finance-categories').categories.filter((c) => c.id === 'cat-wallet-vadym')).toEqual([{ id: 'cat-wallet-vadym', name: 'Carteira Vadym', color: '#2563eb', icon: '👛' }]);
  });

  test('month: Resto, and what is still to pay with overdue bills', () => {
    const m = fin.monthSummary(doc(), { month: '2026-12' }, today);
    // 10000 − 500 − 200 − 600; the caixinha took 300 out of the account and pays 300 of these bills.
    expect(m).toMatchObject({ restoBRL: 8700, billsStillToPayBRL: 1300, status: 'current' });
    expect(m.unpaidBills[0]).toMatchObject({ id: 'luz12', overdue: true, heldInCaixinhasBRL: 200 });
  });

  test('salary: receipts add up, deleting the last one clears it, dollars drive the plan', () => {
    const d = doc();
    const r = fin.addReceipt(d, { date: '2026-12-02', amountBRL: 5000, amountUSD: 1000 });
    fin.addReceipt(d, { date: '2026-12-15', amountBRL: 2500 });
    const cfg = S(d, 'finance-entries').monthConfigs[0];
    expect(cfg).toMatchObject({ actualSalary: 750000 });
    expect(cfg.receipts[0].rate).toBe(5);
    fin.deleteReceipt(d, r.added);
    expect(cfg.actualSalary).toBe(250000);
    fin.deleteReceipt(d, cfg.receipts[0].id);
    expect(cfg.actualSalary).toBeUndefined();
    d['finance-investment-savings'] = k({ months: {}, usdRate: { brlPerUsd: 5 } });
    fin.setSalary(d, { salaryUSD: 3000 }, today);
    expect(cfg).toMatchObject({ plannedSalary: 1500000, plannedRate: 5 });
    expect(() => fin.setSalary(d, { plannedBRL: 1 }, today)).toThrow(/dollars/);
    fin.setSalary(d, { salaryUSD: 0, plannedBRL: 9000, complete: true }, today);
    expect(cfg).toMatchObject({ plannedSalary: 900000, salaryComplete: true });
    expect(cfg.plannedRate).toBeUndefined();
  });

  test('a salary in dollars belongs to its month', () => {
    const d = doc();
    d['finance-investment-savings'] = k({ months: {}, usdRate: { brlPerUsd: 5 } });
    const s = S(d, 'finance-entries');
    s.salaryUSD = 700000; // the old one-for-every-month salary
    fin.setSalary(d, { month: '2027-01', salaryUSD: 8000 }, today);
    fin.setSalary(d, { month: '2027-02', salaryUSD: 9000 }, today);
    const of = (year, month) => s.monthConfigs.find((c) => c.year === year && c.month === month);
    expect(of(2027, 1)).toMatchObject({ plannedSalary: 4000000, plannedSalaryUSD: 800000 });
    expect(of(2027, 2)).toMatchObject({ plannedSalary: 4500000, plannedSalaryUSD: 900000 });
    expect(of(2026, 12)).toMatchObject({ plannedSalary: 1000000 });
    expect(s.salaryUSD).toBeUndefined();
    fin.setSalary(d, { month: '2027-02', salaryUSD: 0 }, today);
    expect(of(2027, 1).plannedSalaryUSD).toBe(800000);
    expect(() => fin.setSalary(d, { month: '2026-11', salaryUSD: 1 }, today)).toThrow(/reais/);
  });

  test('card statement itemizes the fatura', () => {
    const d = doc();
    fw.addSpending(d, { name: 'Livro', amountBRL: 80, categoryId: 'casa', date: '2026-12-10', creditCardId: 'nu' }, 'vadym', ctx);
    const [f] = fin.cardStatements(d, { months: 1 }, today).cards[0].faturas;
    expect(f).toMatchObject({ month: '2026-12', billEntryId: 'fat12', billBRL: 500, chargesBRL: 80, notItemizedBRL: 420 });
    expect(f.charges[0]).toMatchObject({ name: 'Livro', kind: 'compra' });
  });
});

describe('setup', () => {
  test('categories: added, moved, deleted only when empty', () => {
    const d = doc();
    const { added } = fs.saveCategory(d, { name: 'Pets', icon: '🐶' });
    expect(() => fs.saveCategory(d, { name: 'pets' })).toThrow(/already exists/);
    expect(() => fs.deleteCategory(d, 'casa')).toThrow(/in use/);
    fs.moveCategory(d, { fromCategoryId: 'casa', toCategoryId: added.id });
    expect(entry(d, 'luz12')).toMatchObject({ categoryId: added.id });
    expect(entry(d, 'luz12').subcategoryId).toBeUndefined();
    fs.deleteCategory(d, 'casa');
    expect(S(d, 'finance-categories').subcategories.map((x) => x.id)).not.toContain('luz');
  });

  test('installment plan: entries follow its length; deleting detaches it from debts', () => {
    const d = doc();
    const { added } = fs.savePlan(d, { name: 'Sofá', categoryId: 'casa', totalBRL: 1200, months: 4, start: '2026-11' }, today);
    expect(added).toMatchObject({ monthlyBRL: 300, end: '2027-02' });
    d['finance-debts'] = k({ debts: [{ id: 'x', installmentPlanIds: [added.id] }] });
    fs.savePlan(d, { planId: added.id, months: 3 }, today);
    expect(entries(d, (e) => e.installmentPlanId === added.id).map((e) => e.plannedAmount)).toEqual([40000, 40000, 40000]);
    fs.deletePlan(d, added.id, today);
    expect(entries(d, (e) => e.installmentPlanId)).toEqual([]);
    expect(S(d, 'finance-debts').debts[0].installmentPlanIds).toBeUndefined();
  });

  test('deleting a card keeps its history without the link', () => {
    const d = doc();
    const { added } = fw.addSpending(d, { name: 'Livro', amountBRL: 80, categoryId: 'casa', date: '2026-12-10', creditCardId: 'nu' }, 'vadym', ctx);
    fs.deleteCard(d, 'nu');
    expect(entry(d, added.id)).toMatchObject({ actualAmount: 8000 });
    expect(entry(d, added.id).creditCardId).toBeUndefined();
  });

  test('lessons: a skipped one lowers that month', () => {
    const d = doc();
    d['finance-templates'] = k({ templates: [{ id: 't', name: 'Yoga', categoryId: 'casa', plannedAmount: 1, isRecurring: true, recurringMonths: [], recurringYears: [] }] }, 2);
    S(d, 'finance-entries').entries.push({ id: 'y', year: 2026, month: 12, templateId: 't', categoryId: 'casa', name: 'Yoga', plannedAmount: 1, isPaid: false });
    fs.setLessons(d, { templateId: 't', people: [{ personId: 'joyce', name: 'Joyce', weekdays: ['mon', 'wed'] }], perLessonBRL: 50 }, today);
    expect(entry(d, 'y').plannedAmount).toBe(45000); // 4 Mondays + 5 Wednesdays
    fs.setLessons(d, { templateId: 't', adjust: [{ personId: 'joyce', month: '2026-12', lessons: -1, note: 'viagem' }] }, today);
    expect(entry(d, 'y').plannedAmount).toBe(40000);
    fs.setLessons(d, { templateId: 't', adjust: [{ personId: 'joyce', month: '2026-12', lessons: 1 }] }, today);
    expect(S(d, 'finance-templates').templates[0].lessons.adjustments).toBeUndefined();
  });

  test('caixinha: closing returns the balance; reservation edited to livre', () => {
    const d = doc();
    fw.updateMovement(d, { caixinhaId: 'cx', movementId: 'd1', reserveFor: null, amountBRL: 250 });
    expect(S(d, 'finance-caixinhas').caixinhas[0].movements[0]).toEqual({ id: 'd1', type: 'deposit', date: '2026-12-01', amount: 25000 });
    expect(fs.saveCaixinha(d, { caixinhaId: 'cx', closed: true, date: '2026-12-18' }).returnedToAccountBRL).toBe(250);
    expect(fw.caixinhasView(d, today).caixinhas[0]).toMatchObject({ balanceBRL: 0, closed: '2026-12-18' });
  });

  test('savings: plan, movements and goal progress', () => {
    const d = doc();
    const w = fs.saveSavingsWallet(d, { name: 'Reserva' }).added;
    fs.saveSavingsGoal(d, { name: 'Viagem', targetBRL: 1000, walletIds: [w.id] });
    fs.planSavings(d, { walletId: w.id, months: ['2026-12'], plannedBRL: 400 });
    fs.addSavingMovement(d, { walletId: w.id, type: 'deposit', amountBRL: 500, date: '2026-12-03' });
    const { added } = fs.addSavingMovement(d, { walletId: w.id, type: 'withdrawal', amountBRL: 100, date: '2026-12-09' });
    const v = fs.savingsView(d);
    expect(v.months[0]).toMatchObject({ plannedBRL: 400, savedBRL: 400, source: 'logged here' });
    expect(v.goals[0]).toMatchObject({ savedBRL: 400, progressPct: 40 });
    fs.deleteSavingMovement(d, added.id);
    expect(fs.savingsView(d).months[0].savedBRL).toBe(500);
    fs.deleteSavingsWallet(d, w.id);
    expect(S(d, 'finance-savings')).toMatchObject({ monthlySavings: [], targets: [{ walletIds: [] }] });
  });
});

describe('shopping list and garage', () => {
  test('buying an item logs its spending; deleting the spending only unlinks', () => {
    const d = doc();
    const { added } = fl.saveItem(d, { name: 'Fone', categoryId: 'eletro', estimateBRL: 300, priority: 'want', boughtDate: '2026-12-18' });
    const r = fl.buyItem(d, { itemId: added.id, paidBRL: 280, date: '2026-12-18', creditCardId: 'nu' }, 'joyce', ctx);
    const item = S(d, 'finance-shopping').items[0];
    expect(item).toMatchObject({ status: 'bought', actualAmount: 28000, linkedEntryId: r.spending.id });
    fw.deleteEntry(d, { entryId: r.spending.id }, ctx);
    expect(item.linkedEntryId).toBeUndefined();
    fl.saveItem(d, { itemId: added.id, status: 'open' });
    expect(item.actualAmount).toBeUndefined();
  });

  test('a vehicle expense and its spending stay in step; the budget category is read live', () => {
    const d = doc();
    const v = fl.saveVehicle(d, { name: 'Carro', make: 'Marca', model: 'M', year: 2020, purchaseDate: '2025-01-10', purchaseOdometer: 10000, budgetCategoryId: 'cat-combustivel', odometerKm: 21000, odometerDate: '2026-12-01' }).added;
    const e = fl.saveExpense(d, { vehicleId: v.id, type: 'pneus', title: 'Pneus', amountBRL: 1500, date: '2026-12-02', inBudget: true }, 'vadym', ctx).added;
    expect(entry(d, e.linkedEntryId)).toMatchObject({ name: 'Carro · Pneus', plannedAmount: 150000, categoryId: 'cat-transporte', subcategoryId: 'sub-manutencao-carro', isQuickExpense: true });
    fl.saveExpense(d, { expenseId: e.id, amountBRL: 1400 }, 'vadym', ctx);
    expect(entry(d, e.linkedEntryId).actualAmount).toBe(140000);
    const fuel = fw.addSpending(d, { name: 'Gasolina 40L', amountBRL: 240, categoryId: 'cat-combustivel', date: '2026-12-03' }, 'vadym', ctx).added;
    fl.saveExpense(d, { expenseId: `budget:${fuel.id}`, vehicleId: v.id, odometer: 21100, fullTank: true }, 'vadym', ctx);
    const [g] = fl.garageView(d, {}, '2026-12-18').vehicles;
    expect(g).toMatchObject({ currentKm: 21100, costs: { totalBRL: 1640, byTypeBRL: { pneus: 1400, combustivel: 240 } }, nextRevision: { dueKm: 20000, status: 'overdue' } });
    expect(g.expenses.find((x) => x.fromBudget)).toMatchObject({ type: 'combustivel', liters: 40, odometer: 21100 });
    expect(() => fl.saveExpense(d, { expenseId: `budget:${fuel.id}`, vehicleId: v.id, amountBRL: 1 }, 'vadym', ctx)).toThrow(/finance_update_entry/);
    fl.deleteExpense(d, e.id, true, ctx);
    expect(entry(d, e.linkedEntryId)).toBeUndefined();
  });
});
