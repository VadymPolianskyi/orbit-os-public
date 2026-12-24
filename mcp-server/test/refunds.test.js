// Estornos made in Finança, read and kept consistent here (financeRules.cardRefunds and the
// write cascades). The same cases as finance-tracker's refundSelectors.test.ts.
const R = require('../financeRules');
const fw = require('../financeWrites');
const { cardStatements } = require('../financeMonth');

const today = { year: 2026, month: 12, day: 18 };
const card = { id: 'c1', name: 'Roxo', closingDay: 5, dueDay: 12 };
const base = { categoryId: 'casa', isPaid: true, isQuickExpense: true };
const buy = (id, amount, date, extra = {}) => ({ ...base, id, name: id, year: +date.slice(0, 4), month: +date.slice(5, 7), plannedAmount: amount, actualAmount: amount, paidDate: date, ...extra });
const back = (of, amount, date, extra = {}) => ({ ...buy(`r-${of}`, -amount, date, extra), refundOf: of });
const parcela = (n, month) => ({ id: `p${n}`, name: 'Sofá', year: 2027, month, categoryId: 'casa', plannedAmount: 10000, isPaid: false, creditCardId: 'c1', installmentPlanId: 'pl' });

function doc(entries, caixinhas = []) {
  const k = (state) => ({ state, version: 1 });
  return {
    'finance-categories': k({ categories: [{ id: 'casa', name: 'Casa' }, { id: 'lazer', name: 'Lazer' }], subcategories: [] }),
    'finance-credit-cards': k({ cards: [card] }),
    'finance-entries': k({ monthConfigs: [], entries }),
    'finance-caixinhas': k({ caixinhas }),
  };
}

describe('estornos', () => {
  test('an à-vista purchase and its estorno net out in the same fatura', () => {
    const entries = [buy('tv', 50000, '2026-12-10', { creditCardId: 'c1' }), back('tv', 50000, '2026-12-15', { creditCardId: 'c1' })];
    const [c] = cardStatements(doc(entries), { cardId: 'c1', month: '2027-01', months: 1 }, today).cards;
    expect(c.faturas[0]).toMatchObject({ chargesBRL: 0 });
    expect(c.faturas[0].charges.find((x) => x.kind === 'estorno')).toMatchObject({ amountBRL: -500 });
  });

  test('credit larger than the fatura rolls to the next one', () => {
    const entries = [
      buy('old', 30000, '2026-10-10', { creditCardId: 'c1' }),
      buy('a', 10000, '2026-12-10', { creditCardId: 'c1' }),
      buy('b', 50000, '2027-01-10', { creditCardId: 'c1' }),
      back('old', 30000, '2026-12-15', { creditCardId: 'c1' }),
    ];
    const total = (y, m) => R.faturaCharges('c1', y, m, entries, [card]).reduce((s, c) => s + c.amount, 0);
    expect(total(2027, 1)).toBe(0);
    expect(total(2027, 2)).toBe(30000);
  });

  test('a parcelado purchase refunded: the parcelas to come are cancelled and their caixinha money is free', () => {
    const entries = [
      buy('Sofá', 30000, '2026-12-10', { creditCardId: 'c1', purchaseInstallmentPlanId: 'pl' }),
      parcela(1, 1), parcela(2, 2), parcela(3, 3),
      back('Sofá', 30000, '2026-12-15', { creditCardId: 'c1' }),
    ];
    const box = { id: 'cx', name: 'Roxo', cardId: 'c1', movements: [{ id: 'd', type: 'deposit', date: '2026-12-10', amount: 30000, purchaseEntryId: 'Sofá' }] };
    expect([1, 2, 3].map((m) => R.faturaSummary('c1', 2027, m, entries, [card]).tracked)).toEqual([0, 0, 0]);
    expect(R.caixinhaPlan({ caixinhas: [box], entries, cards: [card] }, today).reserved.get('cx')).toBe(0);
    expect(R.caixinhaPlan({ caixinhas: [box], entries: entries.slice(0, -1), cards: [card] }, today).reserved.get('cx')).toBe(30000);
  });

  test('deleting the purchase takes its estorno; editing it keeps them in step; the estorno itself is not edited here', () => {
    const d = doc([buy('tenis', 20000, '2026-12-02'), back('tenis', 5000, '2026-12-10')]);
    const all = () => d['finance-entries'].state.entries;
    fw.updateEntry(d, { entryId: 'tenis', name: 'Tênis', categoryId: 'lazer' }, { today });
    expect(all().find((e) => e.refundOf)).toMatchObject({ name: 'Tênis', categoryId: 'lazer', plannedAmount: -5000 });
    expect(() => fw.updateEntry(d, { entryId: 'tenis', amountBRL: 40 }, { today })).toThrow(/already refunded/);
    expect(() => fw.updateEntry(d, { entryId: 'r-tenis', amountBRL: 10 }, { today })).toThrow(/estorno/);
    fw.deleteEntry(d, { entryId: 'tenis' }, { today });
    expect(all()).toEqual([]);
  });

  test('un-paying a bill drops its estorno', () => {
    const d = doc([{ ...buy('luz', 20000, '2026-12-02'), isQuickExpense: false }, back('luz', 5000, '2026-12-10')]);
    fw.unpayEntry(d, { entryId: 'luz' }, { today });
    expect(d['finance-entries'].state.entries.map((e) => e.id)).toEqual(['luz']);
  });
});
