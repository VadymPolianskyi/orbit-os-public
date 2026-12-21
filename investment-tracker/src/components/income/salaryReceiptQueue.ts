import type { IncomeRecord } from '../../store/incomeStore';

// Pure decision logic for Finance → Investment salary receipts, kept out of
// SalaryReceiptListener so it can be unit-tested. The listener owns the side
// effects (store writes, banner, postMessage); everything that decides WHAT
// to do with a receipt lives here.
//
// A salary receipt is INCOME, so it lands in the Income log (`IncomeRecord`,
// the month-level figure behind the investment-rate chart) — not in a wallet.
// It used to be booked as a `Deposit` into a Cash wallet the user had to pick
// in a one-time setup modal, which asked a question salary has no answer to
// ("which wallet, which currency?") and, worse, could not be dismissed: Cancel
// only hid it until the next page load. Where the money ends up is a separate,
// real event the user records when they actually move it.

export interface SalaryReceipt {
  id: string;
  date: string; // ISO yyyy-mm-dd
  amountUSD: number;
  rate?: number;
}

/**
 * The old wallet/asset target. No longer used to book anything; kept only so
 * `syncSettingsStore` and backups written by earlier builds keep their shape.
 */
export interface SyncTarget {
  walletId: string;
  assetId: string;
}

// Marker embedded in the income record's note, so a receipt delivered twice
// (the hub replays it, a second tab) is only ever counted once.
export function markerFor(receiptId: string): string {
  return `salary-receipt:${receiptId}`;
}

export function monthOf(receipt: SalaryReceipt): string {
  return receipt.date.slice(0, 7);
}

export function isAlreadyRecorded(records: IncomeRecord[], receiptId: string): boolean {
  const marker = markerFor(receiptId);
  return records.some((r) => r.note?.includes(marker));
}

/**
 * True when the month already has income logged by some route OTHER than a
 * synced receipt — the Income page's "Sync income" button or a hand-typed
 * entry. That month's salary is already counted, so a receipt for it would
 * double it. Receipt-created records don't count here: several partial
 * receipts in one month are meant to add up.
 */
export function monthLoggedElsewhere(records: IncomeRecord[], month: string): boolean {
  return records.some((r) => r.month === month && !r.note?.includes('salary-receipt:'));
}

/** Parses an untrusted `salary-receipt` payload; null when it's unusable. */
export function parseReceipt(payload: unknown): SalaryReceipt | null {
  if (!payload || typeof payload !== 'object') return null;
  const p = payload as Record<string, unknown>;
  if (typeof p.id !== 'string' || !p.id) return null;
  if (typeof p.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(p.date)) return null;
  if (typeof p.amountUSD !== 'number' || !Number.isFinite(p.amountUSD)) return null;
  return { id: p.id, date: p.date, amountUSD: p.amountUSD, rate: typeof p.rate === 'number' ? p.rate : undefined };
}

export type ReceiptDecision =
  | { kind: 'skip-nonpositive' }
  | { kind: 'skip-duplicate' }
  | { kind: 'skip-month-logged'; month: string }
  | { kind: 'record'; record: Omit<IncomeRecord, 'id'> };

export function incomeRecordFor(receipt: SalaryReceipt): Omit<IncomeRecord, 'id'> {
  return {
    month: monthOf(receipt),
    amountUSD: Math.round(receipt.amountUSD * 100) / 100,
    // i18n-ignore -- stored note; the marker inside is how duplicates are found
    note: `Salary from Finance (${markerFor(receipt.id)})`,
  };
}

/** What to do with one receipt, given the Income log as it stands. */
export function decideReceipt(receipt: SalaryReceipt, records: IncomeRecord[]): ReceiptDecision {
  if (!(receipt.amountUSD > 0)) return { kind: 'skip-nonpositive' };
  if (isAlreadyRecorded(records, receipt.id)) return { kind: 'skip-duplicate' };
  const month = monthOf(receipt);
  if (monthLoggedElsewhere(records, month)) return { kind: 'skip-month-logged', month };
  return { kind: 'record', record: incomeRecordFor(receipt) };
}

/**
 * Resolves receipts left in the queue by the old wallet-setup flow, in one
 * pass and without asking anything: each is either recorded as income or
 * dropped because its month is already logged. Every queued id comes back in
 * `processedIds`, so the caller clears the queue completely — that queue is
 * what kept the undismissable setup modal coming back.
 *
 * Records added earlier in the same pass count for the rest of it, so two
 * queued copies of one receipt are recorded once.
 */
export function resolveLegacyQueue(
  queue: SalaryReceipt[],
  records: IncomeRecord[],
): { toAdd: Omit<IncomeRecord, 'id'>[]; skippedMonths: string[]; processedIds: string[] } {
  const working: IncomeRecord[] = [...records];
  const toAdd: Omit<IncomeRecord, 'id'>[] = [];
  const skippedMonths = new Set<string>();
  for (const receipt of queue) {
    const decision = decideReceipt(receipt, working);
    if (decision.kind === 'record') {
      toAdd.push(decision.record);
      working.push({ ...decision.record, id: `pending-${receipt.id}` });
    } else if (decision.kind === 'skip-month-logged') {
      skippedMonths.add(decision.month);
    }
  }
  return { toAdd, skippedMonths: [...skippedMonths].sort(), processedIds: queue.map((r) => r.id) };
}

export type QueueAction =
  | { type: 'enqueue'; receipt: SalaryReceipt }
  | { type: 'remove'; ids: string[] };

/**
 * The legacy receipt queue. Nothing enqueues any more; `remove` is what
 * `resolveLegacyQueue`'s caller uses to empty it. Kept, with `enqueue`, so the
 * store and backup round-trips written against it keep working.
 */
export function queueReducer(queue: SalaryReceipt[], action: QueueAction): SalaryReceipt[] {
  switch (action.type) {
    case 'enqueue':
      if (!(action.receipt.amountUSD > 0) || queue.some((q) => q.id === action.receipt.id)) return queue;
      return [...queue, action.receipt];
    case 'remove': {
      if (action.ids.length === 0) return queue;
      const ids = new Set(action.ids);
      return queue.filter((q) => !ids.has(q.id));
    }
  }
}

export const ATTENTION_SOURCE = 'orbit-investment';

export function attentionMessage(pending: number) {
  return { source: ATTENTION_SOURCE, type: 'orbit:attention', pending } as const;
}
