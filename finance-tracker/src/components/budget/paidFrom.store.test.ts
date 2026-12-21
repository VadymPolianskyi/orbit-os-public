// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { useCaixinhaStore } from '../../store/caixinhaStore';
import { caixinhaTotals } from '../../selectors/caixinhaSelectors';
import { caixinhaPaidFor, caixinhaSplitValid } from './paidFrom';
import { doneRows, type LedgerRow } from '../../selectors/ledgerSelectors';

const cx = () => useCaixinhaStore.getState();

beforeEach(() => {
  localStorage.clear();
  useCaixinhaStore.setState(useCaixinhaStore.getInitialState(), true);
});

describe('taking from a caixinha when editing a paid entry', () => {
  it('sets, changes and removes what a caixinha paid toward the entry', () => {
    const id = cx().addCaixinha({ name: 'Casa', color: '#0ea5e9' });
    cx().addMovement(id, { type: 'deposit', date: '2026-12-01', amount: 50000 });
    cx().setEntryPayment(id, 'faxina', 30000, '2026-12-17', 'Faxina');
    expect(caixinhaPaidFor('faxina', cx().caixinhas)).toEqual({ [id]: 30000 });
    expect(caixinhaTotals(cx().caixinhas[0]).balance).toBe(20000);
    cx().setEntryPayment(id, 'faxina', 10000, '2026-12-17');
    expect(caixinhaTotals(cx().caixinhas[0]).balance).toBe(40000);
    cx().setEntryPayment(id, 'faxina', 0, '2026-12-17');
    expect(caixinhaPaidFor('faxina', cx().caixinhas)).toEqual({});
  });

  it('allows up to the balance plus what the entry already took, and no more than the payment', () => {
    const id = cx().addCaixinha({ name: 'Casa', color: '#0ea5e9' });
    cx().addMovement(id, { type: 'deposit', date: '2026-12-01', amount: 50000 });
    cx().setEntryPayment(id, 'faxina', 30000, '2026-12-17');
    const all = cx().caixinhas;
    expect(caixinhaSplitValid('faxina', 60000, { [id]: 50000 }, all)).toBe(true);
    expect(caixinhaSplitValid('faxina', 60000, { [id]: 50001 }, all)).toBe(false);
    expect(caixinhaSplitValid('faxina', 30000, { [id]: 40000 }, all)).toBe(false);
  });
});

describe('Extrato shows what was done', () => {
  it('drops planned lançamentos that are not paid, keeps paid ones', () => {
    const row = (kind: LedgerRow['kind'], status: LedgerRow['status']) => ({ kind, status, key: `${kind}${status}` }) as LedgerRow;
    const rows = [row('planned', 'pending'), row('planned', 'paid'), row('avulso', 'paid'), row('caixinha', 'paid')];
    expect(doneRows(rows).map((r) => r.key)).toEqual(['plannedpaid', 'avulsopaid', 'caixinhapaid']);
  });
});
