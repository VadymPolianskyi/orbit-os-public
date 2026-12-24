// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { snapshotStores, applyImport } from './backup';
import { buildExportPayload, validateImport } from '../utils/exportImport';
import { useFinancialStore } from './financialStore';
import { useCategoryStore } from './categoryStore';
import { useTemplateStore } from './templateStore';
import { useSavingsStore } from './savingsStore';
import { useInstallmentStore } from './installmentStore';
import { useCreditCardStore } from './creditCardStore';
import { useInvestmentSavingsStore } from './investmentSavingsStore';
import { useSuggestionStore } from './suggestionStore';
import { useShoppingStore } from './shoppingStore';
import { useCaixinhaStore } from './caixinhaStore';
import { useVehicleStore } from './vehicleStore';

const stores = [
  useFinancialStore, useCategoryStore, useTemplateStore, useSavingsStore,
  useInstallmentStore, useCreditCardStore, useInvestmentSavingsStore, useSuggestionStore, useShoppingStore, useVehicleStore, useCaixinhaStore,
] as const;

beforeEach(() => {
  localStorage.clear();
  for (const s of stores) (s as { setState: (x: unknown, r: true) => void; getInitialState: () => unknown }).setState(s.getInitialState(), true);
});

const fileFrom = () => JSON.parse(JSON.stringify(buildExportPayload(snapshotStores())));

describe('full backup round trip through the stores', () => {
  it('restores every store, including the ones v1 never imported', () => {
    useFinancialStore.getState().addEntry({ year: 2026, month: 9, categoryId: 'cat-casa', name: 'Luz', plannedAmount: 100, isPaid: false, addedBy: 'joyce' });
    useFinancialStore.setState({ skippedTaxMonths: { 2026: [3] }, monthConfigs: [{ year: 2999, month: 1, plannedSalary: 1_500_000, plannedSalaryUSD: 300_000, plannedRate: 5 }] });
    useFinancialStore.getState().addWalletEarning({ person: 'joyce', date: '2026-12-01', amount: 12_000, note: 'Roupas' });
    useInvestmentSavingsStore.getState().setUsdRate({ brlPerUsd: 5.4, asOf: '2026-12-01T10:00:00.000Z' });
    useCategoryStore.getState().addCategory({ name: 'Pets', color: '#123' });
    useCategoryStore.getState().setCategoryLimit({ categoryId: 'cat-casa', month: '2026-12', amount: 500000 });
    useTemplateStore.setState({ templates: [{ id: 't', categoryId: 'cat-casa', name: 'Net', plannedAmount: 1, isRecurring: true, recurringMonths: [], recurringYears: [] }] });
    useInstallmentStore.setState({ plans: [{ id: 'p', name: 'Sofá', categoryId: 'cat-casa', totalAmount: 2, monthlyAmount: 1, startYear: 2026, startMonth: 1, numberOfMonths: 2, color: '#000' }] });
    useCreditCardStore.getState().addCard({ name: 'Nubank', color: '#8b5cf6' });
    useSuggestionStore.getState().dismissSuggestion('mercado::c1');
    useShoppingStore.getState().addItem({ name: 'Aspirador', categoryId: 'cat-casa', estimate: 45000, priority: 'need' });
    const vid = useVehicleStore.getState().addVehicle({ name: 'HR-V', kind: 'car', make: 'Honda', model: 'HR-V', year: 2021, color: '#1e3a8a', purchaseDate: '2021-04-30', purchaseOdometer: 0, revisionEveryKm: 10000, revisionEveryMonths: 12, odometerLog: [] });
    useVehicleStore.getState().addExpense({ vehicleId: vid, date: '2026-11-20', type: 'bateria', title: 'Bateria', amount: 65000, status: 'done' });
    const cx = useCaixinhaStore.getState().addCaixinha({ name: 'Nubank · jan/27', color: '#8b5cf6', cardId: 'card-nubank' });
    useCaixinhaStore.getState().addMovement(cx, { type: 'deposit', date: '2026-12-02', amount: 50000 });
    const before = snapshotStores();
    expect(before.caixinhas).toHaveLength(1);
    expect(before.categoryLimits).toHaveLength(1);
    const file = fileFrom();

    for (const s of stores) (s as { setState: (x: unknown, r: true) => void; getInitialState: () => unknown }).setState(s.getInitialState(), true);
    const result = validateImport(file);
    if (!result.ok) throw new Error(result.error);
    applyImport(result.data);

    expect(snapshotStores()).toEqual(before);
    expect(useFinancialStore.getState().walletEarnings).toHaveLength(1);
    expect(useFinancialStore.getState().getMonthConfig(2999, 1)?.plannedSalaryUSD).toBe(300_000);
    expect(useInvestmentSavingsStore.getState().usdRate?.brlPerUsd).toBe(5.4);
  });

  it('an older backup with one dollar salary for every month: its months get it as their own', () => {
    const result = validateImport({ version: 2, entries: [], monthConfigs: [{ year: 2999, month: 1, plannedSalary: 1 }], salaryUSD: 300_000 });
    if (!result.ok) throw new Error(result.error);
    applyImport(result.data);
    expect(useFinancialStore.getState().getMonthConfig(2999, 1)?.plannedSalaryUSD).toBe(300_000);
  });

  it('refuses a malformed dollar salary', () => {
    expect(validateImport({ version: 2, entries: [], monthConfigs: [], salaryUSD: -1 }).ok).toBe(false);
  });

  it('a backup from before accounts: hand-added spendings become the owner\'s, generated ones stay without author, attributed ones keep theirs', () => {
    const result = validateImport({
      version: 2,
      entries: [
        { id: 'old', year: 2026, month: 3, categoryId: 'c', name: 'Mercado', plannedAmount: 1, isPaid: true },
        { id: 'tpl', year: 2026, month: 3, categoryId: 'c', name: 'Net', plannedAmount: 1, isPaid: false, templateId: 't1' },
        { id: 'j', year: 2026, month: 3, categoryId: 'c', name: 'Farmácia', plannedAmount: 1, isPaid: true, addedBy: 'joyce' },
      ],
      monthConfigs: [],
    });
    if (!result.ok) throw new Error(result.error);
    applyImport(result.data);
    const byId = Object.fromEntries(useFinancialStore.getState().entries.map((e) => [e.id, e.addedBy]));
    expect(byId).toEqual({ old: 'vadym', tpl: undefined, j: 'joyce' });
  });

  it('an old file only replaces entries/monthConfigs/savings; categories, cards, templates… stay as they are', () => {
    useCreditCardStore.getState().addCard({ name: 'Nubank', color: '#8b5cf6' });
    useShoppingStore.getState().addItem({ name: 'Aspirador', categoryId: 'cat-casa', estimate: 45000, priority: 'need' });
    const catsBefore = useCategoryStore.getState().categories;
    useFinancialStore.getState().addEntry({ year: 2026, month: 1, categoryId: 'x', name: 'será substituído', plannedAmount: 1, isPaid: false });

    const result = validateImport({ entries: [], monthConfigs: [], savingGoals: [], monthlySavings: [], version: 1 });
    if (!result.ok) throw new Error(result.error);
    applyImport(result.data);

    expect(useFinancialStore.getState().entries).toEqual([]);
    expect(useSavingsStore.getState().goals).toEqual([]);
    expect(useCreditCardStore.getState().cards).toHaveLength(1);
    expect(useShoppingStore.getState().items).toHaveLength(1);
    expect(useCategoryStore.getState().categories).toBe(catsBefore);
  });
});

describe('restoring a backup that carries stray "Aluguel/Financ." rows', () => {
  it('repairs them after the import, since the boot repair has already run by then', () => {
    // An old backup is a snapshot of whatever state it was taken in — including
    // copies of Aluguel/Financ. under other categories. The boot repair runs once
    // at startup, long before this import, so applyImport has to run it again.
    const alim = 'cat-alim';
    useCategoryStore.setState({
      categories: [
        { id: 'cat-casa', name: 'Casa', color: '#000', icon: '🏠' },
        { id: alim, name: 'Alimentação', color: '#000', icon: '🛒' },
      ],
      subcategories: [
        { id: 'sub-aluguel', categoryId: 'cat-casa', name: 'Aluguel/Financ.' },
        { id: 'stray', categoryId: alim, name: 'Aluguel/Financ.' },
        { id: 'super', categoryId: alim, name: 'Supermercado' },
      ],
    });
    useFinancialStore.getState().addEntry({ year: 2026, month: 9, categoryId: alim, subcategoryId: 'stray', name: 'Mercado', plannedAmount: 700, isPaid: true });
    const file = fileFrom();

    for (const s of stores) (s as { setState: (x: unknown, r: true) => void; getInitialState: () => unknown }).setState(s.getInitialState(), true);
    const result = validateImport(file);
    if (!result.ok) throw new Error(result.error);
    applyImport(result.data);

    const subs = useCategoryStore.getState().subcategories;
    expect(subs.filter((s) => s.categoryId === alim).map((s) => s.id)).toEqual(['super']);
    expect(subs.filter((s) => s.categoryId === 'cat-casa').map((s) => s.id)).toEqual(['sub-aluguel']);
    // The lançamento keeps its category and amount; only the stray label goes.
    expect(useFinancialStore.getState().entries[0]).toMatchObject({ categoryId: alim, subcategoryId: undefined, plannedAmount: 700 });
  });
});

describe('restoring a backup whose store held two rows with one id', () => {
  it('gives the later row a fresh id so the pickers cannot misrender', () => {
    useCategoryStore.setState({
      categories: [{ id: 'cat-casa', name: 'Casa', color: '#000', icon: '🏠' }],
      subcategories: [
        { id: 'sub-aluguel', categoryId: 'cat-casa', name: 'Aluguel/Financ.' },
        { id: 'sub-aluguel', categoryId: 'cat-casa', name: 'Aluguel' },
      ],
    });
    const file = fileFrom();
    for (const s of stores) (s as { setState: (x: unknown, r: true) => void; getInitialState: () => unknown }).setState(s.getInitialState(), true);
    const result = validateImport(file);
    if (!result.ok) throw new Error(result.error);
    applyImport(result.data);

    const subs = useCategoryStore.getState().subcategories;
    expect(subs.map((s) => s.name)).toEqual(['Aluguel/Financ.', 'Aluguel']);
    expect(subs[0].id).toBe('sub-aluguel');
    expect(new Set(subs.map((s) => s.id)).size).toBe(2);
  });
});
