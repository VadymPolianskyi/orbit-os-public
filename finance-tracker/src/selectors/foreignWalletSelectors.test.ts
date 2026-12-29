import { describe, it, expect } from 'vitest';
import type { MonthlyEntry } from '../types';
import type { ForeignWallet } from '../types/foreignWallet';
import { accruedInterest, foreignRows, foreignWalletMonth, foreignWalletSummary } from './foreignWalletSelectors';
import { walletLeftInMonth, walletRemainders } from './walletSelectors';
import { countableEntries } from './monthSelectors';
import { canRefund } from './refundSelectors';

const wallet: ForeignWallet = {
  id: 'fxw-1', name: 'Card UA', color: '#000', currency: 'UAH',
  openingBalance: -1_000_000, openingDate: '2026-12-01', creditLimit: 5_000_000, monthlyRate: 3, topUps: [],
};
const entry = (id: string, date: string, native: number, brl: number, extra: Partial<MonthlyEntry>): MonthlyEntry => ({
  id, year: Number(date.slice(0, 4)), month: Number(date.slice(5, 7)), categoryId: 'c', name: id,
  plannedAmount: brl, actualAmount: brl, isPaid: true, isQuickExpense: true, paidDate: date, currency: 'UAH', nativePaidAmount: native, ...extra,
});
const spend = entry('spend', '2026-12-11', 200_000, 24_000, { paidFromWallet: 'fxw-1' });
const interest = entry('interest', '2026-12-16', 30_000, 3_600, { paidFromWallet: 'fxw-1', cardInterest: true });
const payment = entry('payment', '2026-12-21', 500_000, 62_000, { walletTransferTo: 'fxw-1' });

describe('what the card owes', () => {
  it('adds spends and interest to the opening debt and takes payments off, in hryvnia', () => {
    const s = foreignWalletSummary({ ...wallet, topUps: [{ id: 't', date: '2026-12-22', amount: 30_000 }] }, [spend, interest, payment], '2026-12-29');
    expect(s.owed).toBe(1_000_000 + 200_000 + 30_000 - 500_000 - 30_000);
    expect(s.available).toBe(5_000_000 - 700_000);
    expect(s.interestCharged).toBe(30_000);
    expect(s.interestPerMonth).toBe(21_000);
  });

  it('ignores what happened before the opening date: the opening balance already has it', () => {
    expect(foreignRows(wallet, [{ ...spend, paidDate: '2026-11-30' }])).toEqual([]);
  });

  it('sums one month, newest first', () => {
    const m = foreignWalletMonth(foreignRows(wallet, [spend, interest, payment]), 2026, 12);
    expect(m).toMatchObject({ spent: 200_000, interest: 30_000, paid: 500_000 });
    expect(m.rows.map((r) => r.id)).toEqual(['payment', 'interest', 'spend']);
  });
});

describe('interest building up', () => {
  const daily = 0.03 * 12 / 365;

  it("charges each day on that day's debt", () => {
    const rows = foreignRows(wallet, [spend, payment]);
    const expected = (1_000_000 * 10 + 1_200_000 * 10 + 700_000 * 8) * daily;
    expect(accruedInterest(wallet, rows, '2026-12-29')).toBe(Math.round(expected));
  });

  it('starts again from the last interest the bank charged', () => {
    const rows = foreignRows(wallet, [spend, interest, payment]);
    const expected = (1_230_000 * 5 + 730_000 * 8) * daily;
    expect(accruedInterest(wallet, rows, '2026-12-29')).toBe(Math.round(expected));
  });

  it('is nothing with money on the card, with no rate, or on the first day', () => {
    expect(accruedInterest({ ...wallet, openingBalance: 5_000 }, [], '2026-12-29')).toBe(0);
    expect(accruedInterest({ ...wallet, monthlyRate: undefined }, [], '2026-12-29')).toBe(0);
    expect(accruedInterest(wallet, [], '2026-12-01')).toBe(0);
  });
});

describe('the card in the household budget', () => {
  it('only the payment leaves the account, and by purpose the money counts once', () => {
    expect(countableEntries([spend, interest, payment]).map((e) => e.id)).toEqual(['payment']);
    // R$ 276 of the R$ 620 paid is explained by the spend and the interest; the rest paid old debt.
    expect(walletRemainders([spend, interest, payment]).get('payment')).toBe(62_000 - 24_000 - 3_600);
  });

  it('a payment is never "money still in the wallet"', () => {
    expect(walletLeftInMonth([payment]).size).toBe(0);
  });

  it('has no refund button: its hryvnia amount would be left behind', () => {
    expect(canRefund(spend, [spend], '2026-12-29')).toBe(false);
  });
});
