import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { guardedStorage } from '../utils/guardedStorage';
import { nanoid } from './nanoid';
import { getTodayISO } from '../utils/dateUtils';
import { timeFor } from '../utils/entryTime';
import type { Caixinha, CaixinhaMovement } from '../types';
import { caixinhaTotals } from '../selectors/caixinhaSelectors';

/**
 * v1 caixinhas were tied to one fatura month (`payYear`/`payMonth`). Now a
 * caixinha is a pot per card and each deposit says what it's for; a v1 deposit
 * with no target becomes reserved for the old pay month, which is what it meant.
 * Also applied to imported backups. Idempotent.
 */
export function normalizeCaixinhas(list: unknown[]): Caixinha[] {
  return (list as (Caixinha & { payYear?: number; payMonth?: number })[]).map(({ payYear, payMonth, ...c }) => {
    if (!payYear || !payMonth) return c;
    const faturaYm = `${payYear}-${String(payMonth).padStart(2, '0')}`;
    return {
      ...c,
      movements: c.movements.map((m) =>
        m.type === 'deposit' && !m.transferId && !m.purchaseEntryId && !m.installmentPlanId && !m.faturaYm ? { ...m, faturaYm } : m),
    };
  });
}

/** A guardado can go only if the caixinha keeps a balance of at least zero without it. */
export function canDeleteDeposit(c: Caixinha, m: CaixinhaMovement): boolean {
  return m.type !== 'deposit' || caixinhaTotals(c).balance - m.amount >= 0;
}

export type NewCaixinha = Omit<Caixinha, 'id' | 'createdAt' | 'movements'>;
export type NewMovement = Omit<CaixinhaMovement, 'id'>;

interface CaixinhaState {
  caixinhas: Caixinha[];
  addCaixinha: (c: NewCaixinha) => string;
  updateCaixinha: (id: string, patch: Partial<NewCaixinha>) => void;
  /** Deletes it with its whole history — payments it made lose their cover. */
  deleteCaixinha: (id: string) => void;
  addMovement: (id: string, m: NewMovement) => string;
  /**
   * Edits a guardado/resgate in place. `patch` replaces the fields it names; a
   * reservation field set to undefined is removed. Amount and date also change
   * the other half of a move between caixinhas.
   */
  updateMovement: (id: string, movementId: string, patch: Partial<NewMovement>) => void;
  /**
   * Deleting one half of a move between caixinhas deletes the other half too.
   * Deleting a guardado that would leave the balance below zero is refused (its money
   * was already resgatado or paid: delete those first, or unlink it instead).
   */
  deleteMovement: (id: string, movementId: string) => void;
  /** The guardado stops being reserved for anything (livre); the money stays. */
  unlinkDeposit: (id: string, movementId: string) => void;
  /** Withdrawal from one + deposit into the other, same date: net zero for Resto. */
  transfer: (fromId: string, toId: string, amount: number, date: string) => void;
  /** Called when a lançamento is un-paid or deleted: the money goes back into the caixinha. */
  clearEntryPayments: (entryId: string) => void;
  /**
   * What this caixinha paid toward `entryId`, set after the fact (edit of a paid entry):
   * its payment movements for the entry become one of `amount` (none when 0).
   */
  setEntryPayment: (id: string, entryId: string, amount: number, date: string, note?: string) => void;
  /**
   * A planned lançamento was paid on a card: money reserved for it (`forEntryIds`)
   * now covers that purchase's parcelas (`purchaseEntryId`). A deposit shared with
   * other lançamentos is split: its share for this one becomes a deposit of its own,
   * same date. `plannedOf` gives each lançamento's planned amount (the fill order).
   */
  reservationsToCardPurchase: (entryId: string, plannedOf: (id: string) => number) => void;
  /** The reverse, when that card payment is undone: reserved for the lançamento again. */
  reservationsToEntry: (entryId: string) => void;
  /** Encerra: any balance left is resgatado to the account on `date` first. */
  closeCaixinha: (id: string, date?: string) => void;
  reopenCaixinha: (id: string) => void;
  importData: (caixinhas: Caixinha[]) => void;
}

const patch = (list: Caixinha[], id: string, fn: (c: Caixinha) => Caixinha) =>
  list.map((c) => (c.id === id ? fn(c) : c));

export const useCaixinhaStore = create<CaixinhaState>()(
  persist(
    (set, get) => ({
      caixinhas: [],

      addCaixinha: (c) => {
        const id = nanoid();
        set((s) => ({ caixinhas: [...s.caixinhas, { ...c, id, createdAt: getTodayISO(), movements: [] }] }));
        return id;
      },
      updateCaixinha: (id, p) => set((s) => ({ caixinhas: patch(s.caixinhas, id, (c) => ({ ...c, ...p })) })),
      deleteCaixinha: (id) => {
        const gone = get().caixinhas.find((c) => c.id === id);
        const transferIds = new Set(gone?.movements.map((m) => m.transferId).filter(Boolean));
        set((s) => ({
          caixinhas: s.caixinhas
            .filter((c) => c.id !== id)
            // The other half of a move would otherwise be money from nowhere.
            .map((c) => (c.movements.some((m) => m.transferId && transferIds.has(m.transferId))
              ? { ...c, movements: c.movements.filter((m) => !m.transferId || !transferIds.has(m.transferId)) }
              : c)),
        }));
      },

      addMovement: (id, m) => {
        const mid = nanoid();
        set((s) => ({ caixinhas: patch(s.caixinhas, id, (c) => ({ ...c, movements: [...c.movements, { time: timeFor(m.date), ...m, id: mid }] })) }));
        return mid;
      },
      updateMovement: (id, movementId, p) => {
        const m = get().caixinhas.find((c) => c.id === id)?.movements.find((x) => x.id === movementId);
        if (!m) return;
        const clean = <T extends object>(o: T) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;
        // A new date drops the old one's time.
        const redate = p.date && p.date !== m.date ? { time: timeFor(p.date) } : {};
        set((s) => ({
          caixinhas: s.caixinhas.map((c) => ({
            ...c,
            movements: c.movements.map((x) => {
              if (x.id === movementId) return clean({ ...x, ...redate, ...p, id: x.id, type: x.type });
              if (m.transferId && x.transferId === m.transferId) {
                return { ...x, ...(p.amount !== undefined ? { amount: p.amount } : {}), ...(p.date ? { date: p.date, ...redate } : {}) };
              }
              return x;
            }),
          })),
        }));
      },
      deleteMovement: (id, movementId) => {
        const owner = get().caixinhas.find((c) => c.id === id);
        const m = owner?.movements.find((x) => x.id === movementId);
        if (!owner || !m) return;
        if (m.type === 'deposit' && !canDeleteDeposit(owner, m)) return;
        set((s) => ({
          caixinhas: s.caixinhas.map((c) => ({
            ...c,
            movements: c.movements
              .filter((x) => x.id !== movementId && !(m.transferId && x.transferId === m.transferId))
              .map((x) => (x.fromDepositId === movementId ? { ...x, fromDepositId: undefined } : x)),
          })),
        }));
      },
      unlinkDeposit: (id, movementId) =>
        get().updateMovement(id, movementId, {
          faturaYm: undefined, purchaseEntryId: undefined, installmentPlanId: undefined, forEntryIds: undefined,
        }),
      transfer: (fromId, toId, amount, date) => {
        if (fromId === toId || amount <= 0) return;
        const transferId = nanoid();
        const time = timeFor(date);
        const to = get().caixinhas.find((c) => c.id === toId);
        const from = get().caixinhas.find((c) => c.id === fromId);
        if (!to || !from) return;
        set((s) => ({
          caixinhas: s.caixinhas.map((c) => {
            // i18n-ignore: stored data (a note/name saved in the shared document), not UI text
            if (c.id === fromId) return { ...c, movements: [...c.movements, { id: nanoid(), type: 'withdrawal', date, time, amount, transferId, note: `Movido para ${to.name}` }] };
            // i18n-ignore: stored data (a note/name saved in the shared document), not UI text
            if (c.id === toId) return { ...c, movements: [...c.movements, { id: nanoid(), type: 'deposit', date, time, amount, transferId, note: `Vindo de ${from.name}` }] };
            return c;
          }),
        }));
      },
      setEntryPayment: (id, entryId, amount, date, note) =>
        set((s) => ({
          caixinhas: patch(s.caixinhas, id, (c) => ({
            ...c,
            movements: [
              ...c.movements.filter((m) => !(m.type === 'payment' && m.entryId === entryId)),
              ...(amount > 0 ? [{ id: nanoid(), type: 'payment' as const, amount, date, time: timeFor(date), entryId, note }] : []),
            ],
          })),
        })),
      clearEntryPayments: (entryId) =>
        set((s) =>
          s.caixinhas.some((c) => c.movements.some((m) => m.type === 'payment' && m.entryId === entryId))
            ? {
                caixinhas: s.caixinhas.map((c) => ({
                  ...c,
                  movements: c.movements.filter((m) => !(m.type === 'payment' && m.entryId === entryId)),
                })),
              }
            : s
        ),

      reservationsToCardPurchase: (entryId, plannedOf) =>
        set((s) => ({
          caixinhas: s.caixinhas.map((c) => {
            if (!c.movements.some((m) => m.type === 'deposit' && m.forEntryIds?.includes(entryId))) return c;
            const movements: CaixinhaMovement[] = [];
            for (const m of c.movements) {
              if (m.type !== 'deposit' || !m.forEntryIds?.includes(entryId)) { movements.push(m); continue; }
              const others = m.forEntryIds.filter((x) => x !== entryId);
              if (others.length === 0) {
                movements.push({ ...m, forEntryIds: undefined, purchaseEntryId: entryId });
                continue;
              }
              // This lançamento's share, filled in order like reservationOf does.
              let left = m.amount;
              let share = 0;
              for (const id of m.forEntryIds) {
                const take = Math.min(left, plannedOf(id));
                if (take <= 0) continue;
                if (id === entryId) share = take;
                left -= take;
              }
              if (share > 0 && share < m.amount) {
                movements.push({ ...m, amount: m.amount - share, forEntryIds: others });
                movements.push({ id: nanoid(), type: 'deposit', date: m.date, time: m.time, amount: share, note: m.note, purchaseEntryId: entryId });
              } else {
                movements.push({ ...m, forEntryIds: others });
              }
            }
            return { ...c, movements };
          }),
        })),

      reservationsToEntry: (entryId) =>
        set((s) => ({
          caixinhas: s.caixinhas.map((c) =>
            c.movements.some((m) => m.type === 'deposit' && m.purchaseEntryId === entryId)
              ? {
                  ...c,
                  movements: c.movements.map((m) => {
                    if (m.type !== 'deposit' || m.purchaseEntryId !== entryId) return m;
                    return { ...m, purchaseEntryId: undefined, forEntryIds: [entryId] };
                  }),
                }
              : c),
        })),

      closeCaixinha: (id, date = getTodayISO()) => {
        const c = get().caixinhas.find((x) => x.id === id);
        if (!c || c.closedAt) return;
        const { balance } = caixinhaTotals(c);
        set((s) => ({
          caixinhas: patch(s.caixinhas, id, (x) => ({
            ...x,
            closedAt: date,
            movements: balance > 0
              // i18n-ignore: stored data (a note/name saved in the shared document), not UI text
              ? [...x.movements, { id: nanoid(), type: 'withdrawal', date, time: timeFor(date), amount: balance, note: 'Sobra resgatada ao encerrar' }]
              : x.movements,
          })),
        }));
      },
      reopenCaixinha: (id) => set((s) => ({ caixinhas: patch(s.caixinhas, id, (c) => ({ ...c, closedAt: undefined })) })),

      importData: (caixinhas) => set({ caixinhas: normalizeCaixinhas(caixinhas) }),
    }),
    {
      name: 'finance-caixinhas',
      storage: createJSONStorage(() => guardedStorage),
      // v2: caixinhas are per card, not per fatura month — see normalizeCaixinhas.
      version: 2,
      migrate: (persisted) => {
        const st = persisted as { caixinhas?: unknown[] };
        return { ...st, caixinhas: normalizeCaixinhas(st.caixinhas ?? []) } as CaixinhaState;
      },
    }
  )
);
