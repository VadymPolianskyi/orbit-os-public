import { describe, it, expect } from 'vitest';
import { splitBoardByCard } from './cardBoardSelectors';
import type { MonthlyEntry } from '../types';

const e = (id: string, extra: Partial<MonthlyEntry> = {}): MonthlyEntry => ({
  id, year: 2026, month: 12, categoryId: 'c', name: id, plannedAmount: 100, isPaid: false, ...extra,
});

describe('splitBoardByCard', () => {
  it('keeps account payments apart from each card’s fatura and charges', () => {
    const { normal, cards } = splitBoardByCard([
      e('aluguel'),
      e('fatura-nu', { linkedCreditCardId: 'nu' }),
      e('parcela', { creditCardId: 'nu', installmentPlanId: 'p' }),
      e('netflix', { creditCardId: 'itau' }),
      e('purchase', { creditCardId: 'nu', purchaseInstallmentPlanId: 'p' }),
    ]);
    expect(normal.map((x) => x.id)).toEqual(['aluguel']);
    expect(cards).toEqual([
      { cardId: 'nu', bills: [expect.objectContaining({ id: 'fatura-nu' })], charges: [expect.objectContaining({ id: 'parcela' })] },
      { cardId: 'itau', bills: [], charges: [expect.objectContaining({ id: 'netflix' })] },
    ]);
  });
});
