import type { MonthlyEntry, SpendingTemplate } from '../types';
import { refundedByEntry } from './refundSelectors';
import { normalizeName } from '../utils/normalizeName';
import { isWalletReturn } from './walletSelectors';

export interface RecurringSuggestion {
  signature: string; // normalizedName::categoryId — stable identity for dismissal
  name: string;
  categoryId: string;
  subcategoryId?: string;
  occurrences: number;
  distinctMonths: number;
  averageAmount: number; // centavos
  averageDayOfMonth?: number;
  entryIds: string[]; // the matched entries — linked to the new template on convert, so it
                       // doesn't immediately auto-generate a duplicate for months that already have one
}

const MIN_MONTHS = 3; // fewer than this could just be coincidence
const MAX_DAY_SPREAD = 10; // "approximately at the same time" — day-of-month range allowed

/**
 * Finds quick-logged expenses that look like they're actually a recurring
 * monthly bill in disguise: same name+category, showing up in several
 * different months, around the same day each time — and not already covered
 * by an existing recurring template. Intentionally only looks at
 * `isQuickExpense` entries: template- and installment-generated entries are
 * already "regular" by definition, so they're not candidates for becoming one.
 */
export function detectRecurringSuggestions(
  entries: MonthlyEntry[],
  templates: SpendingTemplate[],
  dismissedSignatures: string[]
): RecurringSuggestion[] {
  const refunded = refundedByEntry(entries);
  // Neither an estorno nor a purchase fully returned says anything about a monthly bill.
  const candidates = entries.filter((e) => e.isQuickExpense && e.isPaid && !e.paidFromWallet && !e.refundOf && !isWalletReturn(e)
    && !((refunded.get(e.id) ?? 0) >= (e.actualAmount ?? e.plannedAmount)));

  const groups = new Map<string, MonthlyEntry[]>();
  for (const e of candidates) {
    const key = `${normalizeName(e.name)}::${e.categoryId}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(e);
  }

  const templatedSignatures = new Set(
    templates.map((t) => `${normalizeName(t.name)}::${t.categoryId}`)
  );

  const suggestions: RecurringSuggestion[] = [];

  for (const [signature, group] of groups) {
    if (dismissedSignatures.includes(signature)) continue;
    if (templatedSignatures.has(signature)) continue;

    const distinctMonths = new Set(group.map((e) => `${e.year}-${e.month}`));
    if (distinctMonths.size < MIN_MONTHS) continue;

    const days = group.map((e) => e.dueDayOfMonth).filter((d): d is number => d !== undefined);
    if (days.length > 0) {
      const spread = Math.max(...days) - Math.min(...days);
      if (spread > MAX_DAY_SPREAD) continue; // too irregular to call "regular"
    }

    const averageAmount = Math.round(
      group.reduce((s, e) => s + (e.actualAmount ?? e.plannedAmount), 0) / group.length
    );
    const averageDayOfMonth =
      days.length > 0 ? Math.round(days.reduce((s, d) => s + d, 0) / days.length) : undefined;

    suggestions.push({
      signature,
      name: group[0].name,
      categoryId: group[0].categoryId,
      subcategoryId: group[0].subcategoryId,
      occurrences: group.length,
      distinctMonths: distinctMonths.size,
      averageAmount,
      averageDayOfMonth,
      entryIds: group.map((e) => e.id),
    });
  }

  return suggestions.sort((a, b) => b.distinctMonths - a.distinctMonths);
}
