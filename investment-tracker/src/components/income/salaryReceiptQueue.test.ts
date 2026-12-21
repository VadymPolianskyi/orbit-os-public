import { describe, it, expect } from 'vitest';
import {
  parseReceipt, decideReceipt, incomeRecordFor, resolveLegacyQueue, monthLoggedElsewhere,
  queueReducer, attentionMessage, markerFor, type SalaryReceipt,
} from './salaryReceiptQueue';
import type { IncomeRecord } from '../../store/incomeStore';

const r = (id: string, amountUSD = 100, date = '2026-09-05'): SalaryReceipt => ({ id, date, amountUSD });
const manual = (month: string, amountUSD = 5000): IncomeRecord => ({ id: `m-${month}`, month, amountUSD, note: 'Synced from Finance' });
const fromReceipt = (receipt: SalaryReceipt): IncomeRecord => ({ id: `i-${receipt.id}`, ...incomeRecordFor(receipt) });

describe('parseReceipt', () => {
  it('accepts a well-formed payload', () => {
    expect(parseReceipt({ id: 'a', date: '2026-09-05', amountUSD: 12.5, rate: 5.4 })).toEqual({ id: 'a', date: '2026-09-05', amountUSD: 12.5, rate: 5.4 });
  });

  it.each([null, 'x', { id: '', date: '2026-09-05', amountUSD: 1 }, { id: 'a', date: '05/09/2026', amountUSD: 1 }, { id: 'a', date: '2026-09-05', amountUSD: NaN }])(
    'rejects %j',
    (p) => expect(parseReceipt(p)).toBeNull(),
  );
});

describe('decideReceipt — salary is income, not a wallet deposit', () => {
  it('records a receipt as income for its month, with nothing to choose', () => {
    const decision = decideReceipt(r('a', 10_035, '2026-09-30'), []);
    expect(decision).toEqual({
      kind: 'record',
      record: { month: '2026-09', amountUSD: 10_035, note: `Salary from Finance (${markerFor('a')})` },
    });
    // No wallet, no asset, no currency anywhere in it.
    if (decision.kind === 'record') expect(Object.keys(decision.record).sort()).toEqual(['amountUSD', 'month', 'note']);
  });

  it('does not add a month already synced by hand — the reported case', () => {
    expect(decideReceipt(r('a', 10_035, '2026-09-30'), [manual('2026-09')])).toEqual({ kind: 'skip-month-logged', month: '2026-09' });
  });

  it('counts the same receipt only once, however often it is delivered', () => {
    expect(decideReceipt(r('a'), [fromReceipt(r('a'))])).toEqual({ kind: 'skip-duplicate' });
  });

  it('lets several partial receipts in one month add up', () => {
    // A receipt-created record is not "logged elsewhere" — partials are meant to sum.
    expect(decideReceipt(r('b', 50), [fromReceipt(r('a', 50))]).kind).toBe('record');
  });

  it('ignores a non-positive amount', () => {
    expect(decideReceipt(r('a', 0), [])).toEqual({ kind: 'skip-nonpositive' });
  });
});

describe('monthLoggedElsewhere', () => {
  it('sees a manual or Finance-synced entry, not a receipt-created one', () => {
    expect(monthLoggedElsewhere([manual('2026-09')], '2026-09')).toBe(true);
    expect(monthLoggedElsewhere([fromReceipt(r('a'))], '2026-09')).toBe(false);
    expect(monthLoggedElsewhere([manual('2026-08')], '2026-09')).toBe(false);
  });
});

describe('resolveLegacyQueue — clearing what kept the setup modal coming back', () => {
  it('drops a queued receipt whose month is already logged, and clears it from the queue', () => {
    const out = resolveLegacyQueue([r('a', 10_035, '2026-09-30')], [manual('2026-09')]);
    expect(out.toAdd).toEqual([]);
    expect(out.skippedMonths).toEqual(['2026-09']);
    expect(out.processedIds).toEqual(['a']);
  });

  it('records queued receipts for months not yet logged', () => {
    const out = resolveLegacyQueue([r('a', 100, '2026-08-05'), r('b', 200, '2026-09-05')], [manual('2026-09')]);
    expect(out.toAdd).toEqual([incomeRecordFor(r('a', 100, '2026-08-05'))]);
    expect(out.skippedMonths).toEqual(['2026-09']);
    expect(out.processedIds).toEqual(['a', 'b']);
  });

  it('records a receipt queued twice only once', () => {
    expect(resolveLegacyQueue([r('a'), r('a')], []).toAdd).toHaveLength(1);
  });

  it('returns every id, so the whole queue can be emptied', () => {
    const out = resolveLegacyQueue([r('a', 0), r('b')], [fromReceipt(r('b'))]);
    expect(out.processedIds).toEqual(['a', 'b']);
  });
});

describe('queueReducer', () => {
  it('removes processed ids', () => {
    expect(queueReducer([r('a'), r('b')], { type: 'remove', ids: ['a'] }).map((q) => q.id)).toEqual(['b']);
  });
});

describe('attentionMessage', () => {
  it('builds the hub badge message', () => {
    expect(attentionMessage(0)).toEqual({ source: 'orbit-investment', type: 'orbit:attention', pending: 0 });
  });
});
