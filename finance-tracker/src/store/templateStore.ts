import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { guardedStorage } from '../utils/guardedStorage';
import { nanoid } from './nanoid';
import type { SpendingTemplate } from '../types';
import { useFinancialStore } from './financialStore';

interface TemplateState {
  templates: SpendingTemplate[];
  addTemplate: (t: Omit<SpendingTemplate, 'id'>) => string;
  updateTemplate: (id: string, t: Partial<SpendingTemplate>) => void;
  // Also detaches (templateId cleared) every entry generated from it — the
  // entries themselves are kept as standalone history.
  deleteTemplate: (id: string) => void;
  getTemplatesForMonth: (year: number, month: number) => SpendingTemplate[];

  // Bulk: re-tag every template matching a category (or one specific subcategory)
  // to a different category/subcategory, so future generated entries carry it too.
  reassignCategory: (
    from: { categoryId: string; subcategoryId?: string },
    to: { categoryId: string; subcategoryId?: string }
  ) => number;

  // Skip a single year+month occurrence without touching recurringMonths/recurringYears —
  // e.g. cancelled a subscription and didn't pay this one month, but it should keep recurring.
  addSkippedMonth: (templateId: string, year: number, month: number) => void;
  // Delete cascade from creditCardStore.deleteCard — clears both card fields
  // without re-syncing entries (financialStore clears those itself).
  clearCreditCardRefs: (creditCardId: string) => void;
  removeSkippedMonth: (templateId: string, year: number, month: number) => void;
}

export const useTemplateStore = create<TemplateState>()(
  persist(
    (set, get) => ({
      templates: [],

      addTemplate: (t) => {
        const id = nanoid();
        set((s) => ({ templates: [...s.templates, { ...t, id }] }));
        return id;
      },

      updateTemplate: (id, t) => {
        set((s) => ({
          templates: s.templates.map((x) => (x.id === id ? { ...x, ...t } : x)),
        }));
        // Push changes to all already-generated entries for this template
        const updated = get().templates.find((x) => x.id === id);
        if (updated) {
          useFinancialStore.getState().syncTemplateEntries(id, updated);
        }
      },

      deleteTemplate: (id) => {
        set((s) => ({ templates: s.templates.filter((x) => x.id !== id) }));
        useFinancialStore.getState().clearTemplateRefs(id);
      },

      clearCreditCardRefs: (creditCardId) =>
        set((s) => ({
          templates: s.templates.map((t) =>
            t.creditCardId === creditCardId || t.linkedCreditCardId === creditCardId || t.paysCardId === creditCardId
              ? {
                  ...t,
                  creditCardId: t.creditCardId === creditCardId ? undefined : t.creditCardId,
                  linkedCreditCardId: t.linkedCreditCardId === creditCardId ? undefined : t.linkedCreditCardId,
                  paysCardId: t.paysCardId === creditCardId ? undefined : t.paysCardId,
                }
              : t
          ),
        })),

      reassignCategory: (from, to) => {
        const matches = (t: SpendingTemplate) =>
          t.categoryId === from.categoryId &&
          (from.subcategoryId === undefined || t.subcategoryId === from.subcategoryId);
        const count = get().templates.filter(matches).length;
        set((s) => ({
          templates: s.templates.map((t) =>
            matches(t) ? { ...t, categoryId: to.categoryId, subcategoryId: to.subcategoryId } : t
          ),
        }));
        return count;
      },

      getTemplatesForMonth: (year, month) =>
        get().templates.filter((t) => {
          if (!t.isRecurring) return false;
          // recurringMonthsByYear[year] overrides recurringMonths for that year only —
          // a month excluded in one year must not silently exclude it in every other
          // year the template recurs in.
          const months = t.recurringMonthsByYear?.[year] ?? t.recurringMonths;
          return (
            (months.length === 0 || months.includes(month)) &&
            (!t.recurringYears || t.recurringYears.length === 0 || t.recurringYears.includes(year)) &&
            !(t.skippedMonths?.[year]?.includes(month))
          );
        }),

      addSkippedMonth: (templateId, year, month) => {
        set((s) => ({
          templates: s.templates.map((t) => {
            if (t.id !== templateId) return t;
            const forYear = t.skippedMonths?.[year] ?? [];
            if (forYear.includes(month)) return t;
            return { ...t, skippedMonths: { ...t.skippedMonths, [year]: [...forYear, month].sort((a, b) => a - b) } };
          }),
        }));
      },

      removeSkippedMonth: (templateId, year, month) => {
        set((s) => ({
          templates: s.templates.map((t) => {
            if (t.id !== templateId || !t.skippedMonths?.[year]?.includes(month)) return t;
            const forYear = t.skippedMonths[year].filter((m) => m !== month);
            const nextSkipped = { ...t.skippedMonths };
            if (forYear.length > 0) nextSkipped[year] = forYear;
            else delete nextSkipped[year];
            return { ...t, skippedMonths: nextSkipped };
          }),
        }));
      },
    }),
    {
      name: 'finance-templates',
      storage: createJSONStorage(() => guardedStorage),
      version: 2,
      // v0 stored monthlyAmounts as { [month]: amount }, applied to every year forever.
      // v1 nests it as { [year]: { [month]: amount } } so overrides are scoped to one year.
      // Existing flat overrides are kept only for the current year to preserve what's
      // currently on screen, instead of silently carrying them into every future year.
      // v2 adds recurringYears (missing = every year, same as the old behavior) so a
      // template's active months can also be limited to specific years.
      migrate: (persisted) => {
        const state = persisted as { templates?: SpendingTemplate[] };
        const currentYear = new Date().getFullYear();
        const templates = (state.templates ?? []).map((t) => {
          const ma = t.monthlyAmounts as unknown;
          let next = t;
          if (ma && typeof ma === 'object') {
            const isLegacyFlat = Object.values(ma).some((v) => typeof v === 'number');
            if (isLegacyFlat) next = { ...next, monthlyAmounts: { [currentYear]: ma as Record<number, number> } };
          }
          if (!next.recurringYears) next = { ...next, recurringYears: [] };
          return next;
        });
        return { ...state, templates };
      },
    }
  )
);
