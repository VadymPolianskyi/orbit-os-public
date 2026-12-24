import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { guardedStorage } from '../utils/guardedStorage';
import { nanoid } from './nanoid';
import { timeFor } from '../utils/entryTime';
import type { SavingGoal, MonthlySaving, SavingMovement, SavingsTarget } from '../types';

/** Deposits minus withdrawals — the one place the sign convention lives. */
export function netOfMovements(movements: SavingMovement[]): number {
  return movements.reduce((sum, m) => sum + (m.type === 'withdrawal' ? -m.amount : m.amount), 0);
}

/**
 * Shapes only the migration still sees: `linkedWalletId` (one wallet per row,
 * pre-v2) and `targetAmount` (the target lived on the row itself, pre-v3).
 */
type LegacyGoal = SavingGoal & { linkedWalletId?: string; targetAmount?: number };

/**
 * The ✓ toggle that marked a month "saved" by hand is gone — a month counts as
 * saved only by what actually happened: the Investment sync for a connected
 * wallet, or the movement log. A hand-ticked row (isPaid, no log) is resolved
 * here, once:
 * - connected wallet → the tick is dropped; the sync is the record, and a tick
 *   that stayed green after the money was taken back out was the whole problem.
 * - unconnected wallet → the ticked amount is kept as a logged deposit, since
 *   there is no other record of it and it can now be edited or deleted.
 * Rows with a log, and plain plans, pass through untouched.
 */
export function dropManualConfirmations(savings: MonthlySaving[], goals: SavingGoal[]): MonthlySaving[] {
  const connected = new Set(goals.filter((g) => (g.linkedWalletIds ?? []).length > 0).map((g) => g.id));
  return savings.map((row) => {
    if (!row.isPaid || row.movements?.length) return row;
    const amount = row.actualAmount ?? row.plannedAmount;
    if (connected.has(row.goalId) || amount === 0) {
      return { ...row, isPaid: false, actualAmount: undefined };
    }
    const movements: SavingMovement[] = [{
      id: nanoid(),
      date: `${row.year}-${String(row.month).padStart(2, '0')}-01`,
      amount: Math.abs(amount),
      type: amount < 0 ? 'withdrawal' : 'deposit',
      // i18n-ignore: stored data (a note/name saved in the shared document), not UI text
      comment: 'Registrado antes do histórico',
    }];
    return { ...row, movements, actualAmount: amount, isPaid: true };
  });
}

const SEED_GOALS: SavingGoal[] = [
  { id: 'goal-invest', name: 'Investimentos', color: '#10b981' },
  { id: 'goal-reserva', name: 'Reserva', color: '#3b82f6' },
  { id: 'goal-viagem', name: 'Viagens', color: '#f59e0b' },
];

interface SavingsState {
  /** Savings wallets — the Poupança grid's columns. See SavingGoal's doc. */
  goals: SavingGoal[];
  monthlySavings: MonthlySaving[];
  /** Actual goals: target amount + which wallets fund it. */
  targets: SavingsTarget[];
  /**
   * 'YYYY-MM' where the current savings period starts, or null for all of
   * history. Every statistic on Poupança (summary cards, goal progress, the
   * grid's totals) ignores months before it — for a stretch like a wedding,
   * paid out of savings made before any of this was tracked, which would
   * otherwise dominate every average and total. Earlier months stay in the
   * grid, below a divider; nothing is deleted.
   */
  statsStart: string | null;
  setStatsStart: (key: string | null) => void;

  addGoal: (g: Omit<SavingGoal, 'id'>) => string;
  updateGoal: (id: string, g: Partial<SavingGoal>) => void;
  deleteGoal: (id: string) => void;

  addTarget: (t: Omit<SavingsTarget, 'id'>) => string;
  updateTarget: (id: string, t: Partial<SavingsTarget>) => void;
  deleteTarget: (id: string) => void;

  setSaving: (year: number, month: number, goalId: string, data: Partial<Omit<MonthlySaving, 'id' | 'year' | 'month' | 'goalId'>>) => void;
  /** Hide (or show again) a wallet's column in one year's grid. View only — no data changes. */
  setGoalHiddenInYear: (id: string, year: number, hidden: boolean) => void;

  addSavingMovement: (year: number, month: number, goalId: string, movement: Omit<SavingMovement, 'id'>) => SavingMovement;
  deleteSavingMovement: (year: number, month: number, goalId: string, movementId: string) => void;
  getSavingsForMonth: (year: number, month: number) => MonthlySaving[];
  getSavingsForYear: (year: number) => MonthlySaving[];

  importData: (goals: SavingGoal[], savings: MonthlySaving[]) => void;
}

export const useSavingsStore = create<SavingsState>()(
  persist(
    (set, get) => ({
      goals: SEED_GOALS,
      monthlySavings: [],
      targets: [],
      statsStart: null,
      setStatsStart: (key) => set({ statsStart: key }),

      addGoal: (g) => {
        const id = nanoid();
        set((s) => ({ goals: [...s.goals, { ...g, id }] }));
        return id;
      },
      updateGoal: (id, g) =>
        set((s) => ({ goals: s.goals.map((x) => (x.id === id ? { ...x, ...g } : x)) })),
      setGoalHiddenInYear: (id, year, hidden) =>
        set((s) => ({
          goals: s.goals.map((x) => {
            if (x.id !== id) return x;
            const rest = (x.hiddenYears ?? []).filter((y) => y !== year);
            const hiddenYears = hidden ? [...rest, year].sort() : rest;
            return { ...x, hiddenYears: hiddenYears.length ? hiddenYears : undefined };
          }),
        })),
      deleteGoal: (id) =>
        set((s) => ({
          goals: s.goals.filter((x) => x.id !== id),
          monthlySavings: s.monthlySavings.filter((x) => x.goalId !== id),
          // Detach from any goal that counted it, rather than leaving a target
          // pointing at a wallet that no longer exists.
          targets: s.targets.map((t) => ({ ...t, walletIds: t.walletIds.filter((w) => w !== id) })),
        })),

      addTarget: (t) => {
        const id = nanoid();
        set((s) => ({ targets: [...s.targets, { ...t, id }] }));
        return id;
      },
      updateTarget: (id, t) =>
        set((s) => ({ targets: s.targets.map((x) => (x.id === id ? { ...x, ...t } : x)) })),
      // Only the goal goes — the wallets it grouped, and all their history, stay.
      deleteTarget: (id) => set((s) => ({ targets: s.targets.filter((x) => x.id !== id) })),

      setSaving: (year, month, goalId, data) => {
        set((s) => {
          const existing = s.monthlySavings.find(
            (x) => x.year === year && x.month === month && x.goalId === goalId
          );
          if (existing) {
            // Only the plan is edited here. What was actually saved comes from
            // the movement log (or the Investment sync), never from this.
            const merged = { ...existing, ...data };
            return {
              monthlySavings: s.monthlySavings.map((x) =>
                x.id === existing.id ? merged : x
              ),
            };
          }
          return {
            monthlySavings: [
              ...s.monthlySavings,
              { id: nanoid(), year, month, goalId, plannedAmount: 0, isPaid: false, ...data },
            ],
          };
        });
      },

      addSavingMovement: (year, month, goalId, movement) => {
        const created: SavingMovement = { time: timeFor(movement.date), ...movement, id: nanoid() };
        set((s) => {
          const existing = s.monthlySavings.find((x) => x.year === year && x.month === month && x.goalId === goalId);
          const prior = existing?.movements ?? [];
          // An actualAmount set by the old ✓ toggle (e.g. from an older backup)
          // before this month had an itemized log — fold it into a synthetic first deposit so it isn't
          // silently dropped once `movements` becomes the source of the sum.
          // Same trick as MonthConfig.actualSalary ← SalaryReceipt[].
          const legacy: SavingMovement[] =
            prior.length === 0 && existing?.isPaid && (existing.actualAmount ?? 0) !== 0
              ? [{
                  id: nanoid(),
                  date: `${year}-${String(month).padStart(2, '0')}-01`,
                  amount: Math.abs(existing.actualAmount!),
                  type: existing.actualAmount! < 0 ? 'withdrawal' : 'deposit',
                  // i18n-ignore: stored data (a note/name saved in the shared document), not UI text
                  comment: 'Registrado antes do histórico',
                }]
              : [];
          const movements = [...legacy, ...prior, created];
          const patch = { movements, actualAmount: netOfMovements(movements), isPaid: true };

          if (existing) {
            return { monthlySavings: s.monthlySavings.map((x) => (x.id === existing.id ? { ...x, ...patch } : x)) };
          }
          return {
            monthlySavings: [...s.monthlySavings, { id: nanoid(), year, month, goalId, plannedAmount: 0, ...patch }],
          };
        });
        return created;
      },

      deleteSavingMovement: (year, month, goalId, movementId) => {
        set((s) => ({
          monthlySavings: s.monthlySavings.map((x) => {
            if (x.year !== year || x.month !== month || x.goalId !== goalId) return x;
            const movements = (x.movements ?? []).filter((m) => m.id !== movementId);
            // Removing the last movement leaves nothing recorded — back to an
            // unpaid row with only a plan, exactly as before anything was logged.
            if (movements.length === 0) return { ...x, movements, actualAmount: undefined, isPaid: false };
            return { ...x, movements, actualAmount: netOfMovements(movements), isPaid: true };
          }),
        }));
      },

      getSavingsForMonth: (year, month) =>
        get().monthlySavings.filter((x) => x.year === year && x.month === month),

      getSavingsForYear: (year) =>
        get().monthlySavings.filter((x) => x.year === year),

      importData: (goals, savings) => set({ goals, monthlySavings: savings }),
    }),
    {
      name: 'finance-savings',
      storage: createJSONStorage(() => guardedStorage),
      version: 5,
      migrate: (persisted, version) => {
        const state = persisted as SavingsState;
        if (version < 4 && Array.isArray(state?.monthlySavings) && Array.isArray(state?.goals)) {
          state.monthlySavings = dropManualConfirmations(state.monthlySavings, state.goals);
        }
        // v1 tied a goal to exactly one wallet; v2 lets several wallets fund the
        // same goal, so the old single id becomes a one-element list.
        if (version < 2 && Array.isArray(state?.goals)) {
          state.goals = (state.goals as LegacyGoal[]).map(({ linkedWalletId, ...goal }) =>
            linkedWalletId ? { ...goal, linkedWalletIds: [linkedWalletId] } : goal
          );
        }
        // v3 splits the two concepts apart: a row in `goals` is now just a
        // savings wallet, and the target amount it used to carry becomes a
        // standalone SavingsTarget funded by that one wallet. Anything the user
        // had already set a target on therefore keeps working as a goal.
        if (version < 3 && Array.isArray(state?.goals)) {
          const targets: SavingsTarget[] = state.targets ?? [];
          state.goals = (state.goals as LegacyGoal[]).map(({ targetAmount, ...wallet }) => {
            if (targetAmount && targetAmount > 0) {
              targets.push({
                id: nanoid(),
                name: wallet.name,
                color: wallet.color,
                targetAmount,
                walletIds: [wallet.id],
              });
            }
            return wallet;
          });
          state.targets = targets;
        }
        // v5 adds the stats period. The user's own data starts it at May 2026:
        // everything up to April was the wedding, paid from savings made before
        // tracking began. A fresh profile has no v4 state and starts at null.
        if (version < 5 && state && state.statsStart === undefined) state.statsStart = '2026-05';
        if (!Array.isArray(state?.targets)) state.targets = [];
        return state;
      },
    }
  )
);
