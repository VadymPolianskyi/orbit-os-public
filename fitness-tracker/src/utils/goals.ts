import type { Goal, GoalDirection, GoalHorizon, GoalType, BodyGoal } from '../types';
import { t } from '../i18n';

export const GOAL_TYPES_BY_HORIZON: Record<GoalHorizon, GoalType[]> = {
  daily: [
    'daily_calories',
    'daily_protein',
    'daily_carbs',
    'daily_fat',
    'daily_calories_burned',
    'daily_active_minutes',
  ],
  weekly: [
    'weekly_workouts',
    'weekly_active_minutes',
    'weekly_calories_burned',
    'weekly_rest_days',
  ],
  long_term: ['weight_target', 'body_fat', 'waist_target', 'total_workouts'],
};

export const HORIZON_LABELS: Record<GoalHorizon, string> = {
  get daily() { return t('goalsU.horizon.daily'); },
  get weekly() { return t('goalsU.horizon.weekly'); },
  get long_term() { return t('goalsU.horizon.long_term'); },
};

export const HORIZON_BLURBS: Record<GoalHorizon, string> = {
  get daily() { return t('goalsU.blurb.daily'); },
  get weekly() { return t('goalsU.blurb.weekly'); },
  get long_term() { return t('goalsU.blurb.long_term'); },
};

const HORIZON_OF: Record<GoalType, GoalHorizon> = {
  daily_calories: 'daily',
  daily_protein: 'daily',
  daily_carbs: 'daily',
  daily_fat: 'daily',
  daily_calories_burned: 'daily',
  daily_active_minutes: 'daily',
  weekly_workouts: 'weekly',
  weekly_active_minutes: 'weekly',
  weekly_calories_burned: 'weekly',
  weekly_rest_days: 'weekly',
  weight_target: 'long_term',
  body_fat: 'long_term',
  waist_target: 'long_term',
  total_workouts: 'long_term',
};

export function goalHorizon(type: GoalType): GoalHorizon {
  return HORIZON_OF[type];
}

const LABELS: Record<GoalType, string> = {
  get daily_calories() { return t('goalsU.type.daily_calories'); },
  get daily_protein() { return t('goalsU.type.daily_protein'); },
  get daily_carbs() { return t('goalsU.type.daily_carbs'); },
  get daily_fat() { return t('goalsU.type.daily_fat'); },
  get daily_calories_burned() { return t('goalsU.type.daily_calories_burned'); },
  get daily_active_minutes() { return t('goalsU.type.daily_active_minutes'); },
  get weekly_workouts() { return t('goalsU.type.weekly_workouts'); },
  get weekly_active_minutes() { return t('goalsU.type.weekly_active_minutes'); },
  get weekly_calories_burned() { return t('goalsU.type.weekly_calories_burned'); },
  get weekly_rest_days() { return t('goalsU.type.weekly_rest_days'); },
  get weight_target() { return t('goalsU.type.weight_target'); },
  get body_fat() { return t('goalsU.type.body_fat'); },
  get waist_target() { return t('goalsU.type.waist_target'); },
  get total_workouts() { return t('goalsU.type.total_workouts'); },
};

const UNITS: Record<GoalType, string> = {
  daily_calories: 'kcal',
  daily_protein: 'g',
  daily_carbs: 'g',
  daily_fat: 'g',
  daily_calories_burned: 'kcal',
  daily_active_minutes: 'min',
  get weekly_workouts() { return t('goalsU.unit.weekly_workouts'); },
  weekly_active_minutes: 'min',
  weekly_calories_burned: 'kcal',
  get weekly_rest_days() { return t('goalsU.unit.weekly_rest_days'); },
  weight_target: 'kg',
  body_fat: '%',
  waist_target: 'cm',
  get total_workouts() { return t('goalsU.unit.total_workouts'); },
};

export function goalLabel(type: GoalType): string {
  return LABELS[type];
}

export function goalUnit(type: GoalType): string {
  return UNITS[type];
}

export function goalPeriodLabel(type: GoalType): string {
  switch (goalHorizon(type)) {
    case 'daily': return t('goalsU.period.today');
    case 'weekly': return t('goalsU.period.week');
    case 'long_term': return t('goalsU.period.all');
  }
}

/** Which directions actually make sense for a type — the form only offers these. */
export function allowedDirections(type: GoalType): GoalDirection[] {
  switch (type) {
    // Converging on a body measurement: could be up or down, so `reach` is the
    // honest option — but allow min/max for "never drop below"/"stay under".
    case 'weight_target':
    case 'body_fat':
    case 'waist_target':
      return ['reach', 'min', 'max'];
    case 'total_workouts':
      return ['min'];
    case 'weekly_rest_days':
      return ['max', 'min'];
    default:
      return ['min', 'max'];
  }
}

export const DIRECTION_LABELS: Record<GoalDirection, string> = {
  get min() { return t('goalsU.dir.min'); },
  get max() { return t('goalsU.dir.max'); },
  get reach() { return t('goalsU.dir.reach'); },
};

/**
 * A sensible starting direction. Calorie intake is the one that genuinely depends
 * on intent — bulking means "eat at least this", cutting means "stay under" — so
 * it's seeded from the profile's body goal rather than guessed. Every direction
 * stays user-editable in the form; hardcoding it was the original bug.
 */
export function defaultDirection(type: GoalType, bodyGoal?: BodyGoal): GoalDirection {
  switch (type) {
    case 'daily_calories':
      return bodyGoal === 'muscle' ? 'min' : 'max';
    case 'daily_carbs':
    case 'daily_fat':
    case 'weekly_rest_days':
      return 'max';
    case 'weight_target':
    case 'body_fat':
    case 'waist_target':
      return 'reach';
    default:
      return 'min';
  }
}

export type GoalStatus = 'achieved' | 'in_progress' | 'over' | 'no_data';

export interface GoalProgress {
  /** 0–100, clamped — safe to use directly as a bar width. */
  pct: number;
  /** Uncapped, so a blown budget can be reported honestly (e.g. 140%). */
  rawPct: number;
  status: GoalStatus;
  statusLabel: string;
  /** Plain-language summary of where the number came from. */
  detail: string;
}

const STATUS_LABELS: Record<GoalStatus, string> = {
  get achieved() { return t('goalsU.status.achieved'); },
  get in_progress() { return t('goalsU.status.in_progress'); },
  get over() { return t('goalsU.status.over'); },
  get no_data() { return t('goalsU.status.no_data'); },
};

const fmt = (n: number) => (Number.isInteger(n) ? n.toLocaleString() : n.toFixed(1));

/** "1 session" / "5 sessions" — only the count-like units inflect. */
function qty(n: number, unit: string): string {
  const singular = n === 1 ? { [t('goalsU.unit.weekly_workouts')]: t('goalsU.session'), [t('goalsU.unit.weekly_rest_days')]: t('goalsU.day') }[unit] : undefined;
  return `${fmt(n)} ${singular ?? unit}`;
}

function build(pctRaw: number, status: GoalStatus, detail: string): GoalProgress {
  const rawPct = Math.max(0, Math.round(pctRaw));
  return {
    pct: Math.min(100, rawPct),
    rawPct,
    status,
    statusLabel: STATUS_LABELS[status],
    detail,
  };
}

/**
 * Scores a goal against the current measurement.
 *
 * `hasData` distinguishes "measured zero" from "never measured" — needed because a
 * long-term goal with no body entries at all must not be scored as if you weighed
 * 0 kg. Daily/weekly goals treat absent logs as a genuine zero.
 */
export function evaluateGoal(goal: Goal, current: number, hasData = true): GoalProgress {
  const unit = goalUnit(goal.type);
  const horizon = goalHorizon(goal.type);
  const period = goalPeriodLabel(goal.type);
  const { target, direction } = goal;

  if (!hasData && horizon === 'long_term') {
    return build(0, 'no_data', t('goalsU.d.noData'));
  }
  if (target <= 0) {
    return build(0, 'no_data', t('goalsU.d.zero'));
  }

  // ── Long-term convergence: measure from where you started, not from zero. ──
  if (direction === 'reach') {
    const baseline = goal.baseline;
    if (baseline == null || baseline === target) {
      // Pre-v1 goal with no captured baseline — fall back to closeness to target.
      const pct = 100 - Math.min(100, (Math.abs(current - target) / target) * 100);
      const done = Math.abs(current - target) < 0.05;
      return build(
        pct,
        done ? 'achieved' : 'in_progress',
        t('goalsU.d.noBaseline', { cur: fmt(current), target: fmt(target), unit })
      );
    }
    const span = target - baseline;
    const moved = current - baseline;
    const pct = (moved / span) * 100;
    const done = span > 0 ? current >= target : current <= target;
    const journey = `${fmt(baseline)} → ${fmt(target)} ${unit}`;

    if (moved === 0) {
      return build(pct, 'in_progress', t('goalsU.d.still', { journey, cur: fmt(current) }));
    }
    // The verb has to follow the actual movement, not the intended direction —
    // otherwise drifting the wrong way reads as progress ("gained" while losing).
    const verb = moved > 0 ? t('goalsU.d.gained') : t('goalsU.d.lost');
    const wrongWay = Math.sign(moved) !== Math.sign(span);
    return build(
      pct,
      done ? 'achieved' : 'in_progress',
      wrongWay
        ? t('goalsU.d.wrong', { journey, cur: fmt(current), verb, amount: qty(Math.abs(moved), unit) })
        : t('goalsU.d.moving', { journey, cur: fmt(current), verb, moved: fmt(Math.abs(moved)), span: qty(Math.abs(span), unit) })
    );
  }

  // ── "At least" ──
  if (direction === 'min') {
    const pct = (current / target) * 100;
    const done = current >= target;
    return build(
      pct,
      done ? 'achieved' : 'in_progress',
      done ? t('goalsU.d.min', { cur: fmt(current), target: qty(target, unit), period }) : t('goalsU.d.minLeft', { cur: fmt(current), target: qty(target, unit), period, left: qty(target - current, unit) })
    );
  }

  // ── "At most" — a budget. Crucially NOT "achieved" just for being under it:
  //    a daily calorie ceiling is only satisfied once the day is over, so being
  //    under it mid-day is "in progress", and exceeding it is "over".
  const pct = (current / target) * 100;
  const over = current > target;
  if (horizon === 'long_term') {
    // A long-term ceiling (e.g. "keep body fat under 15%") IS a standing state,
    // so here being under the target genuinely is the goal met.
    return build(
      over ? 100 : 100 - Math.min(100, ((target - current) / target) * 100),
      over ? 'over' : 'achieved',
      over
        ? t('goalsU.d.overLimit', { cur: fmt(current), unit, over: qty(current - target, unit), target: fmt(target) })
        : t('goalsU.d.underLimit', { cur: fmt(current), unit, target: fmt(target) })
    );
  }
  return build(
    pct,
    over ? 'over' : 'in_progress',
    over
      ? t('goalsU.d.overBudget', { cur: fmt(current), target: qty(target, unit), period, over: qty(current - target, unit) })
      : t('goalsU.d.left', { cur: fmt(current), target: qty(target, unit), period, left: qty(target - current, unit) })
  );
}
