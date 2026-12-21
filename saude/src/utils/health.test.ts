import { it, expect } from 'vitest';
import { healthSnapshot } from './health';
import type { MedicalDocument, Person } from '../types';

const L = (s: string) => ({ pt: s, uk: s, en: s });
const lab = (id: string, personId: string, date: string, results: { analyteKey: string; value: number; flag?: 'high' | 'low' | 'normal' }[], extra: Partial<MedicalDocument> = {}) =>
  ({
    id, personId, files: [], type: 'lab', tags: [], date, uploadedAt: `${date}T10:00:00Z`,
    ai: { summary: L(''), model: 'code:lab-pdf', readAt: '', labResults: results.map((r) => ({ ...r, label: L(r.analyteKey) })) },
    ...extra,
  }) as MedicalDocument;

const vadym: Person = { id: 'p1', name: 'Vadym', color: 'teal', bodySource: 'fitness', weightKg: 87.4, heightCm: 180, birthYear: 1998, gender: 'male' };
const joyce: Person = { id: 'p2', name: 'Joyce', color: 'rose', bodySource: 'manual', gender: 'female' };

const docs = [
  lab('a', 'p1', '2026-08-12', [{ analyteKey: 'testosterone-total', value: 427, flag: 'normal' }, { analyteKey: 'glucose', value: 104, flag: 'high' }]),
  lab('b', 'p1', '2026-10-26', [{ analyteKey: 'testosterone-total', value: 1023, flag: 'high' }, { analyteKey: 'glucose', value: 95, flag: 'normal' }]),
  lab('c', 'p2', '2026-09-01', [{ analyteKey: 'ferritin', value: 10, flag: 'low' }]),
  lab('d', 'p1', '2026-11-30', [{ analyteKey: 'iron', value: 5, flag: 'low' }], { deletedAt: '2026-12-01T00:00:00Z' }),
];

it('counts only that person’s documents and their latest out-of-range values', () => {
  const s = healthSnapshot(vadym, docs, new Date('2026-12-16T12:00:00'));
  expect(s).toMatchObject({ age: 28, bmi: 27, docCount: 2, lastExam: '2026-10-26', tracked: 2 });
  expect(s.attention.map((x) => x.analyteKey)).toEqual(['testosterone-total']); // glucose came back to normal
});

it('keeps the other person’s results out', () => {
  const s = healthSnapshot(joyce, docs);
  expect(s).toMatchObject({ docCount: 1, lastExam: '2026-09-01', tracked: 1, age: undefined, bmi: undefined });
  expect(s.attention.map((x) => x.analyteKey)).toEqual(['ferritin']);
});
