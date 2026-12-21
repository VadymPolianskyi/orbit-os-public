// i18n-ignore-file: advice content is LocalizedText (every language on the data, shown with tl())
// Personal advice, computed locally from the knowledge base: does a medicine suit this person
// (health profile, allergies, what their exams say), does it clash with what they took
// recently or take every day, and which of the medicines for a symptom to take.
import type { CabinetData, ConditionId, DoseLog, LocalizedText, Medicine, MedicalDocument, Person, PersonId, SymptomId } from '../types';
import { matchSymptom, type SymptomMatch } from '../utils/ranking';
import { labSeries } from '../utils/trends';
import {
  ACTIVE_HOURS, CLASS_LABEL, CONDITION_RULES, DEFAULT_ACTIVE_HOURS, FOOD_FOR_STOMACH, GROUP_WORDS, INTERACTIONS,
  WARNING_CONDITION, classesOf, normalize, type DrugClass, type Level,
} from './knowledge';

const HOUR = 3600000;
const L = (pt: string, en: string, uk: string): LocalizedText => ({ pt, en, uk });

// ── drugs ────────────────────────────────────────────────────────────────────

/** A medicine from the cabinet or one a person takes every day, reduced to what interactions need. */
export interface Drug {
  name: string;
  medicineId?: string;
  inns: string[];
  classes: Set<DrugClass>;
}

export function drugOf(med: Medicine): Drug {
  const inns = med.info?.ingredients.map((i) => normalize(i.inn)) ?? (med.hintIngredients ? [normalize(med.hintIngredients)] : []);
  return { name: med.name, medicineId: med.id, inns, classes: classesOf(med.info?.atcCode, inns) };
}

/** The medicines a person takes every day, resolved against the cabinet where linked. */
export function regularDrugs(person: Person | undefined, medicines: Medicine[]): Drug[] {
  return (person?.health?.regular ?? []).flatMap((r) => {
    const med = r.medicineId ? medicines.find((m) => m.id === r.medicineId) : undefined;
    if (med) return [drugOf(med)];
    const inns = [r.inn, r.name].filter((x): x is string => Boolean(x)).map(normalize);
    // a typed name like "Losartana 50 mg" still finds its ingredient by its first word
    const words = inns.flatMap((s) => [s, s.split(' ')[0]]);
    return r.name || r.inn ? [{ name: r.name ?? r.inn!, inns, classes: classesOf(undefined, words) }] : [];
  });
}

// ── interactions ─────────────────────────────────────────────────────────────

export interface Interaction {
  level: 'avoid' | 'caution' | 'space';
  why: LocalizedText;
  spaceHours?: number;
  /** The rule's class pair, so the same pair is reported once. */
  key: string;
}

const SAME_SUBSTANCE = L(
  'A mesma substância: tomar os dois soma a dose.',
  'The same substance: taking both adds up the dose.',
  'Та сама речовина: прийом обох сумує дозу.'
);

export function interactionsBetween(a: Drug, b: Drug): Interaction[] {
  const out: Interaction[] = [];
  if (a.inns.some((i) => b.inns.includes(i))) out.push({ level: 'avoid', why: SAME_SUBSTANCE, key: 'same' });
  for (const r of INTERACTIONS) {
    if ((a.classes.has(r.a) && b.classes.has(r.b)) || (a.classes.has(r.b) && b.classes.has(r.a))) {
      // the same substance already says it; "two NSAIDs" for one NSAID twice would be noise
      if (r.a === r.b && out.some((x) => x.key === 'same')) continue;
      out.push({ level: r.level, why: r.why, spaceHours: r.spaceHours, key: `${r.a}+${r.b}` });
    }
  }
  return out;
}

export interface Conflict extends Interaction {
  with: Drug;
  /** recent = a dose taken in the last hours; regular = a daily medicine. */
  source: 'recent' | 'regular';
  takenAt?: Date;
  /** Until when a recent dose still interacts. */
  until?: Date;
}

const activeHours = (d: Drug) => Math.max(DEFAULT_ACTIVE_HOURS, ...[...d.classes].map((c) => ACTIVE_HOURS[c] ?? 0));

/** Clashes between `med` and the person's recent doses (still acting) and daily medicines. */
export function conflictsFor(med: Medicine, personId: PersonId, data: Pick<CabinetData, 'doseLog' | 'medicines' | 'people'>, now: Date): Conflict[] {
  const drug = drugOf(med);
  const out: Conflict[] = [];
  const person = data.people.find((p) => p.id === personId);
  for (const other of regularDrugs(person, data.medicines)) {
    if (other.medicineId === med.id) continue;
    for (const i of interactionsBetween(drug, other)) out.push({ ...i, with: other, source: 'regular' });
  }
  const latest = new Map<string, DoseLog>();
  for (const d of data.doseLog) {
    if (d.personId !== personId || d.medicineId === med.id) continue;
    const prev = latest.get(d.medicineId);
    if (!prev || d.takenAt > prev.takenAt) latest.set(d.medicineId, d);
  }
  for (const dose of latest.values()) {
    const otherMed = data.medicines.find((m) => m.id === dose.medicineId);
    if (!otherMed) continue;
    const other = drugOf(otherMed);
    if (out.some((c) => c.source === 'regular' && c.with.medicineId === other.medicineId)) continue;
    const takenAt = new Date(dose.takenAt);
    for (const i of interactionsBetween(drug, other)) {
      const hours = i.level === 'space' ? i.spaceHours ?? 2 : activeHours(other);
      const until = new Date(takenAt.getTime() + hours * HOUR);
      if (until > now && takenAt <= now) out.push({ ...i, with: other, source: 'recent', takenAt, until });
    }
  }
  return out;
}

// ── fit for a person ─────────────────────────────────────────────────────────

export interface Reason {
  level: Level;
  text: LocalizedText;
  /** What the reason comes from, so the screen can say "from your profile" / "from your exam". */
  source: 'allergy' | 'condition' | 'lab' | 'leaflet';
  condition?: ConditionId;
}

export interface Fit {
  level: 'ok' | Level;
  reasons: Reason[];
}

export interface LabSignal {
  condition: ConditionId;
  text: LocalizedText;
}

const fmtDate = (iso: string) => iso.split('-').reverse().join('/');
const num = (n: number) => String(n).replace('.', ',');

/** What a person's latest exams imply for medicines (only clear, conservative thresholds). */
export function labSignals(person: Person | undefined, documents: MedicalDocument[]): LabSignal[] {
  if (!person) return [];
  const latest = new Map(labSeries(documents, person.id).map((s) => [s.analyteKey, { s, p: s.points[s.points.length - 1] }]));
  const out: LabSignal[] = [];
  const glucose = latest.get('glucose');
  const a1c = latest.get('hba1c');
  if (a1c && a1c.p.value >= 5.7) {
    out.push({ condition: 'diabetes', text: L(`Hemoglobina glicada ${num(a1c.p.value)}% no exame de ${fmtDate(a1c.p.date)}.`, `HbA1c ${a1c.p.value}% in the exam of ${fmtDate(a1c.p.date)}.`, `HbA1c ${num(a1c.p.value)}% в аналізі від ${fmtDate(a1c.p.date)}.`) });
  } else if (glucose && glucose.p.value >= 100) {
    out.push({ condition: 'diabetes', text: L(`Glicose de jejum ${num(glucose.p.value)} mg/dL no exame de ${fmtDate(glucose.p.date)}.`, `Fasting glucose ${glucose.p.value} mg/dL in the exam of ${fmtDate(glucose.p.date)}.`, `Глюкоза натще ${num(glucose.p.value)} мг/дл в аналізі від ${fmtDate(glucose.p.date)}.`) });
  }
  const egfr = latest.get('egfr');
  if (egfr && egfr.p.value < 60) {
    out.push({ condition: 'kidney', text: L(`Filtração dos rins (eGFR) ${num(egfr.p.value)} no exame de ${fmtDate(egfr.p.date)}.`, `Kidney filtration (eGFR) ${egfr.p.value} in the exam of ${fmtDate(egfr.p.date)}.`, `Фільтрація нирок (eGFR) ${num(egfr.p.value)} в аналізі від ${fmtDate(egfr.p.date)}.`) });
  }
  for (const key of ['alt', 'ast']) {
    const x = latest.get(key);
    if (x && x.s.refHigh && x.p.value > 2 * x.s.refHigh && !out.some((o) => o.condition === 'liver')) {
      out.push({ condition: 'liver', text: L(`Enzimas do fígado altas (${key.toUpperCase()} ${num(x.p.value)}) no exame de ${fmtDate(x.p.date)}.`, `High liver enzymes (${key.toUpperCase()} ${x.p.value}) in the exam of ${fmtDate(x.p.date)}.`, `Підвищені печінкові ферменти (${key.toUpperCase()} ${num(x.p.value)}) в аналізі від ${fmtDate(x.p.date)}.`) });
    }
  }
  return out;
}

function allergyReasons(med: Medicine, drug: Drug, allergies: string[]): Reason[] {
  const out: Reason[] = [];
  const name = normalize(med.name);
  for (const raw of allergies) {
    const a = normalize(raw);
    if (!a) continue;
    const group = GROUP_WORDS[a];
    const exact = drug.inns.some((i) => INN_SAME(i, a)) || name.includes(a);
    if (exact || (group && drug.classes.has(group))) {
      out.push({ level: 'avoid', source: 'allergy', text: L(`Você marcou alergia a ${raw}.`, `You marked an allergy to ${raw}.`, `Ви позначили алергію на ${raw}.`) });
    } else if (classesOf(undefined, [a]).has('nsaid') && drug.classes.has('nsaid')) {
      out.push({ level: 'caution', source: 'allergy', text: L(`Alergia a ${raw}: outros anti-inflamatórios podem dar reação cruzada.`, `Allergy to ${raw}: other anti-inflammatories can cross-react.`, `Алергія на ${raw}: інші протизапальні можуть дати перехресну реакцію.`) });
    }
  }
  return out;
}

/** The Portuguese and English names of one ingredient ("dipirona" = "metamizole"). */
const SAME_INN: string[][] = [
  ['metamizole', 'dipirona', 'dipyrone'], ['paracetamol', 'acetaminophen'], ['nimesulide', 'nimesulida'], ['ibuprofen', 'ibuprofeno'],
  ['mefenamic acid', 'acido mefenamico'], ['tramadol'], ['prednisone', 'prednisona'], ['prednisolone', 'prednisolona'], ['omeprazole', 'omeprazol'],
  ['loratadine', 'loratadina'], ['meclozine', 'meclizina'], ['ondansetron', 'ondansetrona'], ['fluconazole', 'fluconazol'], ['furosemide', 'furosemida'],
  ['diclofenac', 'diclofenaco'], ['naproxen', 'naproxeno'], ['acetylsalicylic acid', 'aspirin', 'acido acetilsalicilico', 'aas'], ['codeine', 'codeina'],
  ['amoxicillin', 'amoxicilina'], ['cephalexin', 'cefalexina'], ['azithromycin', 'azitromicina'], ['mometasone furoate', 'mometasona', 'mometasone'],
];
function INN_SAME(a: string, b: string): boolean {
  return a === b || SAME_INN.some((g) => g.includes(a) && g.includes(b));
}

/** Does this medicine suit this person? Allergies, profile conditions and exam results. */
export function personFit(med: Medicine, person: Person | undefined, documents: MedicalDocument[] = []): Fit {
  if (!person || !med.info) return { level: 'ok', reasons: [] };
  const drug = drugOf(med);
  const reasons: Reason[] = allergyReasons(med, drug, person.health?.allergies ?? []);
  const marked = new Set(person.health?.conditions ?? []);
  const fromLabs = labSignals(person, documents).filter((s) => !marked.has(s.condition));
  const covered = new Set<ConditionId>();
  const apply = (condition: ConditionId, source: 'condition' | 'lab', labText?: LocalizedText) => {
    for (const rule of CONDITION_RULES) {
      if (rule.condition !== condition || !rule.classes.some((c) => drug.classes.has(c))) continue;
      covered.add(condition);
      // a lab result is a hint, not a diagnosis: it never makes a medicine "avoid" on its own
      const level: Level = source === 'lab' ? 'caution' : rule.level;
      const text = labText ? L(`${labText.pt} ${rule.why.pt}`, `${labText.en} ${rule.why.en}`, `${labText.uk} ${rule.why.uk}`) : rule.why;
      reasons.push({ level, source, condition, text });
    }
  };
  for (const c of marked) apply(c, 'condition');
  for (const s of fromLabs) apply(s.condition, 'lab', s.text);
  // what the leaflet itself warns about, for conditions no rule above covered
  for (const w of med.info.warnings) {
    const c = WARNING_CONDITION[w.kind];
    if (c && marked.has(c) && !covered.has(c)) {
      covered.add(c);
      reasons.push({ level: 'caution', source: 'leaflet', condition: c, text: w.text });
    }
  }
  const level = reasons.some((r) => r.level === 'avoid') ? 'avoid' : reasons.length ? 'caution' : 'ok';
  return { level, reasons };
}

// ── how to take it ───────────────────────────────────────────────────────────

export interface Timing {
  food: 'with' | 'without' | 'either';
  /** With food because of this person's stomach, though the leaflet allows either. */
  foodForStomach: boolean;
  timeOfDay: 'morning' | 'evening' | 'bedtime' | 'any';
  drowsy: boolean;
}

export function timingFor(med: Medicine, person: Person | undefined): Timing | undefined {
  const info = med.info;
  if (!info) return undefined;
  const drug = drugOf(med);
  const stomach = Boolean(person?.health?.conditions.includes('stomach'));
  const foodForStomach = stomach && info.administration.food === 'either' && FOOD_FOR_STOMACH.some((c) => drug.classes.has(c));
  return {
    food: foodForStomach ? 'with' : info.administration.food,
    foodForStomach,
    timeOfDay: info.administration.timeOfDay,
    drowsy: drug.classes.has('antihistamine-sedating') || drug.classes.has('opioid') || info.warnings.some((w) => w.kind === 'drowsiness'),
  };
}

// ── recommendation for a symptom ─────────────────────────────────────────────

export type Verdict = 'good' | 'caution' | 'avoid';

export interface Option {
  match: SymptomMatch;
  verdict: Verdict;
  fit: Fit;
  conflicts: Conflict[];
  timing?: Timing;
  /** The dose shown comes from a leaflet rule written for this symptom. */
  symptomDose: boolean;
}

export interface Recommendation {
  best?: Option;
  alternatives: Option[];
  /** Has it at home, but not for this person (allergy, condition, a clash). */
  notForYou: Option[];
  notNow: Option[];
  expired: SymptomMatch[];
  /** Pairs among the options that must not be taken together. */
  dontCombine: { a: Option; b: Option; why: LocalizedText }[];
  /** The person has told Saúde something about their health (or has exams), so "suits you" means something. */
  knowsPerson: boolean;
}

const VERDICT_ORDER: Record<Verdict, number> = { good: 0, caution: 1, avoid: 2 };
const ROLE_ORDER = { primary: 0, secondary: 1, adjunct: 2 } as const;

function verdictOf(fit: Fit, conflicts: Conflict[]): Verdict {
  if (fit.level === 'avoid' || conflicts.some((c) => c.level === 'avoid')) return 'avoid';
  if (fit.level === 'caution' || conflicts.length) return 'caution';
  return 'good';
}

function rank(a: Option, b: Option): number {
  return (
    VERDICT_ORDER[a.verdict] - VERDICT_ORDER[b.verdict] ||
    ROLE_ORDER[a.match.indication.role] - ROLE_ORDER[b.match.indication.role] ||
    Number(b.symptomDose) - Number(a.symptomDose) ||
    Number(b.match.medicine.status === 'verified') - Number(a.match.medicine.status === 'verified') ||
    Number(!a.match.pkg && a.match.hasBoxes) - Number(!b.match.pkg && b.match.hasBoxes) ||
    (a.match.medicine.info?.onsetMinutes ?? 999) - (b.match.medicine.info?.onsetMinutes ?? 999) ||
    a.match.medicine.name.localeCompare(b.match.medicine.name)
  );
}

export function recommend(data: CabinetData, symptomId: SymptomId, personId: PersonId, now: Date): Recommendation {
  const person = data.people.find((p) => p.id === personId);
  const found = matchSymptom(data, symptomId, personId, now);
  const option = (m: SymptomMatch): Option => {
    const fit = personFit(m.medicine, person, data.documents);
    const conflicts = conflictsFor(m.medicine, personId, data, now);
    return { match: m, fit, conflicts, verdict: verdictOf(fit, conflicts), timing: timingFor(m.medicine, person), symptomDose: m.dose.rule?.symptomId === symptomId };
  };
  const ready = found.canTake.map(option).sort(rank);
  const later = found.notNow.map(option).sort(rank);
  const usable = ready.filter((o) => o.verdict !== 'avoid');
  const options = [...usable, ...later.filter((o) => o.verdict !== 'avoid')];
  const dontCombine: Recommendation['dontCombine'] = [];
  for (let i = 0; i < options.length; i++) {
    for (let j = i + 1; j < options.length; j++) {
      const hit = interactionsBetween(drugOf(options[i].match.medicine), drugOf(options[j].match.medicine)).find((x) => x.level === 'avoid');
      if (hit) dontCombine.push({ a: options[i], b: options[j], why: hit.why });
    }
  }
  const health = person?.health;
  return {
    best: usable[0],
    alternatives: usable.slice(1),
    notForYou: [...ready, ...later].filter((o) => o.verdict === 'avoid'),
    notNow: later.filter((o) => o.verdict !== 'avoid'),
    expired: found.expired,
    dontCombine,
    knowsPerson: Boolean(health && (health.conditions.length || health.allergies.length || health.regular.length)) || labSignals(person, data.documents).length > 0,
  };
}

export { CLASS_LABEL };

/** How `med` interacts with every other (non-archived) medicine in the cabinet, worst first. */
export function cabinetInteractions(med: Medicine, medicines: Medicine[]): { other: Medicine; interactions: Interaction[] }[] {
  const drug = drugOf(med);
  const order = { avoid: 0, caution: 1, space: 2 } as const;
  const worst = (xs: Interaction[]) => Math.min(...xs.map((x) => order[x.level]));
  return medicines
    .filter((m) => m.id !== med.id && !m.archived && m.info)
    .map((other) => ({ other, interactions: interactionsBetween(drug, drugOf(other)) }))
    .filter((x) => x.interactions.length > 0)
    .sort((a, b) => worst(a.interactions) - worst(b.interactions) || a.other.name.localeCompare(b.other.name));
}

/** Reasons to ask before logging a dose: anything that says "avoid". */
export function blockingReasons(fit: Fit, conflicts: Conflict[]): { fit: Reason[]; conflicts: Conflict[] } {
  return { fit: fit.reasons.filter((r) => r.level === 'avoid'), conflicts: conflicts.filter((c) => c.level === 'avoid') };
}
