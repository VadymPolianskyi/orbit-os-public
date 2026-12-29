import { describe, it, expect, beforeEach } from 'vitest';
import { buildExportPayload, validateImport, describeImport, type ExportSections } from './exportImport';
import { setLang } from '../i18n/lang';

// The messages were written in Portuguese; the English ones are checked below.
beforeEach(() => setLang('pt'));

const sections: ExportSections = {
  categories: [{ id: 'c1', name: 'Casa', color: '#000', icon: '🏠' }],
  subcategories: [{ id: 's1', categoryId: 'c1', name: 'Luz' }],
  categoryLimits: [{ id: 'l1', categoryId: 'c1', from: '2026-09', amount: 50000 }],
  templates: [{ id: 't1', categoryId: 'c1', name: 'Internet', plannedAmount: 100, isRecurring: true, recurringMonths: [], recurringYears: [] }],
  entries: [{ id: 'e1', year: 2026, month: 9, categoryId: 'c1', name: 'Luz', plannedAmount: 15050, isPaid: true, actualAmount: 15050, paidDate: '2026-09-10' }],
  monthConfigs: [{ year: 2026, month: 9, plannedSalary: 1000000, actualSalary: 400000, receipts: [{ id: 'r1', date: '2026-09-05', amountBRL: 400000 }] }],
  skippedTaxMonths: { 2026: [7] },
  walletEarnings: [{ id: 'we1', person: 'joyce', date: '2026-09-12', amount: 8000, note: 'Roupas' }],
  savingGoals: [{ id: 'g1', name: 'Reserva', color: '#fff' }],
  savingsTargets: [{ id: 't1', name: '50k', color: '#fff', targetAmount: 5000000, walletIds: ['g1'] }],
  monthlySavings: [{ id: 'ms1', year: 2026, month: 9, goalId: 'g1', plannedAmount: 50000, isPaid: false }],
  installmentPlans: [{ id: 'p1', name: 'Sofá', categoryId: 'c1', totalAmount: 400, monthlyAmount: 100, startYear: 2026, startMonth: 11, numberOfMonths: 4, color: '#000' }],
  creditCards: [{ id: 'cc1', name: 'Nubank', color: '#8b5cf6', lastFour: '1234' }],
  debts: [{ id: 'd1', name: 'Terreno', color: '#ef4444', totalAmount: 9500000, categoryId: 'c1', openingPaid: 100000 }],
  investmentSavings: { months: {}, wallets: [{ id: 'w1', name: 'Caixinha' }], lastSyncedAt: null },
  dismissedSuggestions: ['mercado::c1'],
  shoppingItems: [{ id: 'si1', name: 'Aspirador', categoryId: 'c1', estimate: 45000, priority: 'need', createdAt: '2026-11-01', status: 'bought', boughtDate: '2026-11-20', actualAmount: 41990, linkedEntryId: 'e1' }],
  vehicles: [{ id: 'v1', name: 'HR-V', kind: 'car', make: 'Honda', model: 'HR-V', year: 2021, color: '#1e3a8a', purchaseDate: '2021-04-30', purchaseOdometer: 0, revisionEveryKm: 10000, revisionEveryMonths: 12, odometerLog: [{ date: '2026-11-01', km: 70000 }] }],
  vehicleExpenses: [{ id: 've1', vehicleId: 'v1', date: '2026-11-20', type: 'bateria', title: 'Bateria', amount: 65000, status: 'done', linkedEntryId: 'e1' }],
  caixinhas: [{ id: 'cx1', name: 'Nubank · jan/27', color: '#8b5cf6', cardId: 'card-nubank', createdAt: '2026-12-01', movements: [{ id: 'm1', type: 'deposit', date: '2026-12-02', amount: 50000 }] }],
  projects: [{ id: 'pj1', name: 'House', color: '#2563eb', createdAt: '2026-12-01', sources: [], stages: [], notes: [], lists: [], links: [], files: [] }],
  foreignWallets: [{ id: 'fxw-1', name: 'Card UA', color: '#0891b2', currency: 'UAH', openingBalance: -1000000, openingDate: '2026-12-01', monthlyRate: 3, topUps: [{ id: 'tu1', date: '2026-12-05', amount: 5000 }] }],
};

describe('export → import round trip', () => {
  it('every persisted store survives JSON serialization and validation unchanged', () => {
    const file = JSON.parse(JSON.stringify(buildExportPayload(sections)));
    expect(file.version).toBe(2);
    const result = validateImport(file);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data).toEqual(sections);
  });
});

describe('old (v1) export files', () => {
  it('a file with only entries, monthConfigs and savings imports; the missing stores stay undefined (= left as they are)', () => {
    const old = {
      entries: sections.entries,
      monthConfigs: sections.monthConfigs,
      savingGoals: sections.savingGoals,
      monthlySavings: sections.monthlySavings,
      exportedAt: '2026-06-01T12:00:00.000Z',
      version: 1,
    };
    const result = validateImport(old);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.entries).toEqual(sections.entries);
    expect(result.data.savingGoals).toEqual(sections.savingGoals);
    for (const key of ['categories', 'subcategories', 'templates', 'installmentPlans', 'creditCards', 'investmentSavings', 'skippedTaxMonths', 'dismissedSuggestions'] as const) {
      expect(result.data[key]).toBeUndefined();
    }
  });

  it('v1 categories/subcategories/templates (exported but never imported before) are now imported too', () => {
    const v1 = { ...buildExportPayload(sections), version: 1 };
    const result = validateImport(JSON.parse(JSON.stringify(v1)));
    expect(result.ok && result.data.categories).toEqual(sections.categories);
  });
});

describe('invalid files are rejected with a PT-BR message', () => {
  const base = { entries: sections.entries, monthConfigs: sections.monthConfigs };
  it.each([
    ['null', null],
    ['an array', []],
    ['a string', 'oi'],
    ['an unrelated JSON object', { foo: 1 }],
    ['entries not an array', { ...base, entries: {} }],
    ['monthConfigs missing', { entries: sections.entries }],
    ['an entry without an id', { ...base, entries: [{ ...sections.entries[0], id: undefined }] }],
    ['an entry with month 13', { ...base, entries: [{ ...sections.entries[0], month: 13 }] }],
    ['an entry with a string amount', { ...base, entries: [{ ...sections.entries[0], plannedAmount: '150' }] }],
    ['a monthConfig without plannedSalary', { ...base, monthConfigs: [{ year: 2026, month: 1 }] }],
    ['categories not an array', { ...base, categories: 'x' }],
    ['a template without recurringMonths', { ...base, templates: [{ ...sections.templates[0], recurringMonths: undefined }] }],
    ['a credit card without a name', { ...base, creditCards: [{ id: 'x', color: '#000' }] }],
    ['a newer, unknown export version', { ...base, version: 99 }],
  ])('%s', (_label, json) => {
    const result = validateImport(json);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toMatch(/arquivo|inválid|versão/i);
  });

  it('names the offending item in the message', () => {
    const result = validateImport({ ...base, entries: [sections.entries[0], { ...sections.entries[0], name: 5 }] });
    expect(result.ok ? '' : result.error).toContain('lançamento #2');
  });
});

describe('describeImport', () => {
  it('lists what will be replaced and what is kept, in PT-BR', () => {
    const result = validateImport({ entries: sections.entries, monthConfigs: sections.monthConfigs });
    if (!result.ok) throw new Error(result.error);
    const text = describeImport(result.data);
    expect(text).toContain('1 lançamento');
    expect(text).toMatch(/mantid/i);
  });

  it('speaks English when the person chose English', () => {
    setLang('en');
    const result = validateImport({ entries: sections.entries, monthConfigs: sections.monthConfigs });
    if (!result.ok) throw new Error(result.error);
    const text = describeImport(result.data);
    expect(text).toContain('REPLACE the current data with: 1 entry, 1 salary month');
    expect(text).toContain('kept as they are: categories');
    const bad = validateImport({ ...result.data, entries: [{ ...sections.entries[0], name: 5 }] });
    expect(bad.ok ? '' : bad.error).toBe('Invalid file: entry #1 is malformed (field "name").');
    setLang('pt');
  });
});
