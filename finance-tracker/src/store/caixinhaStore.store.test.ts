// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { useCaixinhaStore, normalizeCaixinhas } from './caixinhaStore';
import { useFinancialStore } from './financialStore';
import { caixinhaTotals } from '../selectors/caixinhaSelectors';

const cx = () => useCaixinhaStore.getState();
const get = (id: string) => cx().caixinhas.find((c) => c.id === id)!;
const balance = (id: string) => caixinhaTotals(get(id)).balance;
const NEW = { name: 'Nubank · jan/27', color: '#8b5cf6', cardId: 'card-nubank' };

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 11, 12, 10));
  localStorage.clear();
  useCaixinhaStore.setState(useCaixinhaStore.getInitialState(), true);
  useFinancialStore.setState(useFinancialStore.getInitialState(), true);
});
afterEach(() => vi.useRealTimers());

describe('caixinhaStore', () => {
  it('creates an empty caixinha dated today and persists it under finance-caixinhas', () => {
    const id = cx().addCaixinha(NEW);
    expect(get(id)).toMatchObject({ ...NEW, createdAt: '2026-12-12', movements: [] });
    expect(JSON.parse(localStorage.getItem('finance-caixinhas')!).state.caixinhas).toHaveLength(1);
  });

  it('guardar / resgatar move the balance', () => {
    const id = cx().addCaixinha(NEW);
    cx().addMovement(id, { type: 'deposit', date: '2026-12-02', amount: 100000 });
    cx().addMovement(id, { type: 'withdrawal', date: '2026-12-03', amount: 30000 });
    expect(balance(id)).toBe(70000);
  });

  it('transfer: a withdrawal + deposit pair; deleting either half deletes both', () => {
    const a = cx().addCaixinha(NEW);
    const b = cx().addCaixinha({ ...NEW, name: 'Caixinha B' });
    cx().addMovement(a, { type: 'deposit', date: '2026-12-02', amount: 50000 });
    cx().transfer(a, b, 20000, '2026-12-10');
    expect([balance(a), balance(b)]).toEqual([30000, 20000]);
    expect(get(b).movements[0].note).toBe(`Vindo de ${NEW.name}`);
    cx().deleteMovement(b, get(b).movements[0].id);
    expect([balance(a), balance(b)]).toEqual([50000, 0]);
  });

  it('transfer to itself or of nothing does nothing', () => {
    const a = cx().addCaixinha(NEW);
    cx().transfer(a, a, 100, '2026-12-10');
    cx().transfer(a, 'nope', 100, '2026-12-10');
    expect(get(a).movements).toEqual([]);
  });

  it('deleting a caixinha also removes the other half of its transfers', () => {
    const a = cx().addCaixinha(NEW);
    const b = cx().addCaixinha({ ...NEW, name: 'Caixinha B' });
    cx().addMovement(a, { type: 'deposit', date: '2026-12-02', amount: 50000 });
    cx().transfer(a, b, 50000, '2026-12-10');
    cx().deleteCaixinha(a);
    expect(cx().caixinhas.map((c) => c.id)).toEqual([b]);
    expect(get(b).movements).toEqual([]);
  });

  it('encerrar resgata what is left (dated) and marks it closed; reabrir undoes the mark', () => {
    const id = cx().addCaixinha(NEW);
    cx().addMovement(id, { type: 'deposit', date: '2026-12-02', amount: 10000 });
    cx().closeCaixinha(id, '2027-01-05');
    expect(get(id).closedAt).toBe('2027-01-05');
    expect(get(id).movements.at(-1)).toMatchObject({ type: 'withdrawal', amount: 10000, date: '2027-01-05' });
    expect(balance(id)).toBe(0);
    cx().closeCaixinha(id); // already closed: no second withdrawal
    expect(get(id).movements).toHaveLength(2);
    cx().reopenCaixinha(id);
    expect(get(id).closedAt).toBeUndefined();
  });

  it('encerrar with nothing left adds no movement', () => {
    const id = cx().addCaixinha(NEW);
    cx().closeCaixinha(id);
    expect(get(id)).toMatchObject({ closedAt: '2026-12-12', movements: [] });
  });
});

describe('un-paying or deleting the fatura gives the money back to the caixinha', () => {
  function setup() {
    const id = cx().addCaixinha(NEW);
    cx().addMovement(id, { type: 'deposit', date: '2026-12-02', amount: 300000 });
    const fin = useFinancialStore.getState();
    const entryId = fin.addEntry({ year: 2027, month: 1, categoryId: 'cat-dividas', name: 'Fatura Nubank', plannedAmount: 300000, isPaid: false });
    fin.recordPayment(entryId, 300000, true, '2027-01-04');
    cx().addMovement(id, { type: 'payment', date: '2027-01-04', amount: 300000, entryId });
    expect(balance(id)).toBe(0);
    return { id, entryId };
  }

  it('togglePaid (un-pay)', () => {
    const { id, entryId } = setup();
    useFinancialStore.getState().togglePaid(entryId);
    expect(balance(id)).toBe(300000);
  });

  it('togglePaid when paying does not touch caixinhas', () => {
    const { id } = setup();
    const other = useFinancialStore.getState().addEntry({ year: 2027, month: 1, categoryId: 'c', name: 'Luz', plannedAmount: 100, isPaid: false });
    useFinancialStore.getState().togglePaid(other);
    expect(balance(id)).toBe(0);
  });

  it('resetPayment', () => {
    const { id, entryId } = setup();
    useFinancialStore.getState().resetPayment(entryId);
    expect(balance(id)).toBe(300000);
  });

  it('deleteEntry', () => {
    const { id, entryId } = setup();
    useFinancialStore.getState().deleteEntry(entryId);
    expect(balance(id)).toBe(300000);
    expect(get(id).movements.map((m) => m.type)).toEqual(['deposit']);
  });
});

describe('v1 → v2: caixinhas per card, deposits reserved', () => {
  it("a v1 pay-month caixinha's untargeted deposits become reserved for that fatura; transfers and targeted ones stay", () => {
    const v1 = [{ id: 'a', name: 'Nubank · jan/27', color: '#000', cardId: 'card-nubank', payYear: 2027, payMonth: 1, createdAt: '2026-12-01', movements: [
      { id: 'm1', type: 'deposit', date: '2026-12-02', amount: 100 },
      { id: 'm2', type: 'deposit', date: '2026-12-03', amount: 50, transferId: 't' },
      { id: 'm3', type: 'deposit', date: '2026-12-04', amount: 70, purchaseEntryId: 'p' },
      { id: 'm4', type: 'payment', date: '2027-01-04', amount: 10, entryId: 'f' },
    ] }];
    const [c] = normalizeCaixinhas(v1);
    expect(c).not.toHaveProperty('payYear');
    expect(c.movements.map((m) => m.faturaYm)).toEqual(['2027-01', undefined, undefined, undefined]);
    expect(normalizeCaixinhas([c])).toEqual([c]);
  });

  it('the persisted v1 store is migrated on load', async () => {
    localStorage.setItem('finance-caixinhas', JSON.stringify({ version: 1, state: { caixinhas: [
      { id: 'a', name: 'x', color: '#000', payYear: 2027, payMonth: 2, createdAt: '2026-12-01', movements: [{ id: 'm', type: 'deposit', date: '2026-12-02', amount: 1 }] },
    ] } }));
    await useCaixinhaStore.persist.rehydrate();
    expect(useCaixinhaStore.getState().caixinhas[0].movements[0].faturaYm).toBe('2027-02');
  });
});

describe('updateMovement', () => {
  it('edits in place, drops a reservation field set to undefined, and moves both halves of a transfer', () => {
    const s = useCaixinhaStore.getState();
    const a = s.addCaixinha({ name: 'A', color: '#000' });
    const b = s.addCaixinha({ name: 'B', color: '#000' });
    const dep = s.addMovement(a, { type: 'deposit', date: '2026-12-01', amount: 50000, purchaseEntryId: 'buy' });
    useCaixinhaStore.getState().updateMovement(a, dep, { amount: 40000, purchaseEntryId: undefined, faturaYm: '2027-01' });
    const edited = useCaixinhaStore.getState().caixinhas.find((c) => c.id === a)!.movements[0];
    expect(edited).toEqual({ id: dep, type: 'deposit', date: '2026-12-01', amount: 40000, faturaYm: '2027-01' });

    useCaixinhaStore.getState().transfer(a, b, 10000, '2026-12-05');
    const out = useCaixinhaStore.getState().caixinhas.find((c) => c.id === a)!.movements.at(-1)!;
    useCaixinhaStore.getState().updateMovement(a, out.id, { amount: 15000, date: '2026-12-06' });
    const into = useCaixinhaStore.getState().caixinhas.find((c) => c.id === b)!.movements.at(-1)!;
    expect(into).toMatchObject({ type: 'deposit', amount: 15000, date: '2026-12-06' });
  });
});

describe('resgatar from a guardado / deleting a guardado (Ozzy, Dec 2026)', () => {
  // Banho R$230 + Ração R$302 guardados; the Ração money was resgatado (R$140 + R$162).
  function ozzy() {
    const id = cx().addCaixinha({ name: 'Ozzy', color: '#10b981' });
    cx().addMovement(id, { type: 'deposit', date: '2026-12-13', amount: 23000, forEntryIds: ['banho'] });
    const racao = cx().addMovement(id, { type: 'deposit', date: '2026-12-13', amount: 30200, purchaseEntryId: 'racao' });
    cx().addMovement(id, { type: 'withdrawal', date: '2026-12-15', amount: 14000, fromDepositId: racao });
    cx().addMovement(id, { type: 'withdrawal', date: '2026-12-17', amount: 16200, fromDepositId: racao });
    return { id, racao };
  }

  it('deleting a guardado whose money was already resgatado is refused (no double discount)', () => {
    const { id, racao } = ozzy();
    expect(balance(id)).toBe(23000);
    cx().deleteMovement(id, racao);
    expect(balance(id)).toBe(23000);
    expect(get(id).movements).toHaveLength(4);
  });

  it('unlinking keeps the money and only drops what it is for', () => {
    const { id, racao } = ozzy();
    cx().unlinkDeposit(id, racao);
    const m = get(id).movements.find((x) => x.id === racao)!;
    expect(m.purchaseEntryId).toBeUndefined();
    expect(balance(id)).toBe(23000);
  });

  it('deleting a guardado that is still in the pot works, and clears resgates pointing at it', () => {
    const id = cx().addCaixinha({ name: 'X', color: '#000' });
    const a = cx().addMovement(id, { type: 'deposit', date: '2026-12-01', amount: 50000 });
    cx().addMovement(id, { type: 'withdrawal', date: '2026-12-02', amount: 10000, fromDepositId: a });
    cx().addMovement(id, { type: 'deposit', date: '2026-12-03', amount: 20000 });
    cx().deleteMovement(id, a);
    expect(balance(id)).toBe(10000);
    expect(get(id).movements.some((m) => m.fromDepositId)).toBe(false);
  });
});
