// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { useTemplateStore } from './templateStore';
import { useFinancialStore } from './financialStore';
import { migratePersonalLessons } from './lessonTemplates';

describe('migratePersonalLessons', () => {
  beforeEach(() => {
    localStorage.clear();
    useTemplateStore.setState(useTemplateStore.getInitialState(), true);
    useFinancialStore.setState(useFinancialStore.getInitialState(), true);
  });

  it('waits for templates, then turns "Personal" into a lesson schedule and recounts its months', () => {
    expect(migratePersonalLessons()).toBe(false);
    useTemplateStore.setState({ templates: [{ id: 'p', name: 'Personal', categoryId: 'cat-lazer', plannedAmount: 240000, monthlyAmounts: { 2027: { 1: 280000 } }, isRecurring: true, recurringMonths: [], recurringYears: [] }] });
    useFinancialStore.setState({ entries: [
      { id: 'e1', year: 2027, month: 1, templateId: 'p', categoryId: 'cat-lazer', name: 'Personal', plannedAmount: 280000, isPaid: false },
      { id: 'e2', year: 2026, month: 12, templateId: 'p', categoryId: 'cat-lazer', name: 'Personal', plannedAmount: 240000, isPaid: true, actualAmount: 240000 },
    ] });
    expect(migratePersonalLessons()).toBe(true);
    const tpl = useTemplateStore.getState().templates[0];
    expect(tpl.lessons?.people).toHaveLength(2);
    expect(tpl.monthlyAmounts).toBeUndefined();
    const [e1, e2] = useFinancialStore.getState().entries;
    expect(e1.plannedAmount).toBe(25 * 11000);
    expect(e2).toMatchObject({ plannedAmount: 280000, actualAmount: 240000 });
    // Runs once.
    useTemplateStore.getState().updateTemplate('p', { lessons: undefined });
    migratePersonalLessons();
    expect(useTemplateStore.getState().templates[0].lessons).toBeUndefined();
  });
});
