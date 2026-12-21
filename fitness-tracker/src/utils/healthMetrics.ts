import type { ActivityLevel, BodyEntry, BodyGoal, Gender } from '../types';
import { t } from '../i18n';

export const ACTIVITY_LEVELS: { value: ActivityLevel; label: string }[] = [
  { value: 'sedentary', get label() { return t('health.act.sedentary'); } },
  { value: 'light', get label() { return t('health.act.light'); } },
  { value: 'moderate', get label() { return t('health.act.moderate'); } },
  { value: 'active', get label() { return t('health.act.active'); } },
  { value: 'very_active', get label() { return t('health.act.very'); } },
];

export const ACTIVITY_MULTIPLIERS: Record<ActivityLevel, number> = {
  sedentary: 1.2,
  light: 1.375,
  moderate: 1.55,
  active: 1.725,
  very_active: 1.9,
};

export const BODY_GOALS: { value: BodyGoal; label: string; hint: string }[] = [
  { value: 'muscle', get label() { return t('health.goal.muscle'); }, get hint() { return t('health.goal.muscleHint'); } },
  { value: 'lose_weight', get label() { return t('health.goal.lose'); }, get hint() { return t('health.goal.loseHint'); } },
  { value: 'maintain', get label() { return t('health.goal.maintain'); }, get hint() { return t('health.goal.maintainHint'); } },
  { value: 'other', get label() { return t('health.goal.other'); }, get hint() { return t('health.goal.otherHint'); } },
];

export function latestValue(entries: BodyEntry[], field: keyof BodyEntry): number | undefined {
  const sorted = [...entries].filter((e) => e[field] != null).sort((a, b) => b.date.localeCompare(a.date));
  const v = sorted[0]?.[field];
  return typeof v === 'number' ? v : undefined;
}

export function calcAge(birthYear: number): number {
  return new Date().getFullYear() - birthYear;
}

// Mifflin-St Jeor — the most accurate widely-used BMR equation for the general population.
export function calcBMR(weightKg: number, heightCm: number, age: number, gender: Gender): number {
  const base = 10 * weightKg + 6.25 * heightCm - 5 * age;
  return gender === 'male' ? base + 5 : base - 161;
}

export function calcTDEE(bmr: number, activity: ActivityLevel): number {
  return bmr * ACTIVITY_MULTIPLIERS[activity];
}

export function calcBMI(weightKg: number, heightCm: number): number {
  const heightM = heightCm / 100;
  return weightKg / (heightM * heightM);
}

export function bmiCategory(bmi: number): { label: string; colorClass: string } {
  if (bmi < 18.5) return { label: t('health.bmi.under'), colorClass: 'text-blue-500 dark:text-blue-400' };
  if (bmi < 25) return { label: t('health.bmi.normal'), colorClass: 'text-green-500 dark:text-green-400' };
  if (bmi < 30) return { label: t('health.bmi.over'), colorClass: 'text-amber-500 dark:text-amber-400' };
  return { label: t('health.bmi.obese'), colorClass: 'text-rose-500 dark:text-rose-400' };
}

// BMI 18.5-24.9 range translated back into kg for this height.
export function idealWeightRange(heightCm: number): [number, number] {
  const heightM = heightCm / 100;
  return [18.5 * heightM * heightM, 24.9 * heightM * heightM];
}

export function calcWaterMl(weightKg: number): number {
  return weightKg * 35;
}

export function calcLeanBodyMass(weightKg: number, bodyFatPct: number): number {
  return weightKg * (1 - bodyFatPct / 100);
}

export function calcFFMI(leanMassKg: number, heightCm: number): number {
  const heightM = heightCm / 100;
  return leanMassKg / (heightM * heightM);
}

export function calcWaistToHeightRatio(waistCm: number, heightCm: number): number {
  return waistCm / heightCm;
}

export function waistRiskCategory(ratio: number): { label: string; colorClass: string } {
  if (ratio < 0.5) return { label: t('health.wh.healthy'), colorClass: 'text-green-500 dark:text-green-400' };
  if (ratio < 0.6) return { label: t('health.wh.inc'), colorClass: 'text-amber-500 dark:text-amber-400' };
  return { label: t('health.wh.high'), colorClass: 'text-rose-500 dark:text-rose-400' };
}

export function recommendedCalories(tdee: number, goal: BodyGoal | undefined): number {
  if (goal === 'muscle') return tdee + 300;
  if (goal === 'lose_weight') return tdee - 500;
  return tdee; // maintain / other / unset — TDEE is the neutral reference point
}

export function recommendedProteinG(weightKg: number, goal: BodyGoal | undefined): number {
  const perKg = goal === 'muscle' ? 2.0 : goal === 'lose_weight' ? 2.2 : 1.6;
  return weightKg * perKg;
}

export interface MacroTargets {
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  proteinPct: number;
  carbsPct: number;
  fatPct: number;
}

// Fat is fixed as a share of total calories (protects satiety/hormones), protein is
// fixed in g/kg for the goal, and carbs absorb whatever calories remain — this keeps
// grams and calories internally consistent instead of three independent percentages.
export function calcMacroTargets(weightKg: number, tdee: number, goal: BodyGoal | undefined): MacroTargets {
  const calories = recommendedCalories(tdee, goal);
  const proteinG = recommendedProteinG(weightKg, goal);
  const proteinKcal = proteinG * 4;
  const fatFraction = goal === 'muscle' ? 0.25 : 0.3;
  const fatKcal = calories * fatFraction;
  const fatG = fatKcal / 9;
  const carbsKcal = Math.max(0, calories - proteinKcal - fatKcal);
  const carbsG = carbsKcal / 4;

  return {
    calories: Math.round(calories),
    proteinG: Math.round(proteinG),
    carbsG: Math.round(carbsG),
    fatG: Math.round(fatG),
    proteinPct: Math.round((proteinKcal / calories) * 100),
    carbsPct: Math.round((carbsKcal / calories) * 100),
    fatPct: Math.round((fatKcal / calories) * 100),
  };
}

export const GOAL_TIPS: Record<BodyGoal, string> = {
  get muscle() { return t('health.tip.muscle'); },
  get lose_weight() { return t('health.tip.lose'); },
  get maintain() { return t('health.tip.maintain'); },
  get other() { return t('health.tip.other'); },
};
