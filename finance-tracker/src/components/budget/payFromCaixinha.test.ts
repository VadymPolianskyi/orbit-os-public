import { describe, it, expect } from 'vitest';
import { caixinhaPrefill } from './payFromCaixinha';

describe('caixinhaPrefill', () => {
  it('takes nothing on a partial payment (R$ 300 advance on a R$ 3.500 fatura)', () => {
    expect(caixinhaPrefill({ reservedHere: 22497, balance: 150290, left: 30000, preferred: false, settlesBill: false })).toBe(0);
  });
  it('takes the reservation when the payment settles the bill', () => {
    expect(caixinhaPrefill({ reservedHere: 22497, balance: 150290, left: 350000, preferred: false, settlesBill: true })).toBe(22497);
  });
  it('opened from the caixinha: takes its reservation, or its balance, even when partial', () => {
    expect(caixinhaPrefill({ reservedHere: 22497, balance: 150290, left: 30000, preferred: true, settlesBill: false })).toBe(22497);
    expect(caixinhaPrefill({ reservedHere: 0, balance: 5000, left: 30000, preferred: true, settlesBill: false })).toBe(5000);
  });
  it('never more than the amount left or the balance', () => {
    expect(caixinhaPrefill({ reservedHere: 22497, balance: 10000, left: 50000, preferred: false, settlesBill: true })).toBe(10000);
    expect(caixinhaPrefill({ reservedHere: 22497, balance: 150290, left: 5000, preferred: false, settlesBill: true })).toBe(5000);
  });
});
