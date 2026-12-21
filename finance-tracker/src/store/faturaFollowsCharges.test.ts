import { describe, it, expect } from 'vitest';
import { applyFaturaChanges, faturaChanges } from './faturaFollowsCharges';
import type { CreditCard, MonthlyEntry } from '../types';

const MP: CreditCard = { id: 'mp', name: 'Mercado Pago', color: '#09f', dueDay: 14, closingDay: 12 };
const e = (p: Partial<MonthlyEntry>): MonthlyEntry =>
  ({ id: 'x', year: 2026, month: 12, categoryId: 'dividas', subcategoryId: 'sub-cartao-credito', name: 'X', plannedAmount: 0, isPaid: false, ...p }) as MonthlyEntry;
const TODAY = { year: 2026, month: 12 };

// Mercado Pago as it was on 2026-12-18: Reserva in 3× (dec..feb), faturas made by hand for those
// three months, Dec paid with R$ 39,90 ahead, then 2 Pneus in 8× (jan..ago) added.
const reserva = [12, 1, 2].map((m, i) => e({ id: `res${i}`, year: m === 12 ? 2026 : 2027, month: m, name: 'Reserva', plannedAmount: 13449, installmentPlanId: 'r', creditCardId: 'mp' }));
const pneus = [1, 2, 3, 4, 5, 6, 7, 8].map((m) => e({ id: `pn${m}`, year: 2027, month: m, name: '2 Pneus', plannedAmount: 25000, installmentPlanId: 'p', creditCardId: 'mp', dueDayOfMonth: 14 }));
const purchase = e({ id: 'buy', name: '2 Pneus', plannedAmount: 200000, actualAmount: 200000, isPaid: true, isQuickExpense: true, creditCardId: 'mp', purchaseInstallmentPlanId: 'p', paidDate: '2026-12-18' });
const fat = (m: number, p: Partial<MonthlyEntry> = {}) => e({ id: `fat${m}`, year: m === 12 ? 2026 : 2027, month: m, name: 'Fatura Mercado Pago', paysCardId: 'mp', dueDayOfMonth: 14, plannedAmount: 13449, ...p });
const faturas = [
  fat(12, { actualAmount: 17439, isPaid: true }),
  fat(1, { plannedAmount: 9459, advanceCredits: [{ fromEntryId: 'fat12', amount: 3990 }] }),
  fat(2),
];
const all = [...reserva, ...pneus, purchase, ...faturas];

describe('a fatura follows the charges logged on its card', () => {
  const ch = faturaChanges(all, [MP], TODAY);
  const after = applyFaturaChanges(all, ch);
  const bill = (y: number, m: number) => after.find((x) => x.paysCardId === 'mp' && x.year === y && x.month === m);

  it('a new parcelado raises the next faturas (Jan/27: R$ 384,49 of charges − R$ 39,90 paid ahead)', () => {
    expect(bill(2027, 1)!.plannedAmount).toBe(38449 - 3990);
    expect(bill(2027, 2)!.plannedAmount).toBe(38449);
  });

  it('months with charges and no fatura get one, like the card\'s others', () => {
    for (const m of [3, 4, 5, 6, 7, 8]) {
      expect(bill(2027, m)).toMatchObject({ plannedAmount: 25000, name: 'Fatura Mercado Pago', subcategoryId: 'sub-cartao-credito', dueDayOfMonth: 14, isPaid: false });
    }
    expect(bill(2027, 9)).toBeUndefined();
  });

  it('a paid fatura is never touched, and running again changes nothing', () => {
    expect(bill(2026, 12)!.plannedAmount).toBe(13449);
    const again = faturaChanges(after, [MP], TODAY);
    expect(again).toEqual({ updates: [], creates: [] });
  });

  it('a bill the app set comes down when a charge goes away; a typed one only grows', () => {
    const noPneus = after.filter((x) => !x.id.startsWith('pn'));
    const down = applyFaturaChanges(noPneus, faturaChanges(noPneus, [MP], TODAY));
    expect(down.find((x) => x.id === 'fat2')!.plannedAmount).toBe(13449);
    const typed = after.map((x) => (x.id === 'fat2' ? { ...x, plannedAmount: 50000 } : x)).filter((x) => !x.id.startsWith('pn'));
    expect(faturaChanges(typed, [MP], TODAY).updates.find((u) => u.id === 'fat2')).toBeUndefined();
  });

  it('a card whose fatura comes from a template gets no extra faturas', () => {
    const tpl = all.map((x) => (x.paysCardId ? { ...x, templateId: 't' } : x));
    expect(faturaChanges(tpl, [MP], TODAY).creates).toEqual([]);
  });
});
