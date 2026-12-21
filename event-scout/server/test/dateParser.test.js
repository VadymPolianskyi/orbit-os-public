import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const {
  parseDateLabel,
  parseRecurringWeekday,
  nextWeekdayOccurrence,
  parseDateWithRecurringFallback,
} = require('../sources/dateParser.js');

// Tuesday 22 Sep 2026, 10:00 in São Paulo (the test script pins TZ).
const NOW = new Date(2026, 8, 22, 10, 0);

describe('parseDateLabel', () => {
  it('returns null for empty or unparseable labels', () => {
    expect(parseDateLabel('', NOW)).toBeNull();
    expect(parseDateLabel(null, NOW)).toBeNull();
    expect(parseDateLabel('em breve', NOW)).toBeNull();
    expect(parseDateLabel('02 de Xyz às 17:00', NOW)).toBeNull();
  });

  it('parses "hoje" and "amanhã" with a time', () => {
    expect(parseDateLabel('Hoje às 19:30', NOW)).toBe(new Date(2026, 8, 22, 19, 30).toISOString());
    expect(parseDateLabel('Amanhã, 08:00', NOW)).toBe(new Date(2026, 8, 23, 8, 0).toISOString());
    expect(parseDateLabel('amanha 21:00', NOW)).toBe(new Date(2026, 8, 23, 21, 0).toISOString());
  });

  it('parses a day + month label in the current year', () => {
    expect(parseDateLabel('Domingo, 04 de Out às 17:00', NOW)).toBe(new Date(2026, 9, 4, 17, 0).toISOString());
    expect(parseDateLabel('4 de outubro as 9:15', NOW)).toBe(new Date(2026, 9, 4, 9, 15).toISOString());
  });

  it('rolls a year-less past date forward into next year (Dec→Jan wrap)', () => {
    expect(parseDateLabel('10 de Jan às 20:00', NOW)).toBe(new Date(2027, 0, 10, 20, 0).toISOString());
  });

  it('keeps an explicit year even if it is in the past', () => {
    expect(parseDateLabel('10 de jan de 2026 às 20:00', NOW)).toBe(new Date(2026, 0, 10, 20, 0).toISOString());
  });
});

describe('recurring weekday fallback', () => {
  it('detects "toda(s) <weekday>" titles, accents and -feira included', () => {
    expect(parseRecurringWeekday('TODA SEXTA - KARAOQUINTA')).toBe(5);
    expect(parseRecurringWeekday('Todas as quintas')).toBeNull();
    expect(parseRecurringWeekday('Todo sábado')).toBeNull();
    expect(parseRecurringWeekday('Toda Terça-feira no MASC')).toBe(2);
    expect(parseRecurringWeekday('Todas sabado jazz')).toBe(6);
    expect(parseRecurringWeekday('Show de jazz')).toBeNull();
  });

  it('computes the next occurrence at 20:00, today counting as the next', () => {
    expect(nextWeekdayOccurrence(5, NOW)).toBe(new Date(2026, 8, 25, 20, 0).toISOString());
    expect(nextWeekdayOccurrence(2, NOW)).toBe(new Date(2026, 8, 22, 20, 0).toISOString());
    expect(nextWeekdayOccurrence(1, NOW)).toBe(new Date(2026, 8, 28, 20, 0).toISOString());
  });

  it('prefers the real parsed date, then the weekday guess, then null', () => {
    expect(parseDateWithRecurringFallback('Hoje às 18:00', 'Toda sexta', parseDateLabel, NOW)).toBe(
      new Date(2026, 8, 22, 18, 0).toISOString()
    );
    expect(parseDateWithRecurringFallback('', 'Toda sexta jazz', parseDateLabel, NOW)).toBe(
      new Date(2026, 8, 25, 20, 0).toISOString()
    );
    expect(parseDateWithRecurringFallback('', 'Show', parseDateLabel, NOW)).toBeNull();
  });
});
