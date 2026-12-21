import type { Caixinha } from '../../types';
import { caixinhaTotals } from '../../selectors/caixinhaSelectors';

/** What each caixinha already paid toward this entry (its payment movements). */
export function caixinhaPaidFor(entryId: string, caixinhas: Caixinha[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const c of caixinhas) {
    const v = c.movements.filter((m) => m.type === 'payment' && m.entryId === entryId).reduce((s, m) => s + m.amount, 0);
    if (v > 0) out[c.id] = v;
  }
  return out;
}

/** Whether the caixinha amounts can be saved. */
export function caixinhaSplitValid(entryId: string, amount: number, fromCaixinha: Record<string, number>, caixinhas: Caixinha[]): boolean {
  const already = caixinhaPaidFor(entryId, caixinhas);
  const total = Object.values(fromCaixinha).reduce((s, v) => s + v, 0);
  if (total > amount) return false;
  return caixinhas.every((c) => (fromCaixinha[c.id] ?? 0) <= caixinhaTotals(c).balance + (already[c.id] ?? 0));
}
