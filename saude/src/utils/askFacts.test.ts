import { describe, expect, it } from 'vitest';
import { data, info, L, ME, med, pkg } from '../test/fixtures';
import type { CabinetData, MedicalDocument } from '../types';
import { ALL_SHARED, askFacts, checkSuggestions, type HealthAnswer } from './askFacts';

const NOW = new Date('2026-12-17T15:00:00');
const ingredient = (inn: string) => [{ inn, name: L(inn), amount: 500, unit: 'mg' as const, per: 'unit' as const }];
const DIPIRONA = med('dip', { name: 'Dipirona', info: info({ atcCode: 'N02BB02', ingredients: ingredient('metamizole') }) });
const TYLENOL = med('tyl', { name: 'Tylenol', note: 'SECRET-NOTE' });
const EXAM: MedicalDocument = {
  id: 'd1', personId: 'p1', files: [], type: 'lab', date: '2026-11-01', doctor: 'Dr. Secret', provider: 'Lab Secret', tags: [], uploadedAt: '2026-11-01T00:00:00Z',
  ai: { summary: L('SECRET-SUMMARY'), model: 'm', readAt: '', labResults: [{ analyteKey: 'ferritin', label: L('Ferritina', 'Ferritin'), value: 12, unit: 'ng/mL', refLow: 30, flag: 'low' }] },
};
const cabinet = (over: Partial<CabinetData> = {}) => data({
  medicines: [DIPIRONA, TYLENOL, med('old', { name: 'Old syrup' })],
  packages: [pkg('b1', 'old', '2026-01')],
  people: [{ ...ME, health: { conditions: ['asthma'], allergies: ['dipirona'], regular: [] } }],
  documents: [EXAM],
  doseLog: [{ id: 'x', personId: 'p1', medicineId: 'tyl', takenAt: '2026-12-17T13:00:00', units: 1 }],
  ...over,
});
const answer = (ids: string[], over: Partial<HealthAnswer> = {}): HealthAnswer => ({ urgency: 'self_care', answer: 'x', medicines: ids.map((id) => ({ id, why: 'helps' })), seeDoctorIf: [], askBack: '', ...over });

describe('askFacts', () => {
  it('sends the profile, exams and cabinet, never names, notes, doctors or documents', () => {
    const facts = askFacts(cabinet(), 'p1', ALL_SHARED, NOW);
    const json = JSON.stringify(facts);
    expect(json).not.toMatch(/Vadym|SECRET|Secret/);
    expect(facts).toMatchObject({
      person: { sex: 'male', weightKg: 82, allergies: ['dipirona'] },
      exams: [{ test: 'Ferritin', value: 12, flag: 'low' }],
      dosesLast7Days: [{ medicine: 'Tylenol', hoursAgo: 2 }],
    });
    const { cabinet: list } = facts as { cabinet: { id: string; avoid?: boolean; expired?: boolean }[] };
    expect(list.find((m) => m.id === 'dip')?.avoid).toBe(true);
    expect(list.find((m) => m.id === 'old')?.expired).toBe(true);
  });

  it('leaves out every part that was switched off, hints of it included', () => {
    const json = JSON.stringify(askFacts(cabinet(), 'p1', { medicines: true, profile: false, exams: false }, NOW));
    expect(json).not.toMatch(/"avoid"|asthma|Asthma|weightKg|allergies|Ferritin/);
    expect(JSON.stringify(askFacts(cabinet(), 'p1', { medicines: false, profile: true, exams: true }, NOW))).not.toContain('Tylenol');
  });

  it("keeps the other person's data out", () => {
    const json = JSON.stringify(askFacts(cabinet({ people: data().people }), 'p2', ALL_SHARED, NOW));
    expect(json).not.toMatch(/Ferritin|hoursAgo/);
  });
});

describe('checkSuggestions', () => {
  it('warns against a medicine the person is allergic to, whatever the AI said', () => {
    const [m] = checkSuggestions(answer(['dip']), cabinet(), 'p1', NOW);
    expect(m.avoid.length).toBeGreaterThan(0);
  });
  it('flags a dose taken too recently', () => {
    expect(checkSuggestions(answer(['tyl']), cabinet(), 'p1', NOW)[0]).toMatchObject({ avoid: [], tooSoon: true });
  });
  it('drops invented, repeated and expired medicines, and all of them in an emergency', () => {
    expect(checkSuggestions(answer(['nope', 'old', 'tyl', 'tyl']), cabinet(), 'p1', NOW).map((m) => m.medicine.id)).toEqual(['tyl']);
    expect(checkSuggestions(answer(['tyl'], { urgency: 'emergency' }), cabinet(), 'p1', NOW)).toEqual([]);
  });
});
