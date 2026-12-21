import type { CabinetData, Indication, Medicine, Package, PersonId, SymptomId } from '../types';
import { bestPackage, livePackages, packageStatus } from './expiry';
import { resolveDose, type ResolvedDose } from './dosing';
import { toDay } from './dates';

export interface SymptomMatch {
  medicine: Medicine;
  indication: Indication;
  pkg?: Package; // the box to use (valid, soonest expiring); undefined = none registered or all expired
  hasBoxes: boolean;
  dose: ResolvedDose;
}

export interface SymptomResults {
  canTake: SymptomMatch[];
  notNow: SymptomMatch[];
  expired: SymptomMatch[];
}

const ROLE_ORDER = { primary: 0, secondary: 1, adjunct: 2 } as const;

function sortMatches(a: SymptomMatch, b: SymptomMatch): number {
  return (
    ROLE_ORDER[a.indication.role] - ROLE_ORDER[b.indication.role] ||
    Number(b.medicine.status === 'verified') - Number(a.medicine.status === 'verified') ||
    a.medicine.name.localeCompare(b.medicine.name)
  );
}

/**
 * What this person has at home for a symptom:
 *  canTake — a valid box (or no box tracked) and nothing blocks a dose now;
 *  notNow  — valid, but too soon / daily maximum reached;
 *  expired — only expired or empty boxes left.
 */
export function matchSymptom(data: CabinetData, symptomId: SymptomId, personId: PersonId, now: Date): SymptomResults {
  const today = toDay(now);
  const person = data.people.find((p) => p.id === personId);
  const out: SymptomResults = { canTake: [], notNow: [], expired: [] };
  for (const med of data.medicines) {
    if (med.archived || !med.info) continue;
    const indication = med.info.indications.find((i) => i.symptomId === symptomId);
    if (!indication) continue;
    const boxes = livePackages(data.packages, med.id, med);
    const pkg = bestPackage(data.packages, med, today);
    const dose = resolveDose(med, symptomId, person, data.doseLog, data.medicines, now);
    const match: SymptomMatch = { medicine: med, indication, pkg, hasBoxes: boxes.length > 0, dose };
    if (boxes.length > 0 && !pkg) out.expired.push(match);
    else if (dose.blocked) out.notNow.push(match);
    else out.canTake.push(match);
  }
  out.canTake.sort(sortMatches);
  out.notNow.sort(sortMatches);
  out.expired.sort(sortMatches);
  return out;
}

/** Symptom id → how many medicines with a usable box (or no box tracked) treat it. */
export function countBySymptom(data: CabinetData, now: Date): Record<SymptomId, number> {
  const today = toDay(now);
  const counts: Record<string, number> = {};
  for (const med of data.medicines) {
    if (med.archived || !med.info) continue;
    const boxes = livePackages(data.packages, med.id, med);
    if (boxes.length > 0 && !bestPackage(data.packages, med, today)) continue;
    for (const i of med.info.indications) counts[i.symptomId] = (counts[i.symptomId] ?? 0) + 1;
  }
  return counts;
}

/** Medicines that share an active ingredient with `med` (duplicate-ingredient warning). */
export function sharesIngredientWith(med: Medicine, medicines: Medicine[]): Medicine[] {
  const inns = new Set(med.info?.ingredients.map((i) => i.inn) ?? []);
  return medicines.filter((m) => m.id !== med.id && !m.archived && m.info?.ingredients.some((i) => inns.has(i.inn)));
}

export { packageStatus };
