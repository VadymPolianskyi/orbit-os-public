// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { useSavingsStore, netOfMovements, dropManualConfirmations } from './savingsStore';
import { savingsRealizedOrPlanned } from '../selectors/monthSelectors';
import type { MonthlySaving } from '../types';

const R = (reais: number) => Math.round(reais * 100);
const Y = 2026;
const M = 9;
const GOAL = 'goal-reserva';

const row = () => useSavingsStore.getState().monthlySavings.find((s) => s.goalId === GOAL) as MonthlySaving;

beforeEach(() => {
  useSavingsStore.setState(useSavingsStore.getInitialState(), true);
  localStorage.clear();
});

describe('netOfMovements', () => {
  it('subtracts withdrawals from deposits', () => {
    expect(
      netOfMovements([
        { id: '1', date: '2026-09-02', amount: R(1000), type: 'deposit' },
        { id: '2', date: '2026-09-20', amount: R(300), type: 'withdrawal' },
      ])
    ).toBe(R(700));
  });
});

describe('logging savings movements', () => {
  it('creates the month row on the first movement and derives actualAmount from it', () => {
    useSavingsStore.getState().addSavingMovement(Y, M, GOAL, { date: '2026-09-05', amount: R(1500), type: 'deposit' });

    expect(row().movements).toHaveLength(1);
    expect(row().actualAmount).toBe(R(1500));
    expect(row().isPaid).toBe(true);
    expect(row().plannedAmount).toBe(0);
  });

  it('nets a withdrawal back out of the month total', () => {
    const { addSavingMovement } = useSavingsStore.getState();
    addSavingMovement(Y, M, GOAL, { date: '2026-09-05', amount: R(2000), type: 'deposit' });
    addSavingMovement(Y, M, GOAL, { date: '2026-09-18', amount: R(750), type: 'withdrawal', comment: 'emergência' });

    expect(row().actualAmount).toBe(R(1250));
    expect(row().movements?.[1].comment).toBe('emergência');
  });

  it('lets a month go negative when more came out than went in', () => {
    const { addSavingMovement } = useSavingsStore.getState();
    addSavingMovement(Y, M, GOAL, { date: '2026-09-05', amount: R(200), type: 'deposit' });
    addSavingMovement(Y, M, GOAL, { date: '2026-09-25', amount: R(900), type: 'withdrawal' });

    expect(row().actualAmount).toBe(R(-700));
    // Still "paid" — something genuinely happened, and Resto has to see it.
    expect(row().isPaid).toBe(true);
    expect(savingsRealizedOrPlanned([row()])).toBe(R(-700));
  });

  it('folds a pre-existing ✓-toggled amount into a synthetic first deposit', () => {
    // The old quick path: tick the circle, actualAmount snapshots plannedAmount.
    // The ✓ toggle is gone, but an older backup can still carry such a row.
    useSavingsStore.getState().setSaving(Y, M, GOAL, { plannedAmount: R(1000), isPaid: true, actualAmount: R(1000) });

    useSavingsStore.getState().addSavingMovement(Y, M, GOAL, { date: '2026-09-20', amount: R(400), type: 'withdrawal' });

    // The R$1.000 that was only ever a snapshot is now an itemized deposit,
    // so it isn't silently dropped once movements own the sum.
    expect(row().movements).toHaveLength(2);
    expect(row().movements?.[0]).toMatchObject({ amount: R(1000), type: 'deposit', date: '2026-09-01' });
    expect(row().actualAmount).toBe(R(600));
  });

  it('stops the planned amount from dragging actualAmount once movements exist', () => {
    const { addSavingMovement, setSaving } = useSavingsStore.getState();
    addSavingMovement(Y, M, GOAL, { date: '2026-09-05', amount: R(500), type: 'deposit' });

    setSaving(Y, M, GOAL, { plannedAmount: R(9999) });

    expect(row().plannedAmount).toBe(R(9999));
    expect(row().actualAmount).toBe(R(500)); // the log still owns this
  });

  it('recalculates on delete, and reverts to unpaid when the last one goes', () => {
    const { addSavingMovement, deleteSavingMovement } = useSavingsStore.getState();
    const first = addSavingMovement(Y, M, GOAL, { date: '2026-09-05', amount: R(800), type: 'deposit' });
    const second = addSavingMovement(Y, M, GOAL, { date: '2026-09-15', amount: R(300), type: 'withdrawal' });

    deleteSavingMovement(Y, M, GOAL, second.id);
    expect(row().actualAmount).toBe(R(800));
    expect(row().isPaid).toBe(true);

    deleteSavingMovement(Y, M, GOAL, first.id);
    expect(row().movements).toEqual([]);
    expect(row().actualAmount).toBeUndefined();
    expect(row().isPaid).toBe(false);
    // Back to a plan-only row: the forward-looking total falls back to planned.
    expect(savingsRealizedOrPlanned([row()])).toBe(row().plannedAmount);
  });

  it('keeps each goal and month independent', () => {
    const { addSavingMovement } = useSavingsStore.getState();
    addSavingMovement(Y, M, GOAL, { date: '2026-09-05', amount: R(100), type: 'deposit' });
    addSavingMovement(Y, M, 'goal-viagem', { date: '2026-09-06', amount: R(250), type: 'deposit' });
    addSavingMovement(Y, 10, GOAL, { date: '2026-10-02', amount: R(400), type: 'deposit' });

    const all = useSavingsStore.getState().monthlySavings;
    expect(all.find((s) => s.goalId === GOAL && s.month === 9)?.actualAmount).toBe(R(100));
    expect(all.find((s) => s.goalId === 'goal-viagem' && s.month === 9)?.actualAmount).toBe(R(250));
    expect(all.find((s) => s.goalId === GOAL && s.month === 10)?.actualAmount).toBe(R(400));
  });
});

describe('dropManualConfirmations (savingsStore v4)', () => {
  const ticked = (goalId: string, over: Partial<MonthlySaving> = {}): MonthlySaving => ({
    id: `row-${goalId}`, year: Y, month: M, goalId, plannedAmount: R(500), isPaid: true, actualAmount: R(500), ...over,
  });
  const wallets = [
    { id: 'w-linked', name: 'Nubank', color: '#000', linkedWalletIds: ['inv-1'] },
    { id: 'w-manual', name: 'Cofre', color: '#000' },
  ];

  it('drops a hand tick on a connected wallet — the sync is the record', () => {
    const [out] = dropManualConfirmations([ticked('w-linked')], wallets);
    expect(out.isPaid).toBe(false);
    expect(out.actualAmount).toBeUndefined();
    expect(out.plannedAmount).toBe(R(500)); // the plan survives
  });

  it('keeps a hand tick on an unconnected wallet as a logged deposit', () => {
    const [out] = dropManualConfirmations([ticked('w-manual')], wallets);
    expect(out.movements).toEqual([expect.objectContaining({ amount: R(500), type: 'deposit', date: '2026-09-01' })]);
    expect(out.actualAmount).toBe(R(500));
  });

  it('leaves logged rows and plain plans alone', () => {
    const logged = ticked('w-linked', { movements: [{ id: 'm', date: '2026-09-02', amount: R(10), type: 'deposit' }] });
    const plan = ticked('w-manual', { isPaid: false, actualAmount: undefined });
    expect(dropManualConfirmations([logged, plan], wallets)).toEqual([logged, plan]);
  });
});

describe('setGoalHiddenInYear', () => {
  it('hides a wallet in one year only, and shows it again', () => {
    const { setGoalHiddenInYear } = useSavingsStore.getState();
    const goal = () => useSavingsStore.getState().goals.find((g) => g.id === GOAL)!;

    setGoalHiddenInYear(GOAL, 2026, true);
    setGoalHiddenInYear(GOAL, 2025, true);
    expect(goal().hiddenYears).toEqual([2025, 2026]);

    setGoalHiddenInYear(GOAL, 2026, false);
    setGoalHiddenInYear(GOAL, 2025, false);
    expect(goal().hiddenYears).toBeUndefined();
  });
});
