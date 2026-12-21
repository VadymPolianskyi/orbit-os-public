import type { CreditCard, MonthlyEntry } from '../types';
import { cardFaturas, faturaCharges, faturaKnownTotal, ymIndex } from '../selectors/caixinhaSelectors';
import { getCurrentYearMonth } from '../utils/dateUtils';

/**
 * A card's fatura payment keeps up with the charges logged on it. Before this, a new
 * purchase on Mercado Pago (2 Pneus in 8×, Dec 2026) never reached its faturas: Jan/27
 * stayed at R$ 94,59 with R$ 384,49 of charges, and Mar–Aug had no fatura at all.
 *
 * - An unpaid fatura with nothing paid yet is raised to its charges minus what earlier
 *   faturas paid ahead (`advanceCredits`). One the app set itself (`faturaAuto`, still
 *   equal to `plannedAmount`) also comes down when a charge goes away. A typed amount is
 *   never lowered: Nubank's fatura is only partly itemised.
 * - A month from now on with charges and no fatura gets one, copied from the card's
 *   latest fatura, but only for a card whose faturas are one-offs (no template): a
 *   template's own months will come from the template.
 */
export interface FaturaChanges {
  updates: { id: string; plannedAmount: number; faturaAuto: number }[];
  creates: MonthlyEntry[];
}

export function faturaChanges(entries: MonthlyEntry[], cards: CreditCard[], today = getCurrentYearMonth()): FaturaChanges {
  const out: FaturaChanges = { updates: [], creates: [] };
  const todayIdx = ymIndex(today.year, today.month);
  for (const card of cards) {
    const faturas = cardFaturas(card.id, entries, cards);
    if (faturas.length === 0) continue;
    const target = (y: number, m: number, credits = 0) => Math.max(0, faturaKnownTotal(faturaCharges(card.id, y, m, entries, cards)) - credits);

    for (const f of faturas) {
      if (f.isPaid || (f.actualAmount ?? 0) > 0) continue;
      const credits = (f.advanceCredits ?? []).reduce((s, c) => s + c.amount, 0);
      const want = target(f.year, f.month, credits);
      const auto = f.faturaAuto !== undefined && f.faturaAuto === f.plannedAmount;
      const next = auto ? want : Math.max(f.plannedAmount, want);
      if (next !== f.plannedAmount) out.updates.push({ id: f.id, plannedAmount: next, faturaAuto: next });
    }

    if (faturas.some((f) => f.templateId)) continue;
    const model = faturas[faturas.length - 1];
    const has = new Set(faturas.map((f) => ymIndex(f.year, f.month)));
    // Charges land at most a couple of months after their own month; parcelas sit in theirs.
    const months = new Set<number>();
    for (const e of entries) {
      if (e.creditCardId !== card.id) continue;
      for (let d = 0; d <= 2; d++) months.add(ymIndex(e.year, e.month) + d);
    }
    for (const i of [...months].sort((a, b) => a - b)) {
      if (i < todayIdx || has.has(i)) continue;
      const year = Math.floor(i / 12);
      const month = (i % 12) + 1;
      const amount = target(year, month);
      if (amount <= 0) continue;
      has.add(i);
      out.creates.push({
        id: `fatura-${card.id}-${year}-${month}`,
        year, month,
        categoryId: model.categoryId,
        subcategoryId: model.subcategoryId,
        name: model.name,
        plannedAmount: amount,
        faturaAuto: amount,
        isPaid: false,
        dueDayOfMonth: card.dueDay ?? model.dueDayOfMonth,
        paysCardId: card.id,
      });
    }
  }
  return out;
}

/** Applies faturaChanges to an entry list; returns the same array when nothing changes. */
export function applyFaturaChanges(entries: MonthlyEntry[], ch: FaturaChanges): MonthlyEntry[] {
  if (ch.updates.length === 0 && ch.creates.length === 0) return entries;
  const byId = new Map(ch.updates.map((u) => [u.id, u]));
  const known = new Set(entries.map((e) => e.id));
  return [
    ...entries.map((e) => {
      const u = byId.get(e.id);
      return u ? { ...e, plannedAmount: u.plannedAmount, faturaAuto: u.faturaAuto } : e;
    }),
    ...ch.creates.filter((e) => !known.has(e.id)),
  ];
}
