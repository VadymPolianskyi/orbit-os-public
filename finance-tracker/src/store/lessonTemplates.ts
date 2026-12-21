// i18n-ignore-file: the names it writes are stored user data.
import { useTemplateStore } from './templateStore';
import type { LessonSchedule, SpendingTemplate } from '../types';
import { normalizeName } from '../utils/normalizeName';

/**
 * The personal trainer is paid per lesson: Vadym on Mon/Wed/Thu, Joyce on Tue/Wed/Fri,
 * R$ 100 a lesson, R$ 110 from Jan 2027 (decided Dec 2026). The "Personal" template used
 * to carry a hand-typed amount per month; it becomes a lesson schedule, so every month —
 * past ones too — is counted from the calendar. Done once (flag), and only to a
 * template that has no schedule yet.
 */
const FLAG = 'finance-personal-lessons-v1';
export const PERSONAL_SCHEDULE: LessonSchedule = {
  rates: [
    { from: '2000-01', rate: 10000 },
    { from: '2027-01', rate: 11000 },
  ],
  people: [
    { personId: 'vadym', name: 'Vadym', weekdays: [1, 3, 4] },
    { personId: 'joyce', name: 'Joyce', weekdays: [2, 3, 5] },
  ],
};

export const isPersonalTrainer = (t: SpendingTemplate) => normalizeName(t.name) === 'personal';

/** Returns true once it has run (or there was nothing to do with templates loaded). */
export function migratePersonalLessons(): boolean {
  if (localStorage.getItem(FLAG)) return true;
  const { templates, updateTemplate } = useTemplateStore.getState();
  if (templates.length === 0) return false; // not loaded / synced yet
  const tpl = templates.find(isPersonalTrainer);
  if (tpl && !tpl.lessons) updateTemplate(tpl.id, { lessons: PERSONAL_SCHEDULE, monthlyAmounts: undefined });
  localStorage.setItem(FLAG, '1');
  return true;
}

/** Runs the migration now, or as soon as templates arrive (first sync). */
export function startLessonTemplates(): () => void {
  if (migratePersonalLessons()) return () => {};
  const off = useTemplateStore.subscribe(() => { if (migratePersonalLessons()) off(); });
  return off;
}
