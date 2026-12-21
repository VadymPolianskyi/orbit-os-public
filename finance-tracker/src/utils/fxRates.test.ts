import { describe, it, expect } from 'vitest';
import { toBRLCentavos, suggestedBRL, isBRLCorrection } from './fxRates';

const RATE = 5.194; // reais per USD
const USD = (dollars: number) => Math.round(dollars * 100);
const BRL = (reais: number) => Math.round(reais * 100);

describe('toBRLCentavos', () => {
  it('rounds once, at the end', () => {
    expect(toBRLCentavos(USD(98), RATE)).toBe(BRL(509.01));
    expect(toBRLCentavos(0, RATE)).toBe(0);
  });
});

describe('suggestedBRL', () => {
  const fresh = { brlEdited: false, currentBRL: 0 };

  it('fills the BRL side from the quote while it is untouched', () => {
    expect(suggestedBRL(USD(98), RATE, fresh)).toBe(BRL(509.01));
  });

  it('leaves a corrected BRL alone — editing dollars must not undo what you paid', () => {
    expect(suggestedBRL(USD(100), RATE, { brlEdited: true, currentBRL: BRL(515.4) })).toBeNull();
  });

  it('suggests again once a corrected field is cleared back to zero', () => {
    expect(suggestedBRL(USD(100), RATE, { brlEdited: true, currentBRL: 0 })).toBe(BRL(519.4));
  });

  it('suggests nothing with no quote to go on', () => {
    expect(suggestedBRL(USD(98), 0, fresh)).toBeNull();
  });
});

describe('isBRLCorrection', () => {
  it('ignores a value identical to the quote — tabbing through is not an edit', () => {
    expect(isBRLCorrection(BRL(509.01), USD(98), RATE)).toBe(false);
  });

  it('counts any other value, in either direction', () => {
    expect(isBRLCorrection(BRL(515.4), USD(98), RATE)).toBe(true);
    expect(isBRLCorrection(BRL(500), USD(98), RATE)).toBe(true);
  });

  it('treats anything typed as a correction when there is no quote', () => {
    expect(isBRLCorrection(BRL(515.4), USD(98), 0)).toBe(true);
    expect(isBRLCorrection(0, USD(98), 0)).toBe(false);
  });
});
