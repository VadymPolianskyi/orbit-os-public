import type { ActivityType } from '../../types';
import { t, dicts, type TKey } from '../../i18n';

// Plain data about each activity type — kept out of ActivityIcon.tsx so that
// file only exports components (React Fast Refresh requirement).

const ACTIVITY_LABEL_KEYS = {
  gym: 'workouts.type.gym',
  muaythai: 'workouts.type.muaythai',
  surfing: 'workouts.type.surfing',
  running: 'workouts.type.running',
  walking: 'workouts.type.walking',
  hiking: 'workouts.type.hiking',
  cycling: 'workouts.type.cycling',
  swimming: 'workouts.type.swimming',
  hiit: 'workouts.type.hiit',
  yoga: 'workouts.type.yoga',
  other: 'workouts.type.other',
} as const satisfies Record<ActivityType, TKey>;

/** The activity's name in the current language. */
export function activityLabel(type: ActivityType): string {
  return t(ACTIVITY_LABEL_KEYS[type] ?? 'workouts.type.other');
}

/**
 * Display labels by activity type. Each read calls t(), so it follows the current
 * language (never a value frozen at module load). The keys are the stored enum ids.
 */
export const ACTIVITY_LABELS: Readonly<Record<ActivityType, string>> = Object.defineProperties(
  {} as Record<ActivityType, string>,
  Object.fromEntries(
    (Object.keys(ACTIVITY_LABEL_KEYS) as ActivityType[]).map((type) => [
      type,
      { enumerable: true, get: () => activityLabel(type) },
    ]),
  ),
);

/**
 * A session's title. A session saved without a name of its own stores its activity's
 * label (in whatever language was on then): that one is shown in today's language.
 */
export function workoutDisplayName(session: { name?: string; type: ActivityType }): string {
  return isDefaultWorkoutName(session) ? activityLabel(session.type) : session.name!;
}

/** True when the session's name is empty or just its activity's label, in either language. */
export function isDefaultWorkoutName({ name, type }: { name?: string; type: ActivityType }): boolean {
  if (!name) return true;
  const key = ACTIVITY_LABEL_KEYS[type];
  return !!key && (name === dicts.en[key] || name === dicts.pt[key]);
}

export const ACTIVITY_TYPES: ActivityType[] = [
  'gym', 'muaythai', 'surfing', 'running', 'walking', 'hiking', 'cycling', 'swimming', 'hiit', 'yoga', 'other',
];

// One hue per activity, used by the burned-calories chart and the training
// calendar legend. Kept distinct from the food-category palette in
// `data/foodCategories.ts` so the two never read as related.
export const ACTIVITY_COLORS: Record<ActivityType, string> = {
  gym: '#f97316',      // orange — the app accent, the most common session
  muaythai: '#dc2626', // red — highest intensity
  surfing: '#0ea5e9',
  running: '#8b5cf6',
  walking: '#94a3b8',
  hiking: '#65a30d',
  cycling: '#14b8a6',
  swimming: '#3b82f6',
  hiit: '#eab308',
  yoga: '#ec4899',
  other: '#64748b',
};
