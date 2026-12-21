import { useBodyStore } from '../store/bodyStore';
import {
  latestValue,
  calcAge,
  calcBMR,
  calcTDEE,
  calcBMI,
  bmiCategory,
  idealWeightRange,
  calcWaterMl,
  calcLeanBodyMass,
  calcFFMI,
  calcWaistToHeightRatio,
  waistRiskCategory,
  calcMacroTargets,
  type MacroTargets,
} from '../utils/healthMetrics';

export interface HealthMetrics {
  ready: boolean; // enough profile data to compute the core metrics
  weightKg?: number;
  heightCm: number;
  bmi?: number;
  bmiLabel?: { label: string; colorClass: string };
  idealWeightRange?: [number, number];
  bmr?: number;
  tdee?: number;
  waterMl?: number;
  leanBodyMassKg?: number;
  fatMassKg?: number;
  ffmi?: number;
  waistToHeightRatio?: number;
  waistLabel?: { label: string; colorClass: string };
  macroTargets?: MacroTargets;
}

export function useHealthMetrics(): HealthMetrics {
  const profile = useBodyStore((s) => s.profile);
  const bodyEntries = useBodyStore((s) => s.entries);

  const weightKg = latestValue(bodyEntries, 'weight');
  const bodyFatPct = latestValue(bodyEntries, 'bodyFat');
  const waistCm = latestValue(bodyEntries, 'waist');
  const heightCm = profile.height;

  const hasCore = !!heightCm && !!weightKg && !!profile.birthYear && !!profile.gender && !!profile.activityLevel;
  if (!hasCore) {
    return { ready: false, heightCm: heightCm ?? 0, weightKg };
  }

  const age = calcAge(profile.birthYear!);
  const bmr = calcBMR(weightKg!, heightCm, age, profile.gender!);
  const tdee = calcTDEE(bmr, profile.activityLevel!);
  const bmi = calcBMI(weightKg!, heightCm);

  const result: HealthMetrics = {
    ready: true,
    weightKg,
    heightCm,
    bmi,
    bmiLabel: bmiCategory(bmi),
    idealWeightRange: idealWeightRange(heightCm),
    bmr,
    tdee,
    waterMl: calcWaterMl(weightKg!),
    macroTargets: calcMacroTargets(weightKg!, tdee, profile.bodyGoal),
  };

  if (bodyFatPct != null) {
    result.leanBodyMassKg = calcLeanBodyMass(weightKg!, bodyFatPct);
    result.fatMassKg = weightKg! - result.leanBodyMassKg;
    result.ffmi = calcFFMI(result.leanBodyMassKg, heightCm);
  }

  if (waistCm != null) {
    result.waistToHeightRatio = calcWaistToHeightRatio(waistCm, heightCm);
    result.waistLabel = waistRiskCategory(result.waistToHeightRatio);
  }

  return result;
}
