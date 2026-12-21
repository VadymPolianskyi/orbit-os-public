import { describe, it, expect } from 'vitest';
import { parseBRL, formatBRL, formatPercent, monthName, monthNameFull, formatMonthKey } from './formatters';
import { setLang } from '../i18n/lang';

describe('parseBRL — the last , or . followed by 1–2 digits is the decimal separator', () => {
  it.each([
    ['1500,50', 150050],
    ['1.500,50', 150050],
    ['1500.50', 150050], // numpad "." decimal — used to become R$150.050,00
    ['1,500.50', 150050],
    ['1.500', 150000], // 3 trailing digits = thousands separator, not a decimal
    ['1,500', 150000],
    ['R$ 1.234.567,89', 123456789],
    ['1500', 150000],
    ['1500,5', 150050],
    ['0,99', 99],
    [',50', 50],
    ['-1.500,50', -150050],
    ['', 0],
    ['abc', 0],
    ['R$', 0],
  ])('%j → %i centavos', (input, expected) => {
    expect(parseBRL(input)).toBe(expected);
  });

  it('round-trips what formatBRL renders', () => {
    for (const c of [0, 1, 99, 150050, 123456789]) {
      expect(parseBRL(formatBRL(c))).toBe(c);
    }
  });
});

describe('other formatters', () => {
  it('formatPercent guards a zero total', () => {
    expect(formatPercent(5, 0)).toBe('0%');
    expect(formatPercent(1, 3)).toBe('33%');
  });

  it('month names are 1-based and blank when out of range', () => {
    setLang('pt');
    expect(monthName(1)).toBe('Jan');
    expect(monthName(2)).toBe('Fev');
    expect(monthNameFull(12)).toBe('Dezembro');
    expect(monthName(13)).toBe('');
  });

  it('month names follow the language', () => {
    setLang('en');
    expect(monthName(2)).toBe('Feb');
    expect(monthNameFull(12)).toBe('December');
    expect(formatMonthKey('2027-08')).toBe('Aug/2027');
    setLang('pt');
    expect(formatMonthKey('2027-08')).toBe('Ago/2027');
  });
});
