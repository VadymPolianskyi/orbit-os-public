// Personal dose arithmetic. Gemini returns leaflet rules once; the numbers on
// screen always come from here with the person's CURRENT body data and dose
// log, so a weight change or a dose taken is reflected without any AI call.
// Doses are always rounded DOWN to what the form allows — never up.
import type { DoseLog, DosingRule, Medicine, MedicineInfo, Person, SymptomId } from '../types';
import { ageOn } from './dates';

export type DoseBlock = 'interval' | 'daily-max' | 'units-max';

export interface ResolvedDose {
  rule?: DosingRule;
  /** Units per dose (tablets, ml, drops…); undefined when the rule needs a weight we don't have. */
  units?: number;
  mgByInn: Record<string, number>;
  needsWeight: boolean;
  intervalMinHours?: number;
  intervalMaxHours?: number;
  maxUnitsPer24h?: number;
  /** mg of each ingredient already taken in the last 24 h, across every product that contains it. */
  takenMg24h: Record<string, number>;
  unitsTaken24h: number;
  lastDoseAt?: Date;
  nextAllowedAt?: Date;
  blocked?: DoseBlock;
  /** Taken every day for at least `maxDays` days — leaflet says see a doctor. */
  overMaxDays: boolean;
}

const HOUR = 3600000;

function unitStep(info: MedicineInfo): number {
  if (info.form === 'tablet') return info.scored ? 0.5 : 1;
  if (['syrup', 'oral-solution'].includes(info.form)) return 0.5;
  return 1;
}

/** mg of each ingredient in ONE unit (tablet, capsule, ml…). */
export function mgPerUnit(info: MedicineInfo): Record<string, number> {
  const out: Record<string, number> = {};
  for (const i of info.ingredients) {
    if (i.per !== 'unit' && i.per !== 'ml') continue;
    const mg = i.unit === 'mg' ? i.amount : i.unit === 'g' ? i.amount * 1000 : i.unit === 'mcg' ? i.amount / 1000 : undefined;
    if (mg != null) out[i.inn] = mg;
  }
  return out;
}

function fits(rule: DosingRule, age: number | undefined, weight: number | undefined): boolean {
  if (age != null) {
    if (rule.minAgeYears != null && age < rule.minAgeYears) return false;
    if (rule.maxAgeYears != null && age > rule.maxAgeYears) return false;
  }
  if (weight != null) {
    if (rule.minWeightKg != null && weight < rule.minWeightKg) return false;
    if (rule.maxWeightKg != null && weight > rule.maxWeightKg) return false;
  }
  return true;
}

/** The leaflet rule for this person and symptom: symptom-specific first, then by age/weight band. */
export function pickRule(info: MedicineInfo, symptomId: SymptomId | undefined, person: Person | undefined, now: Date): DosingRule | undefined {
  const age = ageOn(person?.birthYear, now);
  const weight = person?.weightKg;
  const specific = info.dosing.filter((r) => symptomId && r.symptomId === symptomId);
  const pool = specific.length > 0 ? specific : info.dosing.filter((r) => !r.symptomId);
  const candidates = pool.filter((r) => fits(r, age, weight));
  const preferred = age != null && age >= 65 ? 'elderly' : age != null && age < 12 ? 'child' : 'adult';
  return (
    candidates.find((r) => r.population === preferred) ??
    candidates.find((r) => r.population === 'adult') ??
    candidates[0] ??
    pool.find((r) => r.population === 'adult') ??
    pool[0]
  );
}

export function resolveDose(
  med: Medicine,
  symptomId: SymptomId | undefined,
  person: Person | undefined,
  doseLog: DoseLog[],
  medicines: Medicine[],
  now: Date
): ResolvedDose {
  const info = med.info;
  const base: ResolvedDose = { mgByInn: {}, needsWeight: false, takenMg24h: {}, unitsTaken24h: 0, overMaxDays: false };
  if (!info) return base;
  const rule = pickRule(info, symptomId, person, now);
  const perUnit = mgPerUnit(info);
  const step = unitStep(info);

  let units: number | undefined;
  let needsWeight = false;
  if (rule?.fixedUnits != null) {
    units = rule.fixedUnits;
  } else if (rule?.mgPerKg != null) {
    const inn = rule.mgPerKgIngredient ?? info.ingredients[0]?.inn;
    const mgUnit = inn ? perUnit[inn] : undefined;
    if (!person?.weightKg) needsWeight = true;
    else if (mgUnit) {
      let mg = person.weightKg * rule.mgPerKg;
      if (rule.maxSingleMg != null) mg = Math.min(mg, rule.maxSingleMg);
      units = Math.floor(mg / mgUnit / step) * step;
    }
  }
  const mgByInn = units != null ? Object.fromEntries(Object.entries(perUnit).map(([inn, mg]) => [inn, mg * units!])) : {};

  // Everything this person took in the last 24 h, per ingredient, across all products.
  const myInns = new Set(info.ingredients.map((i) => i.inn));
  const byId = new Map(medicines.map((m) => [m.id, m]));
  const since = now.getTime() - 24 * HOUR;
  const takenMg24h: Record<string, number> = {};
  let unitsTaken24h = 0;
  let lastDoseAt: Date | undefined;
  for (const d of doseLog) {
    if (d.personId !== person?.id) continue;
    const other = byId.get(d.medicineId);
    if (!other?.info) continue;
    const shares = other.info.ingredients.some((i) => myInns.has(i.inn));
    if (!shares) continue;
    const at = new Date(d.takenAt);
    if (at.getTime() > now.getTime()) continue;
    if (!lastDoseAt || at > lastDoseAt) lastDoseAt = at;
    if (at.getTime() < since) continue;
    const otherPerUnit = mgPerUnit(other.info);
    for (const [inn, mg] of Object.entries(otherPerUnit)) if (myInns.has(inn)) takenMg24h[inn] = (takenMg24h[inn] ?? 0) + mg * d.units;
    if (d.medicineId === med.id) unitsTaken24h += d.units;
  }

  let nextAllowedAt: Date | undefined;
  let blocked: DoseBlock | undefined;
  if (rule && lastDoseAt) {
    const next = new Date(lastDoseAt.getTime() + rule.intervalMinHours * HOUR);
    if (next > now) {
      nextAllowedAt = next;
      blocked = 'interval';
    }
  }
  if (rule?.maxMgPer24h != null) {
    const inn = rule.maxMgIngredient ?? info.ingredients[0]?.inn;
    const already = inn ? takenMg24h[inn] ?? 0 : 0;
    const thisDose = inn ? mgByInn[inn] ?? 0 : 0;
    if (inn && already + thisDose > rule.maxMgPer24h) blocked = 'daily-max';
  }
  if (rule?.maxUnitsPer24h != null && units != null && unitsTaken24h + units > rule.maxUnitsPer24h) blocked = blocked ?? 'units-max';

  // Consecutive days (ending today or yesterday) with a dose of this medicine.
  let overMaxDays = false;
  if (rule?.maxDays) {
    const days = new Set(doseLog.filter((d) => d.personId === person?.id && d.medicineId === med.id).map((d) => new Date(d.takenAt).toDateString()));
    let streak = 0;
    const cursor = new Date(now);
    if (!days.has(cursor.toDateString())) cursor.setDate(cursor.getDate() - 1);
    while (days.has(cursor.toDateString())) {
      streak++;
      cursor.setDate(cursor.getDate() - 1);
    }
    overMaxDays = streak >= rule.maxDays;
  }

  return {
    rule,
    units,
    mgByInn,
    needsWeight,
    intervalMinHours: rule?.intervalMinHours,
    intervalMaxHours: rule?.intervalMaxHours,
    maxUnitsPer24h: rule?.maxUnitsPer24h,
    takenMg24h,
    unitsTaken24h,
    lastDoseAt,
    nextAllowedAt,
    blocked,
    overMaxDays,
  };
}

/** Body data drifted since the AI wrote its personal text (±5 kg or a new age band). */
export function profileDrift(med: Medicine, person: Person | undefined, now: Date): { from?: number; to?: number } | null {
  const based = med.infoBasedOn?.[person?.id ?? ''];
  if (!based || !person) return null;
  if (based.weightKg && person.weightKg && Math.abs(based.weightKg - person.weightKg) >= 5) return { from: based.weightKg, to: person.weightKg };
  const band = (age?: number) => (age == null ? 'x' : age < 12 ? 'child' : age >= 65 ? 'elderly' : 'adult');
  const ageThen = based.birthYear ? ageOn(based.birthYear, med.classifiedAt ? new Date(med.classifiedAt) : now) : undefined;
  if (band(ageThen) !== band(ageOn(person.birthYear, now)) && ageThen != null) return {};
  return null;
}

/** "1", "½", "1½" — friendly unit count. */
export function formatUnits(units: number): string {
  const whole = Math.floor(units);
  const half = units - whole >= 0.5;
  if (whole === 0 && half) return '½';
  return `${whole}${half ? '½' : ''}`;
}
