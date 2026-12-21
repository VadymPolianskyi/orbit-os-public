import { describe, it, expect } from 'vitest';
import { categoryUsageCounts, transferPreview, duplicateSubcategoryGroups } from './categoryUsageSelectors';
import type { InstallmentPlan, MonthlyEntry, SpendingTemplate } from '../types';

const e = (categoryId: string, subcategoryId?: string, isQuickExpense = false) =>
  ({ id: Math.random().toString(), year: 2026, month: 1, categoryId, subcategoryId, name: 'x', plannedAmount: 1, isPaid: true, isQuickExpense }) as MonthlyEntry;

describe('categoryUsageCounts', () => {
  const entries = [e('c1', 's1'), e('c1', 's2', true), e('c1', undefined, true), e('c2', 's1')];
  it('splits planned vs avulso for a whole category', () => {
    expect(categoryUsageCounts(entries, { categoryId: 'c1' })).toEqual({ planned: 1, avulso: 2 });
  });
  it('scopes to one subcategory when given', () => {
    expect(categoryUsageCounts(entries, { categoryId: 'c1', subcategoryId: 's2' })).toEqual({ planned: 0, avulso: 1 });
  });
});

describe('transferPreview', () => {
  it('counts entries, templates and installment plans that would move', () => {
    const templates = [{ categoryId: 'c1', subcategoryId: 's1' }, { categoryId: 'c2' }] as SpendingTemplate[];
    const plans = [{ categoryId: 'c1' }] as InstallmentPlan[];
    expect(transferPreview([e('c1', 's1'), e('c1')], templates, plans, { categoryId: 'c1' })).toEqual({ entries: 2, templates: 1, installmentPlans: 1 });
    expect(transferPreview([e('c1', 's1'), e('c1')], templates, plans, { categoryId: 'c1', subcategoryId: 's1' })).toEqual({ entries: 1, templates: 1, installmentPlans: 0 });
  });
});

describe('duplicateSubcategoryGroups', () => {
  it('flags a normalized name shared across 2+ categories, not duplicates within one', () => {
    const groups = duplicateSubcategoryGroups([
      { id: 'a', categoryId: 'casa', name: 'Aluguel/Financ.' },
      { id: 'b', categoryId: 'dividas', name: 'aluguel/financ.' },
      { id: 'c', categoryId: 'casa', name: 'Luz' },
      { id: 'd', categoryId: 'casa', name: 'luz' },
    ]);
    expect(groups).toEqual([{ name: 'Aluguel/Financ.', rows: [expect.objectContaining({ id: 'a' }), expect.objectContaining({ id: 'b' })] }]);
  });
});
