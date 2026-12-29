const fw = require('../financeWrites');
const { InputError } = require('../data');

const today = { year: 2026, month: 12, day: 18 };

function doc() {
  const k = (state, version = 1) => ({ state, version });
  return {
    'finance-categories': k({ categories: [{ id: 'casa', name: 'Casa' }, { id: 'div', name: 'Dívidas' }], subcategories: [{ id: 'faxina', categoryId: 'casa', name: 'Faxina' }] }),
    'finance-templates': k({ templates: [{ id: 't1', name: 'Condomínio', categoryId: 'casa', plannedAmount: 150000, isRecurring: true, recurringMonths: [], recurringYears: [] }] }),
    'finance-entries': k({
      monthConfigs: [],
      entries: [
        { id: 'fax', year: 2026, month: 12, categoryId: 'casa', subcategoryId: 'faxina', name: 'Faxina', plannedAmount: 60000, isPaid: false },
        { id: 'cond', year: 2026, month: 12, templateId: 't1', categoryId: 'casa', name: 'Condomínio', plannedAmount: 150000, isPaid: false },
        { id: 'yura', year: 2026, month: 12, categoryId: 'div', name: 'Loan', plannedAmount: 560000, isPaid: false, currency: 'USD', nativePlannedAmount: 100000 },
        { id: 'parc', year: 2026, month: 12, categoryId: 'casa', name: 'Parcela', plannedAmount: 10000, isPaid: false, installmentPlanId: 'p1' },
      ],
    }, 2),
    'finance-caixinhas': k({ caixinhas: [
      { id: 'cx', name: 'Casa', color: '#000', createdAt: '2026-12-01', movements: [{ id: 'd1', type: 'deposit', date: '2026-12-01', amount: 60000, forEntryIds: ['fax'] }] },
      { id: 'cy', name: 'Ozzy', color: '#000', createdAt: '2026-12-01', movements: [] },
    ] }, 2),
  };
}
const entry = (d, id) => d['finance-entries'].state.entries.find((e) => e.id === id);
const box = (d, id) => d['finance-caixinhas'].state.caixinhas.find((c) => c.id === id);

describe('budget entries', () => {
  test('plan a bill, pay it partly then fully, partly from a caixinha; undo returns the caixinha money', () => {
    const d = doc();
    const { added } = fw.addPlanned(d, { name: 'Dentista', amountBRL: 350, month: '2027-01', categoryId: 'casa' }, 'joyce');
    expect(entry(d, added.id)).toMatchObject({ year: 2027, month: 1, plannedAmount: 35000, isPaid: false, addedBy: 'joyce' });
    fw.payEntry(d, { entryId: 'fax', amountBRL: 200, date: '2026-12-10' });
    expect(entry(d, 'fax')).toMatchObject({ actualAmount: 20000, isPaid: false });
    const r = fw.payEntry(d, { entryId: 'fax', date: '2026-12-11', fromCaixinhas: [{ caixinhaId: 'cx', amountBRL: 400 }] });
    expect(entry(d, 'fax')).toMatchObject({ actualAmount: 60000, isPaid: true, paidDate: '2026-12-11' });
    expect(r.fromCaixinhasBRL).toBe(400);
    expect(box(d, 'cx').movements.at(-1)).toMatchObject({ type: 'payment', amount: 40000, entryId: 'fax' });
    expect(fw.unpayEntry(d, { entryId: 'fax' }).returnedToCaixinhasBRL).toBe(400);
    expect(entry(d, 'fax')).toMatchObject({ isPaid: false });
    expect(entry(d, 'fax').actualAmount).toBeUndefined();
  });

  test('a caixinha cannot pay more than it holds', () => {
    expect(() => fw.payEntry(doc(), { entryId: 'cond', date: '2026-12-10', fromCaixinhas: [{ caixinhaId: 'cy', amountBRL: 1 }] })).toThrow(/has only/);
  });

  test('a USD bill needs the dollars and closes on them', () => {
    const d = doc();
    expect(() => fw.payEntry(d, { entryId: 'yura', amountBRL: 5650, date: '2026-12-02' })).toThrow(/nativeAmount/);
    fw.payEntry(d, { entryId: 'yura', amountBRL: 5650, nativeAmount: 1000, date: '2026-12-02' });
    expect(entry(d, 'yura')).toMatchObject({ isPaid: true, actualAmount: 565000, nativePaidAmount: 100000 });
  });

  test('parcelas belong to their plan; deleting a recurring month skips it and cleans reservations', () => {
    const d = doc();
    expect(() => fw.deleteEntry(d, { entryId: 'parc' })).toThrow(/plan/);
    expect(() => fw.updateEntry(d, { entryId: 'parc', amountBRL: 5 })).toThrow(/plan/);
    expect(fw.deleteEntry(d, { entryId: 'cond' }).recurringMonthSkipped).toBe(true);
    expect(d['finance-templates'].state.templates[0].skippedMonths).toEqual({ 2026: [12] });
    fw.deleteEntry(d, { entryId: 'fax' });
    expect(box(d, 'cx').movements[0].forEntryIds).toBeUndefined();
  });

  test('edit amount, category and comment', () => {
    const d = doc();
    fw.updateEntry(d, { entryId: 'fax', amountBRL: 650, comment: 'Dez' });
    expect(entry(d, 'fax')).toMatchObject({ plannedAmount: 65000, comment: 'Dez', subcategoryId: 'faxina' });
    fw.updateEntry(d, { entryId: 'fax', categoryId: 'div', comment: null });
    expect(entry(d, 'fax').subcategoryId).toBeUndefined();
    expect(entry(d, 'fax').comment).toBeUndefined();
    expect(() => fw.updateEntry(d, { entryId: 'fax', categoryId: 'casa', subcategoryId: 'nope' })).toThrow(InputError);
  });
});

describe('caixinhas', () => {
  test('guardar reserved for a bill, resgatar from it, transfer, and the view adds up', () => {
    const d = doc();
    fw.guardar(d, { caixinhaId: 'cy', amountBRL: 300, date: '2026-12-05', forEntryIds: ['cond'] });
    expect(() => fw.guardar(d, { caixinhaId: 'cy', amountBRL: 1, date: '2026-12-05', forEntryIds: ['cond'], faturaYm: '2027-01' })).toThrow(/one purpose/);
    const dep = box(d, 'cy').movements[0];
    fw.resgatar(d, { caixinhaId: 'cy', amountBRL: 100, date: '2026-12-06', fromDepositId: dep.id });
    fw.transfer(d, { fromCaixinhaId: 'cx', toCaixinhaId: 'cy', amountBRL: 50, date: '2026-12-07' });
    const v = fw.caixinhasView(d, today).caixinhas;
    expect(v.find((c) => c.id === 'cy')).toMatchObject({ balanceBRL: 250, reservedBRL: 200, freeBRL: 50 });
    expect(v.find((c) => c.id === 'cx').balanceBRL).toBe(550);
    expect(() => fw.resgatar(d, { caixinhaId: 'cy', amountBRL: 1000, date: '2026-12-08' })).toThrow(/has only/);
  });

  test('deleting a transfer removes both halves; a used guardado cannot be deleted', () => {
    const d = doc();
    fw.transfer(d, { fromCaixinhaId: 'cx', toCaixinhaId: 'cy', amountBRL: 50, date: '2026-12-07' });
    const half = box(d, 'cy').movements[0];
    fw.deleteMovement(d, { caixinhaId: 'cy', movementId: half.id });
    expect(box(d, 'cx').movements).toHaveLength(1);
    fw.payEntry(d, { entryId: 'fax', date: '2026-12-11', fromCaixinhas: [{ caixinhaId: 'cx', amountBRL: 600 }] });
    expect(fw.caixinhasView(d, today).caixinhas.find((c) => c.id === 'cx')).toMatchObject({ balanceBRL: 0, reservedBRL: 0 });
    expect(() => fw.deleteMovement(d, { caixinhaId: 'cx', movementId: 'd1' })).toThrow(/below zero/);
  });
});

describe('a card in another currency', () => {
  test('its amount, date and payment change only in the app; its name can change here', () => {
    const d = doc();
    d['finance-entries'].state.entries.push({ id: 'ua', year: 2026, month: 12, categoryId: 'casa', name: 'Netflix', plannedAmount: 6000, actualAmount: 6000, isPaid: true, isQuickExpense: true, paidDate: '2026-12-10', currency: 'UAH', nativePaidAmount: 50000, paidFromWallet: 'fxw-1' });
    for (const change of [{ amountBRL: 70 }, { paidDate: '2026-12-11' }, { month: '2026-11' }, { paidWith: 'account' }]) {
      expect(() => fw.updateEntry(d, { entryId: 'ua', ...change }, { today })).toThrow(InputError);
    }
    expect(() => fw.unpayEntry(d, { entryId: 'ua' })).toThrow(InputError);
    fw.updateEntry(d, { entryId: 'ua', name: 'Netflix UA' }, { today });
    expect(entry(d, 'ua')).toMatchObject({ name: 'Netflix UA', plannedAmount: 6000, nativePaidAmount: 50000, paidFromWallet: 'fxw-1' });
  });
});
