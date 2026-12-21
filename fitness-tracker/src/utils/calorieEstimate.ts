import type { ActivityType, WorkoutSession } from '../types';

/**
 * Estimating burned calories for activities the watch doesn't track (Muay Thai).
 *
 * The chain is: MET (intensity of the activity) × how many kcal *this user* burns
 * per MET-minute. The second term is the important one — rather than assuming a
 * textbook bodyweight, we back it out of the sessions the watch DID record, so the
 * estimate inherits the user's real metabolic cost instead of a population average.
 */

// METs from the 2011 Compendium of Physical Activities (Ainsworth et al.).
// Muay Thai maps to code 15425 — "martial arts, different types, moderate pace
// (judo, jujitsu, karate, kickboxing, tae kwon do)" — which is the closest listed
// entry and sits just below boxing-in-ring (12.8) and above sparring (7.8).
export const ACTIVITY_MET: Record<ActivityType, number> = {
  gym: 6.0,
  muaythai: 10.3,
  surfing: 5.0,
  running: 9.8,
  walking: 3.5,
  hiking: 6.0,
  cycling: 7.5,
  swimming: 7.0,
  hiit: 8.0,
  yoga: 3.0,
  other: 5.0,
};

// kcal/min = MET × 3.5 ml O₂/kg/min × kg ÷ 200, the standard ACSM conversion.
// Rearranged, one MET-minute costs bodyweight × 3.5 / 200 kcal.
const KCAL_PER_MET_MIN_PER_KG = 3.5 / 200;

const FALLBACK_WEIGHT_KG = 75;

export interface CalibrationSample {
  type: ActivityType;
  sessions: number;
  minutes: number;
  kcal: number;
  kcalPerMin: number;
  met: number;
  kcalPerMetMin: number;
}

export interface CalorieEstimate {
  /** Estimated burn rate for the requested activity. */
  kcalPerMin: number;
  /** kcalPerMin × durationMin, rounded — undefined when no duration was given. */
  total?: number;
  /** Where the personal factor came from, weakest-to-strongest: default → bodyweight → logs. */
  basis: 'personal' | 'bodyweight' | 'default';
  met: number;
  /** The user's own kcal per MET-minute — the calibrated term. */
  kcalPerMetMin: number;
  /** Bodyweight this implies (or the one used), for display. */
  impliedWeightKg: number;
  /** Per-activity breakdown behind a 'personal' estimate, richest sample first. */
  samples: CalibrationSample[];
  /** Total watch-recorded minutes the calibration is built on. */
  calibratedMinutes: number;
}

/**
 * Derives kcal-per-MET-minute from every session that has BOTH a duration and a
 * watch-recorded calorie figure. Each qualifying activity yields its own estimate
 * of the factor; they're averaged weighted by logged minutes, so a hundred hours
 * of gym counts for more than one stray walk.
 *
 * Sessions of `excludeType` are skipped — when estimating Muay Thai we must not
 * calibrate on Muay Thai figures this same function previously estimated, which
 * would otherwise lock in the first guess forever.
 */
export function deriveKcalPerMetMin(
  sessions: WorkoutSession[],
  excludeType?: ActivityType
): { kcalPerMetMin: number | null; samples: CalibrationSample[]; minutes: number } {
  const byType = new Map<ActivityType, { minutes: number; kcal: number; sessions: number }>();

  for (const s of sessions) {
    if (excludeType && s.type === excludeType) continue;
    if (!s.durationMin || s.durationMin <= 0) continue;
    if (!s.caloriesBurned || s.caloriesBurned <= 0) continue;
    const met = ACTIVITY_MET[s.type];
    if (!met) continue;

    const prev = byType.get(s.type) ?? { minutes: 0, kcal: 0, sessions: 0 };
    byType.set(s.type, {
      minutes: prev.minutes + s.durationMin,
      kcal: prev.kcal + s.caloriesBurned,
      sessions: prev.sessions + 1,
    });
  }

  const samples: CalibrationSample[] = [];
  for (const [type, agg] of byType) {
    const kcalPerMin = agg.kcal / agg.minutes;
    const met = ACTIVITY_MET[type];
    samples.push({
      type,
      sessions: agg.sessions,
      minutes: Math.round(agg.minutes),
      kcal: Math.round(agg.kcal),
      kcalPerMin: Math.round(kcalPerMin * 100) / 100,
      met,
      kcalPerMetMin: Math.round((kcalPerMin / met) * 1000) / 1000,
    });
  }
  samples.sort((a, b) => b.minutes - a.minutes);

  const totalMinutes = samples.reduce((sum, s) => sum + s.minutes, 0);
  if (totalMinutes <= 0) return { kcalPerMetMin: null, samples: [], minutes: 0 };

  const weighted = samples.reduce((sum, s) => sum + s.kcalPerMetMin * s.minutes, 0) / totalMinutes;
  return { kcalPerMetMin: weighted, samples, minutes: totalMinutes };
}

/**
 * Estimates the calorie burn for one session of `type`.
 *
 * Prefers the user's own logs; falls back to their bodyweight, then to a default
 * weight. `durationMin` is optional — omit it to get just the rate.
 */
export function estimateCalories(
  type: ActivityType,
  durationMin: number | undefined,
  sessions: WorkoutSession[],
  weightKg?: number
): CalorieEstimate {
  const met = ACTIVITY_MET[type] ?? ACTIVITY_MET.other;
  const derived = deriveKcalPerMetMin(sessions, type);

  let kcalPerMetMin: number;
  let basis: CalorieEstimate['basis'];

  if (derived.kcalPerMetMin != null) {
    kcalPerMetMin = derived.kcalPerMetMin;
    basis = 'personal';
  } else if (weightKg && weightKg > 0) {
    kcalPerMetMin = weightKg * KCAL_PER_MET_MIN_PER_KG;
    basis = 'bodyweight';
  } else {
    kcalPerMetMin = FALLBACK_WEIGHT_KG * KCAL_PER_MET_MIN_PER_KG;
    basis = 'default';
  }

  const kcalPerMin = met * kcalPerMetMin;

  return {
    kcalPerMin: Math.round(kcalPerMin * 10) / 10,
    total: durationMin && durationMin > 0 ? Math.round(kcalPerMin * durationMin) : undefined,
    basis,
    met,
    kcalPerMetMin: Math.round(kcalPerMetMin * 1000) / 1000,
    impliedWeightKg: Math.round(kcalPerMetMin / KCAL_PER_MET_MIN_PER_KG),
    samples: derived.samples,
    calibratedMinutes: derived.minutes,
  };
}
