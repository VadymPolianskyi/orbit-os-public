import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  bmiCategory,
  calcAge,
  calcBMI,
  calcBMR,
  calcFFMI,
  calcLeanBodyMass,
  calcMacroTargets,
  calcTDEE,
  calcWaistToHeightRatio,
  calcWaterMl,
  idealWeightRange,
  latestValue,
  recommendedCalories,
  recommendedProteinG,
  waistRiskCategory,
} from './healthMetrics';
import type { BodyEntry } from '../types';

afterEach(() => {
  vi.useRealTimers();
});

describe('BMR / TDEE (Mifflin-St Jeor)', () => {
  it('male and female offsets', () => {
    expect(calcBMR(80, 180, 30, 'male')).toBe(1780);
    expect(calcBMR(80, 180, 30, 'female')).toBe(1614);
  });
  it('TDEE applies the activity multiplier', () => {
    expect(calcTDEE(1780, 'sedentary')).toBeCloseTo(2136);
    expect(calcTDEE(1780, 'moderate')).toBeCloseTo(2759);
    expect(calcTDEE(1780, 'very_active')).toBeCloseTo(3382);
  });
});

describe('BMI', () => {
  it('computes kg/m²', () => {
    expect(calcBMI(80, 180)).toBeCloseTo(24.69, 2);
  });
  it('category boundaries', () => {
    expect(bmiCategory(18.4).label).toBe('Underweight');
    expect(bmiCategory(18.5).label).toBe('Normal');
    expect(bmiCategory(24.99).label).toBe('Normal');
    expect(bmiCategory(25).label).toBe('Overweight');
    expect(bmiCategory(30).label).toBe('Obese');
  });
  it('ideal weight range is BMI 18.5–24.9 at this height', () => {
    const [lo, hi] = idealWeightRange(180);
    expect(lo).toBeCloseTo(59.94, 2);
    expect(hi).toBeCloseTo(80.68, 2);
  });
});

describe('body composition', () => {
  it('water, lean mass, FFMI, waist-to-height', () => {
    expect(calcWaterMl(80)).toBe(2800);
    expect(calcLeanBodyMass(80, 20)).toBe(64);
    expect(calcFFMI(64, 180)).toBeCloseTo(19.75, 2);
    expect(calcWaistToHeightRatio(90, 180)).toBe(0.5);
  });
  it('waist risk boundaries', () => {
    expect(waistRiskCategory(0.49).label).toBe('Healthy range');
    expect(waistRiskCategory(0.5).label).toBe('Increased risk');
    expect(waistRiskCategory(0.6).label).toBe('High risk');
  });
});

describe('calcAge', () => {
  it('uses the current calendar year', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 8, 22, 12));
    expect(calcAge(1990)).toBe(36);
  });
});

describe('latestValue', () => {
  const entries: BodyEntry[] = [
    { id: '1', date: '2026-01-01', weight: 90, bodyFat: 22 },
    { id: '2', date: '2026-03-01', weight: 86 },
    { id: '3', date: '2026-02-01', weight: 88, bodyFat: 20 },
  ];
  it('returns the most recent entry that has the field', () => {
    expect(latestValue(entries, 'weight')).toBe(86);
    expect(latestValue(entries, 'bodyFat')).toBe(20);
  });
  it('is undefined when nothing has the field, or the field is not numeric', () => {
    expect(latestValue(entries, 'waist')).toBeUndefined();
    expect(latestValue(entries, 'date')).toBeUndefined();
    expect(latestValue([], 'weight')).toBeUndefined();
  });
});

describe('recommendations', () => {
  it('calorie offset per goal', () => {
    expect(recommendedCalories(2500, 'muscle')).toBe(2800);
    expect(recommendedCalories(2500, 'lose_weight')).toBe(2000);
    expect(recommendedCalories(2500, 'maintain')).toBe(2500);
    expect(recommendedCalories(2500, undefined)).toBe(2500);
  });
  it('protein g/kg per goal', () => {
    expect(recommendedProteinG(80, 'muscle')).toBe(160);
    expect(recommendedProteinG(80, 'lose_weight')).toBeCloseTo(176);
    expect(recommendedProteinG(80, 'maintain')).toBe(128);
    expect(recommendedProteinG(80, undefined)).toBe(128);
  });
});

describe('calcMacroTargets', () => {
  it('maintain: 30% fat, protein by g/kg, carbs take the rest', () => {
    expect(calcMacroTargets(80, 2500, 'maintain')).toEqual({
      calories: 2500, proteinG: 128, carbsG: 310, fatG: 83, proteinPct: 20, carbsPct: 50, fatPct: 30,
    });
  });
  it('muscle: +300 kcal and 25% fat', () => {
    expect(calcMacroTargets(80, 2500, 'muscle')).toEqual({
      calories: 2800, proteinG: 160, carbsG: 365, fatG: 78, proteinPct: 23, carbsPct: 52, fatPct: 25,
    });
  });
  it('grams and calories stay consistent', () => {
    const m = calcMacroTargets(75, 2300, 'lose_weight');
    expect(Math.abs(m.proteinG * 4 + m.carbsG * 4 + m.fatG * 9 - m.calories)).toBeLessThan(10);
  });
  it('carbs never go negative when protein + fat exceed the budget', () => {
    const m = calcMacroTargets(100, 1200, 'lose_weight');
    expect(m.carbsG).toBe(0);
    expect(m.carbsPct).toBe(0);
  });
});
