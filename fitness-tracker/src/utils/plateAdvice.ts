import type { BodyEntry, FoodCategory, FoodEntry, Goal, GoalTarget, Profile, WorkoutSession, FitnessPlan } from '../types';
import type { Insight } from '../ai/InsightList';
import { addDays, format } from 'date-fns';
import { calcAge, latestValue } from './healthMetrics';
import { goalAt } from './goalTargets';
import { sumMacros, type MacroTotals } from './macros';
import { t } from '../i18n';

/**
 * Which portions should get bigger or smaller, from the last two weeks of the food log.
 * Plain arithmetic over what was logged, free; the AI (src/ai/) only builds on top of it.
 *
 * Yardsticks: WHO's 400 g of vegetables and fruit a day (split 240/160) and free sugars
 * under 10% of energy, plus the person's own calorie and protein goals. Whatever calories
 * are left after those moves come out of, or go into, the carbs.
 */
export type PlateGroup = 'vegetable' | 'fruit' | 'protein' | 'carb' | 'sweet' | 'fat';

export interface PortionAdvice {
  group: PlateGroup;
  /** Average grams a day now, and the suggestion. */
  now: number;
  target: number;
  change: 'up' | 'down' | 'ok';
}
export interface PlateAdvice {
  /** Days with enough food logged to read (partial days would look like dieting). */
  days: number;
  average: MacroTotals;
  calorieGoal: number;
  proteinGoal?: number;
  portions: PortionAdvice[];
}
export interface PlateInput {
  entries: FoodEntry[];
  goalTargets: GoalTarget[];
  /** Fallbacks from the body profile (useHealthMetrics) when no goal was set by hand. */
  proteinTarget?: number;
  fatTarget?: number;
  /** Under a healthy weight: never suggest eating less. */
  underweight?: boolean;
  today: string; // YYYY-MM-DD
}

const WINDOW_DAYS = 14;
const FULL_DAY_KCAL = 800;
const VEGETABLES_G = 240;
const FRUIT_G = 160;
const MIN_CALORIE_GOAL = 1500; // below this the app never advises cutting

/** Typical kcal per gram as eaten: turns an entry logged only in kcal into grams. */
const DENSITY: Record<FoodCategory, number> = { vegetable: 0.35, fruit: 0.6, protein: 1.8, carb: 1.3, massa: 1.6, sweet: 4, fat: 7, other: 1.5 };
const PROTEIN_SHARE = 0.27; // cooked lean meat, fish: grams of protein per gram

const round10 = (n: number) => Math.round(n / 10) * 10;
const dayBefore = (iso: string, n: number) => format(addDays(new Date(`${iso}T12:00:00`), -n), 'yyyy-MM-dd');

/** Entries of the full days in the last two weeks, today left out because it is not over. */
export function loggedDays(entries: FoodEntry[], today: string): { days: string[]; entries: FoodEntry[] } {
  const from = dayBefore(today, WINDOW_DAYS);
  const recent = entries.filter((e) => e.date >= from && e.date < today);
  const kcal = new Map<string, number>();
  for (const e of recent) kcal.set(e.date, (kcal.get(e.date) ?? 0) + e.calories);
  const days = [...kcal].filter(([, c]) => c >= FULL_DAY_KCAL).map(([d]) => d).sort();
  const keep = new Set(days);
  return { days, entries: recent.filter((e) => keep.has(e.date)) };
}

function byCategory(entries: FoodEntry[]): Record<FoodCategory, { grams: number; kcal: number }> {
  const out = Object.fromEntries((Object.keys(DENSITY) as FoodCategory[]).map((c) => [c, { grams: 0, kcal: 0 }])) as Record<FoodCategory, { grams: number; kcal: number }>;
  for (const e of entries) {
    const parts = e.categoryBreakdown ? Object.entries(e.categoryBreakdown) as [FoodCategory, number][] : [[e.category ?? 'other', 100] as [FoodCategory, number]];
    for (const [cat, pct] of parts) {
      const row = out[cat] ?? out.other;
      const kcal = e.calories * (pct / 100);
      row.kcal += kcal;
      // A mixed dish's grams are split by calories, which would call salad with oil mostly
      // oil: use each part's own density instead.
      row.grams += e.grams != null && !e.categoryBreakdown ? e.grams : kcal / DENSITY[cat in DENSITY ? cat : 'other'];
    }
  }
  return out;
}

export function plateAdvice({ entries, goalTargets, proteinTarget, fatTarget, underweight, today }: PlateInput): PlateAdvice | null {
  const { days, entries: food } = loggedDays(entries, today);
  if (days.length < 3) return null;
  const n = days.length;
  const totals = sumMacros(food);
  const average: MacroTotals = { calories: Math.round(totals.calories / n), protein: Math.round(totals.protein / n), carbs: Math.round(totals.carbs / n), fat: Math.round(totals.fat / n) };
  const goal = goalAt(goalTargets, today);
  const calorieGoal = goal.calorieGoal;
  const proteinGoal = goal.proteinGoal ?? proteinTarget;
  const mayCut = !underweight && calorieGoal >= MIN_CALORIE_GOAL;

  const sums = byCategory(food);
  const perDay = (...cats: FoodCategory[]) => {
    const grams = cats.reduce((s, c) => s + sums[c].grams, 0) / n;
    const kcal = cats.reduce((s, c) => s + sums[c].kcal, 0) / n;
    return { grams, kcal, density: grams > 0 ? kcal / grams : DENSITY[cats[0]] };
  };
  const veg = perDay('vegetable');
  const fruit = perDay('fruit');
  const protein = perDay('protein');
  const carb = perDay('carb', 'massa');
  const sweet = perDay('sweet');
  const fat = perDay('fat');

  const target: Record<PlateGroup, number> = {
    vegetable: Math.max(veg.grams, VEGETABLES_G),
    fruit: Math.max(fruit.grams, FRUIT_G),
    protein: protein.grams,
    carb: carb.grams,
    sweet: sweet.grams,
    fat: fat.grams,
  };
  if (proteinGoal && average.protein < proteinGoal * 0.93) target.protein += (proteinGoal - average.protein) / PROTEIN_SHARE;
  const sweetLimit = calorieGoal * 0.1;
  if (sweet.kcal > sweetLimit) target.sweet = sweetLimit / sweet.density;
  if (mayCut && fatTarget && average.fat > fatTarget * 1.2 && fat.grams > 0) target.fat = Math.max(fat.grams * 0.6, fat.grams - (average.fat - fatTarget));

  const now: Record<PlateGroup, { grams: number; density: number }> = { vegetable: veg, fruit, protein, carb, sweet, fat };
  const moved = (Object.keys(target) as PlateGroup[]).reduce((s, g) => s + (target[g] - now[g].grams) * now[g].density, 0);
  const room = calorieGoal - (average.calories + moved);
  if (room < -100 && mayCut) target.carb = Math.max(carb.grams * 0.7, carb.grams + room / carb.density);
  else if (room > 150) target.carb = carb.grams + Math.min(room / carb.density, 200);

  const portions = (Object.keys(target) as PlateGroup[]).map((group): PortionAdvice => {
    const a = round10(now[group].grams);
    const b = round10(target[group]);
    // Under 20 g, or a tenth, is noise in a hand-kept log.
    const real = Math.abs(b - a) >= Math.max(group === 'sweet' || group === 'fat' ? 10 : 20, a * 0.1);
    return { group, now: a, target: real ? b : a, change: !real ? 'ok' : b > a ? 'up' : 'down' };
  });
  return { days: n, average, calorieGoal, proteinGoal: proteinGoal ? Math.round(proteinGoal) : undefined, portions };
}

const RANK = { warning: 0, tip: 1, info: 2, good: 3 } as const;

/** Findings around the plate: how far from the goals, how reliable the log is, alcohol, training. */
export function coachInsights(advice: PlateAdvice | null, input: PlateInput, sessions: WorkoutSession[]): Insight[] {
  const { today, entries } = input;
  const from = dayBefore(today, WINDOW_DAYS);
  const out: Insight[] = [];
  if (advice) {
    const { average, calorieGoal, proteinGoal, days } = advice;
    const off = average.calories / calorieGoal - 1;
    if (Math.abs(off) <= 0.07) {
      out.push({ id: 'kcal', kind: 'good', to: '/food', title: t('coach.kcalOk.title'), text: t('coach.kcal.text', { avg: average.calories, goal: calorieGoal }) });
    } else {
      out.push({
        id: 'kcal', kind: 'tip', to: '/food',
        title: t(off > 0 ? 'coach.kcalOver.title' : 'coach.kcalUnder.title', { kcal: Math.abs(average.calories - calorieGoal) }),
        text: t('coach.kcal.text', { avg: average.calories, goal: calorieGoal }),
      });
    }
    if (proteinGoal) {
      const short = proteinGoal - average.protein;
      out.push(short > proteinGoal * 0.07
        ? { id: 'protein', kind: 'tip', title: t('coach.proteinLow.title', { g: Math.round(short) }), text: t('coach.proteinLow.text', { avg: average.protein, goal: proteinGoal, meat: round10(short / PROTEIN_SHARE), eggs: Math.max(1, Math.round(short / 6)) }) }
        : { id: 'protein', kind: 'good', title: t('coach.proteinOk.title'), text: t('coach.proteinOk.text', { avg: average.protein, goal: proteinGoal }) });
    }
    if (days < 8) out.push({ id: 'log', kind: 'info', to: '/food', title: t('coach.fewDays.title', { n: days }), text: t('coach.fewDays.text') });
  }
  const drinking = new Set(entries.filter((e) => e.meal === 'alcohol' && e.date >= from && e.date < today).map((e) => e.date)).size;
  if (drinking >= 4) out.push({ id: 'alcohol', kind: 'tip', title: t('coach.alcohol.title', { n: drinking }), text: t('coach.alcohol.text') });
  const lastSession = sessions.filter((s) => s.date <= today).reduce((m, s) => (s.date > m ? s.date : m), '');
  if (lastSession && lastSession < dayBefore(today, 5) && lastSession >= dayBefore(today, 60)) {
    const idle = Math.round((Date.parse(today) - Date.parse(lastSession)) / 86_400_000);
    out.push({ id: 'idle', kind: 'tip', to: '/workouts', title: t('coach.idle.title', { n: idle }), text: t('coach.idle.text') });
  }
  return out.sort((a, b) => RANK[a.kind] - RANK[b.kind]);
}

export interface CoachFactsInput extends PlateInput {
  profile: Profile;
  body: BodyEntry[];
  sessions: WorkoutSession[];
  goals: Goal[];
  plan?: FitnessPlan;
}

/** What the AI gets: neutral body data, averages, common foods, training. No name, no photos. */
export function coachFacts(input: CoachFactsInput): object {
  const { entries, profile, body, sessions, today, plan } = input;
  const advice = plateAdvice(input);
  const from = dayBefore(today, WINDOW_DAYS);
  const eaten = sumMacros(entries.filter((e) => e.date === today));
  const goal = goalAt(input.goalTargets, today);
  const proteinGoal = goal.proteinGoal ?? input.proteinTarget;
  const foods = new Map<string, { name: string; times: number; grams: number; withGrams: number; kcal: number }>();
  for (const e of entries.filter((x) => x.date >= from && x.date <= today)) {
    const f = foods.get(e.name) ?? { name: e.name, times: 0, grams: 0, withGrams: 0, kcal: 0 };
    f.times += 1;
    f.kcal += e.calories;
    if (e.grams != null) { f.grams += e.grams; f.withGrams += 1; }
    foods.set(e.name, f);
  }
  const training = new Map<string, { sessions: number; minutes: number }>();
  for (const s of sessions.filter((x) => x.date >= from && x.date <= today)) {
    const row = training.get(s.type) ?? { sessions: 0, minutes: 0 };
    row.sessions += 1;
    row.minutes += s.durationMin || 0;
    training.set(s.type, row);
  }
  const weights = body.filter((b) => b.weight != null && b.date >= dayBefore(today, 60)).sort((a, b) => a.date.localeCompare(b.date));
  return {
    today,
    person: {
      age: profile.birthYear ? calcAge(profile.birthYear) : undefined,
      sex: profile.gender, heightCm: profile.height || undefined, activity: profile.activityLevel, aim: profile.bodyGoal,
      weightKg: latestValue(body, 'weight'), bodyFatPct: latestValue(body, 'bodyFat'), waistCm: latestValue(body, 'waist'),
      weightsLast60Days: weights.slice(-8).map((w) => ({ date: w.date, kg: w.weight })),
    },
    dailyGoals: { kcal: goal.calorieGoal, proteinG: proteinGoal && Math.round(proteinGoal), fatG: input.fatTarget && Math.round(input.fatTarget) },
    otherGoals: input.goals.map((g) => ({ type: g.type, target: g.target })).slice(0, 10),
    writtenPlan: plan?.text.slice(0, 1200),
    averagePerDay: advice && { fullDaysLogged: advice.days, ...advice.average },
    portionsPerDay: advice?.portions.map((p) => ({ group: p.group, nowG: p.now, suggestedG: p.target })),
    todaySoFar: { ...eaten, foods: entries.filter((e) => e.date === today).slice(0, 25).map((e) => ({ meal: e.meal, name: e.name, grams: e.grams, kcal: Math.round(e.calories) })) },
    leftToday: { kcal: Math.round(goal.calorieGoal - eaten.calories), proteinG: proteinGoal && Math.round(proteinGoal - eaten.protein) },
    foodsLast14Days: [...foods.values()].sort((a, b) => b.kcal - a.kcal).slice(0, 30).map((f) => ({ name: f.name, times: f.times, averageG: f.withGrams ? Math.round(f.grams / f.withGrams) : undefined, averageKcal: Math.round(f.kcal / f.times) })),
    trainingLast14Days: [...training].map(([type, v]) => ({ type, ...v })),
    alreadyShown: coachInsights(advice, input, sessions).map((i) => i.title),
  };
}
