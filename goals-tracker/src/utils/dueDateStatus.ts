import { differenceInCalendarDays, isValid, parseISO } from 'date-fns';
import { t } from '../i18n';

// Purely derived, informational overlay on top of Task.dueDate / Goal.targetDate —
// never stored, never affects the manual `status` field or the progress
// calculations in utils/progress.ts. Recomputed at render/selector time against
// "today" so it's always current without any persistence or background job.
export type DueDateUrgency = 'overdue' | 'due-soon' | 'on-track' | 'none';

const DUE_SOON_WINDOW_DAYS = 7;

// Signed day count, negative = in the past. Null when there's no due date or
// it doesn't parse as a valid date (defensive — dueDate/targetDate are just
// optional strings in the type, nothing guarantees the value is well-formed).
export function daysUntilDue(dueDate: string | undefined, today: Date = new Date()): number | null {
  if (!dueDate) return null;
  const parsed = parseISO(dueDate);
  if (!isValid(parsed)) return null;
  return differenceInCalendarDays(parsed, today);
}

export function dueDateUrgency(dueDate: string | undefined, today: Date = new Date()): DueDateUrgency {
  const days = daysUntilDue(dueDate, today);
  if (days === null) return 'none';
  if (days < 0) return 'overdue';
  if (days <= DUE_SOON_WINDOW_DAYS) return 'due-soon';
  return 'on-track';
}

// Short human label for badges/lists — assumes dueDate is already known-valid
// (callers only reach here after checking urgency isn't 'none').
export function dueDateLabel(dueDate: string, today: Date = new Date()): string {
  const days = daysUntilDue(dueDate, today) ?? 0;
  if (days === 0) return t('utils.due.today');
  if (days < 0) return t('utils.due.overdue', { days: Math.abs(days) });
  return t('utils.due.inDays', { days });
}
