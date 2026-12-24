// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { useFinancialStore } from './financialStore';
import { useSavingsStore } from './savingsStore';
import { useInstallmentStore } from './installmentStore';
import { useCreditCardStore } from './creditCardStore';
import { useInvestmentSavingsStore } from './investmentSavingsStore';
import { useSuggestionStore } from './suggestionStore';
import { useShoppingStore } from './shoppingStore';
import { useVehicleStore } from './vehicleStore';
import { useCaixinhaStore } from './caixinhaStore';

// Stores that got an explicit `version: 1` + identity `migrate` purely as a hook for
// future schema changes. Keys and state shapes must stay exactly as they were.
const stores = [
  {
    key: 'finance-installments',
    store: useInstallmentStore,
    state: { plans: [{ id: 'p1', name: 'Sofá', categoryId: 'c1', totalAmount: 400, monthlyAmount: 100, startYear: 2026, startMonth: 9, numberOfMonths: 4, color: '#000' }] },
  },
  { key: 'finance-credit-cards', store: useCreditCardStore, state: { cards: [{ id: 'cc1', name: 'Nubank', color: '#8b5cf6' }] } },
  {
    key: 'finance-investment-savings',
    store: useInvestmentSavingsStore,
    state: { months: {}, wallets: [{ id: 'w1', name: 'Caixinha' }], lastSyncedAt: '2026-09-01T00:00:00.000Z' },
  },
  { key: 'finance-suggestions', store: useSuggestionStore, state: { dismissedSignatures: ['mercado::c1'] } },
  {
    key: 'finance-shopping',
    store: useShoppingStore,
    state: { items: [{ id: 'si1', name: 'Aspirador', categoryId: 'c1', estimate: 45000, priority: 'need', createdAt: '2026-11-01', status: 'open' }] },
  },
  {
    key: 'finance-vehicles',
    store: useVehicleStore,
    state: {
      vehicles: [{ id: 'v1', name: 'HR-V', kind: 'car', make: 'Honda', model: 'HR-V', year: 2021, color: '#1e3a8a', purchaseDate: '2021-04-30', purchaseOdometer: 0, revisionEveryKm: 10000, revisionEveryMonths: 12, odometerLog: [] }],
      expenses: [{ id: 've1', vehicleId: 'v1', date: '2026-05-08', type: 'revisao', title: 'Revisão', amount: 337772, odometer: 60000, status: 'done' }],
    },
  },
] as const;

beforeEach(() => localStorage.clear());

describe.each(stores)('$key persist options', ({ key, store, state }) => {
  const options = () => store.persist.getOptions();

  it('keeps its storage key and declares version 1 with a migrate hook', () => {
    expect(options().name).toBe(key);
    expect(options().version).toBe(1);
    expect(typeof options().migrate).toBe('function');
  });

  it('migrate passes a v0 state through unchanged', () => {
    const copy = JSON.parse(JSON.stringify(state));
    expect(options().migrate!(copy, 0)).toEqual(state);
  });

  it('a pre-existing unversioned (v0) payload still hydrates and is re-saved as v1', async () => {
    localStorage.setItem(key, JSON.stringify({ state, version: 0 }));
    await store.persist.rehydrate();
    const current = store.getState() as unknown as Record<string, unknown>;
    for (const [field, value] of Object.entries(state)) expect(current[field]).toEqual(value);
    expect(JSON.parse(localStorage.getItem(key)!).version).toBe(1);
  });
});

// finance-entries is on v3. v3: each month has its own salary in dollars. v2: `addedBy` (who added a spending). Every hand-added entry from
// before accounts existed is the owner's; generated ones (templates, parcelas, tax
// forecasts) carry no author.
describe('finance-entries persist options (v3)', () => {
  const options = () => useFinancialStore.persist.getOptions();
  const v1 = {
    entries: [
      { id: 'e1', year: 2026, month: 9, categoryId: 'c1', name: 'Luz', plannedAmount: 100, isPaid: false },
      { id: 'e2', year: 2026, month: 9, categoryId: 'c1', name: 'Net', plannedAmount: 100, isPaid: false, templateId: 't' },
      { id: 'e3', year: 2026, month: 9, categoryId: 'c1', name: 'Parcela', plannedAmount: 100, isPaid: false, installmentPlanId: 'p' },
      { id: 'e4', year: 2026, month: 9, categoryId: 'c1', name: 'Receita Federal', plannedAmount: 100, isPaid: false, isTaxPrediction: true },
    ],
    monthConfigs: [{ year: 2026, month: 9, plannedSalary: 1000 }],
    skippedTaxMonths: { 2026: [7] },
  };

  it('keeps its storage key and is on version 3', () => {
    expect(options().name).toBe('finance-entries');
    expect(options().version).toBe(3);
  });

  it('v1 → v2 marks hand-added entries as the owner\'s and leaves the rest alone', () => {
    const migrated = options().migrate!(JSON.parse(JSON.stringify(v1)), 1) as typeof v1;
    expect(migrated.entries.map((e) => (e as { addedBy?: string }).addedBy)).toEqual(['vadym', undefined, undefined, undefined]);
    expect(migrated.monthConfigs).toEqual(v1.monthConfigs);
    expect(migrated.skippedTaxMonths).toEqual(v1.skippedTaxMonths);
  });

  it('a v1 payload in storage hydrates with authors and is re-saved as v3', async () => {
    localStorage.setItem('finance-entries', JSON.stringify({ state: v1, version: 1 }));
    await useFinancialStore.persist.rehydrate();
    expect(useFinancialStore.getState().entries[0].addedBy).toBe('vadym');
    expect(JSON.parse(localStorage.getItem('finance-entries')!).version).toBe(3);
  });

  it('v2 → v3 hands the single dollar salary to its months, keeping what a month already had', () => {
    const own = { year: 2999, month: 1, plannedSalary: 4_000_000, plannedSalaryUSD: 800_000, plannedRate: 5 };
    const v2 = { ...v1, salaryUSD: 900_000, monthConfigs: [...v1.monthConfigs, own, { year: 2999, month: 2, plannedSalary: 1 }] };
    const migrated = options().migrate!(JSON.parse(JSON.stringify(v2)), 2) as typeof v2;
    expect(migrated).not.toHaveProperty('salaryUSD');
    expect(migrated.monthConfigs[0]).toEqual(v1.monthConfigs[0]);
    expect(migrated.monthConfigs[1]).toEqual(own);
    expect(migrated.monthConfigs[2]).toMatchObject({ plannedSalaryUSD: 900_000 });
  });

  it('a v2 payload is left exactly as it is (Joyce\'s entries stay hers)', () => {
    const v2 = { ...v1, entries: [{ ...v1.entries[0], addedBy: 'joyce' }] };
    expect(options().migrate!(JSON.parse(JSON.stringify(v2)), 2)).toEqual(v2);
  });
});

// finance-savings is on v4. v2 turned one wallet per goal into a list; v3 split the
// two concepts apart — a row in `goals` is now a savings wallet, and the target it
// used to carry became a standalone SavingsTarget. v4 resolves hand-ticked ✓ rows
// (dropManualConfirmations — covered in savingMovements.store.test.ts).
describe('finance-caixinhas persist migrations', () => {
  beforeEach(() => localStorage.clear());

  it('declares version 2', () => {
    expect(useCaixinhaStore.persist.getOptions().name).toBe('finance-caixinhas');
    expect(useCaixinhaStore.persist.getOptions().version).toBe(2);
  });

  it("v1 → v2 drops the pay month and reserves that caixinha's deposits for it", async () => {
    localStorage.setItem('finance-caixinhas', JSON.stringify({ version: 1, state: { caixinhas: [
      { id: 'cx1', name: 'Nubank · jan/27', color: '#8b5cf6', cardId: 'card-nubank', payYear: 2027, payMonth: 1, createdAt: '2026-12-01',
        movements: [{ id: 'm1', type: 'deposit', date: '2026-12-02', amount: 50000 }] },
    ] } }));
    await useCaixinhaStore.persist.rehydrate();
    const [c] = useCaixinhaStore.getState().caixinhas;
    expect(c).not.toHaveProperty('payYear');
    expect(c.movements[0]).toMatchObject({ amount: 50000, faturaYm: '2027-01' });
    expect(JSON.parse(localStorage.getItem('finance-caixinhas')!).version).toBe(2);
  });
});

describe('finance-savings persist migrations', () => {
  const monthlySavings = [{ id: 'ms1', year: 2026, month: 9, goalId: 'g1', plannedAmount: 500, isPaid: false }];

  it('declares version 5', () => {
    expect(useSavingsStore.persist.getOptions().name).toBe('finance-savings');
    expect(useSavingsStore.persist.getOptions().version).toBe(5);
  });

  it('turns a v1 single linkedWalletId into a one-element linkedWalletIds', async () => {
    localStorage.setItem(
      'finance-savings',
      JSON.stringify({
        version: 1,
        state: {
          goals: [
            { id: 'g1', name: 'Reserva', color: '#fff', linkedWalletId: 'w-nubank', targetAmount: 5000 },
            { id: 'g2', name: 'Viagem', color: '#000' },
          ],
          monthlySavings,
        },
      })
    );
    await useSavingsStore.persist.rehydrate();

    const { goals, targets } = useSavingsStore.getState();
    // the wallet keeps its Investment link, now as a list…
    expect(goals[0]).toEqual({ id: 'g1', name: 'Reserva', color: '#fff', linkedWalletIds: ['w-nubank'] });
    // A wallet that never had a link stays exactly as it was — no empty array.
    expect(goals[1]).toEqual({ id: 'g2', name: 'Viagem', color: '#000' });
    // …and the target amount it used to carry is now a real goal funded by it.
    expect(targets).toHaveLength(1);
    expect(targets[0]).toMatchObject({ name: 'Reserva', color: '#fff', targetAmount: 5000, walletIds: ['g1'] });
    expect(useSavingsStore.getState().monthlySavings).toEqual(monthlySavings);
    expect(JSON.parse(localStorage.getItem('finance-savings')!).version).toBe(5);
  });

  it('v4 → v5 starts the savings period at May 2026 for existing data', async () => {
    localStorage.setItem(
      'finance-savings',
      JSON.stringify({ version: 4, state: { goals: [], monthlySavings: [], targets: [] } })
    );
    await useSavingsStore.persist.rehydrate();
    expect(useSavingsStore.getState().statsStart).toBe('2026-05');
  });

  it('v4 → v5 keeps a period the state already has', async () => {
    localStorage.setItem(
      'finance-savings',
      JSON.stringify({ version: 4, state: { goals: [], monthlySavings: [], targets: [], statsStart: null } })
    );
    await useSavingsStore.persist.rehydrate();
    expect(useSavingsStore.getState().statsStart).toBeNull();
  });

  it('v3 → v4 drops a hand tick on a connected wallet and keeps the plan', async () => {
    localStorage.setItem(
      'finance-savings',
      JSON.stringify({
        version: 3,
        state: {
          goals: [{ id: 'g1', name: 'Reserva', color: '#fff', linkedWalletIds: ['w-nubank'] }],
          monthlySavings: [{ ...monthlySavings[0], isPaid: true, actualAmount: 500 }],
          targets: [],
        },
      })
    );
    await useSavingsStore.persist.rehydrate();
    expect(useSavingsStore.getState().monthlySavings[0]).toMatchObject({ plannedAmount: 500, isPaid: false });
    expect(useSavingsStore.getState().monthlySavings[0].actualAmount).toBeUndefined();
  });

  it('v2 → v3 leaves a wallet with no target amount out of `targets`', async () => {
    localStorage.setItem('finance-savings', JSON.stringify({
      version: 2,
      state: { goals: [{ id: 'g1', name: 'Reserva', color: '#fff', linkedWalletIds: ['w-xp'] }], monthlySavings },
    }));
    await useSavingsStore.persist.rehydrate();

    expect(useSavingsStore.getState().targets).toEqual([]);
    expect(useSavingsStore.getState().goals[0].linkedWalletIds).toEqual(['w-xp']);
  });

  it('leaves an already-migrated v3 payload untouched', async () => {
    const goals = [{ id: 'g1', name: 'Investimentos', color: '#10b981', linkedWalletIds: ['w-xp', 'w-nubank'] }];
    const targets = [{ id: 't1', name: '50k', color: '#10b981', targetAmount: 5000000, walletIds: ['g1'] }];
    localStorage.setItem('finance-savings', JSON.stringify({ version: 3, state: { goals, monthlySavings, targets } }));
    await useSavingsStore.persist.rehydrate();
    expect(useSavingsStore.getState().goals).toEqual(goals);
    expect(useSavingsStore.getState().targets).toEqual(targets);
  });
});
