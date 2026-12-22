// Shapes of the server's data.json (saude/server). The server owns the data;
// the frontend reads /api/state and sends mutations.

export type Lang = 'pt' | 'uk' | 'en';
export type LocalizedText = Record<Lang, string>;
export type SymptomId = string;
export type PersonId = string;

export type DosageForm =
  | 'tablet' | 'capsule' | 'effervescent' | 'syrup' | 'drops' | 'oral-solution' | 'sachet'
  | 'cream' | 'ointment' | 'gel' | 'spray' | 'nasal-spray' | 'eye-drops' | 'ear-drops'
  | 'suppository' | 'lozenge' | 'patch' | 'inhaler' | 'other';

export interface Ingredient {
  inn: string;
  name: LocalizedText;
  amount: number;
  unit: 'mg' | 'mcg' | 'g' | 'ml' | 'IU' | '%';
  per: 'unit' | 'ml' | 'g';
}

export interface Indication {
  symptomId: SymptomId;
  role: 'primary' | 'secondary' | 'adjunct';
  howItHelps: LocalizedText;
}

export interface DosingRule {
  symptomId?: SymptomId;
  population: 'adult' | 'child' | 'elderly';
  minAgeYears?: number;
  maxAgeYears?: number;
  minWeightKg?: number;
  maxWeightKg?: number;
  fixedUnits?: number;
  mgPerKg?: number;
  mgPerKgIngredient?: string;
  maxSingleMg?: number;
  intervalMinHours: number;
  intervalMaxHours?: number;
  maxUnitsPer24h?: number;
  maxMgPer24h?: number;
  maxMgIngredient?: string;
  maxDays?: number;
  note?: LocalizedText;
}

export type WarningKind = 'alcohol' | 'driving' | 'drowsiness' | 'pregnancy' | 'breastfeeding' | 'stomach' | 'liver' | 'kidney' | 'children' | 'other';

export interface PersonalNote {
  usefulness: LocalizedText;
  doseText: LocalizedText;
  notes: LocalizedText[];
}

export interface MedicineInfo {
  displayName: LocalizedText;
  summary: LocalizedText;
  ingredients: Ingredient[];
  atcCode?: string;
  drugClass: LocalizedText;
  prescription: 'otc' | 'rx' | 'controlled';
  form: DosageForm;
  unitLabel: LocalizedText;
  scored?: boolean;
  indications: Indication[];
  dosing: DosingRule[];
  administration: {
    food: 'with' | 'without' | 'either';
    timeOfDay: 'morning' | 'evening' | 'bedtime' | 'any';
    notes: LocalizedText[];
  };
  onsetMinutes?: number;
  durationHours?: number;
  contraindications: LocalizedText[];
  warnings: { kind: WarningKind; text: LocalizedText }[];
  shelfLifeAfterOpeningDays?: number;
  storage?: LocalizedText;
  confidence: 'high' | 'medium' | 'low';
  forPerson: Record<PersonId, PersonalNote>;
}

export interface BodySnapshot {
  weightKg?: number;
  weightDate?: string;
  heightCm?: number;
  birthYear?: number;
  gender?: 'male' | 'female';
  bodyFatPct?: number;
}

export interface InfoPayload {
  info: MedicineInfo;
  infoSources?: { title: string; url: string }[];
  infoModel?: string;
  infoBasedOn?: Record<PersonId, BodySnapshot>;
  classifiedAt?: string;
}

export interface Medicine extends Partial<InfoPayload> {
  id: string;
  name: string;
  form?: DosageForm;
  hintIngredients?: string;
  photoIds: string[];
  /** none = no info yet · needs-review = AI filled it, not checked · verified = checked · failed = AI couldn't */
  status: 'none' | 'needs-review' | 'verified' | 'failed';
  statusReason?: string;
  aiState?: 'queued' | 'running';
  aiError?: { message: string; at: string };
  infoSource?: 'gemini' | 'manual';
  verifiedAt?: string;
  proposal?: InfoPayload;
  infoHistory?: (InfoPayload & { replacedAt: string })[];
  createdAt: string;
  archived?: 'used-up' | 'discarded';
  note?: string;
}

export interface Package {
  id: string;
  medicineId: string;
  expiresOn: string; // YYYY-MM or YYYY-MM-DD
  openedAt?: string;
  quantity?: number;
  location?: string;
  note?: string;
  addedAt: string;
  archived?: 'used-up' | 'discarded';
  archivedAt?: string;
}

export interface DoseLog {
  id: string;
  personId: PersonId;
  medicineId: string;
  takenAt: string;
  units: number;
  symptomId?: SymptomId;
  note?: string;
}

export type ConditionId =
  | 'stomach' | 'liver' | 'kidney' | 'hypertension' | 'heart' | 'asthma' | 'diabetes'
  | 'bleeding' | 'epilepsy' | 'glaucoma' | 'prostate' | 'pregnancy' | 'breastfeeding';

/** What Saúde knows about a person's health. Stays on Saúde's server: never sent to Gemini,
 * and to OpenAI only from the Ask page, if the person allows it there (utils/askFacts.ts). */
export interface HealthProfile {
  conditions: ConditionId[];
  /** Active ingredients or groups, lowercase, as typed ("dipirona", "anti-inflamatório"). */
  allergies: string[];
  /** Medicines taken every day: one from the cabinet, or typed by name (+ ingredient). */
  regular: { medicineId?: string; name?: string; inn?: string }[];
}

export interface Person extends BodySnapshot {
  id: PersonId;
  name: string;
  color: string;
  bodySource: 'fitness' | 'manual';
  bodySyncedAt?: string;
  health?: HealthProfile;
}

export type DocumentType = 'lab' | 'imaging' | 'prescription' | 'report' | 'vaccine' | 'other';

export interface LabResult {
  analyteKey: string;
  label: LocalizedText;
  value: number | string;
  unit?: string;
  refRange?: string;
  refLow?: number;
  refHigh?: number;
  flag?: 'low' | 'normal' | 'high';
}

export interface MedicalDocument {
  id: string;
  personId: PersonId;
  files: { name: string; mime: string; size: number; storedAs: string }[];
  type: DocumentType;
  date?: string;
  title?: string;
  provider?: string;
  doctor?: string;
  tags: string[];
  followUpOn?: string;
  note?: string;
  aiState?: 'queued' | 'running';
  aiError?: { message: string; at: string };
  ai?: {
    summary: LocalizedText;
    labResults?: LabResult[];
    prescribed?: { name: string; dose?: string; frequency?: string; durationDays?: number }[];
    model: string;
    readAt: string;
  };
  userEdited?: string[];
  uploadedAt: string;
  deletedAt?: string;
}

export interface Settings {
  lang: Lang;
  activePersonId: PersonId;
  expiringWithinDays: number;
  autoClassifyOnAdd: boolean;
  aiReadDocuments: boolean;
  notifications: boolean;
  lastNotifiedOn: string | null;
}

export interface CabinetData {
  version: number;
  medicines: Medicine[];
  packages: Package[];
  doseLog: DoseLog[];
  documents: MedicalDocument[];
  people: Person[];
  settings: Settings;
}

export interface AiStatus {
  running: boolean;
  hasKey: boolean;
  keySource: string | null;
  model: string;
  lastError: string | null;
  callsThisMonth: number;
  tokensThisMonth: number;
}

export interface Symptom {
  id: SymptomId;
  group: string;
  emoji: string;
  label: LocalizedText;
  synonyms: Record<Lang, string[]>;
}

export interface SymptomGroup {
  id: string;
  emoji: string;
  label: LocalizedText;
}
