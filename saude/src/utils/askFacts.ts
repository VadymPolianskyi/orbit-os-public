import { blockingReasons, conflictsFor, personFit } from '../advice/advice';
import { CONDITIONS_BY_ID } from '../data/conditions';
import { SYMPTOMS_BY_ID } from '../data/symptoms';
import { tl } from '../i18n';
import type { CabinetData, LocalizedText, Medicine, PersonId } from '../types';
import { ageOn, toDay } from './dates';
import { resolveDose } from './dosing';
import { bestPackage, livePackages } from './expiry';
import { labSeries } from './trends';

/**
 * What the Ask page sends to OpenAI, and what it does with the medicines the answer names.
 *
 * Neutral on purpose: no names, no notes, no documents, no doctors. The person chooses the
 * three parts (`AskShare`) before the first question. The answer is never trusted with
 * safety: `checkSuggestions` runs every medicine through the app's own rules, which know
 * the whole profile even when it was not shared.
 */
export interface AskShare {
  medicines: boolean;
  profile: boolean;
  exams: boolean;
}
export const ALL_SHARED: AskShare = { medicines: true, profile: true, exams: true };

const DAY = 86_400_000;
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}…` : s);

export function askFacts(data: CabinetData, personId: PersonId, share: AskShare, now: Date): object {
  const person = data.people.find((p) => p.id === personId);
  const live = data.medicines.filter((m) => !m.archived && m.info);
  const nameOf = (id: string) => data.medicines.find((m) => m.id === id)?.name;
  const health = person?.health;
  return {
    person: {
      age: ageOn(person?.birthYear, now),
      sex: person?.gender,
      ...(share.profile
        ? {
            weightKg: person?.weightKg,
            heightCm: person?.heightCm,
            conditions: health?.conditions.map((c) => tl(CONDITIONS_BY_ID[c]?.label, 'en')),
            allergies: health?.allergies,
            dailyMedicines: health?.regular.map((r) => (r.medicineId ? nameOf(r.medicineId) : [r.name, r.inn].filter(Boolean).join(' / '))).filter(Boolean),
          }
        : { note: 'health profile not shared' }), // i18n-ignore (sent to the AI)
    },
    cabinet: share.medicines
      ? live.slice(0, 80).map((m) => {
          const info = m.info!;
          const expired = livePackages(data.packages, m.id, m).length > 0 && !bestPackage(data.packages, m, toDay(now));
          // "avoid" would give the profile away when it is not shared; the page checks it anyway.
          const avoid = share.profile && isBlocked(data, m, personId, now);
          return {
            id: m.id,
            name: m.name,
            ingredients: info.ingredients.map((i) => i.inn),
            class: tl(info.drugClass, 'en'),
            form: info.form,
            ...(info.prescription !== 'otc' ? { prescription: info.prescription } : {}),
            for: info.indications.map((i) => (SYMPTOMS_BY_ID[i.symptomId] ? tl(SYMPTOMS_BY_ID[i.symptomId].label, 'en') : i.symptomId)).slice(0, 6),
            ...(expired ? { expired: true } : {}),
            ...(avoid ? { avoid: true } : {}),
          };
        })
      : 'not shared', // i18n-ignore (sent to the AI)
    dosesLast7Days: share.medicines
      ? data.doseLog
          .filter((d) => d.personId === personId && now.getTime() - Date.parse(d.takenAt) < 7 * DAY && Date.parse(d.takenAt) <= now.getTime())
          .sort((a, b) => b.takenAt.localeCompare(a.takenAt))
          .slice(0, 20)
          .map((d) => ({ medicine: nameOf(d.medicineId), hoursAgo: Math.round((now.getTime() - Date.parse(d.takenAt)) / 3_600_000), units: d.units }))
      : undefined,
    // Out of range first (labSeries sorts them so), then the rest: the latest value of each.
    exams: share.exams
      ? labSeries(data.documents, personId).slice(0, 30).map((s) => {
          const last = s.points[s.points.length - 1];
          return { test: clip(tl(s.label, 'en'), 60), value: last.value, unit: s.unit, low: s.refLow, high: s.refHigh, flag: last.flag === 'normal' ? undefined : last.flag, date: last.date };
        })
      : 'not shared', // i18n-ignore (sent to the AI)
  };
}

function isBlocked(data: CabinetData, med: Medicine, personId: PersonId, now: Date): boolean {
  return blockedWhy(data, med, personId, now).length > 0;
}

function blockedWhy(data: CabinetData, med: Medicine, personId: PersonId, now: Date): LocalizedText[] {
  const person = data.people.find((p) => p.id === personId);
  const { fit, conflicts } = blockingReasons(personFit(med, person, data.documents), conflictsFor(med, personId, data, now));
  return [...fit.map((r) => r.text), ...conflicts.map((c) => c.why)];
}

export interface HealthAnswer {
  urgency: 'emergency' | 'doctor' | 'self_care' | 'info';
  answer: string;
  medicines: { id: string; why: string }[];
  seeDoctorIf: string[];
  askBack: string;
}

export interface CheckedMedicine {
  medicine: Medicine;
  why: string;
  /** Reasons from the app's own rules not to take it; empty = none known. */
  avoid: LocalizedText[];
  /** A dose now would be too soon or over the daily maximum. */
  tooSoon: boolean;
}

/** The answer's medicines that really are in the cabinet and in date, each checked by the app's rules. */
export function checkSuggestions(answer: HealthAnswer, data: CabinetData, personId: PersonId, now: Date): CheckedMedicine[] {
  if (answer.urgency === 'emergency') return [];
  const person = data.people.find((p) => p.id === personId);
  const seen = new Set<string>();
  return answer.medicines.flatMap(({ id, why }) => {
    const medicine = data.medicines.find((m) => m.id === id && !m.archived && m.info);
    if (!medicine || seen.has(id)) return [];
    seen.add(id);
    if (livePackages(data.packages, id, medicine).length > 0 && !bestPackage(data.packages, medicine, toDay(now))) return [];
    return [{ medicine, why, avoid: blockedWhy(data, medicine, personId, now), tooSoon: Boolean(resolveDose(medicine, undefined, person, data.doseLog, data.medicines, now).blocked) }];
  });
}

const KEY = 'saude-ask-share';

/** What this person agreed to send, on this device; null = not asked yet. */
export function readShare(personId: PersonId): AskShare | null {
  try {
    const raw = (JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, Partial<AskShare>>)[personId];
    return raw ? { medicines: raw.medicines === true, profile: raw.profile === true, exams: raw.exams === true } : null;
  } catch {
    return null;
  }
}

export function writeShare(personId: PersonId, share: AskShare): void {
  try {
    const all = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, AskShare>;
    localStorage.setItem(KEY, JSON.stringify({ ...all, [personId]: share }));
  } catch {
    /* private mode: asked again next time */
  }
}
