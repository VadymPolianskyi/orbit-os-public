import { describe, it, expect } from 'vitest';
import { parseDecimal, formatQuantity, formatUSD, formatEditableNumber } from './formatters';

describe('parseDecimal', () => {
  it.each([
    // plain / single separator — always the decimal
    ['', 0],
    ['abc', 0],
    ['42', 42],
    ['0.00012345', 0.00012345],
    ['0,00012345', 0.00012345],
    ['1.5', 1.5],
    ['1,5', 1.5],
    ['1.234', 1.234], // single '.' is a decimal (crypto quantity), not thousands
    ['1,234', 1.234], // single ',' is a decimal too
    ['5.', 5], // mid-typing
    ['5,', 5],
    [',5', 0.5],
    // both kinds — the last one is the decimal
    ['1.234,56', 1234.56],
    ['1,234.56', 1234.56],
    ['1.234.567,89', 1234567.89],
    ['1,234,567.89', 1234567.89],
    ['1.234,5678', 1234.5678],
    ['1,234.5', 1234.5],
    // repeated '.' only — decimal only when followed by 1–2 digits
    ['1.234.567', 1234567],
    ['1.234.56', 1234.56],
    // repeated ',' only — last ',' is the decimal whatever follows
    ['1,234,56', 1234.56],
    ['1,234,567', 1234.567],
    // noise and sign
    ['R$ 1.234,56', 1234.56],
    ['USD 1,234.56', 1234.56],
    ['-1.234,5', -1234.5],
    ['-0,5', -0.5],
    ['1 234,56', 1234.56],
  ])('parseDecimal(%j) === %d', (input, expected) => {
    expect(parseDecimal(input)).toBeCloseTo(expected, 10);
  });

  it('only treats a leading "-" as a sign', () => {
    expect(parseDecimal('12-3')).toBe(123);
  });
});

describe('formatQuantity', () => {
  it('scales precision to the size of the holding', () => {
    expect(formatQuantity(23980.89369599)).toBe('23,980.89');
    expect(formatQuantity(4)).toBe('4');
    expect(formatQuantity(1.234567)).toBe('1.2346');
    expect(formatQuantity(0.00012345)).toBe('0.00012345');
  });

  it('pads and trims to a fixed number of decimals when asked', () => {
    expect(formatQuantity(0.1 + 0.2, 2)).toBe('0.30');
    expect(formatQuantity(1500, 2)).toBe('1,500.00');
  });
});

describe('formatUSD', () => {
  it('formats normal amounts with 2 decimals', () => {
    expect(formatUSD(1234.5)).toBe('$1,234.50');
    expect(formatUSD(-12)).toBe('-$12.00');
    expect(formatUSD(0)).toBe('$0.00');
  });

  it('adds decimals for sub-cent prices', () => {
    expect(formatUSD(0.0022)).toBe('$0.0022');
    expect(formatUSD(0.00018)).toBe('$0.0002');
    expect(formatUSD(0.00008)).toBe('$0.000080');
  });
});

describe('formatEditableNumber (NumberInput display)', () => {
  it.each([
    [1e-7, '0.0000001'],
    [0.00000012, '0.00000012'],
    [1.5e-10, '0.00000000015'],
    [0.00012345, '0.00012345'],
    [1234.5, '1234.5'],
    [42, '42'],
    [0.1 + 0.2, '0.3'],
    [1e21, '1000000000000000000000'],
    [-2.5e-8, '-0.000000025'],
    [0, '0'],
  ])('formatEditableNumber(%d) === %j', (value, expected) => {
    expect(formatEditableNumber(value)).toBe(expected);
  });

  it('round-trips through parseDecimal without the exponent corrupting the value', () => {
    for (const v of [1e-7, 3.2e-9, 0.00012345, 98765.4321]) {
      expect(parseDecimal(formatEditableNumber(v))).toBeCloseTo(v, 12);
    }
  });
});
