// The symptom taxonomy lives in server/data/symptoms.json: the server sends the
// ids to Gemini (it may only map medicines to these), the frontend renders them.
// One file, so the two can never disagree.
import raw from '../../server/data/symptoms.json';
import type { Symptom, SymptomGroup } from '../types';

export const SYMPTOMS: Symptom[] = raw.symptoms as Symptom[];
export const SYMPTOM_GROUPS: SymptomGroup[] = raw.groups as SymptomGroup[];
export const SYMPTOMS_BY_ID: Record<string, Symptom> = Object.fromEntries(SYMPTOMS.map((s) => [s.id, s]));
