import { describe, it, expect } from 'vitest';
import { matchSymptom, countBySymptom, sharesIngredientWith } from './ranking';
import { buildSummary, attentionCount } from './summary';
import { med, pkg, data, info, L } from '../test/fixtures';

const NOW = new Date('2026-12-15T15:00:00-03:00');

describe('matchSymptom', () => {
  it('groups into can take / not now / expired, primary first', () => {
    const d = data({
      medicines: [
        med('advil', { info: info({ ingredients: [{ inn: 'ibuprofen', name: L('ibuprofeno'), amount: 400, unit: 'mg', per: 'unit' }], indications: [{ symptomId: 'headache', role: 'secondary', howItHelps: L('x') }] }) }),
        med('tylenol'),
        med('neosaldina'),
        med('dorflex'),
        med('antacid', { info: info({ indications: [{ symptomId: 'heartburn', role: 'primary', howItHelps: L('x') }] }) }),
      ],
      packages: [pkg('1', 'tylenol', '2027-08'), pkg('2', 'neosaldina', '2026-03'), pkg('3', 'advil', '2027-01'), pkg('4', 'dorflex', '2027-05')],
      doseLog: [{ id: 'x', personId: 'p1', medicineId: 'dorflex', units: 1, takenAt: new Date(NOW.getTime() - 3600000).toISOString() }],
    });
    const r = matchSymptom(d, 'headache', 'p1', NOW);
    // dorflex shares paracetamol (same fixture) → tylenol is blocked too
    expect(r.notNow.map((m) => m.medicine.id).sort()).toEqual(['dorflex', 'tylenol']);
    expect(r.canTake.map((m) => m.medicine.id)).toEqual(['advil']);
    expect(r.expired.map((m) => m.medicine.id)).toEqual(['neosaldina']);
  });

  it('a medicine with no box registered still counts as available', () => {
    const d = data({ medicines: [med('tylenol')] });
    expect(matchSymptom(d, 'headache', 'p1', NOW).canTake).toHaveLength(1);
    expect(countBySymptom(d, NOW)).toEqual({ headache: 1 });
  });

  it('ignores medicines without info or archived', () => {
    const d = data({ medicines: [med('a', { info: undefined, status: 'none' }), med('b', { archived: 'used-up' })] });
    expect(countBySymptom(d, NOW)).toEqual({});
  });

  it('finds other products with the same ingredient', () => {
    const a = med('a');
    const b = med('b');
    const c = med('c', { info: info({ ingredients: [{ inn: 'ibuprofen', name: L('i'), amount: 1, unit: 'mg', per: 'unit' }] }) });
    expect(sharesIngredientWith(a, [a, b, c]).map((m) => m.id)).toEqual(['b']);
  });
});

describe('buildSummary', () => {
  it('counts expired/expiring boxes, reviews and the next follow-up', () => {
    const d = data({
      medicines: [med('a'), med('b', { status: 'needs-review' }), med('c', { aiState: 'queued', status: 'none', info: undefined })],
      packages: [pkg('1', 'a', '2026-10'), pkg('2', 'a', '2027-01'), pkg('3', 'b', '2028-01')],
      documents: [
        { id: 'd1', personId: 'p2', files: [], type: 'lab', tags: [], title: 'Vitamina D', followUpOn: '2027-01-05', uploadedAt: '2026-06-01T00:00:00Z' },
        { id: 'd2', personId: 'p1', files: [], type: 'lab', tags: [], followUpOn: '2026-01-01', uploadedAt: '2026-01-01T00:00:00Z' },
      ],
    });
    const s = buildSummary(d, NOW);
    expect(s).toMatchObject({ total: 3, expiredCount: 1, expiringCount: 1, needsReviewCount: 1, pendingCount: 1, documentCount: 2, nothingForFever: true });
    expect(s.nextExpiring).toEqual({ name: 'a', expiresOn: '2027-01' });
    expect(s.nextFollowUp).toEqual({ title: 'Vitamina D', personName: 'Esposa', date: '2027-01-05' });
    expect(attentionCount(s)).toBe(2);
  });

  it('lists boxes that need attention: expired first (oldest first), then expiring soonest, capped at 6', () => {
    const d = data({
      medicines: [med('a'), med('b'), med('c'), med('gone', { archived: 'used-up' })],
      packages: [
        pkg('1', 'a', '2026-11'), // expired
        pkg('2', 'b', '2026-06'), // expired, older
        pkg('3', 'c', '2027-01'), // expiring
        pkg('4', 'a', '2029-01'), // fine: not listed
        pkg('5', 'gone', '2026-01'), // archived medicine: not counted
      ],
    });
    const s = buildSummary(d, NOW);
    expect(s.packageCount).toBe(4);
    expect(s.expiringList).toEqual([
      { name: 'b', expiresOn: '2026-06', state: 'expired' },
      { name: 'a', expiresOn: '2026-11', state: 'expired' },
      { name: 'c', expiresOn: '2027-01', state: 'expiring' },
    ]);

    const many = data({ medicines: [med('a')], packages: Array.from({ length: 9 }, (_, i) => pkg(String(i), 'a', '2026-0' + (i + 1))) });
    expect(buildSummary(many, NOW).expiringList).toHaveLength(6);
  });
});
