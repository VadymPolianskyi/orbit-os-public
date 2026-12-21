import { describe, it, expect, beforeAll } from 'vitest';
import type { Caixinha, CaixinhaMovement, CreditCard, MonthlyEntry } from '../types';
import {
  caixinhaFlowByMonth, caixinhaForCard, caixinhaPlan, caixinhaTotals, chargeFaturaMonth, faturaCardOf,
  faturaCharges, faturaKnownTotal, faturaMonthFor, flowFor, nextFaturaFor, reservableEntries, reservableItems, takeTitle,
} from './caixinhaSelectors';
import { monthResto } from './monthSelectors';
import { setLang } from '../i18n/lang';

// Asserts the Portuguese UI text.
beforeAll(() => { void setLang('pt'); });

const NUBANK: CreditCard = { id: 'card-nubank', name: 'Nubank', color: '#8b5cf6', dueDay: 4, closingDay: 26 };
const MP: CreditCard = { id: 'card-mercadopago', name: 'Mercado Pago', color: '#009ee3', dueDay: 14, closingDay: 12 };
const CARDS = [NUBANK, MP];
const TODAY = { year: 2026, month: 12 };

let n = 0;
const mv = (type: CaixinhaMovement['type'], date: string, amount: number, extra: Partial<CaixinhaMovement> = {}): CaixinhaMovement =>
  ({ id: `m${n++}`, type, date, amount, ...extra });
const cx = (movements: CaixinhaMovement[], extra: Partial<Caixinha> = {}): Caixinha => ({
  id: 'cx', name: 'Caixinha Nubank', color: '#8b5cf6', cardId: 'card-nubank', createdAt: '2026-12-01', movements, ...extra,
});
const entry = (e: Partial<MonthlyEntry>): MonthlyEntry => ({
  id: 'e', year: 2027, month: 1, categoryId: 'cat-dividas', name: 'x', plannedAmount: 0, isPaid: false, ...e,
});
const fatura = (month: number, extra: Partial<MonthlyEntry> = {}) => entry({
  id: `fat${month}`, year: month === 12 ? 2026 : 2027, month, name: 'Fatura Nubank', paysCardId: 'card-nubank',
  plannedAmount: 300000, ...extra,
});
/** A R$ 500 purchase on 2026-12-10 in 5× of R$ 100 — parcelas jan..mai/27. */
const purchase = entry({ id: 'buy', year: 2026, month: 12, name: 'Tênis', plannedAmount: 50000, actualAmount: 50000, isPaid: true,
  isQuickExpense: true, paidDate: '2026-12-10', creditCardId: 'card-nubank', purchaseInstallmentPlanId: 'plan' });
const parcelas = [1, 2, 3, 4, 5].map((m) => entry({ id: `p${m}`, year: 2027, month: m, name: 'Tênis', plannedAmount: 10000,
  creditCardId: 'card-nubank', installmentPlanId: 'plan' }));
const flowAt = (m: Map<string, ReturnType<typeof flowFor>>, y: number, mo: number) => flowFor(m, y, mo);

describe('caixinhaTotals', () => {
  it('balance = guardado − resgatado − pago', () => {
    const t = caixinhaTotals(cx([mv('deposit', '2026-12-02', 100000), mv('deposit', '2026-12-20', 50000), mv('withdrawal', '2026-12-21', 20000), mv('payment', '2027-01-04', 60000)]));
    expect(t).toEqual({ deposited: 150000, withdrawn: 20000, paid: 60000, balance: 70000 });
  });
});

describe('faturaMonthFor', () => {
  it('Nubank (closes 26, due 4): up to the 26th → next month; after → the month after', () => {
    expect(faturaMonthFor(NUBANK, '2026-12-10')).toEqual({ year: 2027, month: 1 });
    expect(faturaMonthFor(NUBANK, '2026-12-27')).toEqual({ year: 2027, month: 2 });
  });
  it('Mercado Pago (closes 12, due 14): due in the closing month', () => {
    expect(faturaMonthFor(MP, '2026-12-10')).toEqual({ year: 2026, month: 12 });
    expect(faturaMonthFor(MP, '2026-12-13')).toEqual({ year: 2027, month: 1 });
  });
});

describe('which lançamento is a card fatura', () => {
  it('paysCardId wins; otherwise the card name + "fatura" or the card-payment subcategory', () => {
    expect(faturaCardOf(entry({ name: 'Conta', paysCardId: 'card-mercadopago' }), CARDS)).toBe('card-mercadopago');
    expect(faturaCardOf(entry({ name: 'Fatura Nubank' }), CARDS)).toBe('card-nubank');
    expect(faturaCardOf(entry({ name: 'Crédito Nubank', subcategoryId: 'sub-cartao-credito' }), CARDS)).toBe('card-nubank');
    expect(faturaCardOf(entry({ name: 'Nubank seguro' }), CARDS)).toBeUndefined();
    // Someone else's card of the same bank is not ours.
    expect(faturaCardOf(entry({ name: 'Fatura Nubank Joyce' }), CARDS)).toBeUndefined();
    expect(faturaCardOf(entry({ name: 'Fatura Mercado Pago (Joyce)' }), CARDS)).toBeUndefined();
    expect(faturaCardOf(entry({ name: 'Fatura Nubank.' }), CARDS)).toBe('card-nubank');
    expect(faturaCardOf(entry({ name: 'Fatura Nubank', creditCardId: 'card-nubank' }), CARDS)).toBeUndefined();
    expect(faturaCardOf(entry({ name: 'Fatura Nubank', isQuickExpense: true }), CARDS)).toBeUndefined();
  });
});

describe('faturaCharges', () => {
  const sub = (month: number, day?: number, paidDate?: string) => entry({ id: `s${month}-${day}-${paidDate}`, year: month === 12 ? 2026 : 2027, month,
    name: 'iCloud', plannedAmount: 690, creditCardId: 'card-nubank', templateId: 't', dueDayOfMonth: day, paidDate });

  it('a parcela sits in its own month; anything else by its charge day and the closing day', () => {
    expect(chargeFaturaMonth(parcelas[0], NUBANK)).toEqual({ year: 2027, month: 1 });
    expect(chargeFaturaMonth(sub(12, 13), NUBANK)).toEqual({ year: 2027, month: 1 });
    expect(chargeFaturaMonth(sub(12, 28), NUBANK)).toEqual({ year: 2027, month: 2 });
    expect(chargeFaturaMonth(sub(12, undefined, '2026-11-30'), NUBANK)).toEqual({ year: 2027, month: 1 });
  });

  it("lists the fatura's parcelas (with n/of), recurring charges and à vista purchases — never the parcelado purchase itself", () => {
    const avista = entry({ id: 'av', year: 2026, month: 12, name: 'Mercado', plannedAmount: 8000, isQuickExpense: true, isPaid: true,
      paidDate: '2026-12-20', creditCardId: 'card-nubank' });
    const other = entry({ id: 'mp', year: 2026, month: 12, name: 'MP', plannedAmount: 1, creditCardId: 'card-mercadopago', paidDate: '2026-12-20' });
    const list = faturaCharges('card-nubank', 2027, 1, [purchase, ...parcelas, sub(12, 13), avista, other, fatura(1)], CARDS);
    expect(list.map((c) => [c.entry.id, c.kind])).toEqual([['p1', 'parcela'], ['av', 'compra'], ['s12-13-undefined', 'recorrente']]);
    expect(list[0].installment).toEqual({ n: 1, of: 5 });
    expect(faturaKnownTotal(list)).toBe(10000 + 8000 + 690);
    expect(faturaCharges('card-nubank', 2027, 3, parcelas, CARDS)[0].installment).toEqual({ n: 3, of: 5 });
  });
});

describe('reservations — the R$ 500 in 5× example', () => {
  const guard = mv('deposit', '2026-12-10', 50000, { purchaseEntryId: 'buy' });
  const all = [purchase, ...parcelas, fatura(1), fatura(2), fatura(3)];

  it('a deposit reserved for a parcelado purchase takes one parcela from each of its faturas', () => {
    const plan = caixinhaPlan([cx([guard])], all, CARDS, TODAY);
    const takes = plan.takes.get('cx')!;
    expect(takes.map((t) => [t.month, t.amount, t.fatura?.id])).toEqual([
      [1, 10000, 'fat1'], [2, 10000, 'fat2'], [3, 10000, 'fat3'], [4, 10000, undefined], [5, 10000, undefined],
    ]);
    expect(takes[0].slices).toEqual([{ year: 2027, month: 1, amount: 10000, label: '1/5', title: 'Tênis' }]);
    expect(plan.coverByEntry.get('fat1')!.total).toBe(10000);
    expect(plan.reserved.get('cx')).toBe(50000);
  });

  it('after paying jan with R$ 100 from the caixinha, the next fatura still asks for R$ 100', () => {
    const paidJan = fatura(1, { isPaid: true, actualAmount: 300000 });
    const plan = caixinhaPlan([cx([guard, mv('payment', '2027-01-04', 10000, { entryId: 'fat1' })])],
      [purchase, ...parcelas, paidJan, fatura(2), fatura(3)], CARDS, { year: 2027, month: 1 });
    expect(plan.takes.get('cx')!.map((t) => [t.month, t.amount])).toEqual([[2, 10000], [3, 10000], [4, 10000], [5, 10000]]);
    expect(plan.reserved.get('cx')).toBe(40000);
  });

  it('a fatura paid all from the account: its reserved parcela carries to the next fatura', () => {
    const paidJan = fatura(1, { isPaid: true, actualAmount: 300000 });
    const plan = caixinhaPlan([cx([guard])], [purchase, ...parcelas, paidJan, fatura(2)], CARDS, { year: 2027, month: 1 });
    expect(plan.takes.get('cx')![0]).toMatchObject({ month: 2, amount: 20000 });
  });

  it('guardado later than the purchase only covers the parcelas still to come', () => {
    const late = mv('deposit', '2027-01-20', 50000, { purchaseEntryId: 'buy' });
    const plan = caixinhaPlan([cx([late])], all, CARDS, { year: 2027, month: 1 });
    // jan/27 is already closed for a 20/01 deposit: feb..may = 4 × R$ 100, R$ 100 left over as livre
    expect(plan.reservations.get('cx')![0]).toMatchObject({ unallocated: 10000 });
    expect(plan.takes.get('cx')!.map((t) => t.month)).toEqual([2, 3, 4, 5]);
  });

  it('less than the purchase: covers the first parcelas only', () => {
    const plan = caixinhaPlan([cx([mv('deposit', '2026-12-10', 25000, { purchaseEntryId: 'buy' })])], all, CARDS, TODAY);
    expect(plan.takes.get('cx')!.map((t) => [t.month, t.amount])).toEqual([[1, 10000], [2, 10000], [3, 5000]]);
  });

  it('an à vista card purchase is reserved whole for its fatura', () => {
    const avista = entry({ id: 'av', year: 2026, month: 12, name: 'TV', plannedAmount: 200000, isQuickExpense: true, isPaid: true,
      paidDate: '2026-12-27', creditCardId: 'card-nubank' });
    const plan = caixinhaPlan([cx([mv('deposit', '2026-12-27', 200000, { purchaseEntryId: 'av' })])], [avista, fatura(2)], CARDS, TODAY);
    expect(plan.takes.get('cx')).toMatchObject([{ month: 2, amount: 200000, fatura: { id: 'fat2' } }]);
  });

  it('a deleted purchase: its money is livre, nothing is taken', () => {
    const plan = caixinhaPlan([cx([guard])], [fatura(1)], CARDS, TODAY);
    expect(plan.reservations.get('cx')![0].orphan).toBe(true);
    expect(plan.takes.get('cx')).toEqual([]);
    expect(plan.reserved.get('cx')).toBe(0);
  });

  it('a deposit for one fatura; free money is never taken by itself', () => {
    const plan = caixinhaPlan([cx([mv('deposit', '2026-12-05', 70000, { faturaYm: '2027-01' }), mv('deposit', '2026-12-06', 99999)])],
      [fatura(1)], CARDS, TODAY);
    expect(plan.takes.get('cx')).toMatchObject([{ month: 1, amount: 70000 }]);
    expect(plan.reserved.get('cx')).toBe(70000);
  });

  it('a reservation for an existing plan covers its coming parcelas', () => {
    const plan = caixinhaPlan([cx([mv('deposit', '2026-12-12', 30000, { installmentPlanId: 'plan' })])], all, CARDS, TODAY);
    expect(plan.takes.get('cx')!.map((t) => t.month)).toEqual([1, 2, 3]);
  });

  it('never takes more than is owed on the fatura or more than the balance', () => {
    const tiny = fatura(1, { plannedAmount: 4000 });
    const plan = caixinhaPlan([cx([guard])], [purchase, ...parcelas, tiny], CARDS, TODAY);
    expect(plan.coverByEntry.get('fat1')!.total).toBe(4000);
    // R$ 60 of the jan parcela was not taken → it carries to feb (no fatura lançamento yet → still shown)
    expect(plan.takes.get('cx')![1]).toMatchObject({ month: 2, amount: 16000 });

    const spent = cx([guard, mv('withdrawal', '2026-12-11', 45000)]);
    const plan2 = caixinhaPlan([spent], all, CARDS, TODAY);
    expect(plan2.takes.get('cx')!.reduce((s, t) => s + t.amount, 0)).toBe(5000);
  });

  it('two caixinhas share one fatura without covering it twice', () => {
    const a = cx([mv('deposit', '2026-12-05', 200000, { faturaYm: '2027-01' })], { id: 'a' });
    const b = cx([mv('deposit', '2026-12-05', 200000, { faturaYm: '2027-01' })], { id: 'b' });
    const plan = caixinhaPlan([a, b], [fatura(1)], CARDS, TODAY);
    expect(plan.coverByEntry.get('fat1')).toMatchObject({ total: 300000 });
    expect([...plan.coverByEntry.get('fat1')!.byCaixinha.values()]).toEqual([200000, 100000]);
  });

  it('closed caixinhas take nothing', () => {
    const plan = caixinhaPlan([cx([guard], { closedAt: '2026-12-20' })], all, CARDS, TODAY);
    expect(plan.takes.get('cx')).toBeUndefined();
  });
});

describe('caixinhaFlowByMonth (what Resto subtracts)', () => {
  const flows = (c: Caixinha[], entries: MonthlyEntry[], today = TODAY) =>
    caixinhaFlowByMonth(c, entries, CARDS, caixinhaPlan(c, entries, CARDS, today));

  it('deposits and withdrawals land in the month of their date', () => {
    const map = flows([cx([mv('deposit', '2026-12-02', 20000), mv('withdrawal', '2026-12-10', 5000)])], []);
    expect(flowAt(map, 2026, 12)).toMatchObject({ deposited: 20000, withdrawn: 5000, net: 15000 });
  });

  it("a payment lands in the paid entry's month; a deleted entry falls back to its date", () => {
    const paid = fatura(1, { isPaid: true, actualAmount: 300000 });
    const map = flows([cx([mv('deposit', '2026-12-02', 300000), mv('payment', '2026-12-30', 300000, { entryId: 'fat1' })])], [paid]);
    expect(flowAt(map, 2027, 1)).toMatchObject({ paidFromCaixinha: 300000, pendingCover: 0, net: -300000 });
    const gone = flows([cx([mv('payment', '2027-01-04', 1000, { entryId: 'gone' })])], []);
    expect(flowAt(gone, 2027, 1).paidFromCaixinha).toBe(1000);
  });

  it('each unpaid fatura is pre-covered by what is reserved for it, in its own month', () => {
    const map = flows([cx([mv('deposit', '2026-12-10', 50000, { purchaseEntryId: 'buy' })])], [purchase, ...parcelas, fatura(1), fatura(2)]);
    expect(flowAt(map, 2026, 12).net).toBe(50000);
    expect(flowAt(map, 2027, 1)).toMatchObject({ pendingCover: 10000, net: -10000 });
    expect(flowAt(map, 2027, 2)).toMatchObject({ pendingCover: 10000, net: -10000 });
  });

  it('a move between caixinhas nets to zero', () => {
    const a = cx([mv('deposit', '2026-12-01', 1000), mv('withdrawal', '2027-01-05', 400, { transferId: 't' })], { id: 'a' });
    const b = cx([mv('deposit', '2027-01-05', 400, { transferId: 't' })], { id: 'b' });
    expect(flowAt(flows([a, b], []), 2027, 1).net).toBe(0);
  });

  /** The point: R$ 500 guardado in Dec for a 5× purchase = each parcela counted once, in Dec. */
  it('across all months, money guardado for the purchase is counted exactly once', () => {
    const cfg = (y: number, month: number) => ({ year: y, month, plannedSalary: 1000000, actualSalary: 1000000 });
    const months = [[2026, 12], [2027, 1], [2027, 2], [2027, 3], [2027, 4], [2027, 5]] as const;
    const fats = [1, 2, 3, 4, 5].map((m) => fatura(m, { plannedAmount: 10000 }));
    const total = (c: Caixinha, faturas: MonthlyEntry[]) => {
      const map = flows([c], [purchase, ...parcelas, ...faturas]);
      return months.reduce((s, [y, m]) => s + monthResto(cfg(y, m), faturas.filter((f) => f.year === y && f.month === m), [], flowAt(map, y, m).net).realResto, 0);
    };
    const salaries = months.length * 1000000;
    const guarded = cx([mv('deposit', '2026-12-10', 50000, { purchaseEntryId: 'buy' })]);
    // Planned: the five R$ 100 faturas weigh R$ 500 in total, once.
    expect(total(guarded, fats)).toBe(salaries - 50000);
    // Paid jan from the caixinha: still R$ 500 once.
    const janPaid = [fatura(1, { plannedAmount: 10000, isPaid: true, actualAmount: 10000 }), ...fats.slice(1)];
    const paidFrom = cx([...guarded.movements, mv('payment', '2027-01-04', 10000, { entryId: 'fat1' })]);
    expect(total(paidFrom, janPaid)).toBe(salaries - 50000);
    // Nothing guardado: the same R$ 500, all in the fatura months.
    expect(total(cx([]), fats)).toBe(salaries - 50000);
  });
});

describe('UI helpers', () => {
  it("caixinhaForCard: the card's own open caixinha, else one with no card", () => {
    const nu = cx([], { id: 'nu' });
    const loose = cx([], { id: 'loose', cardId: undefined });
    expect(caixinhaForCard([loose, nu], 'card-nubank')?.id).toBe('nu');
    expect(caixinhaForCard([loose, nu], 'card-mercadopago')?.id).toBe('loose');
    expect(caixinhaForCard([cx([], { closedAt: '2026-12-01' })], 'card-nubank')).toBeUndefined();
  });

  it("nextFaturaFor: the card's oldest unpaid fatura from last month on", () => {
    const list = [fatura(12, { isPaid: true }), fatura(1), fatura(2), entry({ id: 'old', year: 2026, month: 10, name: 'Fatura Nubank', paysCardId: 'card-nubank' })];
    expect(nextFaturaFor('card-nubank', list, CARDS, TODAY)?.id).toBe('fat1');
  });

  it('reservableItems: purchases with parcelas to come, minus what is already reserved', () => {
    const items = reservableItems('card-nubank', [purchase, ...parcelas], CARDS,
      [cx([mv('deposit', '2026-12-10', 20000, { purchaseEntryId: 'buy' })])], '2026-12-12');
    expect(items).toEqual([expect.objectContaining({ key: 'purchase:buy', title: 'Tênis', remaining: 50000, alreadyReserved: 20000, parcelas: 5, monthly: 10000 })]);
  });
});

describe('a caixinha for planned lançamentos (no card)', () => {
  const banho = entry({ id: 'banho', year: 2026, month: 12, categoryId: 'cat-outros', name: 'Banho do Ozzy', plannedAmount: 23000 });
  const racao = entry({ id: 'racao', year: 2026, month: 12, categoryId: 'cat-outros', name: 'Ração do Ozzy', plannedAmount: 36500 });
  const ozzy = (extra: CaixinhaMovement[] = [], es = [banho, racao]) => {
    const c = cx([mv('deposit', '2026-12-13', 53200, { forEntryIds: ['banho', 'racao'] }), ...extra], { id: 'oz', name: 'Ozzy', cardId: undefined });
    return { c, plan: caixinhaPlan([c], es, CARDS, TODAY), es };
  };

  it('R$ 532 for banho (230) + ração (365): takes 230 then 302, and the rest comes from the account', () => {
    const { plan } = ozzy();
    expect(plan.takes.get('oz')!.map((t) => [t.entry!.id, t.amount, t.cardId])).toEqual([['banho', 23000, undefined], ['racao', 30200, undefined]]);
    expect(plan.coverByEntry.get('racao')!.total).toBe(30200);
    expect(plan.reserved.get('oz')).toBe(53200);
    expect(takeTitle(plan.takes.get('oz')![0])).toBe('Banho do Ozzy · dez/26');
  });

  it('Resto: guardado and covered in the same month, so December nets to zero', () => {
    const { c, plan, es } = ozzy();
    expect(flowAt(caixinhaFlowByMonth([c], es, CARDS, plan), 2026, 12).net).toBe(0);
  });

  it('paid from the caixinha: used; paid from the account: released (livre)', () => {
    const paidHere = ozzy([mv('payment', '2026-12-14', 23000, { entryId: 'banho' })], [{ ...banho, isPaid: true, actualAmount: 23000 }, racao]);
    expect(paidHere.plan.takes.get('oz')!.map((t) => [t.entry!.id, t.amount])).toEqual([['racao', 30200]]);
    const fromAccount = ozzy([], [{ ...banho, isPaid: true, actualAmount: 23000 }, racao]);
    expect(fromAccount.plan.takes.get('oz')!.map((t) => [t.entry!.id, t.amount])).toEqual([['racao', 30200]]);
    expect(fromAccount.plan.reserved.get('oz')).toBe(30200); // the banho's 230 is livre now
  });

  it('the lançamento is gone: the money is livre', () => {
    const { plan } = ozzy([], []);
    expect(plan.reservations.get('oz')![0]).toMatchObject({ orphan: true });
    expect(plan.takes.get('oz')).toEqual([]);
  });

  it('reservableEntries: unpaid account payments of this month and the next two, no faturas, card charges or avulsos', () => {
    const list = reservableEntries([
      banho,
      entry({ id: 'feb', year: 2027, month: 2, name: 'Faxina' }),
      entry({ id: 'mar', year: 2027, month: 3, name: 'Faxina' }),
      entry({ id: 'nov', year: 2026, month: 11, name: 'Faxina' }),
      fatura(1),
      entry({ id: 'card', year: 2026, month: 12, creditCardId: 'card-nubank' }),
      entry({ id: 'paid', year: 2026, month: 12, isPaid: true }),
    ], TODAY);
    expect(list.map((e) => e.id)).toEqual(['banho', 'feb']);
  });
});

describe('reservationSchedule', () => {
  it('R$ 500 for 5× R$ 100: jan paid from the caixinha, fev paid from the account, mar next, the rest pending', async () => {
    const { reservationSchedule, caixinhaReservations, reservationContext } = await import('./caixinhaSelectors');
    const jan = fatura(1, { isPaid: true, actualAmount: 300000 });
    const feb = fatura(2, { isPaid: true, actualAmount: 300000 });
    const mar = fatura(3);
    const c = cx([
      mv('deposit', '2026-12-10', 50000, { purchaseEntryId: 'buy' }),
      mv('payment', '2027-01-04', 10000, { entryId: jan.id }),
    ]);
    const es = [purchase, ...parcelas, jan, feb, mar];
    const [r] = caixinhaReservations(c, reservationContext(es, CARDS));
    const s = reservationSchedule(r, c, es, CARDS);
    expect(s.map((x) => [x.label, x.month, x.amount, x.status])).toEqual([
      ['1/5', 1, 10000, 'paid'], ['2/5', 2, 10000, 'account'], ['3/5', 3, 10000, 'next'], ['4/5', 4, 10000, 'pending'], ['5/5', 5, 10000, 'pending'],
    ]);
    expect(s[0]).toMatchObject({ paidAmount: 10000, paidDate: '2027-01-04' });
    expect(s[2].target?.id).toBe('fat3');
    expect(s[3].target).toBeUndefined();
  });
});

describe('searchList', () => {
  it('ignores "de"/"para", falls back to the closest matches when no item has every word', async () => {
    const { searchList, matchesQuery } = await import('./caixinhaSelectors');
    const list = ['Purificador Xiaomi', 'Detalhe Para Robo Xiaomi', 'Organizadoras para remedios'];
    const f = (t: string) => [t];
    expect(matchesQuery('organizadora de remedio', 'Organizadoras para remedios')).toBe(true);
    expect(searchList('purificador xiaomi', list, f)).toEqual({ items: ['Purificador Xiaomi'], partial: false });
    expect(searchList('purificador de ar xiaomi', list, f)).toEqual({ items: ['Purificador Xiaomi', 'Detalhe Para Robo Xiaomi'], partial: true });
    expect(searchList('geladeira', list, f)).toEqual({ items: [], partial: false });
  });
});

describe('resgate out of a reserved guardado', () => {
  it('shrinks that reservation: R$500 for 5 parcelas, R$300 resgatado from it → only 2 parcelas reserved', () => {
    const guard = mv('deposit', '2026-12-10', 50000, { purchaseEntryId: 'buy' });
    const out = mv('withdrawal', '2026-12-11', 30000, { fromDepositId: guard.id });
    const plan = caixinhaPlan([cx([guard, out])], [purchase, ...parcelas, fatura(1), fatura(2)], CARDS, TODAY);
    expect(plan.reservations.get('cx')![0].slices.map((s) => s.amount)).toEqual([10000, 10000]);
    expect(plan.reserved.get('cx')).toBe(20000);
  });

  it('all of it resgatado: nothing left reserved', () => {
    const guard = mv('deposit', '2026-12-10', 50000, { purchaseEntryId: 'buy' });
    const out = mv('withdrawal', '2026-12-11', 50000, { fromDepositId: guard.id });
    const plan = caixinhaPlan([cx([guard, out])], [purchase, ...parcelas, fatura(1)], CARDS, TODAY);
    expect(plan.reservations.get('cx')![0].slices).toEqual([]);
    expect(plan.takes.get('cx')).toEqual([]);
  });
});
