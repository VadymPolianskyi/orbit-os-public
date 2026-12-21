import { describe, it, expect } from 'vitest';
import { resolveDose, pickRule, formatUnits, profileDrift, mgPerUnit } from './dosing';
import { med, info, ME, WIFE, L } from '../test/fixtures';
import type { DoseLog } from '../types';

const NOW = new Date('2026-12-15T15:00:00-03:00');
const dose = (id: string, medicineId: string, hoursAgo: number, units = 1, personId = 'p1'): DoseLog => ({ id, personId, medicineId, units, takenAt: new Date(NOW.getTime() - hoursAgo * 3600000).toISOString() });

describe('pickRule', () => {
  const i = info({
    dosing: [
      { population: 'child', maxAgeYears: 11, mgPerKg: 15, intervalMinHours: 6 },
      { population: 'adult', minAgeYears: 12, fixedUnits: 1, intervalMinHours: 6 },
      { population: 'adult', symptomId: 'migraine', fixedUnits: 2, intervalMinHours: 8 },
    ],
  });
  it('uses a symptom-specific rule when there is one', () => {
    expect(pickRule(i, 'migraine', ME, NOW)?.fixedUnits).toBe(2);
    expect(pickRule(i, 'headache', ME, NOW)?.fixedUnits).toBe(1);
  });
  it('picks the child band for a child', () => {
    expect(pickRule(i, 'headache', { ...ME, birthYear: 2020, weightKg: 20 }, NOW)?.population).toBe('child');
  });
});

describe('resolveDose', () => {
  it('fixed adult dose, nothing taken → free to take', () => {
    const m = med('tylenol');
    const r = resolveDose(m, 'headache', ME, [], [m], NOW);
    expect(r).toMatchObject({ units: 1, mgByInn: { paracetamol: 750 }, blocked: undefined });
  });

  it('mg/kg is capped and rounded DOWN to half tablets when scored', () => {
    const m = med('ibu', { info: info({ scored: true, ingredients: [{ inn: 'ibuprofen', name: L('ibuprofeno'), amount: 200, unit: 'mg', per: 'unit' }], dosing: [{ population: 'adult', mgPerKg: 7, mgPerKgIngredient: 'ibuprofen', maxSingleMg: 400, intervalMinHours: 6 }] }) });
    expect(resolveDose(m, undefined, WIFE, [], [m], NOW).units).toBe(2); // 58*7=406 → capped 400 → 2 tablets
    expect(resolveDose(m, undefined, { ...WIFE, weightKg: 40 }, [], [m], NOW).units).toBe(1); // 280 mg → 1.4 → 1
    expect(resolveDose(m, undefined, { ...WIFE, weightKg: 45 }, [], [m], NOW).units).toBe(1.5); // 315 → 1.575 → 1.5
  });

  it('needs a weight for a per-kg rule', () => {
    const m = med('ibu', { info: info({ dosing: [{ population: 'adult', mgPerKg: 10, intervalMinHours: 6 }] }) });
    const r = resolveDose(m, undefined, { ...ME, weightKg: undefined }, [], [m], NOW);
    expect(r.needsWeight).toBe(true);
    expect(r.units).toBeUndefined();
  });

  it('blocks until the interval passed — counting OTHER products with the same ingredient', () => {
    const tylenol = med('tylenol');
    const flu = med('flu', { info: info({ ingredients: [{ inn: 'paracetamol', name: L('paracetamol'), amount: 500, unit: 'mg', per: 'unit' }, { inn: 'phenylephrine', name: L('fenilefrina'), amount: 10, unit: 'mg', per: 'unit' }] }) });
    const r = resolveDose(tylenol, 'headache', ME, [dose('d1', 'flu', 2)], [tylenol, flu], NOW);
    expect(r.blocked).toBe('interval');
    expect(r.takenMg24h.paracetamol).toBe(500);
    expect(r.nextAllowedAt?.getTime()).toBe(NOW.getTime() + 4 * 3600000);
  });

  it("the wife's doses never block mine", () => {
    const m = med('tylenol');
    expect(resolveDose(m, 'headache', ME, [dose('d', 'tylenol', 1, 1, 'p2')], [m], NOW).blocked).toBeUndefined();
  });

  it('blocks when the next dose would pass the daily mg maximum', () => {
    const m = med('tylenol');
    const log = [dose('a', 'tylenol', 23), dose('b', 'tylenol', 17), dose('c', 'tylenol', 11), dose('d', 'tylenol', 7)];
    const r = resolveDose(m, 'headache', ME, log, [m], NOW);
    expect(r.takenMg24h.paracetamol).toBe(3000);
    expect(r.blocked).toBe('daily-max');
  });

  it('doses older than 24 h do not count', () => {
    const m = med('tylenol');
    const r = resolveDose(m, 'headache', ME, [dose('a', 'tylenol', 25, 4)], [m], NOW);
    expect(r.takenMg24h).toEqual({});
    expect(r.blocked).toBeUndefined();
  });

  it('warns after maxDays consecutive days', () => {
    const m = med('tylenol', { info: info({ dosing: [{ population: 'adult', fixedUnits: 1, intervalMinHours: 6, maxDays: 3 }] }) });
    const log = [dose('a', 'tylenol', 8), dose('b', 'tylenol', 32), dose('c', 'tylenol', 56)];
    expect(resolveDose(m, 'headache', ME, log, [m], NOW).overMaxDays).toBe(true);
    expect(resolveDose(m, 'headache', ME, log.slice(0, 2), [m], NOW).overMaxDays).toBe(false);
  });
});

describe('helpers', () => {
  it('mg per unit converts g and mcg', () => {
    expect(mgPerUnit(info({ ingredients: [{ inn: 'a', name: L('a'), amount: 1, unit: 'g', per: 'unit' }, { inn: 'b', name: L('b'), amount: 50, unit: 'mcg', per: 'unit' }] }))).toEqual({ a: 1000, b: 0.05 });
  });
  it('formats halves', () => {
    expect(formatUnits(1)).toBe('1');
    expect(formatUnits(0.5)).toBe('½');
    expect(formatUnits(1.5)).toBe('1½');
  });
  it('detects ±5 kg drift since the AI text was written', () => {
    const m = med('a', { infoBasedOn: { p1: { weightKg: 82 } }, classifiedAt: '2026-06-01T00:00:00Z' });
    expect(profileDrift(m, { ...ME, weightKg: 76 }, NOW)).toEqual({ from: 82, to: 76 });
    expect(profileDrift(m, { ...ME, weightKg: 79 }, NOW)).toBeNull();
  });
});
