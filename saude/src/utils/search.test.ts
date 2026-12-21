import { describe, it, expect } from 'vitest';
import { symptomMatches, medicineMatches, findSameMedicine, norm } from './search';
import { SYMPTOMS_BY_ID } from '../data/symptoms';
import { med } from '../test/fixtures';

describe('search', () => {
  it('matches a symptom in any language, without accents', () => {
    const h = SYMPTOMS_BY_ID['headache'];
    expect(symptomMatches(h, 'dor de cabeca')).toBe(true);
    expect(symptomMatches(h, 'головний')).toBe(true);
    expect(symptomMatches(h, 'HEADACHE')).toBe(true);
    expect(symptomMatches(SYMPTOMS_BY_ID['menstrual-cramps'], 'colica')).toBe(true);
    expect(symptomMatches(h, 'azia')).toBe(false);
  });
  it('matches a medicine by brand or ingredient', () => {
    const m = med('Tylenol 750');
    expect(medicineMatches(m, 'paracetamol')).toBe(true);
    expect(medicineMatches(m, 'tyl')).toBe(true);
    expect(medicineMatches(m, 'ibuprofeno')).toBe(false);
  });
  it('recognises the same product typed differently (no new AI call)', () => {
    const m = med('x', { name: 'Tylenol 750' });
    expect(findSameMedicine([m], 'tylenol  750')?.id).toBe('x');
    expect(findSameMedicine([m], 'Tylenol-750')?.id).toBe('x');
    expect(findSameMedicine([m], 'Tylenol 500')).toBeUndefined();
  });
  it('norm strips marks in Cyrillic consistently on both sides', () => {
    expect(norm('Йод')).toBe(norm('йод'));
  });
});
