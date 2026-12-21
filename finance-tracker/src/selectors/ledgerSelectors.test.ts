import { describe, it, expect } from 'vitest';
import { buildLedger, groupByDay, ledgerTotals } from './ledgerSelectors';
import type { Caixinha, MonthlyEntry } from '../types';

const entry = (p: Partial<MonthlyEntry>): MonthlyEntry =>
  ({ id: 'x', year: 2026, month: 12, categoryId: 'cat', name: 'X', plannedAmount: 0, isPaid: false, ...p }) as MonthlyEntry;

describe('buildLedger', () => {
  const entries = [
    entry({ id: 'uber', name: 'Uber', isQuickExpense: true, plannedAmount: 3000, actualAmount: 3000, isPaid: true, paidDate: '2026-12-10' }),
    entry({ id: 'faxina', name: 'Faxina', plannedAmount: 30000, dueDayOfMonth: 20 }),
    entry({ id: 'luz', name: 'Luz', plannedAmount: 20000, actualAmount: 5000, isPaid: false, paidDate: '2026-12-05', dueDayOfMonth: 15 }),
    // a parcelado purchase and its parcelas: listed once, as the purchase
    entry({ id: 'tv', name: 'TV', isQuickExpense: true, plannedAmount: 100000, actualAmount: 100000, isPaid: true, paidDate: '2026-12-02', creditCardId: 'nu', purchaseInstallmentPlanId: 'p1' }),
    entry({ id: 'tv1', name: 'TV', year: 2027, month: 1, plannedAmount: 50000, installmentPlanId: 'p1', creditCardId: 'nu' }),
  ];
  const caixinhas: Caixinha[] = [{ id: 'oz', name: 'Ozzy', color: '#000', createdAt: '2026-12-01', movements: [
    { id: 'd', type: 'deposit', date: '2026-12-13', amount: 53200 },
    { id: 'w', type: 'withdrawal', date: '2026-12-15', amount: 14000 },
    { id: 'p', type: 'payment', date: '2026-12-16', amount: 23000, entryId: 'faxina' },
  ] }];
  const rows = buildLedger({ entries, caixinhas, savings: [
    { id: 's1', year: 2026, month: 12, goalId: 'g', plannedAmount: 0, isPaid: false, movements: [{ id: 'm', date: '2026-12-01', amount: 10000, type: 'deposit' }] },
  ], goals: [{ id: 'g', name: 'Reserva' } as never] });

  it('lists avulsos, planned (paid part + rest to pay), caixinha and poupança movements, newest first', () => {
    expect(rows.map((r) => [r.key, r.kind, r.status, r.amount, r.date])).toEqual([
      ['e:faxina', 'planned', 'pending', 30000, '2026-12-20'],
      ['c:oz:p', 'caixinha', 'paid', 23000, '2026-12-16'],
      ['e:luz:rest', 'planned', 'pending', 15000, '2026-12-15'],
      ['c:oz:w', 'caixinha', 'paid', 14000, '2026-12-15'],
      ['c:oz:d', 'caixinha', 'paid', 53200, '2026-12-13'],
      ['e:uber', 'avulso', 'paid', 3000, '2026-12-10'],
      ['e:luz', 'planned', 'paid', 5000, '2026-12-05'],
      ['e:tv', 'avulso', 'paid', 100000, '2026-12-02'],
      ['s:s1:m', 'savings', 'paid', 10000, '2026-12-01'],
    ]);
    expect(rows.find((r) => r.key === 'c:oz:p')).toMatchObject({ flow: 'neutral', comment: 'Faxina' });
  });

  it('totals: money from the account (card charges count via their fatura), still to pay, net set aside', () => {
    expect(ledgerTotals(rows)).toEqual({ spent: 8000, pending: 45000, setAside: 53200 - 14000 + 10000 });
  });

  it('groups by day with the money spent that day', () => {
    const days = groupByDay(rows);
    expect(days[0].date).toBe('2026-12-20');
    expect(days.find((d) => d.date === '2026-12-15')!.rows).toHaveLength(2);
    // the TV went on the card: it counts through the fatura, not on its day
    expect(days.find((d) => d.date === '2026-12-02')!.out).toBe(0);
    expect(days.find((d) => d.date === '2026-12-10')!.out).toBe(3000);
  });
});
