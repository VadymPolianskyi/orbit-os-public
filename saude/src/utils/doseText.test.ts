import { describe, expect, it } from 'vitest';
import { doseLabel, intervalText, pluralUnit } from './doseText';

describe('intervalText', () => {
  it('shows hours for sub-day intervals', () => {
    expect(intervalText({ intervalMinHours: 6 })).toEqual({ key: 'det.every', vars: { h: '6' } });
    expect(intervalText({ intervalMinHours: 4, intervalMaxHours: 6 })).toEqual({ key: 'det.every', vars: { h: '4–6' } });
  });
  it('shows once-a-day instead of "every 24 h"', () => {
    expect(intervalText({ intervalMinHours: 24, intervalMaxHours: 24 })).toEqual({ key: 'det.daily', vars: {} });
  });
  it('shows days instead of "every 168 h" (fluconazole once a week)', () => {
    expect(intervalText({ intervalMinHours: 168 })).toEqual({ key: 'det.everyDays', vars: { d: 7 } });
  });
  it('nothing without an interval', () => {
    expect(intervalText({})).toBeNull();
  });
});

describe('doseLabel', () => {
  const unitLabel = { pt: 'acionamento', uk: 'впорскування', en: 'spray' };
  const info = { unitLabel } as Parameters<typeof doseLabel>[0];
  const dose = (units: number, mg: number) => ({ units, mgByInn: { mometasone: mg } }) as unknown as Parameters<typeof doseLabel>[1];
  it('pluralises and shows micrograms (was "4 acionamento (0.2 mg)")', () => {
    expect(doseLabel(info, dose(4, 0.2), 'pt')).toBe('4 acionamentos (200 mcg)');
    expect(doseLabel(info, dose(4, 0.2), 'en')).toBe('4 sprays (200 mcg)');
  });
  it('keeps one unit singular and uses the locale decimal', () => {
    expect(doseLabel(info, dose(1, 0.05), 'pt')).toBe('1 acionamento (50 mcg)');
    expect(doseLabel({ unitLabel: { pt: 'comprimido', uk: 'таблетка', en: 'tablet' } } as never, dose(1, 2.5), 'pt')).toBe('1 comprimido (2,5 mg)');
  });
});

describe('pluralUnit', () => {
  it('handles the pt forms the cabinet uses', () => {
    expect(pluralUnit('comprimido mastigável', 'pt')).toBe('comprimidos mastigáveis');
    expect(pluralUnit('cápsula', 'pt')).toBe('cápsulas');
    expect(pluralUnit('gotas', 'pt')).toBe('gotas');
    expect(pluralUnit('ml', 'pt')).toBe('ml');
  });
  it('leaves Ukrainian alone', () => {
    expect(pluralUnit('таблетка', 'uk')).toBe('таблетка');
  });
});
