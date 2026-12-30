import { t } from '../i18n';
export type MealType = 'breakfast' | 'lunch' | 'dinner' | 'snack' | 'dessert' | 'alcohol' | 'other';

// Composition category — what "part of the plate" a food belongs to,
// independent of MealType (which is about occasion/timing, not content).
export type FoodCategory = 'vegetable' | 'fruit' | 'protein' | 'carb' | 'massa' | 'sweet' | 'fat' | 'other';

export interface FoodPer100g {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
}

export interface FoodEntry {
  id: string;
  date: string; // YYYY-MM-DD
  meal: MealType;
  name: string;
  calories: number;
  protein?: number;
  carbs?: number;
  fat?: number;
  note?: string;
  grams?: number;       // actual grams logged (stored when picked from catalog)
  per100g?: FoodPer100g; // enables live recalc when editing
  category?: FoodCategory; // plate composition — vegetable/protein/carb/etc.
  categoryBreakdown?: Partial<Record<FoodCategory, number>>; // for mixed dishes — % of calories per category, sums to ~100
}

export type ActivityType =
  | 'gym'
  | 'muaythai'
  | 'surfing'
  | 'running'
  | 'walking'
  | 'hiking'
  | 'cycling'
  | 'swimming'
  | 'hiit'
  | 'yoga'
  | 'other';

export interface ExerciseSet {
  reps?: number;
  weight?: number;
  note?: string;
}

export interface Exercise {
  name: string;
  sets: ExerciseSet[];
}

export interface WorkoutSession {
  id: string;
  date: string; // YYYY-MM-DD
  type: ActivityType;
  name: string;
  durationMin: number;
  caloriesBurned?: number;
  /** True when caloriesBurned was estimated rather than recorded by a watch. */
  caloriesEstimated?: boolean;
  note?: string;
  exercises?: Exercise[];
  /** Server-side id of the Apple Health sync record this session was imported from. */
  syncId?: string;
  /** Apple Health's own workout UUID for an imported session, when the Shortcut sent one. */
  externalId?: string;
}

export interface BodyEntry {
  id: string;
  date: string; // YYYY-MM-DD
  weight?: number; // kg
  bodyFat?: number; // %
  chest?: number; // cm
  waist?: number; // cm
  hips?: number; // cm
  thigh?: number; // cm — right thigh
  arm?: number; // cm — right arm, relaxed
  bodyDensity?: number; // g/cm³, from a skinfold protocol
  skinfolds?: Skinfolds; // mm, one reading per site
  note?: string;
}

export type SkinfoldSite = 'triceps' | 'midaxillary' | 'chest' | 'abdominal' | 'suprailiac' | 'subscapular' | 'thigh';
export type Skinfolds = Partial<Record<SkinfoldSite, number>>;

export type PhotoSide = 'front' | 'back' | 'left' | 'right';

export const PHOTO_SIDE_LABELS: Record<PhotoSide, string> = {
  get front() { return t('body.side.front'); },
  get back() { return t('body.side.back'); },
  get left() { return t('body.side.left'); },
  get right() { return t('body.side.right'); },
};

export interface BodyPhoto {
  id: string;
  date: string; // YYYY-MM-DD
  side?: PhotoSide;
  dataUrl: string;
  note?: string;
}

/** A photo in the synced list; the picture is a file on the sync server. */
export interface PhotoRow {
  id: string;
  fileId: string;
  date: string; // YYYY-MM-DD
  side?: PhotoSide;
  note?: string;
}

/** A photo in this browser's IndexedDB. `movedAt`: it's in the account too, this is the kept original. */
export type LocalPhoto = BodyPhoto & { movedAt?: number };

/** What the gallery draws, wherever the picture is. */
export interface GalleryPhoto {
  id: string;
  date: string;
  side?: PhotoSide;
  note?: string;
  src: string;
  onlyHere: boolean; // in this browser and nowhere else
}

export type BodyGoal = 'muscle' | 'lose_weight' | 'maintain' | 'other';
export type Gender = 'male' | 'female';
export type ActivityLevel = 'sedentary' | 'light' | 'moderate' | 'active' | 'very_active';

export interface Profile {
  height: number; // cm
  birthYear?: number;
  name?: string;
  bodyGoal?: BodyGoal;
  gender?: Gender;
  activityLevel?: ActivityLevel;
}

/**
 * A daily calorie/protein goal effective from `date` onward, until superseded
 * by a later entry — so changing the goal today doesn't rewrite what past days
 * were judged against. See `src/utils/goalTargets.ts`'s `goalAt()` for the
 * "which entry applies on day X" lookup.
 */
export interface GoalTarget {
  id: string;
  date: string; // YYYY-MM-DD — effective from this date (inclusive)
  calorieGoal?: number;
  proteinGoal?: number;
}

export interface RecipeIngredient {
  id: string;          // nanoid, unique within the recipe
  foodId: string;      // id from FOOD_DATABASE
  foodName: string;    // denormalized for display
  grams: number;       // actual grams of this ingredient
  caloriesPer100g: number;
  proteinPer100g: number;
  carbsPer100g: number;
  fatPer100g: number;
}

export interface Recipe {
  id: string;
  name: string;
  servingName?: string;         // unit label shown in the food log: "dose", "porção", "fatia" …
  ingredients: RecipeIngredient[];
  note?: string;
}

export type SupplementUnit = 'g' | 'mg' | 'ml' | 'scoop';

export interface SupplementEntry {
  id: string;
  date: string; // YYYY-MM-DD
  name: string;
  amount: number;
  unit: SupplementUnit;
  note?: string;
}

// Goals split by the period they're judged over. This is not cosmetic grouping:
// a daily/weekly goal resets every period and is scored as usage-of-a-target,
// whereas a long-term goal is scored against where you STARTED (see `baseline`).
export type GoalHorizon = 'daily' | 'weekly' | 'long_term';

export type GoalType =
  // ─ daily ─
  | 'daily_calories'
  | 'daily_protein'
  | 'daily_carbs'
  | 'daily_fat'
  | 'daily_calories_burned'
  | 'daily_active_minutes'
  // ─ weekly ─
  | 'weekly_workouts'
  | 'weekly_active_minutes'
  | 'weekly_calories_burned'
  | 'weekly_rest_days'
  // ─ long term ─
  | 'weight_target'
  | 'body_fat'
  | 'waist_target'
  | 'total_workouts';

/**
 * `min` — hit at least the target (protein, workouts/week).
 * `max` — stay at or under it; a budget, not an achievement (calorie ceiling, rest days).
 * `reach` — converge on a value from wherever you started (weight, body fat, waist).
 */
export type GoalDirection = 'reach' | 'min' | 'max';

/**
 * A diet / training plan written for the person (usually by ChatGPT through the MCP
 * connector): the advice as text, plus the daily numbers it set. Shown at the top of
 * Goals. The numbers themselves live where the app already reads them (goalTargets for
 * calories/protein, daily_carbs/daily_fat goals); these copies only say what the plan was.
 */
export interface FitnessPlan {
  text: string;
  updatedAt: string; // ISO timestamp
  /** Person id of who set it, or 'chatgpt'. */
  by?: string;
  calories?: number;
  protein?: number;
  carbs?: number;
  fat?: number;
}

export interface Goal {
  id: string;
  type: GoalType;
  target: number;
  direction: GoalDirection;
  startDate: string; // YYYY-MM-DD
  /**
   * The measured value when the goal was created — the 0% anchor for `reach`
   * goals, so gaining 85→90kg reads as progress instead of "already there".
   * Absent on pre-v1 goals; those fall back to target-relative scoring.
   */
  baseline?: number;
  note?: string;
}
