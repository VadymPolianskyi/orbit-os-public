import type { MonthlyEntry, Category, Subcategory } from '../types';

export interface CategoryTotal {
  category: Category;
  planned: number;
  paid: number;
  unpaid: number;
  entries: MonthlyEntry[];
}

export function spendingByCategory(
  entries: MonthlyEntry[],
  categories: Category[]
): CategoryTotal[] {
  return categories.map((cat) => {
    const catEntries = entries.filter((e) => e.categoryId === cat.id);
    const planned = catEntries.reduce((s, e) => s + e.plannedAmount, 0);
    const paid = catEntries
      .filter((e) => e.isPaid)
      .reduce((s, e) => s + (e.actualAmount ?? e.plannedAmount), 0);
    const unpaid = catEntries.filter((e) => !e.isPaid).reduce((s, e) => s + e.plannedAmount, 0);
    return { category: cat, planned, paid, unpaid, entries: catEntries };
  }).filter((ct) => ct.planned > 0 || ct.entries.length > 0);
}

export interface SubcategoryTotal {
  subcategory: Subcategory;
  planned: number;
  paid: number;
}

export function spendingBySubcategory(
  entries: MonthlyEntry[],
  subcategories: Subcategory[],
  categoryId: string
): SubcategoryTotal[] {
  return subcategories
    .filter((s) => s.categoryId === categoryId)
    .map((sub) => {
      const subEntries = entries.filter((e) => e.subcategoryId === sub.id);
      const planned = subEntries.reduce((s, e) => s + e.plannedAmount, 0);
      const paid = subEntries
        .filter((e) => e.isPaid)
        .reduce((s, e) => s + (e.actualAmount ?? e.plannedAmount), 0);
      return { subcategory: sub, planned, paid };
    });
}
