// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { linkedGroupIds, useTransactionStore } from './transactionStore';
import type { Transaction } from '../types';

function txn(id: string, linkGroupId?: string): Transaction {
  return {
    id,
    date: '2026-09-01',
    transactionType: 'Buy',
    assetClass: 'Stock',
    walletId: 'w1',
    assetId: 'a1',
    amount: 1,
    rate: 10,
    currency: 'USD',
    linkGroupId,
  };
}

describe('linkedGroupIds', () => {
  const all = [txn('trade', 'g1'), txn('cash', 'g1'), txn('fee', 'g1'), txn('other', 'g2'), txn('solo')];

  it('returns every row in the link group, whichever leg is picked', () => {
    expect(linkedGroupIds(all, 'trade').sort()).toEqual(['cash', 'fee', 'trade']);
    expect(linkedGroupIds(all, 'fee').sort()).toEqual(['cash', 'fee', 'trade']);
  });

  it('returns just the row for an unlinked transaction, and nothing for an unknown id', () => {
    expect(linkedGroupIds(all, 'solo')).toEqual(['solo']);
    expect(linkedGroupIds(all, 'missing')).toEqual([]);
  });
});

describe('deleteTransactionWithLinked', () => {
  beforeEach(() => {
    useTransactionStore.setState({ transactions: [txn('trade', 'g1'), txn('cash', 'g1'), txn('fee', 'g1'), txn('solo')] });
  });

  it('removes the trade together with its auto cash and commission legs', () => {
    useTransactionStore.getState().deleteTransactionWithLinked('trade');
    expect(useTransactionStore.getState().transactions.map((t) => t.id)).toEqual(['solo']);
  });

  it('keeps plain deleteTransaction single-row (TransactionForm relies on it for leg edits)', () => {
    useTransactionStore.getState().deleteTransaction('fee');
    expect(useTransactionStore.getState().transactions.map((t) => t.id)).toEqual(['trade', 'cash', 'solo']);
  });
});
