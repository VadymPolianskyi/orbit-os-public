import type { MedicalDocument, Person } from '../types';
import { labSeries, type LabSeries } from './trends';

export interface HealthSnapshot {
  age?: number;
  bmi?: number;
  docCount: number;
  /** Most recent exam (lab) date, YYYY-MM-DD. */
  lastExam?: string;
  /** Tests whose most recent value is outside the printed range. */
  attention: LabSeries[];
  /** Tests with at least one value. */
  tracked: number;
}

const docDate = (d: MedicalDocument) => d.date ?? d.uploadedAt.slice(0, 10);

/** One person's records at a glance. Only that person's documents count. */
export function healthSnapshot(person: Person, documents: MedicalDocument[], now = new Date()): HealthSnapshot {
  const own = documents.filter((d) => !d.deletedAt && d.personId === person.id);
  const series = labSeries(own, person.id);
  const labs = own.filter((d) => d.type === 'lab').map(docDate).sort();
  const bmi = person.weightKg && person.heightCm ? Math.round((person.weightKg / (person.heightCm / 100) ** 2) * 10) / 10 : undefined;
  return {
    age: person.birthYear ? now.getFullYear() - person.birthYear : undefined,
    bmi,
    docCount: own.length,
    lastExam: labs[labs.length - 1],
    attention: series.filter((s) => {
      const last = s.points[s.points.length - 1];
      return last.flag === 'high' || last.flag === 'low';
    }),
    tracked: series.length,
  };
}
