import type { MonthlyEntry, SpendingTemplate, InstallmentPlan, Subcategory } from '../types';
import { normalizeName } from '../utils/normalizeName';

export interface CategoryTarget {
  categoryId: string;
  subcategoryId?: string; // undefined = the whole category, regardless of subcategory
}

function matchesTarget(entryCategoryId: string, entrySubcategoryId: string | undefined, target: CategoryTarget): boolean {
  if (entryCategoryId !== target.categoryId) return false;
  if (target.subcategoryId === undefined) return true;
  return entrySubcategoryId === target.subcategoryId;
}

export interface CategoryUsageCounts {
  planned: number;
  avulso: number;
}

/** How many MonthlyEntry records use this category/subcategory — split planned vs "Gastos avulsos". */
export function categoryUsageCounts(entries: MonthlyEntry[], target: CategoryTarget): CategoryUsageCounts {
  let planned = 0;
  let avulso = 0;
  for (const e of entries) {
    if (!matchesTarget(e.categoryId, e.subcategoryId, target)) continue;
    if (e.isQuickExpense) avulso++;
    else planned++;
  }
  return { planned, avulso };
}

export interface TransferPreview {
  entries: number;
  templates: number;
  installmentPlans: number;
}

/** Everything a Transfer action would touch — shown to the user before they commit. */
export function transferPreview(
  entries: MonthlyEntry[],
  templates: SpendingTemplate[],
  installmentPlans: InstallmentPlan[],
  target: CategoryTarget
): TransferPreview {
  return {
    entries: entries.filter((e) => matchesTarget(e.categoryId, e.subcategoryId, target)).length,
    templates: templates.filter((t) => matchesTarget(t.categoryId, t.subcategoryId, target)).length,
    installmentPlans: installmentPlans.filter((p) => matchesTarget(p.categoryId, p.subcategoryId, target)).length,
  };
}

export interface DuplicateSubcategoryGroup {
  name: string; // display name, from the first row in the group
  rows: Subcategory[]; // 2+ rows, one per distinct category, all with the same normalized name
}

/**
 * Same-named subcategories living under 2+ different categories — a
 * subcategory naturally belongs to exactly one category, so this is almost
 * always a data bug (e.g. a subcategory that got mis-parented onto the wrong
 * category at some point and never merged back). Computed live from current
 * data on every render, not a one-time migration, so it stays accurate and
 * visible no matter how the duplicate got there. Surfaced in Categories.tsx
 * with a "Mesclar" action that uses the same reassignCategory machinery as
 * TransferModal, then deletes the now-unused duplicate rows.
 */
export function duplicateSubcategoryGroups(subcategories: Subcategory[]): DuplicateSubcategoryGroup[] {
  const byName = new Map<string, Subcategory[]>();
  for (const s of subcategories) {
    const key = normalizeName(s.name);
    if (!byName.has(key)) byName.set(key, []);
    byName.get(key)!.push(s);
  }
  const groups: DuplicateSubcategoryGroup[] = [];
  for (const rows of byName.values()) {
    if (new Set(rows.map((r) => r.categoryId)).size > 1) {
      groups.push({ name: rows[0].name, rows });
    }
  }
  return groups;
}
