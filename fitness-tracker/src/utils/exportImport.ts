import { ACTIVITY_LABELS } from '../components/workouts/activityMeta';
import { DIRECTION_LABELS, GOAL_TYPES_BY_HORIZON } from './goals';
import { today } from './dates';
import type {
  BodyEntry,
  BodyPhoto,
  FoodEntry,
  Goal,
  GoalTarget,
  Profile,
  Recipe,
  SupplementEntry,
  WorkoutSession,
} from '../types';
import { t } from '../i18n';

// Full backup of the app: every persisted Zustand store (see CLAUDE.md § Zustand
// stores — the ephemeral workoutSyncStore is deliberately left out) plus every
// body photo from IndexedDB. Photo `dataUrl`s are already base64, so they go in
// the JSON as-is.
//
// The pre-v1 "Export data as JSON" button wrote the raw persisted blobs under
// food/body/workouts/supplements/goals with no version, and left out recipes
// and photos. Those files are refused (see validateBackup) rather than half-
// restored, since importing one would silently wipe recipes and photos.
export const EXPORT_VERSION = 1;
export const EXPORT_APP = 'fitness-tracker';

/** One field per persisted store slice, plus photos. */
export interface BackupSections {
  foodEntries: FoodEntry[];
  workoutSessions: WorkoutSession[];
  bodyEntries: BodyEntry[];
  profile: Profile;
  goalTargets: GoalTarget[];
  supplementEntries: SupplementEntry[];
  goals: Goal[];
  recipes: Recipe[];
  photos: BodyPhoto[];
}

export interface BackupPayload extends BackupSections {
  app: typeof EXPORT_APP;
  version: number;
  exportedAt: string;
}

export type ImportResult = { ok: true; data: BackupSections } | { ok: false; error: string };

export function buildBackupPayload(data: BackupSections, now = new Date()): BackupPayload {
  return { app: EXPORT_APP, version: EXPORT_VERSION, exportedAt: now.toISOString(), ...data };
}

export function backupFilename(date = today()): string {
  return `fitness-backup-${date}.json`;
}

/**
 * Triggers a download of `payload` as pretty JSON. The object URL is revoked on
 * a delay: revoking right after `click()` can cancel the download before the
 * browser has started reading the blob (and a backup with photos is large).
 */
export function downloadJSON(payload: unknown, filename: string): void {
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Reads and JSON-parses a file; rejects with a user-facing message. */
export async function readBackupFile(file: File): Promise<unknown> {
  let text: string;
  try {
    text = await file.text();
  } catch {
    throw new Error('Could not read the file.');
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new Error('Invalid file: not valid JSON.');
  }
}

// ── Validation ───────────────────────────────────────────────────────────────
// Checks every field the screens rely on (ids, dates, names, numbers, and the
// enums that index label/icon lookups), plus the type of every optional field
// when present. Anything else in an item is passed through untouched.

type FieldKind =
  | 'string'
  | 'number'
  | 'boolean'
  | 'date'
  | 'array'
  | 'object'
  | { oneOf: readonly string[] };
type Field = FieldKind | { optional: FieldKind };
type Shape = Record<string, Field>;

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function kindOk(value: unknown, kind: FieldKind): boolean {
  if (typeof kind === 'object') return typeof value === 'string' && kind.oneOf.includes(value);
  switch (kind) {
    case 'string': return typeof value === 'string';
    case 'number': return typeof value === 'number' && Number.isFinite(value);
    case 'boolean': return typeof value === 'boolean';
    case 'date': return typeof value === 'string' && DATE_RE.test(value);
    case 'array': return Array.isArray(value);
    case 'object': return isObject(value);
  }
}

function fieldOk(value: unknown, field: Field): boolean {
  if (typeof field === 'object' && 'optional' in field) {
    return value === undefined || value === null || kindOk(value, field.optional);
  }
  return kindOk(value, field);
}

const opt = (kind: FieldKind): Field => ({ optional: kind });

const MEAL_TYPES = ['breakfast', 'lunch', 'dinner', 'snack', 'dessert', 'alcohol', 'other'] as const;
const ACTIVITY_TYPES = Object.keys(ACTIVITY_LABELS);
const GOAL_TYPES = Object.values(GOAL_TYPES_BY_HORIZON).flat();
const GOAL_DIRECTIONS = Object.keys(DIRECTION_LABELS);
const PHOTO_SIDES = ['front', 'back', 'left', 'right'] as const;

const INGREDIENT_SHAPE: Shape = {
  id: 'string', foodId: 'string', foodName: 'string', grams: 'number',
  caloriesPer100g: 'number', proteinPer100g: 'number', carbsPer100g: 'number', fatPer100g: 'number',
};

type ListKey = Exclude<keyof BackupSections, 'profile'>;

const LISTS: Record<ListKey, { label: string; shape: Shape }> = {
  foodEntries: {
    get label() { return t('exp.item.food'); },
    shape: {
      id: 'string', date: 'date', meal: { oneOf: MEAL_TYPES }, name: 'string', calories: 'number',
      protein: opt('number'), carbs: opt('number'), fat: opt('number'), grams: opt('number'),
      note: opt('string'), category: opt('string'), per100g: opt('object'), categoryBreakdown: opt('object'),
    },
  },
  workoutSessions: {
    get label() { return t('exp.item.workout'); },
    shape: {
      id: 'string', date: 'date', type: { oneOf: ACTIVITY_TYPES }, name: 'string', durationMin: 'number',
      caloriesBurned: opt('number'), caloriesEstimated: opt('boolean'), note: opt('string'),
      exercises: opt('array'), syncId: opt('string'), externalId: opt('string'),
    },
  },
  bodyEntries: {
    get label() { return t('exp.item.body'); },
    shape: {
      id: 'string', date: 'date', weight: opt('number'), bodyFat: opt('number'), chest: opt('number'),
      waist: opt('number'), hips: opt('number'), thigh: opt('number'), arm: opt('number'),
      bodyDensity: opt('number'), skinfolds: opt('object'), note: opt('string'),
    },
  },
  goalTargets: {
    get label() { return t('exp.item.goalTarget'); },
    shape: { id: 'string', date: 'date', calorieGoal: opt('number'), proteinGoal: opt('number') },
  },
  supplementEntries: {
    get label() { return t('exp.item.supplement'); },
    shape: { id: 'string', date: 'date', name: 'string', amount: 'number', unit: 'string', note: opt('string') },
  },
  goals: {
    get label() { return t('exp.item.goal'); },
    shape: {
      id: 'string', type: { oneOf: GOAL_TYPES }, target: 'number', direction: { oneOf: GOAL_DIRECTIONS },
      startDate: 'date', baseline: opt('number'), note: opt('string'),
    },
  },
  recipes: {
    get label() { return t('exp.item.recipe'); },
    shape: { id: 'string', name: 'string', ingredients: 'array', servingName: opt('string'), note: opt('string') },
  },
  photos: {
    get label() { return t('exp.item.photo'); },
    shape: { id: 'string', date: 'date', dataUrl: 'string', side: opt({ oneOf: PHOTO_SIDES }), note: opt('string') },
  },
};

const PROFILE_SHAPE: Shape = {
  height: 'number', birthYear: opt('number'), name: opt('string'),
  bodyGoal: opt({ oneOf: ['muscle', 'lose_weight', 'maintain', 'other'] }),
  gender: opt({ oneOf: ['male', 'female'] }),
  activityLevel: opt({ oneOf: ['sedentary', 'light', 'moderate', 'active', 'very_active'] }),
};

const badField = (item: Record<string, unknown>, shape: Shape) =>
  Object.keys(shape).find((f) => !fieldOk(item[f], shape[f]));

function checkList(json: Record<string, unknown>, key: ListKey): string | null {
  const value = json[key];
  const { label, shape } = LISTS[key];
  if (!Array.isArray(value)) return t('exp.missing', { key });
  const seen = new Set<string>();
  for (let i = 0; i < value.length; i++) {
    const item = value[i];
    if (!isObject(item)) return t('exp.malformed', { label, n: i + 1 });
    const bad = badField(item, shape);
    if (bad) return t('exp.malformedField', { label, n: i + 1, field: bad });
    const id = item.id as string;
    if (seen.has(id)) return t('exp.dupId', { label, id: String(id) });
    seen.add(id);
  }
  return null;
}

function checkRecipeIngredients(recipes: Recipe[]): string | null {
  for (let i = 0; i < recipes.length; i++) {
    const ings = recipes[i].ingredients as unknown[];
    for (let j = 0; j < ings.length; j++) {
      const ing = ings[j];
      if (!isObject(ing) || badField(ing, INGREDIENT_SHAPE)) {
        return t('exp.badIngredient', { n: i + 1, j: j + 1 });
      }
    }
  }
  return null;
}

function checkPhotoData(photos: BodyPhoto[]): string | null {
  const i = photos.findIndex((p) => !p.dataUrl.startsWith('data:image/'));
  return i === -1 ? null : t('exp.badPhoto', { n: i + 1 });
}

/**
 * Pure check of a parsed backup file. Returns the typed sections, or an
 * English error message suitable for showing the user as-is.
 */
export function validateBackup(json: unknown): ImportResult {
  if (!isObject(json)) return { ok: false, error: t('exp.notFitness') };
  if (json.version === undefined && 'food' in json && 'workouts' in json) {
    return {
      ok: false,
      error: t('exp.old'),
    };
  }
  if (json.app !== EXPORT_APP) return { ok: false, error: t('exp.notFitness') };
  if (typeof json.version !== 'number' || !Number.isInteger(json.version) || json.version < 1) {
    return { ok: false, error: t('exp.version') };
  }
  if (json.version > EXPORT_VERSION) {
    return { ok: false, error: t('exp.newer', { v: String(json.version) }) };
  }

  for (const key of Object.keys(LISTS) as ListKey[]) {
    const error = checkList(json, key);
    if (error) return { ok: false, error };
  }
  if (!isObject(json.profile)) return { ok: false, error: t('exp.profile') };
  const badProfile = badField(json.profile, PROFILE_SHAPE);
  if (badProfile) return { ok: false, error: t('exp.profileField', { field: badProfile }) };

  const data: BackupSections = {
    foodEntries: json.foodEntries as FoodEntry[],
    workoutSessions: json.workoutSessions as WorkoutSession[],
    bodyEntries: json.bodyEntries as BodyEntry[],
    profile: json.profile as unknown as Profile,
    goalTargets: json.goalTargets as GoalTarget[],
    supplementEntries: json.supplementEntries as SupplementEntry[],
    goals: json.goals as Goal[],
    recipes: json.recipes as Recipe[],
    photos: json.photos as BodyPhoto[],
  };
  const deepError = checkRecipeIngredients(data.recipes) ?? checkPhotoData(data.photos);
  if (deepError) return { ok: false, error: deepError };
  return { ok: true, data };
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Per-section counts, in display order — shared by the confirm text and the success message. */
export function backupCounts(data: BackupSections): string[] {
  return [
    plural(data.foodEntries.length, 'food entry', 'food entries'),
    plural(data.workoutSessions.length, 'workout'),
    plural(data.bodyEntries.length, 'body entry', 'body entries'),
    plural(data.goalTargets.length, 'daily goal'),
    plural(data.supplementEntries.length, 'supplement log'),
    plural(data.goals.length, 'goal'),
    plural(data.recipes.length, 'recipe'),
    plural(data.photos.length, 'photo'),
  ];
}

/** Confirmation text: everything the import is about to overwrite. */
export function describeBackup(data: BackupSections): string {
  return (
    t('exp.confirm', { counts: backupCounts(data).join(', ') })
  );
}
