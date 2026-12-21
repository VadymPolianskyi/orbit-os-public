import type { DosageForm, Person } from '../../types';

const FORM_EMOJI: Partial<Record<DosageForm, string>> = {
  tablet: '💊', capsule: '💊', effervescent: '🫧', syrup: '🍯', drops: '💧', 'oral-solution': '🧴', sachet: '🧂',
  cream: '🧴', ointment: '🧴', gel: '🧴', spray: '💨', 'nasal-spray': '👃', 'eye-drops': '👁️', 'ear-drops': '👂',
  suppository: '💊', lozenge: '🍬', patch: '🩹', inhaler: '🌬️',
};
export const formEmoji = (form?: DosageForm) => (form && FORM_EMOJI[form]) || '💊';

export const PERSON_COLORS: Record<string, { dot: string; ring: string; soft: string }> = {
  teal: { dot: 'bg-teal-500', ring: 'ring-teal-500', soft: 'bg-teal-50 dark:bg-teal-400/10 text-teal-700 dark:text-teal-300' },
  rose: { dot: 'bg-rose-500', ring: 'ring-rose-500', soft: 'bg-rose-50 dark:bg-rose-400/10 text-rose-700 dark:text-rose-300' },
  sky: { dot: 'bg-sky-500', ring: 'ring-sky-500', soft: 'bg-sky-50 dark:bg-sky-400/10 text-sky-700 dark:text-sky-300' },
  amber: { dot: 'bg-amber-500', ring: 'ring-amber-500', soft: 'bg-amber-50 dark:bg-amber-400/10 text-amber-700 dark:text-amber-300' },
};
export const personColor = (p?: Person) => PERSON_COLORS[p?.color ?? 'teal'] ?? PERSON_COLORS.teal;

